import { currentLook, type Look, setLook } from '../../lib/look';
import { easeOut, prefersReducedMotion, steady, tween } from '../../lib/tween';
import { rotate, type Size } from './camera';
import {
  add,
  type Circle,
  CIRCLE_IDS,
  type CircleId,
  type Circles,
  distance,
  mapOf,
  mix,
  moveDot,
  moveLine,
  type Monge,
  PAIR_IDS,
  PAIR_MEMBERS,
  type PairId,
  scale,
  solveMonge,
  sub,
  type Vec,
} from './geometry';
import { exampleFor, MIN_RADIUS, scene, type SceneName, snapRadius } from './scenes';
import type { Drawing, Stage } from './stage';
import { Stage2D } from './stage2d';
import { Stage3D } from './stage3d';

export type Step = 'draw' | 'wrap' | 'line' | 'play';

/** One finger or the mouse, from press to release. Positions are in pixels. */
interface Gesture {
  move(at: Vec): void;
  end(at: Vec, moved: boolean): void;
  cancel(): void;
  /** The camera may keep following, because nothing in the drawing is held. */
  free?: boolean;
}

interface Options {
  /** Start with the finished example, or with an empty page. */
  start: 'finished' | 'empty';
  /** Let a finger on an empty spot scroll the page. */
  scrolls: boolean;
  onChange?: () => void;
  /** No graphics chip: the pop-up book cannot be shown here. */
  onNoGpu?: () => void;
}

const TAP_SLOP = 6;

/**
 * The construction itself: three circles, their lines and dots, and every way
 * to touch them. It draws through whichever look is chosen.
 */
export class Board {
  circles: Partial<Circles> = {};
  wrapped = mapOf(PAIR_IDS, () => 0);
  line = 0;
  selected: CircleId | null = null;
  pending: CircleId | null = null;
  monge: Monge | null = null;

  readonly #host: HTMLElement;
  readonly #options: Options;
  readonly #stages: Record<Look, Stage>;
  readonly #popup: Stage3D;
  readonly #grips: Record<CircleId, HTMLButtonElement>;
  #look: Look = currentLook();
  #size: Size = { width: 1, height: 1 };
  #unit = 1;
  #ruler: Drawing['ruler'] = null;
  /** The example as it was set out, to tell whether anyone has touched it. */
  #example: Partial<Circles> | null = null;
  /** While true the camera keeps everything in frame by itself. */
  #follow = true;
  #gesture: Gesture | null = null;
  #motion: { stop: () => void } | null = null;
  /** The cones coming up. It runs beside everything else, so it never blocks a touch. */
  #opening: { stop: () => void } | null = null;
  #queued = false;
  #lastFrame = 0;

  constructor(host: HTMLElement, options: Options) {
    this.#host = host;
    this.#options = options;
    this.#popup = new Stage3D(host);
    this.#stages = { popup: this.#popup, kites: new Stage2D(host, 'kites'), plain: new Stage2D(host, 'plain') };
    // Round, see-through buttons that carry keyboard focus, one over each circle.
    this.#grips = mapOf(CIRCLE_IDS, (id) => {
      const grip = document.createElement('button');
      grip.type = 'button';
      grip.className = 'grip';
      grip.hidden = true;
      host.append(grip);
      grip.addEventListener('keydown', (event) => this.#key(event, id));
      return grip;
    });
    this.#listen();

    new ResizeObserver(() => {
      const first = this.#size.width <= 1;
      this.#size = { width: host.clientWidth, height: host.clientHeight };
      this.#unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      for (const stage of Object.values(this.#stages)) stage.resize(this.#size, this.#unit);
      if (first) this.#begin();
      // Draw now rather than next frame, so the picture never stretches mid-resize.
      this.#render(performance.now(), true);
    }).observe(host);
  }

  get step(): Step {
    if (!isComplete(this.circles)) return 'draw';
    if (PAIR_IDS.some((id) => this.wrapped[id] === 0)) return 'wrap';
    return this.line === 0 ? 'line' : 'play';
  }

  get look(): Look {
    return this.#look;
  }

  get isWide(): boolean {
    return this.#size.width > this.#size.height;
  }

  get engine(): string {
    return this.#look === 'popup' ? this.#popup.engine : '';
  }

  get sheet(): boolean {
    return this.#popup.sheet;
  }

  set sheet(on: boolean) {
    this.#popup.sheet = on;
    this.invalidate();
  }

  nextId(): CircleId | undefined {
    return CIRCLE_IDS.find((id) => !this.circles[id]);
  }

  get #stage(): Stage {
    return this.#stages[this.#look];
  }

  // ── Looks ────────────────────────────────────────────────────────────────

  #begin(): void {
    if (this.#options.start === 'finished') {
      this.circles = this.#example = exampleFor(this.#look, this.isWide);
      this.wrapped = mapOf(PAIR_IDS, () => 1);
      this.line = 1;
    }
    this.#stage.show();
    if (this.#look === 'popup') void this.#openBook(false);
  }

  /** Change the material. Circles that someone has moved stay exactly where they are. */
  setLook(look: Look, remember = true): void {
    if (look === this.#look) return;
    const untouched = this.circles === this.#example;
    this.stop();
    this.#stage.hide();
    this.#look = look;
    // An example nobody has touched is laid out again to suit the new material.
    if (untouched) this.circles = this.#example = exampleFor(look, this.isWide);
    setLook(look, remember);
    this.#follow = true;
    this.#stage.show();
    if (look === 'popup') void this.#openBook(true);
    this.#render(performance.now(), true);
  }

  async #openBook(fromAbove: boolean): Promise<void> {
    const popup = this.#popup;
    this.#opening?.stop();
    popup.rise = 0;
    if (fromAbove) popup.leanIn(0);
    try {
      await popup.load(() => this.#look === 'popup' && this.setLook('plain', false));
    } catch (error) {
      console.error(error);
      if (this.#look === 'popup') this.setLook('plain', false);
      this.#options.onNoGpu?.();
      return;
    }
    if (this.#look !== 'popup') return popup.hide();
    this.#opening = tween(
      1100,
      (t) => {
        popup.rise = easeOut(t);
        // Once someone takes hold, the angle is theirs.
        if (fromAbove && !this.#gesture) popup.leanIn(easeOut(t));
        else fromAbove = false;
        this.invalidate();
      },
      steady,
    );
  }

  // ── Drawing loop ─────────────────────────────────────────────────────────

  invalidate(): void {
    if (this.#queued) return;
    this.#queued = true;
    requestAnimationFrame((now) => {
      this.#queued = false;
      this.#render(now, false);
    });
  }

  #render(now: number, jump: boolean): void {
    const { circles, wrapped, line } = this;
    this.monge = isComplete(circles) ? solveMonge(circles, this.monge?.line?.direction) : null;
    const { monge } = this;
    const stage = this.#stage;

    if (this.#follow && (!this.#gesture || this.#gesture.free)) {
      const dots = PAIR_IDS.flatMap((id) => (wrapped[id] > 0 && monge?.wraps[id].point) || []);
      const ease = jump ? 1 : 1 - Math.exp(-Math.min(now - this.#lastFrame, 50) / 130);
      if (!stage.follow({ circles, dots, line: line > 0 ? (monge?.line ?? null) : null }, ease)) this.invalidate();
    }
    this.#lastFrame = now;

    const id = this.nextId();
    const ghost = id && !this.#gesture ? { id, circle: scene('example', this.isWide)[id] } : null;
    stage.draw({ circles, monge, wrapped, line, selected: this.selected, pending: this.pending, ghost, ruler: this.#ruler });
    this.#placeGrips();
    this.#options.onChange?.();
  }

  #placeGrips(): void {
    for (const id of CIRCLE_IDS) {
      const grip = this.#grips[id];
      const circle = this.circles[id];
      grip.hidden = !circle;
      if (!circle) continue;
      const { x, y, r } = this.#stage.outline(circle);
      const size = (r + 6 * this.#unit) * 2;
      grip.style.width = grip.style.height = `${size.toFixed(1)}px`;
      grip.style.transform = `translate(${(x - size / 2).toFixed(1)}px, ${(y - size / 2).toFixed(1)}px)`;
      const label = `Circle ${id}, radius ${circle.r.toFixed(1)}. Arrow keys move it, plus and minus resize it.`;
      if (grip.getAttribute('aria-label') !== label) grip.setAttribute('aria-label', label);
      grip.setAttribute('aria-pressed', String((this.pending ?? this.selected) === id));
    }
  }

  // ── Changing the drawing ─────────────────────────────────────────────────

  /** Stop any motion where it is, and tidy up what it left half done. */
  stop(): void {
    this.#motion?.stop();
    this.#motion = null;
    this.#popup.leaf = null;
    for (const id of CIRCLE_IDS) {
      const circle = this.circles[id];
      const r = circle && snapRadius(circle.r);
      if (circle && r !== circle.r) this.circles = { ...this.circles, [id]: { ...circle, r: r! } };
    }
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

  place(id: CircleId, circle: Circle = scene('example', this.isWide)[id]): void {
    this.circles = { ...this.circles, [id]: circle };
    this.selected = isComplete(this.circles) ? null : id;
    this.invalidate();
  }

  resize(id: CircleId, r: number): void {
    this.stop();
    const circle = this.circles[id];
    if (!circle) return;
    if (this.step !== 'wrap') this.selected = id;
    this.circles = { ...this.circles, [id]: { ...circle, r: snapRadius(r) } };
    this.invalidate();
  }

  wrap(pair: PairId): void {
    this.pending = null;
    if (this.wrapped[pair] > 0) return this.invalidate();
    // Finish any pair that is still being drawn, so none is left half done.
    this.#finishWraps();
    void this.#animate(800, (t) => (this.wrapped = { ...this.wrapped, [pair]: Math.max(t, 0.001) }));
  }

  #finishWraps(): void {
    this.wrapped = mapOf(PAIR_IDS, (id) => (this.wrapped[id] > 0 ? 1 : 0));
  }

  drawLine(): void {
    this.#ruler = null;
    this.wrapped = mapOf(PAIR_IDS, () => 1);
    void this.#animate(700, (t) => (this.line = Math.max(t, 0.001)));
  }

  choose(id: CircleId): void {
    if (this.step !== 'wrap') {
      this.selected = id;
      return this.invalidate();
    }
    this.selected = null;
    const { pending } = this;
    if (!pending || pending === id) {
      this.pending = pending ? null : id;
      return this.invalidate();
    }
    const pair = PAIR_IDS.find((key) => PAIR_MEMBERS[key].includes(id) && PAIR_MEMBERS[key].includes(pending));
    if (pair) this.wrap(pair);
  }

  /** Change to a set of circles. With `finish`, also complete the lines. */
  goTo(target: Circles, finish: boolean): void {
    this.stop();
    this.#follow = true;
    this.pending = this.selected = this.#ruler = null;
    const complete = () => {
      this.wrapped = mapOf(PAIR_IDS, () => 1);
      this.line = 1;
    };
    // The book turns to a new page. Flat looks slide the circles across.
    if (this.#look === 'popup' && this.#popup.loaded && isComplete(this.circles) && !prefersReducedMotion()) {
      void this.#animate(
        1250,
        (t) => {
          this.#popup.leaf = t < 1 ? t : null;
          if (t < 0.5) return;
          this.circles = target;
          if (finish) complete();
        },
        steady,
      );
      return;
    }
    const from = mapOf(CIRCLE_IDS, (id) => this.circles[id] ?? { ...target[id], r: MIN_RADIUS });
    this.circles = from;
    const startWraps = { ...this.wrapped };
    const startLine = this.line;
    void this.#animate(900, (t) => {
      this.circles =
        t === 1
          ? target
          : mapOf(CIRCLE_IDS, (id) => ({
              ...mix(from[id], target[id], t),
              r: from[id].r + (target[id].r - from[id].r) * t,
            }));
      if (!finish) return;
      this.wrapped = mapOf(PAIR_IDS, (id) => Math.max(startWraps[id], t, 0.001));
      this.line = Math.max(startLine, t, 0.001);
    });
  }

  showScene(name: SceneName): void {
    this.goTo(name === 'example' ? exampleFor(this.#look, this.isWide) : scene(name, this.isWide), true);
  }

  reset(): void {
    this.stop();
    this.circles = {};
    this.wrapped = mapOf(PAIR_IDS, () => 0);
    this.line = 0;
    this.selected = this.pending = this.#ruler = null;
    this.#follow = true;
    this.invalidate();
  }

  zoom(factor: number, anchor: Vec = { x: this.#size.width / 2, y: this.#size.height / 2 }): void {
    this.#follow = false;
    this.#stage.zoom(factor, anchor);
    this.invalidate();
  }

  fit(): void {
    this.#follow = true;
    this.invalidate();
  }

  // ── Pointers ─────────────────────────────────────────────────────────────

  #position(event: MouseEvent | Touch): Vec {
    const box = this.#host.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  #grab(at: Vec): Gesture {
    const stage = this.#stage;
    const hit = stage.hit(at);
    const start = stage.grid(at);
    const before = this.circles;
    const { step } = this;
    const cancel = () => (this.circles = before);
    const end = () => {};

    if (hit.on === 'handle') {
      const { id } = hit;
      const slip = before[id]!.r - stage.radiusAt(before[id]!, at);
      return {
        move: (to) => {
          const circle = this.circles[id]!;
          this.circles = { ...this.circles, [id]: { ...circle, r: snapRadius(stage.radiusAt(circle, to) + slip) } };
        },
        end,
        cancel,
      };
    }

    if (hit.on === 'circle') {
      const { id, height } = hit;
      const grip = sub(before[id]!, stage.grid(at, height));
      return {
        move: (to) => {
          if (step !== 'wrap') this.selected = id;
          this.circles = { ...this.circles, [id]: { ...before[id]!, ...add(stage.grid(to, height), grip) } };
        },
        end: (_, moved) => !moved && this.choose(id),
        cancel,
      };
    }

    if (hit.on === 'dot' && isComplete(before)) {
      const { id } = hit;
      const dot = this.monge!.wraps[id].point!;
      if (step === 'line') return this.#rule(id, dot);
      const grip = sub(dot, start);
      return { move: (to) => (this.circles = moveDot(before, id, add(stage.grid(to), grip))), end, cancel };
    }

    if (hit.on === 'line' && isComplete(before)) {
      return { move: (to) => (this.circles = moveLine(before, sub(stage.grid(to), start))), end, cancel };
    }

    const id = this.nextId();
    if (id) {
      const outline = scene('example', this.isWide)[id];
      return {
        move: (to) => {
          this.selected = id;
          this.circles = { ...before, [id]: { ...start, r: snapRadius(distance(stage.grid(to), start)) } };
        },
        end: (_, moved) => {
          if (moved) return this.place(id, this.circles[id]!);
          this.place(id, distance(start, outline) < outline.r ? outline : { ...start, r: outline.r });
        },
        cancel,
      };
    }

    // Nothing held: slide the paper, or walk around the book.
    let last = at;
    const turning = this.#look === 'popup';
    return {
      free: turning,
      move: (to) => {
        if (!turning) this.#follow = false;
        stage.drag(sub(to, last));
        last = to;
      },
      end: (_, moved) => {
        if (!moved) this.selected = this.pending = null;
      },
      cancel: () => {},
    };
  }

  /** Drag from one dot to another to lay the line. */
  #rule(id: PairId, dot: Vec): Gesture {
    const stage = this.#stage;
    const close = (to: Vec) =>
      PAIR_IDS.filter((key) => key !== id)
        .map((key) => this.monge!.wraps[key].point)
        .find((point) => point && distance(stage.screen(point), to) < 30 * this.#unit);
    return {
      move: (to) => (this.#ruler = { from: dot, to: close(to) ?? stage.grid(to) }),
      end: (to) => {
        this.#ruler = null;
        if (close(to)) this.drawLine();
      },
      cancel: () => (this.#ruler = null),
    };
  }

  #listen(): void {
    const host = this.#host;
    const pointers = new Map<number, Vec>();
    let pressedAt: Vec | null = null;
    let moved = false;

    // A finger on a circle moves the circle. Anywhere else it may scroll the page.
    host.style.touchAction = this.#options.scrolls ? 'pan-y' : 'none';
    if (this.#options.scrolls) {
      host.addEventListener(
        'touchstart',
        (event) => {
          const touch = event.touches[0];
          if (!touch || (event.target as Element).closest('[data-over-stage]')) return;
          if (event.touches.length > 1 || this.#stage.hit(this.#position(touch)).on !== 'empty') event.preventDefault();
        },
        { passive: false },
      );
    }

    host.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || (event.target as Element).closest('[data-over-stage]')) return;
      const at = this.#position(event);
      pointers.set(event.pointerId, at);
      host.setPointerCapture(event.pointerId);
      if (pointers.size === 1) {
        this.stop();
        this.#finishWraps();
        if (this.line > 0) this.line = 1;
        pressedAt = at;
        moved = false;
        this.#gesture = this.#grab(at);
      } else {
        this.#gesture?.cancel();
        this.#gesture = pressedAt = null;
        this.#follow = false;
      }
      this.invalidate();
    });

    host.addEventListener('pointermove', (event) => {
      const at = this.#position(event);
      if (!pointers.has(event.pointerId)) {
        if (event.pointerType === 'mouse') host.dataset.over = this.#stage.hit(at).on;
        return;
      }
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()] as [Vec, Vec];
        pointers.set(event.pointerId, at);
        const [c, d] = [...pointers.values()] as [Vec, Vec];
        this.#stage.zoom(distance(c, d) / Math.max(distance(a, b), 1), mix(a, b, 0.5));
        this.#stage.drag(sub(mix(c, d, 0.5), mix(a, b, 0.5)));
        return this.invalidate();
      }
      pointers.set(event.pointerId, at);
      if (!this.#gesture || !pressedAt) return;
      if (!moved && distance(at, pressedAt) < TAP_SLOP) return;
      moved = true;
      this.#gesture.move(at);
      this.invalidate();
    });

    const release = (event: PointerEvent, cancelled: boolean): void => {
      if (!pointers.delete(event.pointerId)) return;
      const active = this.#gesture;
      this.#gesture = null;
      if (cancelled) active?.cancel();
      else active?.end(this.#position(event), moved);
      this.invalidate();
    };
    host.addEventListener('pointerup', (event) => release(event, false));
    host.addEventListener('pointercancel', (event) => release(event, true));

    host.addEventListener(
      'wheel',
      (event) => {
        // Plain scrolling moves the page. Trackpad pinches arrive with ctrlKey set.
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        this.zoom(Math.exp(-event.deltaY * 0.01), this.#position(event));
      },
      { passive: false },
    );
  }

  // ── Keyboard ─────────────────────────────────────────────────────────────

  #key(event: KeyboardEvent, id: CircleId): void {
    const circle = this.circles[id];
    if (!circle) return;
    const ways: Record<string, Vec> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const way = ways[event.key];
    const grow = { '+': 0.1, '=': 0.1, '-': -0.1 }[event.key];
    if (way) {
      this.stop();
      const by = scale(rotate(way, -this.#stage.turn), event.shiftKey ? 1 : 0.25);
      this.circles = { ...this.circles, [id]: { ...circle, ...add(circle, by) } };
      this.invalidate();
    } else if (grow) {
      this.resize(id, circle.r + grow);
    } else if (event.key === 'Enter' || event.key === ' ') {
      this.choose(id);
    } else return;
    event.preventDefault();
  }
}

export const isComplete = (some: Partial<Circles>): some is Circles => CIRCLE_IDS.every((id) => some[id]);
