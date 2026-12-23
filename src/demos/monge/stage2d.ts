import type { Size } from '../../base/draw/board';
import { add, type Circle, distance, mix, rotate, scale, sub, type Vec } from '../../base/maths/plane';
import { token } from '../../base/draw/look';
import { prefersReducedMotion } from '../../base/draw/tween';
import { type Camera, fit, homeBox, levelTurn, nearestTurn, skyward, toGrid, toScreen, worthSeeing, zoomAt } from './camera';
import { CIRCLE_IDS, type CircleId, mapOf, PAIR_IDS, PAIR_MEMBERS, type PairId } from './geometry';
import { type Drawing, type Hit, letterSize, make, paint, set, show, type Stage, type Subject } from './stage';

const PANELS = 12;
/** Each kite is sewn at its own angle, so they do not look stamped. */
const SEWN = { A: 0.13, B: 0.32, C: 0.02 };

/**
 * The flat looks: ink on paper, or kites on strings. Both are this one drawing.
 * The kites add sewn panels, pegs and a hill below the line. Everything is
 * placed in pixels, so strokes stay crisp at any zoom.
 */
export class Stage2D implements Stage {
  readonly #svg: SVGSVGElement;
  readonly #kites: boolean;
  readonly #grid;
  readonly #hill;
  readonly #discLayer;
  readonly #discs;
  readonly #pairs;
  readonly #answer;
  readonly #ruler;
  readonly #handle;
  readonly #ghost;
  #size: Size = { width: 1, height: 1 };
  #camera: Camera = { x: 0, y: 0, zoom: 40, turn: 0 };
  /** Pixels per rem / 16: makes dots and strokes grow with the text on big screens. */
  #unit = 1;
  #drawing: Drawing | null = null;
  readonly #dot = token('--dot') + token('--edge-dot') / 2;

  constructor(host: HTMLElement, look: 'kites' | 'plain') {
    this.#kites = look === 'kites';
    const svg = make('svg', host, { class: `drawing monge ${look}`, 'aria-hidden': 'true' });
    this.#svg = svg;

    const pattern = make('pattern', make('defs', svg), { id: `grid-${look}`, patternUnits: 'userSpaceOnUse' });
    this.#grid = { pattern, lines: make('path', pattern, { class: 'grid-line' }) };
    if (!this.#kites) make('rect', svg, { width: '100%', height: '100%', fill: `url(#grid-${look})` });
    this.#hill = make('path', svg, { class: 'hill' });

    this.#discLayer = make('g', svg);
    this.#discs = mapOf(CIRCLE_IDS, (id) => {
      const group = make('g', this.#discLayer, { class: 'disc', style: paint(id) });
      const halo = make('circle', group, { class: 'halo' });
      const face = make('circle', group, { class: 'face' });
      const panels = make('path', group, { class: 'panels' });
      const seams = make('path', group, { class: 'seams' });
      const rim = make('circle', group, { class: 'rim' });
      const hub = make('circle', group, { class: 'hub' });
      const letter = make('text', group, { class: 'letter' });
      letter.textContent = id;
      return { group, halo, face, panels, seams, rim, hub, letter };
    });

    const lineLayer = make('g', svg);
    const answerLayer = make('g', svg);
    const dotLayer = make('g', svg);
    this.#pairs = mapOf(PAIR_IDS, (id) => {
      const group = make('g', lineLayer, { class: 'tangents' });
      const lines = [make('line', group), make('line', group)] as const;
      const axis = make('line', group, { class: 'axis' });
      const dotGroup = make('g', dotLayer);
      const stake = make('line', dotGroup, { class: 'stake' });
      const dot = make('circle', dotGroup, { class: 'dot' });
      const label = make('text', dotGroup, { class: 'dot-label' });
      const arrow = make('g', dotLayer);
      const arrowHead = make('path', arrow, { class: 'arrow' });
      const arrowLabel = make('text', arrow, { class: 'dot-label' });
      label.textContent = arrowLabel.textContent = id;
      return { group, lines, axis, dotGroup, stake, dot, label, arrow, arrowHead, arrowLabel };
    });

    const band = () => [make('line', answerLayer, { class: 'answer-edge' }), make('line', answerLayer, { class: 'answer' })];
    this.#answer = band();
    this.#ruler = band();
    this.#handle = make('circle', svg, { class: 'handle' });

    const ghost = make('g', svg, { class: 'ghost' });
    this.#ghost = { group: ghost, ring: make('circle', ghost), letter: make('text', ghost, { class: 'letter' }) };
    this.hide();
  }

  get turn(): number {
    return this.#camera.turn;
  }

  show(): void {
    this.#svg.style.display = '';
  }

  hide(): void {
    this.#svg.style.display = 'none';
  }

  resize(size: Size, unit: number): void {
    this.#size = size;
    this.#unit = unit;
    set(this.#svg, { viewBox: `0 0 ${size.width} ${size.height}` });
  }

  screen(p: Vec): Vec {
    return toScreen(this.#camera, this.#size, p);
  }

  grid(p: Vec): Vec {
    return toGrid(this.#camera, this.#size, p);
  }

  radiusAt(circle: Circle, at: Vec): number {
    return distance(this.grid(at), circle);
  }

  outline(circle: Circle): Circle {
    return { ...this.screen(circle), r: circle.r * this.#camera.zoom };
  }

  drag(by: Vec): void {
    this.#camera = { ...this.#camera, ...sub(this.#camera, rotate(scale(by, 1 / this.#camera.zoom), -this.#camera.turn)) };
  }

  zoom(factor: number, anchor: Vec): void {
    this.#camera = zoomAt(this.#camera, this.#size, anchor, factor);
  }

  follow(subject: Subject, ease: number): boolean {
    const wanted = this.#wanted(subject);
    const camera = this.#camera;
    const settled =
      distance(camera, wanted) * wanted.zoom < 0.3 &&
      Math.abs(camera.zoom / wanted.zoom - 1) < 0.001 &&
      Math.abs(camera.turn - wanted.turn) < 0.0005;
    if (settled || ease >= 1 || prefersReducedMotion()) {
      this.#camera = wanted;
      return true;
    }
    this.#camera = {
      ...mix(camera, wanted, ease),
      zoom: camera.zoom * (wanted.zoom / camera.zoom) ** ease,
      turn: camera.turn + (wanted.turn - camera.turn) * ease,
    };
    return false;
  }

  #wanted({ circles, dots, line }: Subject): Camera {
    const unit = this.#unit;
    const wide = this.#size.width > this.#size.height;
    // The buttons along the top edge must never cover a circle or a dot.
    const top = 62 * unit;
    const edge = 12 * unit;
    const all = CIRCLE_IDS.flatMap((id) => circles[id] ?? []);
    const home = fit(homeBox(wide), this.#size, { top, bottom: edge, sides: edge });
    if (all.length < 3) return home;
    // The hill has to stay under the kites, so the view turns until the rope is level.
    const turn = this.#kites && line ? nearestTurn(levelTurn(line, all), this.#camera.turn) : 0;
    const margins = { top: top + edge, bottom: (this.#kites ? 92 : 34) * unit, sides: 50 * unit };
    const box = worthSeeing(all, dots, this.#size.width / this.#size.height, turn);
    const camera = fit(box, this.#size, margins, turn);
    return { ...camera, zoom: Math.min(camera.zoom, home.zoom * 1.35) };
  }

  draw(drawing: Drawing): void {
    this.#drawing = drawing;
    if (!this.#kites) this.#drawGrid();
    this.#drawAnswer(drawing);
    this.#drawDiscs(drawing);
    for (const id of PAIR_IDS) this.#drawPair(id, drawing);

    const handle = this.#handleAt(drawing);
    show(this.#handle, !!handle);
    if (handle) set(this.#handle, { cx: handle.x, cy: handle.y, r: 9 * this.#unit });

    const { ghost } = drawing;
    show(this.#ghost.group, !!ghost);
    if (ghost) {
      const { x, y, r } = this.outline(ghost.circle);
      set(this.#ghost.ring, { cx: x, cy: y, r });
      set(this.#ghost.letter, { x, y, 'font-size': letterSize(r, this.#unit) });
      this.#ghost.letter.textContent = ghost.id;
    }
  }

  /** What is under a pointer. Small things win, and every target is finger-sized. */
  hit(p: Vec): Hit {
    const drawing = this.#drawing;
    if (!drawing) return { on: 'empty' };
    const reach = 22 * this.#unit;

    const handle = this.#handleAt(drawing);
    if (handle && drawing.selected && distance(p, handle) < reach * 0.8) return { on: 'handle', id: drawing.selected };

    const dot = nearestDot(drawing, (point) => distance(p, this.screen(point)), reach);
    if (dot) return { on: 'dot', id: dot };

    const circles = CIRCLE_IDS.flatMap((id) => {
      const circle = drawing.circles[id];
      if (!circle) return [];
      const { r, ...at } = this.outline(circle);
      return distance(p, at) < Math.max(r, reach) ? [{ id, r }] : [];
    }).sort((a, b) => a.r - b.r);
    if (circles[0]) return { on: 'circle', id: circles[0].id, height: 0 };

    const line = drawing.monge?.line;
    if (line && drawing.line === 1) {
      const from = this.screen(line.through);
      const along = rotate(line.direction, this.turn);
      if (Math.abs(along.x * (p.y - from.y) - along.y * (p.x - from.x)) < reach * 0.7) return { on: 'line' };
    }
    return { on: 'empty' };
  }

  #handleAt({ circles, selected, pending }: Drawing): Vec | null {
    const circle = selected && !pending ? circles[selected] : undefined;
    if (!circle) return null;
    const { r, ...at } = this.outline(circle);
    return add(at, scale({ x: Math.SQRT1_2, y: Math.SQRT1_2 }, r));
  }

  #drawGrid(): void {
    // Double the spacing when zoomed out, so the grid never turns into a solid block.
    let step = this.#camera.zoom;
    while (step < 18 * this.#unit) step *= 2;
    const origin = this.screen({ x: 0, y: 0 });
    set(this.#grid.pattern, { x: origin.x % step, y: origin.y % step, width: step, height: step });
    set(this.#grid.lines, { d: `M ${step} 0 H 0 V ${step}` });
  }

  #drawDiscs({ circles, monge, selected, pending }: Drawing): void {
    const present = CIRCLE_IDS.filter((id) => circles[id]).sort((a, b) => circles[b]!.r - circles[a]!.r);
    present.forEach((id, index) => {
      const { group } = this.#discs[id];
      if (this.#discLayer.children[index] !== group) {
        this.#discLayer.insertBefore(group, this.#discLayer.children[index] ?? null);
      }
    });
    for (const id of CIRCLE_IDS) {
      const circle = circles[id];
      const { group, halo, face, panels, seams, rim, hub, letter } = this.#discs[id];
      show(group, !!circle);
      if (!circle) continue;
      const { x, y, r } = this.outline(circle);
      show(halo, pending ? pending === id : selected === id);
      set(halo, { cx: x, cy: y, r: r + 7 * this.#unit });
      for (const ring of [face, rim]) set(ring, { cx: x, cy: y, r });
      show(hub, this.#kites);
      if (this.#kites) {
        this.#sew(id, { x, y, r }, panels, seams);
        set(hub, { cx: x, cy: y, r: Math.max(r * 0.36, 13 * this.#unit) });
      }
      // A circle with another one inside moves its letter out of the way.
      const inside = PAIR_IDS.map((key) => monge?.wraps[key]).find((wrap) => wrap?.kind === 'nested' && wrap.larger === id);
      const aside = inside && !this.#kites ? scale(rotate(inside.direction, this.turn), -r * 0.45) : { x: 0, y: 0 };
      set(letter, {
        x: x + aside.x,
        y: y + aside.y,
        'font-size': this.#kites ? Math.max(r * 0.42, 13 * this.#unit) : letterSize(r, this.#unit),
      });
    }
  }

  #sew(id: CircleId, { x, y, r }: Circle, panels: SVGPathElement, seams: SVGPathElement): void {
    const rim = Array.from({ length: PANELS }, (_, index) => {
      const angle = SEWN[id] + (index * 2 * Math.PI) / PANELS;
      return `${(x + Math.cos(angle) * r).toFixed(2)} ${(y + Math.sin(angle) * r).toFixed(2)}`;
    });
    const middle = `${x.toFixed(2)} ${y.toFixed(2)}`;
    const size = r.toFixed(2);
    set(seams, { d: rim.map((p) => `M${middle}L${p}`).join('') });
    set(panels, {
      d: rim
        .filter((_, index) => index % 2)
        .map((p, index) => `M${middle}L${p}A${size} ${size} 0 0 1 ${rim[(index * 2 + 2) % PANELS]}Z`)
        .join(''),
    });
  }

  #reachAcross(): number {
    return (this.#size.width + this.#size.height) / this.#camera.zoom;
  }

  #drawPair(id: PairId, { circles, monge, wrapped }: Drawing): void {
    const parts = this.#pairs[id];
    const amount = wrapped[id];
    const wrap = monge?.wraps[id];
    const [first, second] = PAIR_MEMBERS[id];
    const visible = amount > 0 && !!wrap && !!circles[first] && !!circles[second];
    show(parts.group, visible);
    show(parts.dotGroup, visible && !!wrap.point && amount > 0.8);
    show(parts.arrow, false);
    if (!visible) return;

    const { tangents, point, direction } = wrap;
    // Drawn lines run on a little past the circle. Strings are tied on at the rim.
    const overshoot = this.#kites ? 0 : 0.5;
    parts.lines.forEach((line, index) => {
      const tangent = tangents?.[index];
      show(line, !!tangent);
      if (!tangent) return;
      const { onLarger: start, onSmaller } = tangent;
      if (point) {
        const heading = scale(sub(point, start), 1 / Math.max(distance(point, start), 1e-9));
        this.#place(line, sub(start, scale(heading, overshoot)), mix(start, point, amount));
      } else {
        const reach = this.#reachAcross() * amount;
        this.#place(line, sub(start, scale(direction, reach)), add(onSmaller, scale(direction, reach)));
      }
    });
    show(parts.axis, !tangents && !!point);
    if (!tangents && point) this.#place(parts.axis, circles[wrap.larger]!, point);
    if (!point || amount <= 0.8) return;

    const u = this.#unit;
    const at = this.screen(point);
    set(parts.dot, { cx: at.x, cy: at.y, r: this.#dot * u * Math.min(1, (amount - 0.8) / 0.2) });
    const down = this.#kites && monge.line ? rotate(skyward(monge.line, Object.values(circles)), this.turn) : null;
    show(parts.stake, !!down);
    if (down) {
      const foot = sub(at, scale(down, 40 * u));
      set(parts.stake, { x1: at.x, y1: at.y, x2: foot.x, y2: foot.y });
    }
    // Put the label on the far side of the dot, clear of the incoming lines.
    const label = down ? sub(at, scale(down, 58 * u)) : add(at, scale(rotate(direction, this.turn), 32 * u));
    set(parts.label, { x: label.x, y: label.y });

    const { width, height } = this.#size;
    const inside = at.x > 0 && at.x < width && at.y > 0 && at.y < height;
    show(parts.arrow, !inside);
    if (inside) return;
    const margin = 26 * u;
    const middle = { x: width / 2, y: height / 2 };
    const out = sub(at, middle);
    const shrink = Math.min(
      (width / 2 - margin) / Math.max(Math.abs(out.x), 1e-9),
      (height / 2 - margin) / Math.max(Math.abs(out.y), 1e-9),
    );
    const edge = add(middle, scale(out, shrink));
    set(parts.arrowHead, {
      d: `M ${12 * u} 0 L ${-7 * u} ${-9 * u} V ${9 * u} Z`,
      transform: `translate(${edge.x.toFixed(1)} ${edge.y.toFixed(1)}) rotate(${((Math.atan2(out.y, out.x) * 180) / Math.PI).toFixed(1)})`,
    });
    const text = sub(edge, scale(out, (28 * u) / Math.hypot(out.x, out.y)));
    set(parts.arrowLabel, { x: text.x, y: text.y });
  }

  #drawAnswer({ circles, monge, line: amount, ruler }: Drawing): void {
    const line = monge?.line;
    const visible = !!line && amount > 0;
    for (const part of this.#answer) show(part, visible);
    show(this.#hill, visible && this.#kites);
    if (visible) {
      const { through, direction } = line;
      const out = sub(this.#camera, through);
      const nearest = add(through, scale(direction, out.x * direction.x + out.y * direction.y));
      const reach = this.#reachAcross();
      for (const part of this.#answer) {
        this.#place(part, sub(nearest, scale(direction, reach * amount)), add(nearest, scale(direction, reach * amount)));
      }
      if (this.#kites) {
        const up = skyward(line, Object.values(circles));
        // The hill comes up from below while the rope is being pulled tight.
        const top = sub(nearest, scale(up, reach * (1 - amount) * 0.5));
        const [a, b] = [sub(top, scale(direction, reach)), add(top, scale(direction, reach))];
        const corners = [a, b, sub(b, scale(up, reach * 2)), sub(a, scale(up, reach * 2))].map((p) => this.screen(p));
        set(this.#hill, { d: `M${corners.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z` });
      }
    }
    for (const part of this.#ruler) {
      show(part, !!ruler);
      if (ruler) this.#place(part, ruler.from, ruler.to);
    }
  }

  #place(line: SVGLineElement, from: Vec, to: Vec): void {
    const a = this.screen(from);
    const b = this.screen(to);
    set(line, { x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  }
}

/** The closest finished dot within reach, if any. */
export function nearestDot({ monge, wrapped }: Drawing, away: (point: Vec) => number, reach: number): PairId | null {
  const found = PAIR_IDS.flatMap((id) => {
    const point = monge?.wraps[id].point;
    return point && wrapped[id] === 1 ? [{ id, far: away(point) }] : [];
  }).sort((a, b) => a.far - b.far)[0];
  return found && found.far < reach ? found.id : null;
}
