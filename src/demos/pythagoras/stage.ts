import type { LookStage, Size } from '../../base/draw/board';
import { make, set, show } from '../../base/draw/svg';
import { add, mix, scale, sub, unit, type Vec } from '../../base/maths/plane';
import {
  contents,
  type Corner,
  CORNERS,
  emptied,
  isRight,
  middle,
  outline,
  patches,
  type Piece,
  pieces,
  printed,
  type Shape,
  type Side,
  type Tile,
  tiles,
  type Triangle,
  triangle,
  written,
} from './geometry';

/** Everything the visitor can change. */
export interface State {
  shape: Shape;
  /** What the big square holds, in little squares. */
  big: number;
  /** How far the squares have come out of the triangle, 0 to 1. */
  built: number;
  /** How far the pieces have moved into the big square, 0 to 1. */
  fit: number;
  /** P is off the circle, or could be. */
  loose: boolean;
  /** The answer has been seen, so the big square may show its number. */
  seen: boolean;
}

/** Everything there is to see. The long side has length 1. */
export interface Picture {
  corners: Triangle;
  squares: Record<Side, Tile>;
  /** The two small squares, whole or in five pieces. */
  parts: Piece[];
  /** How far each part has moved, 0 to 1. */
  moved: number[];
  built: number;
  right: boolean;
  /** One little square. */
  gap: number;
  numbers: Record<Side, string>;
  /** The yellow square: it holds what the two small ones hold together. */
  answer: { size: number; onTop: boolean } | null;
}

export const SIDES = ['PQ', 'PR', 'QR'] as const;
/** How far anything can reach from the middle: P on the circle, and P pulled as far out as it goes. */
export const ROOM = { circle: 1.21, loose: 1.42 };
const GAP_BETWEEN = 0.13;
const TRAVEL = 1 - 4 * GAP_BETWEEN;

const clamp = (t: number): number => Math.min(1, Math.max(0, t));
const smooth = (t: number): number => t * t * (3 - 2 * t);

export function compose({ shape, big, built, fit, loose, seen }: State): Picture {
  const corners = triangle(shape);
  const squares = tiles(corners);
  const right = isRight(shape.apex);
  const cut = right && built === 1 && fit > 0;
  const held = contents(corners, big, right);
  const whole = (side: 'PQ' | 'PR'): Piece => ({ side, corners: outline(squares[side], built), by: { x: 0, y: 0 } });
  const parts = cut ? pieces(corners) : [whole('PQ'), whole('PR')];
  return {
    corners,
    squares,
    parts,
    // One after another, but each sets off before the last has arrived.
    moved: parts.map((_, i) => (cut ? smooth(clamp((fit - i * GAP_BETWEEN) / TRAVEL)) : 0)),
    built,
    right,
    gap: 1 / Math.sqrt(big),
    numbers: { PQ: written(held.PQ), PR: written(held.PR), QR: seen ? written(held.QR) : '?' },
    answer:
      cut && fit === 1
        ? { size: 1, onTop: true }
        : loose
          ? { size: right ? 1 : Math.hypot(squares.PQ.size, squares.PR.size), onTop: false }
          : null,
  };
}

/** One way of showing it. */
export interface Stage extends LookStage {
  /** `room` goes from 0, for P on the circle, to 1, for a loose P. `zoom` is 1 or more. */
  frame(room: number, zoom: number): void;
  draw(picture: Picture): void;
  /** The pixel where a corner is held. */
  place(p: Vec): Vec;
  /** The place under a pixel. */
  under(at: Vec): Vec;
  /** Drag on an empty spot turns the view. False when there is only one view. */
  drag(by: Vec): boolean;
}

export const path = (points: readonly Vec[]): string => `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`;

const RING = Array.from({ length: 96 }, (_, i) => ({ x: Math.cos((i / 48) * Math.PI) / 2, y: Math.sin((i / 48) * Math.PI) / 2 }));

/** How the shared drawing finds its pixels. */
export interface Space {
  unit: number;
  /** Pixels for the length of the long side. */
  scale: number;
  /** The pixel for a place on the page, or on top of the pieces. */
  at(p: Vec, onTop: boolean): Vec;
}

/** The circle, the numbers, the yellow square and the three corners. Every look shares them. */
export class Marks {
  readonly #ring;
  readonly #edge;
  readonly #answer;
  readonly #angle;
  readonly #numbers;
  readonly #handles;

  constructor(svg: SVGSVGElement) {
    this.#ring = make('path', svg, { class: 'ring' });
    this.#angle = make('path', svg, { class: 'angle' });
    this.#numbers = SIDES.map((side) => ({ side, text: make('text', svg, { class: 'letter' }) }));
    this.#edge = make('path', svg, { class: 'answer-edge' });
    this.#answer = make('path', svg, { class: 'answer' });
    this.#handles = CORNERS.map((corner) => ({ corner, circle: make('circle', svg, { class: 'handle' }) }));
  }

  draw({ corners, squares, moved, built, right, numbers, answer }: Picture, { unit: u, scale: size, at }: Space): void {
    const { P, Q, R } = corners;
    set(this.#ring, { d: path(RING.map((p) => at(p, true))), opacity: Math.max(1 - 2 * built, 0.9 * built - 0.45) });

    // A square mark for a right angle, a round one for any other.
    const [toQ, toR] = [sub(Q, P), sub(R, P)];
    // Large enough to show from under the dot.
    const long = Math.min(Math.max(0.09, (19 * u) / size), 0.4 * Math.min(Math.hypot(toQ.x, toQ.y), Math.hypot(toR.x, toR.y)));
    const [q, r] = [scale(unit(toQ)!, long), scale(unit(toR)!, long)];
    const bend = right
      ? [q, add(q, r), r]
      : Array.from({ length: 9 }, (_, i) => scale(unit(mix(q, r, i / 8)) ?? { x: 0, y: 0 }, long));
    set(this.#angle, { d: path(bend.map((p) => at(add(P, p), true))).slice(0, -1) });
    this.#angle.classList.toggle('exact', right);
    show(this.#angle, built === 0 || built === 1);

    const away = Math.max(...moved);
    for (const { side, text } of this.#numbers) {
      const square = squares[side];
      const label = numbers[side];
      const room = square.size * size;
      const font = Math.min(room * 0.36, room / (label.length * 0.8), 64 * u);
      // The numbers of the small squares leave with them, and the big one waits until it is full.
      const alpha = side === 'QR' && away === 1 && Math.min(...moved) === 1 ? 1 : 1 - Math.min(1, away * 5);
      show(text, built === 1 && room > 52 * u && alpha > 0);
      const spot = at(middle(square), side !== 'QR' || !!answer?.onTop);
      set(text, { x: spot.x, y: spot.y, 'font-size': font, opacity: alpha });
      if (text.textContent !== label) text.textContent = label;
    }

    for (const line of [this.#edge, this.#answer]) show(line, !!answer);
    if (answer) {
      const { along, out } = squares.QR;
      const centre = middle(squares.QR);
      const half = answer.size / 2;
      const corner = (a: number, b: number) => at(add(centre, add(scale(along, a * half), scale(out, b * half))), answer.onTop);
      const d = path([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]);
      for (const line of [this.#edge, this.#answer]) set(line, { d });
    }
    for (const { corner, circle } of this.#handles) {
      const spot = at(corners[corner], true);
      set(circle, { cx: spot.x, cy: spot.y, r: 9 * u });
    }
  }
}

interface Patch {
  group: SVGGElement;
  face: SVGPathElement;
  print: SVGPathElement;
  rim: SVGPathElement;
}

/** Seen from straight above: patchwork kites, or squares on graph paper. */
export class Flat implements Stage {
  readonly #svg: SVGSVGElement;
  readonly #kites: boolean;
  readonly #hill;
  readonly #grid;
  readonly #strings;
  readonly #homes;
  readonly #big;
  readonly #triangle;
  readonly #parts;
  readonly #marks: Marks;
  #size: Size = { width: 1, height: 1 };
  #unit = 1;
  #scale = 100;
  #middle: Vec = { x: 0, y: 0 };

  constructor(host: HTMLElement, look: 'kites' | 'plain') {
    this.#kites = look === 'kites';
    const svg = make('svg', host, { class: `drawing pythagoras ${look}`, 'aria-hidden': 'true' });
    this.#svg = svg;
    this.#grid = make('path', svg, { class: 'grid-line' });
    this.#strings = make('path', svg, { class: 'strings' });
    this.#hill = make('path', svg, { class: 'hill' });
    const patch = (side: string): Patch => {
      const group = make('g', svg, { class: `patch ${side}` });
      return {
        group,
        face: make('path', group, { class: 'face' }),
        print: make('path', group, { class: 'print' }),
        rim: make('path', group, { class: 'rim' }),
      };
    };
    this.#big = patch('QR');
    this.#homes = make('path', svg, { class: 'home' });
    this.#triangle = make('path', svg, { class: 'triangle' });
    this.#parts = Array.from({ length: 5 }, () => patch('PQ'));
    this.#marks = new Marks(svg);
    this.hide();
  }

  resize(size: Size, unit: number): void {
    this.#size = size;
    this.#unit = unit;
    set(this.#svg, { viewBox: `0 0 ${size.width} ${size.height}` });
  }

  frame(room: number, zoom: number): void {
    const { width, height } = this.#size;
    const u = this.#unit;
    const reach = ROOM.circle + (ROOM.loose - ROOM.circle) * room;
    const bottom = (this.#kites ? 40 : 12) * u;
    const fit = (top: number) => {
      const radius = Math.min(width / 2 - 10 * u, (height - top - bottom) / 2);
      return { radius, y: top + (height - top - bottom) / 2 };
    };
    // Use the full height if the switch in the corner is out of the way.
    let { radius, y } = fit(12 * u);
    if (width / 2 - radius < 250 * u) ({ radius, y } = fit(58 * u));
    this.#scale = (radius / reach) * zoom;
    this.#middle = { x: width / 2, y };
  }

  place(p: Vec): Vec {
    return add(this.#middle, scale(p, this.#scale));
  }

  under(at: Vec): Vec {
    return scale(sub(at, this.#middle), 1 / this.#scale);
  }

  drag(): boolean {
    return false;
  }

  draw(picture: Picture): void {
    const { squares, corners, parts, moved, built, gap } = picture;
    const { width, height } = this.#size;
    const u = this.#unit;
    const at = (p: Vec) => this.place(p);
    const step = gap * this.#scale;
    if (this.#kites) this.#drawHill(picture);
    else {
      const lines: string[] = [];
      for (let x = this.#middle.x % step; x < width; x += step) lines.push(`M${x.toFixed(1)} 0V${height}`);
      for (let y = this.#middle.y % step; y < height; y += step) lines.push(`M0 ${y.toFixed(1)}H${width}`);
      set(this.#grid, { d: lines.join('') });
    }

    const paint = ({ face, print, rim, group }: Patch, square: Tile, shape: Vec[], by: Vec) => {
      show(group, built > 0);
      if (built === 0) return;
      const move = (p: Vec) => at(add(p, by));
      const d = path(shape.map(move));
      set(face, { d });
      set(rim, { d });
      const marks = this.#kites
        ? patches(square, shape, gap).map((cell) => path(cell.map(move)))
        : printed(square, shape, gap).map((line) => path(line.map(move)));
      set(print, { d: marks.join('') || 'M0 0' });
    };
    paint(this.#big, squares.QR, outline(squares.QR, built), { x: 0, y: 0 });
    show(this.#homes, built === 1);
    set(this.#homes, { d: [squares.PQ, squares.PR].map((square) => path(emptied(square).map(at)).slice(0, -1)).join('') });
    set(this.#triangle, { d: path(CORNERS.map((corner: Corner) => at(corners[corner]))) });
    this.#parts.forEach((patch, i) => {
      const part = parts[i];
      if (!part) return show(patch.group, false);
      patch.group.setAttribute('class', `patch ${part.side}`);
      paint(patch, squares[part.side], part.corners, scale(part.by, moved[i]!));
    });
    this.#marks.draw(picture, { unit: u, scale: this.#scale, at });
  }

  /** Every kite is tied to the same peg. */
  #drawHill({ squares, built, parts }: Picture): void {
    const { width, height } = this.#size;
    const u = this.#unit;
    const top = height - 46 * u;
    set(this.#hill, { d: `M0 ${height}V${top + 22 * u}Q${width / 2} ${top - 22 * u} ${width} ${top + 22 * u}V${height}Z` });
    const peg = { x: width / 2 + Math.min(width * 0.36, 420 * u), y: top + 16 * u };
    show(this.#strings, built === 1);
    // A square in pieces has let go of its string.
    const lines = SIDES.slice(parts.length > 2 ? 2 : 0).map((side) => {
      const from = this.place(middle(squares[side]));
      const sag = add(mix(from, peg, 0.5), { x: 0, y: 26 * u });
      return `M${from.x.toFixed(1)} ${from.y.toFixed(1)}Q${sag.x.toFixed(1)} ${sag.y.toFixed(1)} ${peg.x.toFixed(1)} ${peg.y.toFixed(1)}`;
    });
    set(this.#strings, { d: lines.join('') });
  }

  show(): void {
    show(this.#svg, true);
  }

  hide(): void {
    show(this.#svg, false);
  }
}
