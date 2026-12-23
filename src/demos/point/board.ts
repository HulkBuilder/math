import { Board, type BoardOptions } from '../../base/draw/board';
import { easeOut } from '../../base/draw/tween';
import { type Decimal, moveBy, samePlace } from '../../base/maths/exact';
import type { Vec } from '../../base/maths/plane';
import { bestDot, DEEPEST, dotAt, missed, onTheDot, type Target } from './number';
import { Space3D } from './space';
import { DOT, Flat, type Stage } from './stage';

const START: Decimal = { steps: 30n, digits: 1 };

/** The point, the dot you hold, and how far you have zoomed in. */
export class PointBoard extends Board<Stage> {
  target: Target = 'third';
  dot: Decimal = START;
  depth = 0;
  /** How much of the third sheet has gone in, 0 to 1. */
  cut = 0;

  readonly #grip: HTMLButtonElement;
  /** Where the dot is while it slides by itself. */
  #sliding: number | null = null;

  constructor(host: HTMLElement, options: BoardOptions) {
    super(host, { popup: new Space3D(host), kites: new Flat(host, 'kites'), plain: new Flat(host, 'plain') }, options);
    const grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'grip';
    grip.setAttribute('role', 'slider');
    grip.setAttribute('aria-label', 'Your dot');
    host.append(grip);
    this.#grip = grip;
    this.#listen();
  }

  /** The depth as a whole number of steps, each ten times closer. */
  get level(): number {
    return Math.round(this.depth);
  }

  /** The dot cannot be put any closer at this zoom. */
  get placed(): boolean {
    return samePlace(this.dot, bestDot(this.target, this.level + 1));
  }

  get exact(): boolean {
    return onTheDot(this.target, this.dot);
  }

  /** Where the dot is, in squares right of the point. */
  get miss(): number {
    return missed(this.target, this.dot, this.depth);
  }

  /** Squares from the point to the edge of the stage. */
  get reach(): number {
    return this.size.width / 2 / this.stage.scale;
  }

  // ── Drawing ──────────────────────────────────────────────────────────────

  protected override draw(): void {
    const { target, depth, cut, dot, stage, unit, size } = this;
    const offset = this.#sliding ?? this.miss;
    // A dot is drawn as large as the one you hold. Come closer, and it swells.
    const blot = ((DOT * unit) / stage.scale) * 10 ** Math.min(depth - (dot.digits - 1), 6);
    stage.draw({ target, zoom: depth, cut, dot: offset, blot, exact: cut === 1 && this.#sliding === null && this.exact });

    const at = stage.place(offset);
    const across = (DOT + 7) * 2 * unit;
    const inside = at.x > -across && at.x < size.width + across;
    this.#grip.style.width = this.#grip.style.height = `${across}px`;
    this.#grip.style.transform = `translate(${(inside ? at.x - across / 2 : 0).toFixed(1)}px, ${(at.y - across / 2).toFixed(1)}px)`;
  }

  describe(text: string): void {
    this.#grip.setAttribute('aria-valuenow', String(Number(this.dot.steps) / 10 ** this.dot.digits));
    this.#grip.setAttribute('aria-valuetext', text);
  }

  // ── Moves ────────────────────────────────────────────────────────────────

  override stop(): void {
    super.stop();
    this.#sliding = null;
  }

  cutThrough(): void {
    void this.animate(700, (t) => (this.cut = Math.max(t, 0.001)));
  }

  goTo(depth: number): void {
    this.stop();
    this.depth = Math.min(DEEPEST, Math.max(0, depth));
    this.invalidate();
  }

  override zoom(factor: number): void {
    this.goTo(this.depth + Math.log10(factor));
  }

  /** Ten times closer. Pressing again while it moves goes on from where it is. */
  closer(ms = 900): Promise<boolean> {
    const from = this.depth;
    const to = Math.min(DEEPEST, Math.floor(from + 0.5) + 1);
    return this.animate(ms, (t) => (this.depth = from + (to - from) * t));
  }

  /** Slide the dot to the best place there is at this zoom. */
  slide(ms = 420): Promise<boolean> {
    const to = bestDot(this.target, this.level + 1);
    const end = missed(this.target, to, this.depth);
    // From far away it comes in from the edge of the stage.
    const edge = this.reach + 1;
    const start = Math.min(edge, Math.max(-edge, this.miss));
    return this.animate(
      ms,
      (t) => {
        this.#sliding = t < 1 ? start + (end - start) * t : null;
        if (t === 1) this.dot = to;
      },
      easeOut,
    );
  }

  async goOn(times: number): Promise<void> {
    if (!this.placed && !(await this.slide(260))) return;
    for (let i = 0; i < times && this.depth < DEEPEST; i++) {
      if (!(await this.closer(480))) return;
      if (!this.placed && !(await this.slide(240))) return;
    }
  }

  setTarget(target: Target): void {
    this.stop();
    this.target = target;
    this.depth = 0;
    this.dot = START;
    this.invalidate();
  }

  reset(): void {
    this.stop();
    this.cut = 0;
    this.setTarget(this.target);
  }

  // ── Pointers and keys ────────────────────────────────────────────────────

  /** On the dot, on the line, or on nothing. */
  #under(at: Vec): 'dot' | 'line' | 'empty' {
    const stage = this.stage;
    const reach = 26 * this.unit;
    const dot = stage.place(this.miss);
    if (Math.hypot(at.x - dot.x, at.y - dot.y) < reach) return 'dot';
    const foot = stage.place(stage.along(at));
    return Math.hypot(at.x - foot.x, at.y - foot.y) < reach ? 'line' : 'empty';
  }

  #listen(): void {
    const { host } = this;
    host.style.touchAction = 'none';
    const pointers = new Map<number, Vec>();
    /** How far the finger is from the middle of the dot, or null when turning the view. */
    let slip: number | null = null;

    host.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || (event.target as Element).closest('[data-over-stage]')) return;
      const at = this.position(event);
      this.stop();
      pointers.set(event.pointerId, at);
      host.setPointerCapture(event.pointerId);
      const under = this.#under(at);
      slip = under === 'dot' ? this.miss - this.stage.along(at) : under === 'line' ? 0 : null;
      if (under === 'line' && pointers.size === 1) this.#hold(at, 0);
    });

    host.addEventListener('pointermove', (event) => {
      const at = this.position(event);
      const last = pointers.get(event.pointerId);
      if (!last) {
        if (event.pointerType === 'mouse') host.dataset.over = this.#under(at);
        return;
      }
      if (pointers.size === 2) {
        const apart = () => {
          const [a, b] = [...pointers.values()] as [Vec, Vec];
          return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
        };
        const before = apart();
        pointers.set(event.pointerId, at);
        return this.zoom(apart() / before);
      }
      pointers.set(event.pointerId, at);
      if (slip !== null) return this.#hold(at, slip);
      this.stage.drag({ x: at.x - last.x, y: at.y - last.y });
      this.invalidate();
    });

    const release = (event: PointerEvent) => {
      if (pointers.delete(event.pointerId)) slip = null;
    };
    host.addEventListener('pointerup', release);
    host.addEventListener('pointercancel', release);

    this.#grip.addEventListener('keydown', (event) => {
      const way = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      if (!way) return;
      event.preventDefault();
      this.stop();
      // Far away, a step would not be seen, so start from the edge of the stage.
      const seen = Math.min(this.reach, Math.max(-this.reach, this.miss));
      this.dot = moveBy(dotAt(this.target, seen, this.depth, this.level + 1), way * (event.shiftKey ? 10 : 1));
      this.invalidate();
    });
  }

  #hold(at: Vec, slip: number): void {
    const { target, depth, level } = this;
    const offset = this.stage.along(at) + slip;
    // A finger cannot aim to a few pixels, so close to the point the best place is taken.
    const near = Math.abs(offset) * this.stage.scale < 10 * this.unit;
    this.dot = near ? bestDot(target, level + 1) : dotAt(target, offset, depth, level + 1);
    this.invalidate();
  }
}
