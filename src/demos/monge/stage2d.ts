import { type Camera, type Size, toGrid, toScreen } from './camera';
import {
  add,
  type Circle,
  CIRCLE_IDS,
  type CircleId,
  type Circles,
  distance,
  mapOf,
  mix,
  type Monge,
  PAIR_IDS,
  PAIR_MEMBERS,
  type PairId,
  scale,
  sub,
  type Vec,
  type Wrap,
} from './geometry';

export interface Drawing {
  circles: Partial<Circles>;
  monge: Monge | null;
  /** How much of each pair of lines is drawn, 0 to 1. */
  wrapped: Record<PairId, number>;
  /** How much of the gold line is drawn, 0 to 1. */
  line: number;
  selected: CircleId | null;
  pending: CircleId | null;
  /** The dashed outline that shows where the next circle could go. */
  ghost: { id: CircleId; circle: Circle } | null;
  ruler: { from: Vec; to: Vec } | null;
}

export type Hit =
  | { on: 'handle' | 'circle'; id: CircleId }
  | { on: 'dot'; id: PairId }
  | { on: 'line' | 'empty' };

type Attributes = Record<string, string | number>;

interface PairGradient {
  gradient: SVGLinearGradientElement;
  stops: SVGStopElement[];
}

function make<K extends keyof SVGElementTagNameMap>(
  tag: K,
  parent: Element,
  attributes: Attributes = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  set(element, attributes);
  parent.append(element);
  return element;
}

function set(element: Element, attributes: Attributes): void {
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, typeof value === 'number' ? value.toFixed(2) : value);
  }
}

const show = (element: SVGElement, visible: boolean): void => {
  element.style.display = visible ? '' : 'none';
};

const colour = (id: CircleId): string => `var(--circle-${id.toLowerCase()})`;
const HANDLE_ANGLE = Math.PI / 4;

let instances = 0;

/** Draws the flat view. Everything is placed in pixels, so strokes stay crisp at any zoom. */
export class Stage2D {
  size: Size = { width: 1, height: 1 };
  camera: Camera = { x: 0, y: 0, zoom: 40 };
  /** Pixels per rem / 16: makes dots and strokes grow with the text on big screens. */
  unit = 1;

  readonly targets: Record<CircleId, SVGCircleElement>;

  readonly #svg: SVGSVGElement;
  readonly #grid;
  readonly #discLayer;
  readonly #discs;
  readonly #pairs;
  readonly #gold;
  readonly #ruler;
  readonly #handle;
  readonly #ghost;
  #drawing: Drawing | null = null;

  constructor(svg: SVGSVGElement, options: { interactive: boolean }) {
    this.#svg = svg;
    const key = `monge-${instances++}`;
    const defs = make('defs', svg);

    const pattern = make('pattern', defs, { id: `${key}-grid`, patternUnits: 'userSpaceOnUse' });
    this.#grid = { pattern, lines: make('path', pattern, { class: 'grid-line' }) };
    make('rect', svg, { width: '100%', height: '100%', fill: `url(#${key}-grid)` });

    this.#discLayer = make('g', svg);
    this.#discs = mapOf(CIRCLE_IDS, (id) => {
      const group = make('g', this.#discLayer, { class: 'disc', style: `--c: ${colour(id)}` });
      const halo = make('circle', group, { class: 'halo' });
      const face = make('circle', group, { class: 'face' });
      const letter = make('text', group, { class: 'letter' });
      letter.textContent = id;
      return { group, halo, face, letter };
    });

    const lineLayer = make('g', svg);
    const goldLayer = make('g', svg);
    const dotLayer = make('g', svg);
    this.#pairs = mapOf(PAIR_IDS, (id) => {
      const gradient = make('linearGradient', defs, { id: `${key}-${id}`, gradientUnits: 'userSpaceOnUse' });
      const stops = [0, 1, 2].map(() => make('stop', gradient));
      const group = make('g', lineLayer, { class: 'tangents', stroke: `url(#${key}-${id})` });
      const lines = [make('line', group), make('line', group)] as const;
      const axis = make('line', group, { class: 'axis' });
      const dotGroup = make('g', dotLayer, { class: 'dot' });
      const ring = make('circle', dotGroup, { class: 'dot-ring' });
      const core = make('circle', dotGroup, { class: 'dot-core' });
      const label = make('text', dotGroup, { class: 'dot-label' });
      label.textContent = id;
      const arrow = make('g', dotLayer, { class: 'arrow' });
      const arrowHead = make('path', arrow);
      const arrowLabel = make('text', arrow, { class: 'dot-label' });
      arrowLabel.textContent = id;
      return { gradient, stops, group, lines, axis, dotGroup, ring, core, label, arrow, arrowHead, arrowLabel };
    });

    this.#gold = make('line', goldLayer, { class: 'gold' });
    this.#ruler = make('line', goldLayer, { class: 'gold ruler' });
    this.#handle = make('circle', svg, { class: 'handle' });

    const ghost = make('g', svg, { class: 'ghost' });
    this.#ghost = { group: ghost, ring: make('circle', ghost), letter: make('text', ghost, { class: 'letter' }) };

    // Invisible circles that hold keyboard focus, in a fixed A, B, C order.
    this.targets = mapOf(CIRCLE_IDS, (id) => {
      const target = make('circle', svg, { class: 'target' });
      if (options.interactive) set(target, { tabindex: '0', role: 'button', 'data-circle': id });
      return target;
    });
  }

  screen(p: Vec): Vec {
    return toScreen(this.camera, this.size, p);
  }

  grid(p: Vec): Vec {
    return toGrid(this.camera, this.size, p);
  }

  draw(drawing: Drawing): void {
    this.#drawing = drawing;
    set(this.#svg, { viewBox: `0 0 ${this.size.width} ${this.size.height}` });
    this.#drawGrid();
    this.#drawDiscs(drawing);
    for (const id of PAIR_IDS) this.#drawPair(id, drawing);
    this.#drawGold(drawing);

    const handle = this.#handleAt(drawing);
    show(this.#handle, !!handle);
    if (handle) set(this.#handle, { cx: handle.x, cy: handle.y, r: 9 * this.unit });

    const { ghost } = drawing;
    show(this.#ghost.group, !!ghost);
    if (ghost) {
      const at = this.screen(ghost.circle);
      const r = ghost.circle.r * this.camera.zoom;
      set(this.#ghost.group, { style: `--c: ${colour(ghost.id)}` });
      set(this.#ghost.ring, { cx: at.x, cy: at.y, r });
      set(this.#ghost.letter, { x: at.x, y: at.y, 'font-size': this.#letterSize(r) });
      this.#ghost.letter.textContent = ghost.id;
    }
  }

  /** What is under a pointer. Small things win, and every target is finger-sized. */
  hit(p: Vec): Hit {
    const drawing = this.#drawing;
    if (!drawing) return { on: 'empty' };
    const reach = 22 * this.unit;

    const handle = this.#handleAt(drawing);
    if (handle && drawing.selected && distance(p, handle) < reach * 0.8) {
      return { on: 'handle', id: drawing.selected };
    }

    const dots = PAIR_IDS.flatMap((id) => {
      const point = drawing.monge?.wraps[id].point;
      return point && drawing.wrapped[id] === 1 ? [{ id, away: distance(p, this.screen(point)) }] : [];
    }).sort((a, b) => a.away - b.away);
    if (dots[0] && dots[0].away < reach) return { on: 'dot', id: dots[0].id };

    const circles = CIRCLE_IDS.flatMap((id) => {
      const circle = drawing.circles[id];
      if (!circle) return [];
      const r = circle.r * this.camera.zoom;
      return distance(p, this.screen(circle)) < Math.max(r, reach) ? [{ id, r }] : [];
    }).sort((a, b) => a.r - b.r);
    if (circles[0]) return { on: 'circle', id: circles[0].id };

    const line = drawing.monge?.line;
    if (line && drawing.line === 1) {
      const from = this.screen(line.through);
      const off = Math.abs(line.direction.x * (p.y - from.y) - line.direction.y * (p.x - from.x));
      if (off < reach * 0.7) return { on: 'line' };
    }
    return { on: 'empty' };
  }

  #letterSize(r: number): number {
    return Math.min(Math.max(r * 0.95, 13 * this.unit), 64 * this.unit);
  }

  #handleAt({ circles, selected, pending }: Drawing): Vec | null {
    const circle = selected && !pending ? circles[selected] : undefined;
    if (!circle) return null;
    const r = circle.r * this.camera.zoom;
    return add(this.screen(circle), { x: Math.cos(HANDLE_ANGLE) * r, y: Math.sin(HANDLE_ANGLE) * r });
  }

  #drawGrid(): void {
    // Double the spacing when zoomed out, so the grid never turns into a solid block.
    let step = this.camera.zoom;
    while (step < 18 * this.unit) step *= 2;
    const origin = this.screen({ x: 0, y: 0 });
    set(this.#grid.pattern, { x: origin.x % step, y: origin.y % step, width: step, height: step });
    set(this.#grid.lines, { d: `M ${step} 0 H 0 V ${step}` });
  }

  #drawDiscs({ circles, selected, pending }: Drawing): void {
    const present = CIRCLE_IDS.filter((id) => circles[id]).sort((a, b) => circles[b]!.r - circles[a]!.r);
    present.forEach((id, index) => {
      const { group } = this.#discs[id];
      if (this.#discLayer.children[index] !== group) {
        this.#discLayer.insertBefore(group, this.#discLayer.children[index] ?? null);
      }
    });
    for (const id of CIRCLE_IDS) {
      const circle = circles[id];
      const { group, halo, face, letter } = this.#discs[id];
      show(group, !!circle);
      show(this.targets[id], !!circle);
      if (!circle) continue;
      const at = this.screen(circle);
      const r = circle.r * this.camera.zoom;
      const active = pending ? pending === id : selected === id;
      set(face, { cx: at.x, cy: at.y, r });
      show(halo, active);
      set(halo, { cx: at.x, cy: at.y, r: r + 6 * this.unit });
      set(letter, { x: at.x, y: at.y, 'font-size': this.#letterSize(r) });
      set(this.targets[id], { cx: at.x, cy: at.y, r: r + 6 * this.unit });
      set(this.targets[id], {
        'aria-label': `Circle ${id}, radius ${circle.r.toFixed(1)}. Arrow keys move it, plus and minus resize it.`,
        'aria-pressed': String(active),
      });
    }
  }

  #reachAcross(): number {
    return (this.size.width + this.size.height) / this.camera.zoom;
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

    const big = circles[wrap.larger]!;
    const small = circles[wrap.smaller]!;
    this.#paintGradient(parts, wrap, big, small);

    const { tangents, point, direction } = wrap;
    parts.lines.forEach((line, index) => {
      const tangent = tangents?.[index];
      show(line, !!tangent);
      if (!tangent) return;
      const along = tangent.onSmaller;
      const start = tangent.onLarger;
      const overshoot = 0.5;
      if (point) {
        const heading = scale(sub(point, start), 1 / Math.max(distance(point, start), 1e-9));
        this.#place(line, sub(start, scale(heading, overshoot)), mix(start, point, amount));
      } else {
        const reach = this.#reachAcross() * amount;
        this.#place(line, sub(start, scale(direction, reach)), add(along, scale(direction, reach)));
      }
    });
    show(parts.axis, !tangents && !!point);
    if (!tangents && point) this.#place(parts.axis, big, point);

    if (!point || amount <= 0.8) return;
    const at = this.screen(point);
    const pop = Math.min(1, (amount - 0.8) / 0.2);
    set(parts.ring, { cx: at.x, cy: at.y, r: 13 * this.unit * pop });
    set(parts.core, { cx: at.x, cy: at.y, r: 7 * this.unit * pop });
    // Put the label on the far side of the dot, clear of the incoming lines.
    const label = add(at, scale(direction, 33 * this.unit));
    set(parts.label, { x: label.x, y: label.y });

    const margin = 26 * this.unit;
    const { width, height } = this.size;
    const inside = at.x > 0 && at.x < width && at.y > 0 && at.y < height;
    show(parts.arrow, !inside);
    if (inside) return;
    const middle = { x: width / 2, y: height / 2 };
    const out = sub(at, middle);
    const shrink = Math.min((width / 2 - margin) / Math.max(Math.abs(out.x), 1e-9), (height / 2 - margin) / Math.max(Math.abs(out.y), 1e-9));
    const edge = add(middle, scale(out, shrink));
    const u = this.unit;
    set(parts.arrowHead, {
      d: `M ${12 * u} 0 L ${-7 * u} ${-9 * u} V ${9 * u} Z`,
      transform: `translate(${edge.x.toFixed(1)} ${edge.y.toFixed(1)}) rotate(${((Math.atan2(out.y, out.x) * 180) / Math.PI).toFixed(1)})`,
    });
    const text = sub(edge, scale(out, (26 * u) / Math.hypot(out.x, out.y)));
    set(parts.arrowLabel, { x: text.x, y: text.y });
  }

  #paintGradient({ gradient, stops }: PairGradient, wrap: Wrap, big: Circle, small: Circle): void {
    const from = this.screen(big);
    const to = this.screen(wrap.point ?? (distance(big, small) > 1e-9 ? small : add(big, { x: 1, y: 0 })));
    set(gradient, { x1: from.x, y1: from.y, x2: to.x, y2: to.y });
    const middle = wrap.point ? 1 - small.r / big.r : 1;
    const [start, half, end] = stops;
    set(start!, { offset: 0, style: `stop-color: ${colour(wrap.larger)}` });
    set(half!, { offset: middle.toFixed(4), style: `stop-color: ${colour(wrap.smaller)}` });
    set(end!, { offset: 1, style: `stop-color: ${wrap.point ? '#fff' : colour(wrap.smaller)}` });
  }

  #drawGold({ monge, line: amount, ruler }: Drawing): void {
    const line = monge?.line;
    show(this.#gold, !!line && amount > 0);
    if (line && amount > 0) {
      const { through, direction } = line;
      const out = sub(this.camera, through);
      const nearest = add(through, scale(direction, out.x * direction.x + out.y * direction.y));
      const reach = this.#reachAcross() * amount;
      this.#place(this.#gold, sub(nearest, scale(direction, reach)), add(nearest, scale(direction, reach)));
    }
    show(this.#ruler, !!ruler);
    if (ruler) this.#place(this.#ruler, ruler.from, ruler.to);
  }

  #place(line: SVGLineElement, from: Vec, to: Vec): void {
    const a = this.screen(from);
    const b = this.screen(to);
    set(line, { x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  }
}
