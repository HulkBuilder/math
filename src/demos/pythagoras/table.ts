/**
 * Paper tiles on a page, on the graphics chip. A tile stands up out of the page
 * beside its side of the triangle, falls flat, and later lifts off and lands in
 * the big square.
 */
import * as THREE from 'three/webgpu';
import { mix, uniform, vec2 } from 'three/tsl';
import type { Vec } from '../../base/maths/plane';
import { css, GpuStage } from '../../base/space/gpu-stage';
import { LIGHT } from '../../base/space/light';
import { type Corner, lay, printedPlace, sheet, squares } from '../../base/space/paper';
import type { Screen, View } from '../../base/space/view3d';
import { CORNERS, outline, type Tile, within } from './geometry';
import { type Page, THICK } from './space';
import type { Picture } from './stage';

const LIFT = 0.3;
/** The first part of building: the tile slides up out of the page. After that it falls. */
const RISING = 0.45;
/** Shadows lie just above the page, each a hair lower than the one before. */
const SHADOW = { top: 0.004, step: 0.0003 };

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Where a place on a tile is in the room, while the tile is `built` this far. */
function hinged(square: Tile, a: number, b: number, height: number, built: number): Corner {
  const grown = Math.min(1, built / RISING);
  const fall = smooth(Math.min(1, Math.max(0, (built - RISING) / (1 - RISING))));
  const angle = ((1 - fall) * Math.PI) / 2;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const reach = b * grown * cos - height * sin;
  const { from, along, out } = square;
  return [from.x + along.x * a + out.x * reach, b * grown * sin + height * cos, from.y + along.y * a + out.y * reach];
}

/** The outline round some places on the page, without dents. */
function around(points: Vec[]): Vec[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Vec[]) => {
    const kept: Vec[] = [];
    for (const p of list) {
      while (kept.length > 1) {
        const [a, b] = [kept.at(-2)!, kept.at(-1)!];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        kept.pop();
      }
      kept.push(p);
    }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** A flat thing whose corners move every frame. `faces` lists its triangles, or its lines. */
function moving(corners: number, faces: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners * 3), 3));
  geometry.setIndex(faces);
  return geometry;
}

function move(geometry: THREE.BufferGeometry, corners: readonly Corner[]): void {
  const position = geometry.getAttribute('position');
  corners.forEach((corner, i) => position.setXYZ(i, ...corner));
  position.needsUpdate = true;
}

/** A piece of thick paper with up to four corners: top, sides, a thin ink edge and its shadow. */
class Block {
  readonly #group = new THREE.Group();
  readonly #top;
  readonly #sides;
  readonly #edge;
  readonly #shadow;
  readonly #level: number;

  constructor(
    scene: THREE.Scene,
    top: THREE.Material,
    side: THREE.Material,
    ink: THREE.Material,
    dark: THREE.Material,
    order: number,
  ) {
    this.#top = sheet(top);
    const round = [0, 1, 2, 3].map((i) => [i, (i + 1) % 4] as const);
    this.#sides = new THREE.Mesh(
      moving(
        8,
        round.flatMap(([i, j]) => [i, j, j + 4, i, j + 4, i + 4]),
      ),
      side,
    );
    this.#edge = new THREE.LineSegments(moving(4, round.flat()), ink);
    this.#shadow = new THREE.Mesh(
      moving(
        8,
        [1, 2, 3, 4, 5, 6].flatMap((i) => [0, i, i + 1]),
      ),
      dark,
    );
    // The highest is drawn first. Where two overlap, the lower one is hidden, so no spot is darkened twice.
    this.#shadow.renderOrder = 1 + order;
    this.#level = SHADOW.top - order * SHADOW.step;
    this.#group.add(this.#top, this.#sides, this.#edge, this.#shadow);
    for (const part of this.#group.children) part.frustumCulled = false;
    scene.add(this.#group);
  }

  hide(): void {
    this.#group.visible = false;
  }

  /** `top` and `base` have the same corners. `print` says where the top is on the printed squares. */
  draw(top: Corner[], base: Corner[], print?: [number, number][]): void {
    this.#group.visible = true;
    lay(this.#top, top, print);
    move(this.#sides.geometry, [...top, ...base]);
    move(
      this.#edge.geometry,
      top.map(([x, y, z]) => [x, y + 0.0012, z] as const),
    );
    const { way, length } = LIGHT;
    const dark = around([...top, ...base].map(([x, y, z]) => ({ x: x + way.x * length * y, y: z + way.y * length * y })));
    move(
      this.#shadow.geometry,
      Array.from({ length: 8 }, (_, i) => {
        const { x, y } = dark[Math.min(i, dark.length - 1)]!;
        return [x, this.#level, y] as const;
      }),
    );
  }
}

export class Table extends GpuStage {
  readonly #page;
  readonly #cover;
  readonly #tray;
  readonly #homes;
  readonly #triangle: Block;
  readonly #tiles: Record<'PQ' | 'PR', Block[]>;
  readonly #gap = uniform(0.2);

  constructor(host: HTMLElement, renderer: THREE.WebGPURenderer) {
    super(host, renderer);
    const flat = (name: string) => new THREE.MeshBasicMaterial({ color: css(name), side: THREE.DoubleSide });
    const put = (material: THREE.Material) => {
      const mesh = sheet(material);
      this.scene.add(mesh);
      return mesh;
    };
    const ink = new THREE.LineBasicMaterial({ color: css('--ink') });
    const dark = new THREE.MeshBasicMaterial({ color: css('--ink'), transparent: true, opacity: 0.38, side: THREE.DoubleSide });
    this.#cover = put(flat('--ink'));
    this.#page = put(this.#printed('--sheet', '--white', 0.16));
    this.#homes = [0, 1].map(() => put(this.#printed('--sheet-2', '--white', 0.3)));
    this.#tray = put(this.#printed('--circle-a', '--ink', 0.3));
    const block = (face: THREE.Material, side: string, order: number) =>
      new Block(this.scene, face, flat(side), ink, dark, order);
    this.#triangle = block(flat('--ink'), '--ink', 0);
    const white = this.#printed('--circle-b', '--ink', 0.3);
    const blue = this.#printed('--circle-c', '--ink', 0.3);
    this.#tiles = {
      PQ: [1, 2, 3, 4, 5].map((order) => block(white, '--circle-b-shade', order)),
      PR: [6, 7, 8, 9, 10].map((order) => block(blue, '--circle-c-shade', order)),
    };
  }

  /** Paper with squares on it, as large as the numbers say. */
  #printed(paper: string, line: string, strength: number): THREE.Material {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const ruled = squares(printedPlace(), this.#gap, vec2(0, 0));
    material.colorNode = mix(uniform(css(paper)), uniform(css(line)), ruled.mul(strength));
    return material;
  }

  draw({ corners, squares: tiles, parts, moved, built, gap }: Picture, page: Page, view: View, screen: Screen): void {
    this.#gap.value = gap;
    const rectangle = (mesh: THREE.Mesh, x: number, z: number, y: number) => {
      const spots = [
        [-x, -z],
        [x, -z],
        [x, z],
        [-x, z],
      ] as const;
      lay(
        mesh,
        spots.map(([a, b]) => [a, y, b] as const),
        spots,
      );
    };
    rectangle(this.#cover, page.x + 0.035, page.y + 0.035, -0.02);
    rectangle(this.#page, page.x, page.y, 0);

    const spots = (square: Tile, shape: Vec[]) => shape.map((p) => within(square, p));
    const printOf = (on: Vec[]) => on.map(({ x, y }) => [x, y] as [number, number]);
    this.#homes.forEach((mesh, i) => {
      const square = tiles[i ? 'PR' : 'PQ'];
      mesh.visible = built === 1;
      const on = spots(square, outline(square));
      lay(
        mesh,
        on.map((p) => hinged(square, p.x, p.y, 0.001, 1)),
        printOf(on),
      );
    });
    this.#tray.visible = built > 0;
    const tray = spots(tiles.QR, outline(tiles.QR));
    lay(
      this.#tray,
      tray.map((p) => hinged(tiles.QR, p.x, p.y, 0.002, built)),
      printOf(tray),
    );

    const three = CORNERS.map((corner) => corners[corner]);
    const flat = (y: number) => [...three, three[2]!].map((p) => [p.x, y, p.y] as const);
    this.#triangle.draw(flat(THICK), flat(0.001));

    const used = { PQ: 0, PR: 0 };
    parts.forEach(({ side, corners: shape, by }, i) => {
      if (built === 0) return;
      const square = tiles[side];
      const t = moved[i]!;
      const lift = Math.sin(t * Math.PI) * LIFT;
      // A whole tile is given at its present length, but the hinge does the growing itself.
      const on = built < 1 ? spots(square, outline(square)) : spots(square, shape);
      const at = (height: number) =>
        on.map((p) => {
          const [x, y, z] = hinged(square, p.x, p.y, height, built);
          return [x + by.x * t, y + lift, z + by.y * t] as const;
        });
      this.#tiles[side][used[side]++]!.draw(at(THICK), at(0.001), printOf(on));
    });
    for (const side of ['PQ', 'PR'] as const) this.#tiles[side].slice(used[side]).forEach((block) => block.hide());
    this.render(view, screen);
  }
}
