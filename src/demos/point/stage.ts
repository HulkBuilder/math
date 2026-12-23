import type { LookStage, Size } from '../../base/draw/board';
import { make, set, show } from '../../base/draw/svg';
import { rules, strength, ticks } from '../../base/maths/exact';
import type { Vec } from '../../base/maths/plane';
import { TARGETS, type Target } from './number';

/** Everything there is to see. Distances are in squares on screen, measured from the point. */
export interface Picture {
  target: Target;
  zoom: number;
  /** How much of the third sheet has gone in, 0 to 1. */
  cut: number;
  dot: number;
  /** How far the dot that was drawn earlier has swollen. */
  blot: number;
  exact: boolean;
}

/** One way of showing it. The point is always in the middle: only the scale changes. */
export interface Stage extends LookStage {
  draw(picture: Picture): void;
  /** Pixels per square, near the point. */
  readonly scale: number;
  /** Squares right of the point, for the spot on the line nearest to a pixel. */
  along(at: Vec): number;
  place(x: number): Vec;
  /** Drag on an empty spot, in pixels since the last call. */
  drag(by: Vec): void;
}

/** About ten squares across, but never so small that a finger cannot aim. */
export const scaleFor = ({ width, height }: Size, unit: number): number => Math.max(Math.min(width / 10, height / 6), 46 * unit);

/** Radius of the dot you hold, in pixels at normal text size. It is the same at every zoom. */
export const DOT = 9;

/** Where the shared drawing goes: a pixel for each place on, above and in front of the line. */
export interface Space {
  unit: number;
  /** Squares you can see on each side of the point. */
  reach: number;
  place(x: number): Vec;
  /** A spot this many pixels below the line. */
  below(x: number, pixels: number): Vec;
  /** Where the third sheet cuts the other two, as lines that meet at the point. */
  cuts(amount: number): (readonly [Vec, Vec])[];
}

/** The lines, the ruler, the dot and the arrow. Every look shares them. */
export class Marks {
  readonly #line;
  readonly #cuts;
  readonly #ticks: SVGPathElement;
  readonly #labels: SVGGElement;
  readonly #dot;
  readonly #arrow;

  constructor(svg: SVGSVGElement) {
    this.#ticks = make('path', svg, { class: 'tick' });
    this.#cuts = [make('line', svg, { class: 'crease' }), make('line', svg, { class: 'crease' })];
    this.#line = make('line', svg, { class: 'crease' });
    this.#labels = make('g', svg);
    const dot = make('g', svg, { class: 'held' });
    make('circle', dot, { class: 'held-face', r: DOT });
    make('path', dot, { class: 'held-shade', d: `M2 ${-DOT}A${DOT} ${DOT} 0 0 1 2 ${DOT}Z` });
    make('circle', dot, { class: 'held-rim', r: DOT });
    this.#dot = dot;
    const arrow = make('g', svg);
    make('path', arrow, { class: 'needle', d: 'M0 0 32 -45 41 -36Z' });
    const label = make('text', arrow, { class: 'dot-label', x: 42, y: -56 });
    label.textContent = 'the point';
    this.#arrow = arrow;
  }

  draw({ target, zoom, cut, dot, exact }: Picture, space: Space): void {
    const { unit, reach } = space;
    const ends = (line: SVGLineElement, from: Vec, to: Vec) => set(line, { x1: from.x, y1: from.y, x2: to.x, y2: to.y });
    ends(this.#line, space.place(-reach), space.place(reach));
    const cuts = space.cuts(cut);
    this.#cuts.forEach((line, index) => {
      const ending = cut > 0 ? cuts[index] : undefined;
      show(line, !!ending);
      if (ending) ends(line, ...ending);
    });

    const marks = ticks(TARGETS[target], zoom, reach);
    const steps: string[] = [];
    while (this.#labels.childElementCount < marks.length) make('text', this.#labels, { class: 'digit' });
    [...this.#labels.children].forEach((label, index) => {
      const mark = marks[index];
      show(label as SVGElement, !!mark);
      if (!mark) return;
      // Marks grow as you come closer, until they are the big ones and new small ones appear.
      const size = Math.min(1, Math.max(0, Math.log10(mark.gap / 0.4) / 1.4));
      const [from, to] = [space.place(mark.x), space.below(mark.x, (4 + 8 * size) * unit)];
      steps.push(`M${from.x.toFixed(1)} ${from.y.toFixed(1)}L${to.x.toFixed(1)} ${to.y.toFixed(1)}`);
      const at = space.below(mark.x, (18 + 12 * size) * unit);
      set(label, { x: at.x, y: at.y, 'font-size': (11 + 12 * size) * unit, opacity: Math.min(1, size * 5) });
      if (label.textContent !== mark.label) label.textContent = mark.label;
    });
    set(this.#ticks, { d: steps.join('') || 'M0 0' });

    const held = space.place(dot);
    show(this.#dot, Math.abs(dot) < reach * 2);
    set(this.#dot, { transform: `translate(${held.x.toFixed(2)} ${held.y.toFixed(2)}) scale(${unit})` });
    this.#dot.classList.toggle('exact', exact);
    const point = space.place(0);
    show(this.#arrow, cut === 1);
    set(this.#arrow, { transform: `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)}) scale(${unit})` });
  }
}

/** The flat looks: the sheets seen edge-on, so each one is a line. */
export class Flat implements Stage {
  readonly #svg: SVGSVGElement;
  readonly #kites: boolean;
  readonly #hill;
  readonly #grid: SVGPathElement[];
  readonly #blot;
  readonly #marks: Marks;
  #size: Size = { width: 1, height: 1 };
  #unit = 1;
  scale = 100;

  constructor(host: HTMLElement, look: 'kites' | 'plain') {
    this.#kites = look === 'kites';
    const svg = make('svg', host, { class: `drawing point ${look}`, 'aria-hidden': 'true' });
    this.#svg = svg;
    this.#hill = make('rect', svg, { class: 'hill' });
    this.#grid = [0, 1, 2].map(() => make('path', svg, { class: 'grid-line' }));
    this.#blot = make('circle', svg, { class: 'blot' });
    this.#marks = new Marks(svg);
    this.hide();
  }

  get #middle(): Vec {
    return { x: this.#size.width / 2, y: this.#size.height * 0.56 };
  }

  resize(size: Size, unit: number): void {
    this.#size = size;
    this.#unit = unit;
    this.scale = scaleFor(size, unit);
    set(this.#svg, { viewBox: `0 0 ${size.width} ${size.height}` });
  }

  place(x: number): Vec {
    const { x: middle, y } = this.#middle;
    return { x: middle + Math.min(1e4, Math.max(-1e4, x)) * this.scale, y };
  }

  along(at: Vec): number {
    return (at.x - this.#middle.x) / this.scale;
  }

  draw(picture: Picture): void {
    const { width, height } = this.#size;
    const { x, y } = this.#middle;
    const { scale } = this;
    show(this.#hill, this.#kites);
    if (this.#kites) set(this.#hill, { x: 0, y, width, height: height - y });
    rules(TARGETS[picture.target], picture.zoom).forEach(({ gap, phase }, index) => {
      const lines: string[] = [];
      const alpha = this.#kites ? 0 : strength(gap);
      if (alpha > 0) {
        const step = gap * scale;
        for (let at = (x - phase * step) % step; at < width; at += step) lines.push(`M${at.toFixed(1)} 0V${height}`);
        for (let at = y % step; at < height; at += step) lines.push(`M0 ${at.toFixed(1)}H${width}`);
      }
      set(this.#grid[index]!, { d: lines.join('') || 'M0 0', opacity: alpha });
    });
    const held = this.place(picture.dot);
    const r = picture.blot * scale;
    show(this.#blot, r > DOT * this.#unit && r < 1e5);
    if (r < 1e5) set(this.#blot, { cx: held.x, cy: held.y, r });
    this.#marks.draw(picture, {
      unit: this.#unit,
      reach: width / 2 / scale + 0.5,
      place: (at) => this.place(at),
      below: (at, pixels) => ({ x: this.place(at).x, y: y + pixels }),
      cuts: (amount) => [
        [
          { x, y: -2 },
          { x, y: -2 + (height + 4) * amount },
        ],
      ],
    });
  }

  drag(): void {}

  show(): void {
    show(this.#svg, true);
  }

  hide(): void {
    show(this.#svg, false);
  }
}
