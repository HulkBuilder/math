/**
 * Draws the pop-up book on the graphics chip: folded card, printed lines, a page
 * that turns and a clear sheet. Colours are flat on purpose. Each cone has one
 * colour and one shade, split exactly where the light stops reaching the card,
 * and the shadows on the page are worked out per pixel, so they stay sharp.
 */
import { add, distance, mix as between, scale, sub, type Vec } from '../../base/maths/plane';
import * as THREE from 'three/webgpu';
import { abs, attribute, dot, float, Fn, fwidth, If, length, min, mix, smoothstep, sqrt, uniform, vec2 } from 'three/tsl';
import { css, GpuStage } from '../../base/space/gpu-stage';
import { LIGHT } from '../../base/space/light';
import { type FloatNode, folded, lay, printedPlace, seeThrough, sheet, squares, type Vec2Node } from '../../base/space/paper';
import { token } from '../../base/draw/look';
import type { Screen, View } from '../../base/space/view3d';
import { type Book, COVER, extent, lineOnBook } from './book';
import { CIRCLE_IDS, type Circles, mapOf, type Monge, PAIR_IDS } from './geometry';
import type { Drawing } from './stage';

export interface Spread {
  drawing: Drawing;
  book: Book;
  view: View;
  screen: Screen;
  /** World size of one drawing pixel, so lines keep their thickness at any zoom. */
  pixel: number;
  rise: number;
  leaf: number | null;
  sheet: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);
/** Printed layers lie a hair above each other, so they never flicker. */
const LAYER = { page: 0, ring: 0.012, string: 0.02, edge: 0.03, answer: 0.04, dotEdge: 0.05, dot: 0.06 };
const LEAF_STEPS = 28;
const clamp = (t: number): number => Math.min(1, Math.max(0, t));

const at = (p: Vec, height = 0): THREE.Vector3 => new THREE.Vector3(p.x, height, p.y);

export class Paper extends GpuStage {
  readonly #book = new THREE.Group();
  readonly #pages;
  readonly #gutter: THREE.Mesh;
  readonly #leaf;
  readonly #cones;
  readonly #ring: THREE.Mesh;
  readonly #tangents: THREE.Mesh[];
  readonly #axes: THREE.Mesh[];
  readonly #answer: THREE.Mesh[];
  readonly #ruler: THREE.Mesh[];
  readonly #dots: THREE.Mesh[][];
  readonly #strings: THREE.Mesh[];
  readonly #sheet;
  readonly #size = {
    string: token('--stroke-string'),
    answer: token('--stroke-answer'),
    answerEdge: token('--edge-answer'),
    dot: token('--dot'),
    dotEdge: token('--edge-dot'),
  };

  constructor(host: HTMLElement, renderer: THREE.WebGPURenderer) {
    super(host, renderer);
    const { scene } = this;
    const flat = (name: string) => new THREE.MeshBasicMaterial({ color: css(name) });
    const ink = flat('--ink');
    const white = flat('--white');
    const answer = flat('--answer');

    // ── The book: a cover, a block of pages and two printed page tops ──
    const shadows = CIRCLE_IDS.map(() => uniform(new THREE.Vector4(0, 0, -1, 0)));
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.#pages = ([-1, 1] as const).map((side) => {
      const cover = new THREE.Mesh(box, ink);
      const block = new THREE.Mesh(box, white);
      const top = sheet(printed(css(side < 0 ? '--sheet' : '--sheet-2'), css('--white'), css('--ink'), shadows));
      this.#book.add(cover, block, top);
      return { side, cover, block, top };
    });
    const strip = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.#gutter = new THREE.Mesh(strip, ink);
    this.#book.add(this.#gutter);

    const leaf = leafGeometry();
    const leafMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    leafMaterial.colorNode = mix(uniform(css('--ink')), uniform(css('--sheet-2')), attribute('light', 'float'));
    this.#leaf = new THREE.Mesh(leaf, leafMaterial);
    this.#leaf.frustumCulled = false;
    this.#book.add(this.#leaf);
    scene.add(this.#book);

    // ── The cones ──
    const cone = new THREE.ConeGeometry(1, 1, 128, 1, true).translate(0, 0.5, 0);
    this.#cones = mapOf(CIRCLE_IDS, (id) => {
      const key = `--circle-${id.toLowerCase()}`;
      const mesh = new THREE.Mesh(cone, folded(css(key), css(`${key}-shade`)));
      scene.add(mesh);
      return { mesh, shadow: shadows[CIRCLE_IDS.indexOf(id)]! };
    });

    // ── Everything printed on the page ──
    const several = (count: number, geometry: THREE.BufferGeometry, material: THREE.Material) =>
      Array.from({ length: count }, () => {
        const mesh = new THREE.Mesh(geometry, material);
        scene.add(mesh);
        return mesh;
      });
    const disc = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
    const string = flat('--string');
    this.#ring = several(1, new THREE.RingGeometry(0.94, 1, 96).rotateX(-Math.PI / 2), white)[0]!;
    this.#tangents = several(6, strip, string);
    this.#axes = several(3, strip, string);
    const band = () => [several(1, strip, ink)[0]!, several(1, strip, answer)[0]!];
    this.#answer = band();
    this.#ruler = band();
    this.#dots = PAIR_IDS.map(() => [several(1, disc, ink)[0]!, several(1, disc, answer)[0]!]);

    // ── The clear sheet, and the strings that lie in it ──
    const rod = new THREE.CylinderGeometry(1, 1, 1, 8);
    this.#strings = several(3, rod, white);
    const clear = new THREE.MeshBasicMaterial({
      color: css('--white'),
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pane = sheet(clear);
    scene.add(pane);
    this.#sheet = { pane, edges: several(4, rod, white) };
  }

  draw(spread: Spread): void {
    const { drawing, book, leaf, pixel, rise } = spread;
    this.#layBook(book, pixel);
    this.#turnLeaf(book, leaf);
    // While a page turns, the old scene folds away first and the new one comes up last.
    const folded = leaf === null ? 1 : clamp(Math.max(1 - leaf * 4, leaf * 4 - 3));
    const { circles, monge, wrapped } = drawing;

    // A cone with another one inside turns to tracing paper, so nothing is hidden.
    const holders = new Set(PAIR_IDS.flatMap((id) => (monge?.wraps[id].kind === 'nested' ? [monge.wraps[id].larger] : [])));

    CIRCLE_IDS.forEach((id, index) => {
      const { mesh, shadow } = this.#cones[id];
      seeThrough(mesh.material, holders.has(id));
      const circle = circles[id];
      const up = clamp(rise * 1.5 - index * 0.25) * folded;
      mesh.visible = !!circle && up > 0;
      shadow.value.set(0, 0, -100, 0);
      if (!circle || up <= 0) return;
      const r = circle.r * (0.6 + 0.4 * up);
      mesh.position.copy(at(circle));
      mesh.scale.set(r, circle.r * up, r);
      shadow.value.set(circle.x, circle.y, r, circle.r * up);
    });

    const chosen = drawing.pending ?? drawing.selected;
    const ringed = chosen && circles[chosen];
    this.#ring.visible = !!ringed && folded === 1;
    if (ringed) {
      this.#ring.position.copy(at(ringed, LAYER.ring));
      this.#ring.scale.setScalar(ringed.r + 9 * pixel);
    }

    const shown = clamp(rise * 2 - 1) * (folded === 1 ? 1 : 0);
    const complete = monge as Monge | null;
    const all = circles as Circles;
    const near = (p: Vec | null | undefined): p is Vec => !!p && distance(p, book) < book.across * 3;
    PAIR_IDS.forEach((id, index) => {
      const amount = wrapped[id] * shown;
      const wrap = complete?.wraps[id];
      const lines = [this.#tangents[index * 2]!, this.#tangents[index * 2 + 1]!];
      const [edge, core] = this.#dots[index] as [THREE.Mesh, THREE.Mesh];
      const visible = amount > 0 && !!wrap;
      const end = near(wrap?.point) ? wrap.point : null;
      lines.forEach((line, side) => {
        const tangent = visible ? wrap.tangents?.[side] : undefined;
        line.visible = !!tangent;
        if (!tangent) return;
        const heading = scale(sub(tangent.onSmaller, tangent.onLarger), 1 / distance(tangent.onSmaller, tangent.onLarger));
        const far = end ?? add(tangent.onLarger, scale(heading, book.across * 1.5));
        this.#strip(line, tangent.onLarger, between(tangent.onLarger, far, amount), this.#size.string * pixel, LAYER.string);
      });
      const axis = this.#axes[index]!;
      axis.visible = visible && !wrap.tangents && !!end;
      if (axis.visible) this.#strip(axis, all[wrap!.larger], end!, this.#size.string * pixel, LAYER.string);
      const size = clamp((amount - 0.8) * 5) * pixel;
      edge.visible = core.visible = visible && !!end && size > 0;
      if (end && size > 0) {
        edge.position.copy(at(end, LAYER.dotEdge));
        edge.scale.setScalar((this.#size.dot + this.#size.dotEdge) * size);
        core.position.copy(at(end, LAYER.dot));
        core.scale.setScalar(this.#size.dot * size);
      }
    });

    const dots = PAIR_IDS.flatMap((id) => (near(complete?.wraps[id].point) ? [complete.wraps[id].point!] : []));
    const amount = drawing.line * shown;
    const line = complete?.line;
    for (const part of this.#answer) part.visible = !!line && amount > 0;
    if (line && amount > 0) {
      const [from, to] = lineOnBook(line, book, dots);
      const middle = between(from, to, 0.5);
      this.#band(this.#answer, between(middle, from, amount), between(middle, to, amount), pixel);
    }
    for (const part of this.#ruler) part.visible = !!drawing.ruler;
    if (drawing.ruler) this.#band(this.#ruler, drawing.ruler.from, drawing.ruler.to, pixel);

    this.#laySheet(spread, spread.sheet && shown === 1 && !!complete, dots);
    this.render(spread.view, spread.screen);
  }

  #layBook(book: Book, pixel: number): void {
    this.#book.position.copy(at(book));
    this.#book.rotation.y = book.wide ? 0 : -Math.PI / 2;
    const half = book.across / 2;
    for (const { side, cover, block, top } of this.#pages) {
      cover.scale.set(half + COVER, 0.16, book.along + COVER * 2);
      cover.position.set((side * (half + COVER)) / 2, -0.36, 0);
      block.scale.set(half, 0.27, book.along);
      block.position.set((side * half) / 2, -0.145, 0);
      const [near, far] = side < 0 ? [-half, 0] : [0, half];
      const d = book.along / 2;
      const flat = [
        [near, -d],
        [near, d],
        [far, d],
        [far, -d],
      ] as const;
      lay(
        top,
        flat.map(([u, v]) => [u, LAYER.page, v]),
        // The same corners on the grid, for the printed squares and the shadows.
        flat.map(([u, v]) => (book.wide ? [book.x + u, book.y + v] : [book.x - v, book.y + u])),
      );
    }
    this.#gutter.position.set(0, LAYER.ring / 2, 0);
    this.#gutter.scale.set(2.5 * pixel, 1, book.along);
  }

  /** The page bends as it goes over, led by its outer edge. */
  #turnLeaf(book: Book, leaf: number | null): void {
    const t = leaf === null ? 0 : clamp((leaf - 0.2) / 0.6);
    this.#leaf.visible = t > 0 && t < 1;
    if (!this.#leaf.visible) return;
    const turn = t * t * (3 - 2 * t) * Math.PI;
    const step = book.across / 2 / LEAF_STEPS;
    const positions = this.#leaf.geometry.getAttribute('position');
    const light = this.#leaf.geometry.getAttribute('light');
    let [x, y] = [0, 0.08];
    for (let i = 0; i <= LEAF_STEPS; i++) {
      const angle = Math.min(Math.PI, Math.max(0, turn + (i / LEAF_STEPS - 0.3) * 1.1 * Math.sin(turn)));
      if (i) {
        x += Math.cos(angle) * step;
        y += Math.sin(angle) * step;
      }
      [-1, 1].forEach((side, edge) => {
        positions.setXYZ(i * 2 + edge, x, y, (side * book.along) / 2);
        light.setX(i * 2 + edge, 0.62 + 0.38 * Math.abs(Math.cos(angle)));
      });
    }
    positions.needsUpdate = light.needsUpdate = true;
  }

  #laySheet({ drawing, book, pixel }: Spread, visible: boolean, near: Vec[]): void {
    const { pane, edges } = this.#sheet;
    for (const mesh of [pane, ...edges, ...this.#strings]) mesh.visible = visible;
    if (!visible) return;
    const circles = drawing.circles as Circles;
    const monge = drawing.monge!;
    const tips = CIRCLE_IDS.map((id) => at(circles[id], circles[id].r));
    const highest = tips.reduce((a, b) => (b.y > a.y ? b : a));

    PAIR_IDS.forEach((id, index) => {
      const { larger, point, direction } = monge.wraps[id];
      const tip = at(circles[larger], circles[larger].r);
      const end =
        point && distance(point, book) < book.across * 3 ? at(point) : tip.clone().add(at(scale(direction, book.across)));
      this.#rod(this.#strings[index]!, tip, end, (this.#size.string / 2) * pixel);
    });

    let corners: THREE.Vector3[];
    if (!monge.line) {
      // Three cones of one height: the sheet lies level and never comes down.
      const size = extent(book);
      corners = [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [1, -1],
      ].map(([sx, sy]) => new THREE.Vector3(book.x + (sx! * size.x) / 2.4, highest.y, book.y + (sy! * size.y) / 2.4));
    } else {
      const through = at(monge.line.through);
      const along = at(monge.line.direction);
      const position = (p: THREE.Vector3) => p.clone().sub(through).dot(along);
      const places = [...tips, ...near.map((p) => at(p))].map(position);
      const [low, high] = [Math.min(...places) - 1, Math.max(...places) + 1];
      const slope = highest.clone().sub(through.clone().addScaledVector(along, position(highest)));
      const start = Math.max(0, 1 - (book.across * 1.6) / slope.length());
      const corner = (s: number, t: number) => through.clone().addScaledVector(along, s).addScaledVector(slope, t);
      corners = [corner(low, start), corner(high, start), corner(high, 1.1), corner(low, 1.1)];
    }
    lay(
      pane,
      corners.map((p) => [p.x, p.y + 0.03, p.z]),
    );
    corners.forEach((corner, index) =>
      this.#rod(edges[index]!, corner, corners[(index + 1) % 4]!, (this.#size.string / 2) * pixel),
    );
  }

  /** The line: yellow with an ink edge, as in every look. */
  #band([edge, core]: THREE.Mesh[], from: Vec, to: Vec, pixel: number): void {
    const { answer, answerEdge } = this.#size;
    this.#strip(edge!, from, to, (answer + 2 * answerEdge) * pixel, LAYER.edge);
    this.#strip(core!, from, to, answer * pixel, LAYER.answer);
  }

  #strip(mesh: THREE.Mesh, from: Vec, to: Vec, width: number, height: number): void {
    const gap = sub(to, from);
    mesh.position.copy(at(between(from, to, 0.5), height));
    mesh.rotation.y = -Math.atan2(gap.y, gap.x);
    mesh.scale.set(Math.max(Math.hypot(gap.x, gap.y), 1e-6), 1, width);
  }

  #rod(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, radius: number): void {
    const gap = to.clone().sub(from);
    const size = Math.max(gap.length(), 1e-6);
    mesh.position.copy(from).addScaledVector(gap, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, gap.divideScalar(size));
    mesh.scale.set(radius, size, radius);
  }
}

function leafGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const count = (LEAF_STEPS + 1) * 2;
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('light', new THREE.BufferAttribute(new Float32Array(count), 1));
  geometry.setIndex(Array.from({ length: LEAF_STEPS }, (_, i) => [0, 1, 3, 0, 3, 2].map((k) => i * 2 + k)).flat());
  return geometry;
}

/** A page: flat colour, faint squares, and the exact shadow of each cone. */
function printed(
  paper: THREE.Color,
  rule: THREE.Color,
  ink: THREE.Color,
  cones: ReturnType<typeof uniform<'vec4', THREE.Vector4>>[],
): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial();
  const grid = printedPlace();

  /** Distance to the shadow of a cone: its base circle, drawn out to the shadow of its tip. */
  const shadowOf = Fn(([p, r, reach]: [Vec2Node, FloatNode, FloatNode]) => {
    const along = dot(p, vec2(LIGHT.way.x, LIGHT.way.y));
    const side = abs(dot(p, vec2(-LIGHT.way.y, LIGHT.way.x)));
    const result = length(p).sub(r).toVar();
    If(reach.greaterThan(r.mul(1.001)), () => {
      const b = r.div(reach);
      const a = sqrt(float(1).sub(b.mul(b)));
      const k = along.mul(a).sub(side.mul(b));
      If(k.greaterThan(a.mul(reach)), () => {
        result.assign(length(vec2(side, along.sub(reach))));
      }).ElseIf(k.greaterThan(0), () => {
        result.assign(side.mul(a).add(along.mul(b)).sub(r));
      });
    });
    return result;
  });

  const away = cones
    .map((cone): FloatNode => shadowOf(grid.sub(cone.xy), cone.z, cone.w.mul(LIGHT.length)))
    .reduce((a, b) => min(a, b));
  const soft = fwidth(away);
  const shaded = float(1).sub(smoothstep(soft.negate(), soft, away));
  const lined = mix(uniform(paper), uniform(rule), squares(grid, float(1), vec2(0, 0)).mul(0.1));
  material.colorNode = mix(lined, uniform(ink), shaded.mul(0.62));
  return material;
}
