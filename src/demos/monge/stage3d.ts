import { prefersReducedMotion } from '../../lib/tween';
import { frame, land, pixelsPerUnit, pose, project, type Screen, sight, type Vec3, type View } from '../../lib/view3d';
import { type Book, bookFor, corners, COVER, extent, hitCone, mixBook } from './book';
import type { Size } from './camera';
import { add, type Circle, CIRCLE_IDS, distance, mapOf, PAIR_IDS, scale, sub, type Vec } from './geometry';
import type { Paper } from './paper';
import { type Drawing, type Hit, letterSize, make, paint, set, show, type Stage, type Subject } from './stage';
import { nearestDot } from './stage2d';

/** Lean further over on a wide stage, where there is less height to fill. */
const leanFor = ({ width, height }: Size): number => Math.min(0.92, Math.max(0.55, 0.4 + (0.25 * width) / height));
const TOP_VIEW = 0.03;

const path = (points: readonly Vec[]): string =>
  `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}Z`;

/**
 * The pop-up book. This part is light: camera, touch, and the letters on top.
 * The paper itself is drawn by paper.ts on the graphics chip. Until that has
 * loaded, an empty open book stands in, drawn from the same numbers.
 */
export class Stage3D implements Stage {
  /** How far the cones have come up out of the page, 0 to 1. */
  rise = 0;
  /** A page being turned, 0 to 1, or null when the book lies still. */
  leaf: number | null = null;
  /** A clear sheet resting on the tips of the cones. */
  sheet = false;

  readonly #host: HTMLElement;
  readonly #svg: SVGSVGElement;
  readonly #blank;
  readonly #letters;
  readonly #labels;
  readonly #ghost;
  readonly #handle;
  #paper: Paper | null = null;
  #loading: Promise<Paper> | null = null;
  #size: Size = { width: 1, height: 1 };
  #unit = 1;
  #view: View = { x: 0, z: 0, distance: 50, turn: 0, lean: 0.9 };
  #screen: Screen = { width: 1, height: 1, middle: { x: 0, y: 0 } };
  #book: Book = bookFor({ circles: {}, dots: [], line: null }, { width: 2, height: 1 });
  #drawing: Drawing | null = null;

  constructor(host: HTMLElement) {
    this.#host = host;
    const svg = make('svg', host, { class: 'monge-stage popup', 'aria-hidden': 'true' });
    this.#svg = svg;
    this.#blank = make('g', svg);
    make('path', this.#blank, { class: 'book-cover' });
    make('path', this.#blank, { class: 'book-page' });
    make('path', this.#blank, { class: 'book-page second' });
    const ghost = make('g', svg, { class: 'ghost' });
    this.#ghost = { group: ghost, ring: make('path', ghost), letter: make('text', ghost, { class: 'letter' }) };
    this.#letters = mapOf(CIRCLE_IDS, (id) => {
      const letter = make('text', svg, { class: 'letter', style: paint(id) });
      letter.textContent = id;
      return letter;
    });
    this.#labels = mapOf(PAIR_IDS, (id) => {
      const label = make('text', svg, { class: 'dot-label' });
      label.textContent = id;
      return label;
    });
    this.#handle = make('circle', svg, { class: 'handle' });
    this.hide();
  }

  /** Fetch Three.js and start the graphics chip. Rejects when there is none to use. */
  async load(onLost: () => void): Promise<void> {
    this.#loading ??= import('./paper').then(({ Paper }) => Paper.create(this.#host));
    try {
      const paper = await this.#loading;
      paper.onLost = () => {
        this.#paper = this.#loading = null;
        onLost();
      };
      paper.resize(this.#size);
      if (!this.#paper) await paper.warmUp(this.#view, this.#screen);
      this.#paper = paper;
    } catch (error) {
      this.#loading = null;
      throw error;
    }
  }

  get loaded(): boolean {
    return !!this.#paper;
  }

  get engine(): string {
    return this.#paper?.engine ?? '';
  }

  get turn(): number {
    return this.#view.turn;
  }

  show(): void {
    this.#svg.style.display = '';
    this.#paper?.show(true);
  }

  hide(): void {
    this.#svg.style.display = 'none';
    this.#paper?.show(false);
  }

  resize(size: Size, unit: number): void {
    this.#size = size;
    this.#unit = unit;
    this.#screen = { ...size, middle: { x: size.width / 2, y: size.height / 2 } };
    this.#view.lean = leanFor(size);
    set(this.#svg, { viewBox: `0 0 ${size.width} ${size.height}` });
    this.#paper?.resize(size);
  }

  /** Start straight above, where it looks like the flat drawing, and lean over as the cones rise. */
  leanIn(t: number): void {
    const full = leanFor(this.#size);
    this.#view = { ...this.#view, turn: 0, lean: TOP_VIEW + (full - TOP_VIEW) * t };
  }

  screen(p: Vec): Vec {
    return this.#at(p);
  }

  grid(at: Vec, height = 0): Vec {
    const { x, z } = land(this.#view, this.#screen, at, height);
    return { x, y: z };
  }

  /** The handle is the tip. Its height is the radius, so find the height nearest the pointer. */
  radiusAt(circle: Circle, at: Vec): number {
    const { eye, toward } = sight(this.#view, this.#screen, at);
    const flat = toward.x ** 2 + toward.z ** 2;
    if (flat < 1e-6) return circle.r;
    const t = ((circle.x - eye.x) * toward.x + (circle.y - eye.z) * toward.z) / flat;
    return eye.y + toward.y * t;
  }

  outline(circle: Circle): Circle {
    return { ...this.#at(circle, circle.r * 0.4), r: circle.r * pixelsPerUnit(this.#view, this.#screen) * 1.05 };
  }

  drag(by: Vec): void {
    const { turn, lean } = this.#view;
    this.#view.turn = turn - by.x * 0.006;
    this.#view.lean = Math.min(1.2, Math.max(0.15, lean - by.y * 0.004));
  }

  zoom(factor: number): void {
    this.#view.distance = Math.min(400, Math.max(6, this.#view.distance / factor));
  }

  follow(subject: Subject, ease: number): boolean {
    const unit = this.#unit;
    const book = bookFor(subject, this.#size);
    const tips = CIRCLE_IDS.flatMap((id) => {
      const circle = subject.circles[id];
      return circle ? [{ x: circle.x, y: circle.r, z: circle.y }] : [];
    });
    const margins = { top: 62 * unit, bottom: 22 * unit, sides: 16 * unit };
    const wanted = frame(this.#view, this.#size, margins, [...corners(book, COVER), ...tips]);
    this.#screen = wanted.screen;
    const { view } = wanted;
    const settled =
      this.#book.wide === book.wide &&
      Math.hypot(view.x - this.#view.x, view.z - this.#view.z, view.distance - this.#view.distance) < view.distance * 0.0004 &&
      Math.abs(book.across - this.#book.across) + distance(book, this.#book) < 0.004;
    if (settled || ease >= 1 || prefersReducedMotion() || this.#book.wide !== book.wide) {
      this.#view = view;
      this.#book = book;
      return true;
    }
    const blend = (a: number, b: number) => a + (b - a) * ease;
    this.#view = {
      ...this.#view,
      x: blend(this.#view.x, view.x),
      z: blend(this.#view.z, view.z),
      distance: blend(this.#view.distance, view.distance),
    };
    this.#book = mixBook(this.#book, book, ease);
    return false;
  }

  hit(p: Vec): Hit {
    const drawing = this.#drawing;
    if (!drawing) return { on: 'empty' };
    const reach = 22 * this.#unit;
    const { selected, pending, circles } = drawing;

    const tipped = selected && !pending ? circles[selected] : undefined;
    if (selected && tipped && distance(p, this.#at(tipped, tipped.r)) < reach * 0.8) return { on: 'handle', id: selected };

    const { eye, toward } = sight(this.#view, this.#screen, p);
    const cones = CIRCLE_IDS.flatMap((id) => {
      const circle = circles[id];
      const hit = circle && hitCone(eye, toward, circle);
      return hit ? [{ id, ...hit }] : [];
    }).sort((a, b) => a.t - b.t);
    if (cones[0]) return { on: 'circle', id: cones[0].id, height: cones[0].height };

    const dot = nearestDot(drawing, (point) => distance(p, this.#at(point)), reach);
    if (dot) return { on: 'dot', id: dot };

    // Small cones still get a finger-sized target.
    const near = CIRCLE_IDS.find((id) => circles[id] && distance(p, this.#at(circles[id], circles[id].r / 2)) < reach);
    if (near) return { on: 'circle', id: near, height: 0 };

    const line = drawing.monge?.line;
    if (line && drawing.line === 1) {
      const from = sub(this.grid(p), line.through);
      const along = from.x * line.direction.x + from.y * line.direction.y;
      if (distance(p, this.#at(add(line.through, scale(line.direction, along)))) < reach * 0.7) return { on: 'line' };
    }
    return { on: 'empty' };
  }

  draw(drawing: Drawing): void {
    this.#drawing = drawing;
    const { circles, monge, wrapped, selected, pending, ghost } = drawing;
    const unit = this.#unit;
    show(this.#blank, !this.#paper);
    if (!this.#paper) this.#drawBlank();

    const still = this.leaf === null;
    const { back } = pose(this.#view);
    const level = Math.hypot(back.x, back.z) || 1;
    for (const id of CIRCLE_IDS) {
      const circle = circles[id];
      const letter = this.#letters[id];
      show(letter, !!circle && still && this.rise > 0.5 && !!this.#paper);
      if (!circle) continue;
      // On the side of the cone that faces you.
      const { r } = circle;
      const lift = 0.36 * r;
      const out = (r - lift) * 0.8;
      const at = this.#at({ x: circle.x + (back.x / level) * out, y: circle.y + (back.z / level) * out }, lift);
      set(letter, { x: at.x, y: at.y, 'font-size': letterSize(r * pixelsPerUnit(this.#view, this.#screen) * 0.8, unit) });
    }

    for (const id of PAIR_IDS) {
      const wrap = monge?.wraps[id];
      const visible = !!wrap?.point && wrapped[id] > 0.8 && still && this.rise > 0.9;
      show(this.#labels[id], visible);
      if (!visible) continue;
      const at = this.#at(wrap.point!);
      const ahead = sub(this.#at(add(wrap.point!, wrap.direction)), at);
      const label = add(at, scale(ahead, (30 * unit) / Math.max(Math.hypot(ahead.x, ahead.y), 1e-6)));
      set(this.#labels[id], { x: label.x, y: label.y });
    }

    const chosen = selected && !pending && this.rise === 1 && still ? circles[selected] : undefined;
    show(this.#handle, !!chosen);
    if (chosen) {
      const tip = this.#at(chosen, chosen.r);
      set(this.#handle, { cx: tip.x, cy: tip.y, r: 9 * unit });
    }

    show(this.#ghost.group, !!ghost);
    if (ghost) {
      const { circle, id } = ghost;
      const ring = Array.from({ length: 72 }, (_, i) =>
        this.#at({ x: circle.x + Math.cos((i / 36) * Math.PI) * circle.r, y: circle.y + Math.sin((i / 36) * Math.PI) * circle.r }),
      );
      set(this.#ghost.ring, { d: path(ring) });
      const at = this.#at(circle);
      set(this.#ghost.letter, { x: at.x, y: at.y, 'font-size': letterSize(circle.r * pixelsPerUnit(this.#view, this.#screen) * 0.8, unit) });
      this.#ghost.letter.textContent = id;
    }

    this.#paper?.draw({
      drawing,
      book: this.#book,
      view: this.#view,
      screen: this.#screen,
      pixel: unit / pixelsPerUnit(this.#view, this.#screen),
      rise: this.rise,
      leaf: this.leaf,
      sheet: this.sheet,
    });
  }

  #at(p: Vec, height = 0): Vec {
    return project(this.#view, this.#screen, { x: p.x, y: height, z: p.y });
  }

  #drawBlank(): void {
    const flat = (points: Vec3[], drop = 0) => path(points.map((p) => this.#at({ x: p.x, y: p.z }, -drop)));
    const { x, y } = extent(this.#book);
    const half = this.#book.wide ? { x: x / 4, y: 0 } : { x: 0, y: y / 4 };
    const page = { ...this.#book, across: this.#book.across / 2, along: this.#book.along };
    const [cover, first, second] = [...this.#blank.children] as SVGPathElement[];
    set(cover!, { d: flat(corners(this.#book, COVER), 0.4) });
    set(first!, { d: flat(corners({ ...page, ...sub(this.#book, half) })) });
    set(second!, { d: flat(corners({ ...page, ...add(this.#book, half) })) });
  }
}
