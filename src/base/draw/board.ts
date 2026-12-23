import type { Vec } from '../maths/plane';
import { currentLook, type Look, setLook } from './look';
import { tween } from './tween';

export interface Size {
  width: number;
  height: number;
}

/** What every way of drawing a demo can do. A demo adds its own `draw`. */
export interface LookStage {
  /** `unit` is pixels per 1/16 rem: multiply by it, so drawings grow with the text on large screens. */
  resize(size: Size, unit: number): void;
  show(): void;
  hide(): void;
  /** For 3D only: fetch it and start the graphics chip. Rejects when there is none. */
  load?(onLost: () => void): Promise<void>;
  /** For 3D only: WebGPU or WebGL 2, once it runs. */
  readonly engine?: string;
}

export interface BoardOptions {
  /** After every drawing, to keep the panel beside it up to date. */
  onChange?: () => void;
  /** This device has no graphics chip to use, so 3D cannot be shown. */
  onNoGpu?: () => void;
}

/**
 * The drawing on a page, in whichever look is chosen. Extend it for each demo.
 *
 * It takes care of the parts that are the same everywhere: fitting the drawing
 * to the screen, changing looks without losing anything, loading 3D only when
 * it is wanted, falling back when a device has none, and drawing only when
 * something changed so phones stay cool.
 */
export abstract class Board<S extends LookStage> {
  readonly host: HTMLElement;
  protected size: Size = { width: 1, height: 1 };
  protected unit = 1;
  readonly #stages: Record<Look, S>;
  readonly #options: BoardOptions;
  #look: Look = currentLook();
  #motion: { stop: () => void } | null = null;
  #queued = false;

  constructor(host: HTMLElement, stages: Record<Look, S>, options: BoardOptions) {
    this.host = host;
    this.#stages = stages;
    this.#options = options;
    let first = true;
    new ResizeObserver(() => {
      this.size = { width: host.clientWidth, height: host.clientHeight };
      this.unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      for (const stage of Object.values(stages)) stage.resize(this.size, this.unit);
      if (first) {
        first = false;
        this.begin();
        this.stage.show();
        void this.#load(false);
      }
      // Draw now rather than next frame, so the picture never stretches mid-resize.
      this.#draw(performance.now(), true);
    }).observe(host);

    host.addEventListener(
      'wheel',
      (event) => {
        // Plain scrolling moves the page. Trackpad pinches arrive with ctrlKey set.
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        this.zoom(Math.exp(-event.deltaY * 0.01), this.position(event));
      },
      { passive: false },
    );
  }

  // ── What a demo fills in ─────────────────────────────────────────────────

  /** Draw everything through `this.stage`. With `jump`, skip any easing. */
  protected abstract draw(now: number, jump: boolean): void;
  /** Make the drawing this many times larger. */
  abstract zoom(factor: number, anchor?: Vec): void;
  /** The size is known and nothing is drawn yet. */
  protected begin(): void {}
  /** Another look was chosen and is about to be drawn. */
  protected changed(): void {}
  /** 3D is about to load. `switched` is true when it replaces a flat look. */
  protected opening(_switched: boolean): void {}
  /** 3D is ready. */
  protected opened(_switched: boolean): void {}

  // ── Looks ────────────────────────────────────────────────────────────────

  get look(): Look {
    return this.#look;
  }

  protected get stage(): S {
    return this.#stages[this.#look];
  }

  get engine(): string {
    return this.stage.engine ?? '';
  }

  setLook(look: Look, remember = true): void {
    if (look === this.#look) return;
    this.stop();
    this.stage.hide();
    this.#look = look;
    this.changed();
    setLook(look, remember);
    this.stage.show();
    void this.#load(true);
    this.#draw(performance.now(), true);
  }

  async #load(switched: boolean): Promise<void> {
    const { stage } = this;
    if (!stage.load) return;
    this.opening(switched);
    try {
      await stage.load(() => this.stage === stage && this.setLook('plain', false));
    } catch (error) {
      console.error(error);
      if (this.stage === stage) this.setLook('plain', false);
      this.#options.onNoGpu?.();
      return;
    }
    // Someone may have moved on to another look while it loaded.
    if (this.stage !== stage) return stage.hide();
    this.opened(switched);
    this.invalidate();
  }

  // ── Drawing and movement ─────────────────────────────────────────────────

  /** Something changed: draw it in the next frame. */
  invalidate(): void {
    if (this.#queued) return;
    this.#queued = true;
    requestAnimationFrame((now) => {
      this.#queued = false;
      this.#draw(now, false);
    });
  }

  #draw(now: number, jump: boolean): void {
    if (!this.size.width || !this.size.height) return;
    this.draw(now, jump);
    this.#options.onChange?.();
  }

  /** Stop any movement where it is. */
  stop(): void {
    this.#motion?.stop();
    this.#motion = null;
  }

  /** Replace any movement with this one. Resolves false when something stops it. */
  protected animate(ms: number, change: (t: number) => void, ease?: (t: number) => number): Promise<boolean> {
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

  /** Where a pointer is, in pixels from the drawing's top left corner. */
  protected position(event: { clientX: number; clientY: number }): Vec {
    const box = this.host.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }
}
