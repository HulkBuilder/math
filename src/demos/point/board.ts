import { currentLook, type Look, setLook } from '../../lib/look';
import { easeOut, tween } from '../../lib/tween';
import type { Point } from '../../lib/view3d';
import { DEEPEST, type Dot, dotAt, missed, moveBy, nearest, onTheDot, samePlace, type Target } from './number';
import { Space3D } from './space';
import { DOT, Flat, type Stage } from './stage';

interface Options {
  onChange: () => void;
  /** No graphics chip: the pop-up sheets cannot be shown here. */
  onNoGpu: () => void;
}

const START: Dot = { steps: 30n, digits: 1 };

/** The point, the dot you hold, and how far you have zoomed in. */
export class PointBoard {
  target: Target = 'third';
  dot: Dot = START;
  zoom = 0;
  /** How much of the third sheet has gone in, 0 to 1. */
  cut = 0;

  readonly #host: HTMLElement;
  readonly #options: Options;
  readonly #stages: Record<Look, Stage>;
  readonly #space: Space3D;
  readonly #grip: HTMLButtonElement;
  #look: Look = currentLook();
  #unit = 1;
  /** Where the dot is while it slides by itself. */
  #sliding: number | null = null;
  #motion: { stop: () => void } | null = null;
  #queued = false;

  constructor(host: HTMLElement, options: Options) {
    this.#host = host;
    this.#options = options;
    this.#space = new Space3D(host);
    this.#stages = { popup: this.#space, kites: new Flat(host, 'kites'), plain: new Flat(host, 'plain') };
    const grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'grip';
    grip.setAttribute('role', 'slider');
    grip.setAttribute('aria-label', 'Your dot');
    host.append(grip);
    this.#grip = grip;
    this.#listen();
    this.#stage.show();
    new ResizeObserver(() => {
      const size = { width: host.clientWidth, height: host.clientHeight };
      this.#unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      for (const stage of Object.values(this.#stages)) stage.resize(size, this.#unit);
      this.#render();
    }).observe(host);
    if (this.#look === 'popup') void this.#open();
  }

  get look(): Look {
    return this.#look;
  }

  get engine(): string {
    return this.#look === 'popup' ? this.#space.engine : '';
  }

  /** The zoom as a whole number of steps, each ten times closer. */
  get level(): number {
    return Math.round(this.zoom);
  }

  /** The dot cannot be put any closer at this zoom. */
  get placed(): boolean {
    return samePlace(this.dot, nearest(this.target, this.level + 1));
  }

  get exact(): boolean {
    return onTheDot(this.target, this.dot);
  }

  /** Where the dot is, in squares right of the point. */
  get miss(): number {
    return missed(this.target, this.dot, this.zoom);
  }

  /** Squares from the point to the edge of the stage. */
  get reach(): number {
    return this.#host.clientWidth / 2 / this.#stage.scale;
  }

  get #stage(): Stage {
    return this.#stages[this.#look];
  }

  setLook(look: Look, remember = true): void {
    if (look === this.#look) return;
    this.#stage.hide();
    this.#look = look;
    setLook(look, remember);
    this.#stage.show();
    if (look === 'popup') void this.#open();
    this.#render();
  }

  async #open(): Promise<void> {
    try {
      await this.#space.load(() => this.#look === 'popup' && this.setLook('plain', false));
    } catch (error) {
      console.error(error);
      if (this.#look === 'popup') this.setLook('plain', false);
      this.#options.onNoGpu();
      return;
    }
    if (this.#look !== 'popup') return this.#space.hide();
    this.invalidate();
  }

  // ── Drawing ──────────────────────────────────────────────────────────────

  invalidate(): void {
    if (this.#queued) return;
    this.#queued = true;
    requestAnimationFrame(() => {
      this.#queued = false;
      this.#render();
    });
  }

  #render(): void {
    if (!this.#host.clientWidth) return;
    const { target, zoom, cut, dot } = this;
    const stage = this.#stage;
    const offset = this.#sliding ?? this.miss;
    // A dot is drawn as large as the one you hold. Come closer, and it swells.
    const blot = ((DOT * this.#unit) / stage.scale) * 10 ** Math.min(zoom - (dot.digits - 1), 6);
    stage.draw({ target, zoom, cut, dot: offset, blot, exact: cut === 1 && this.#sliding === null && this.exact });

    const at = stage.place(offset);
    const size = (DOT + 7) * 2 * this.#unit;
    const inside = at.x > -size && at.x < this.#host.clientWidth + size;
    this.#grip.style.width = this.#grip.style.height = `${size}px`;
    this.#grip.style.transform = `translate(${(inside ? at.x - size / 2 : 0).toFixed(1)}px, ${(at.y - size / 2).toFixed(1)}px)`;
    this.#options.onChange();
  }

  describe(text: string): void {
    this.#grip.setAttribute('aria-valuenow', String(Number(this.dot.steps) / 10 ** this.dot.digits));
    this.#grip.setAttribute('aria-valuetext', text);
  }

  // ── Moves ────────────────────────────────────────────────────────────────

  stop(): void {
    this.#motion?.stop();
    this.#motion = null;
    this.#sliding = null;
  }

  #animate(ms: number, change: (t: number) => void, ease?: (t: number) => number): Promise<boolean> {
    this.stop();
    const running = tween(
      ms,
      (t) => {
        change(t);
        this.invalidate();
      },
      ease,
    );
    this.#motion = running;
    return running.done;
  }

  cutThrough(): void {
    void this.#animate(700, (t) => (this.cut = Math.max(t, 0.001)));
  }

  zoomTo(zoom: number): void {
    this.stop();
    this.zoom = Math.min(DEEPEST, Math.max(0, zoom));
    this.invalidate();
  }

  /** Ten times closer. Pressing again while it moves goes on from where it is. */
  closer(ms = 900): Promise<boolean> {
    const from = this.zoom;
    const to = Math.min(DEEPEST, Math.floor(from + 0.5) + 1);
    return this.#animate(ms, (t) => (this.zoom = from + (to - from) * t));
  }

  /** Slide the dot to the best place there is at this zoom. */
  slide(ms = 420): Promise<boolean> {
    const to = nearest(this.target, this.level + 1);
    const end = missed(this.target, to, this.zoom);
    // From far away it comes in from the edge of the stage.
    const edge = this.reach + 1;
    const start = Math.min(edge, Math.max(-edge, this.miss));
    return this.#animate(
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
    for (let i = 0; i < times && this.zoom < DEEPEST; i++) {
      if (!(await this.closer(480))) return;
      if (!this.placed && !(await this.slide(240))) return;
    }
  }

  setTarget(target: Target): void {
    this.stop();
    this.target = target;
    this.zoom = 0;
    this.dot = START;
    this.invalidate();
  }

  reset(): void {
    this.stop();
    this.cut = 0;
    this.setTarget(this.target);
  }

  // ── Pointers and keys ────────────────────────────────────────────────────

  #position(event: MouseEvent): Point {
    const box = this.#host.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  /** On the dot, on the line, or on nothing. */
  #under(at: Point): 'dot' | 'line' | 'empty' {
    const stage = this.#stage;
    const reach = 26 * this.#unit;
    const dot = stage.place(this.miss);
    if (Math.hypot(at.x - dot.x, at.y - dot.y) < reach) return 'dot';
    const foot = stage.place(stage.along(at));
    return Math.hypot(at.x - foot.x, at.y - foot.y) < reach ? 'line' : 'empty';
  }

  #listen(): void {
    const host = this.#host;
    host.style.touchAction = 'none';
    const pointers = new Map<number, Point>();
    /** How far the finger is from the middle of the dot, or null when turning the view. */
    let slip: number | null = null;

    host.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || (event.target as Element).closest('[data-over-stage]')) return;
      const at = this.#position(event);
      this.stop();
      pointers.set(event.pointerId, at);
      host.setPointerCapture(event.pointerId);
      const under = this.#under(at);
      slip = under === 'dot' ? this.miss - this.#stage.along(at) : under === 'line' ? 0 : null;
      if (under === 'line' && pointers.size === 1) this.#hold(at, 0);
    });

    host.addEventListener('pointermove', (event) => {
      const at = this.#position(event);
      const last = pointers.get(event.pointerId);
      if (!last) {
        if (event.pointerType === 'mouse') host.dataset.over = this.#under(at);
        return;
      }
      if (pointers.size === 2) {
        const apart = () => {
          const [a, b] = [...pointers.values()] as [Point, Point];
          return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
        };
        const before = apart();
        pointers.set(event.pointerId, at);
        return this.zoomTo(this.zoom + Math.log10(apart() / before));
      }
      pointers.set(event.pointerId, at);
      if (slip !== null) return this.#hold(at, slip);
      this.#stage.drag({ x: at.x - last.x, y: at.y - last.y });
      this.invalidate();
    });

    const release = (event: PointerEvent) => {
      if (pointers.delete(event.pointerId)) slip = null;
    };
    host.addEventListener('pointerup', release);
    host.addEventListener('pointercancel', release);

    host.addEventListener(
      'wheel',
      (event) => {
        // Plain scrolling moves the page. Trackpad pinches arrive with ctrlKey set.
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        this.zoomTo(this.zoom - event.deltaY * 0.004);
      },
      { passive: false },
    );

    this.#grip.addEventListener('keydown', (event) => {
      const way = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      if (!way) return;
      event.preventDefault();
      this.stop();
      // Far away, a step would not be seen, so start from the edge of the stage.
      const seen = Math.min(this.reach, Math.max(-this.reach, this.miss));
      this.dot = moveBy(dotAt(this.target, seen, this.zoom, this.level + 1), way * (event.shiftKey ? 10 : 1));
      this.invalidate();
    });
  }

  #hold(at: Point, slip: number): void {
    const { target, zoom, level } = this;
    const offset = this.#stage.along(at) + slip;
    // A finger cannot aim to a few pixels, so close to the point the best place is taken.
    const near = Math.abs(offset) * this.#stage.scale < 10 * this.#unit;
    this.dot = near ? nearest(target, level + 1) : dotAt(target, offset, zoom, level + 1);
    this.invalidate();
  }
}
