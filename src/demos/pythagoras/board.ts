import { Board, type BoardOptions } from '../../base/draw/board';
import { steady } from '../../base/draw/tween';
import { distance, mix, rotate, scale, sub, type Vec } from '../../base/maths/plane';
import { angleOf, type Corner, CORNERS, isRight, keepInReach, keepOnCircle, onCircle, type Shape, triangle } from './geometry';
import { type ShapeName, shapeOf, SHAPES } from './shapes';
import { Space3D } from './space';
import { compose, Flat, type Picture, type Stage } from './stage';

const START = SHAPES['three-four-five'];
const STEP = Math.PI / 90;

/** The triangle, its three squares, and the five pieces that move between them. */
export class PythagorasBoard extends Board<Stage> {
  shape: Shape = shapeOf(START);
  big = START.big;
  built = 0;
  fit = 0;
  loose = false;
  seen = false;
  /** Something was pulled while the big square was full. */
  pulled = false;

  /** 0 for P on the circle, 1 for the space a loose P needs. */
  #room = 0;
  #zoom = 1;
  readonly #grips: Record<'P' | 'Q', HTMLButtonElement>;

  constructor(host: HTMLElement, options: BoardOptions) {
    super(host, { popup: new Space3D(host), kites: new Flat(host, 'kites'), plain: new Flat(host, 'plain') }, options);
    const grip = (label: string) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'grip';
      button.setAttribute('role', 'slider');
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-valuemin', '0');
      button.setAttribute('aria-valuemax', '180');
      host.append(button);
      return button;
    };
    this.#grips = { P: grip('The corner on the circle'), Q: grip('Turn the triangle') };
    this.#listen();
  }

  get right(): boolean {
    return isRight(this.shape.apex);
  }

  get picture(): Picture {
    return compose(this);
  }

  /** Pixels for the length of the long side, roughly, when the view is tilted. */
  get #long(): number {
    return distance(this.stage.place({ x: -0.5, y: 0 }), this.stage.place({ x: 0.5, y: 0 }));
  }

  // ── Drawing ──────────────────────────────────────────────────────────────

  protected override draw(): void {
    const { stage, unit, picture } = this;
    stage.frame(this.#room, this.#zoom);
    stage.draw(picture);
    const across = 32 * unit;
    for (const corner of ['P', 'Q'] as const) {
      const at = stage.place(picture.corners[corner]);
      const { style } = this.#grips[corner];
      style.width = style.height = `${across}px`;
      style.transform = `translate(${(at.x - across / 2).toFixed(1)}px, ${(at.y - across / 2).toFixed(1)}px)`;
    }
  }

  describe(text: string): void {
    const { P, Q, R } = triangle(this.shape);
    const [q, r] = [sub(Q, P), sub(R, P)];
    const angle = (Math.acos((q.x * r.x + q.y * r.y) / (Math.hypot(q.x, q.y) * Math.hypot(r.x, r.y))) * 180) / Math.PI;
    this.#grips.P.setAttribute('aria-valuenow', angle.toFixed(0));
    this.#grips.P.setAttribute('aria-valuetext', `${this.right ? 'Right angle' : `${angle.toFixed(0)} degrees`}. ${text}`);
    const turn = ((((this.shape.turn * 180) / Math.PI) % 180) + 180) % 180;
    this.#grips.Q.setAttribute('aria-valuenow', turn.toFixed(0));
    this.#grips.Q.setAttribute('aria-valuetext', `Turned ${turn.toFixed(0)} degrees`);
  }

  /** Whatever stops the squares while they unfold, they never stay half open. */
  override stop(): void {
    super.stop();
    if (this.built > 0) this.built = 1;
  }

  protected override changed(): void {
    this.#room = this.loose ? 1 : 0;
  }

  // ── Moves ────────────────────────────────────────────────────────────────

  build(): Promise<boolean> {
    const from = this.built;
    return this.animate(1300 * (1 - from), (t) => (this.built = from + (1 - from) * t), steady);
  }

  setFit(fit: number): void {
    this.stop();
    this.fit = fit;
    this.seen ||= fit === 1;
    this.pulled = false;
    this.invalidate();
  }

  /** Slide the pieces into the big square, or back home. */
  slide(into: boolean): Promise<boolean> {
    const from = this.fit;
    const to = into ? 1 : 0;
    this.pulled = false;
    return this.animate(
      (into ? 3200 : 1500) * Math.abs(to - from),
      (t) => {
        this.fit = from + (to - from) * t;
        this.seen ||= this.fit === 1;
      },
      steady,
    );
  }

  /** Let P leave the circle. The pieces only fit a right angle, so they go home first. */
  async loosen(): Promise<void> {
    if (this.fit > 0 && !(await this.slide(false))) return;
    this.loose = this.seen = true;
    const from = this.#room;
    void this.animate(420, (t) => (this.#room = from + (1 - from) * t));
  }

  /** Back onto the circle, by the shortest way. */
  tighten(): Promise<boolean> {
    return this.#goTo(
      { angle: angleOf(this.shape.apex), turn: Math.atan2(Math.sin(this.shape.turn), Math.cos(this.shape.turn)), big: this.big },
      480,
    );
  }

  async setUp(name: ShapeName): Promise<void> {
    if (await this.#goTo(SHAPES[name], 700)) if (this.built < 1) await this.build();
  }

  #goTo({ angle, turn, big }: { angle: number; turn: number; big: number }, ms: number): Promise<boolean> {
    // However often it was turned, the way back is less than one turn.
    const now = Math.atan2(Math.sin(this.shape.turn), Math.cos(this.shape.turn));
    const from = { apex: this.shape.apex, turn: now, big: this.big, room: this.#room };
    const target = keepOnCircle(onCircle(angle));
    // On the circle, move along it. A loose corner takes the straight way.
    const start = this.right ? angleOf(from.apex) : null;
    const blend = (a: number, b: number, t: number) => a + (b - a) * t;
    this.pulled = false;
    return this.animate(ms, (t) => {
      this.shape = {
        turn: blend(from.turn, turn, t),
        apex: t === 1 ? target : start === null ? mix(from.apex, target, t) : onCircle(blend(start, angleOf(target), t)),
      };
      this.big = blend(from.big, big, t);
      this.#room = blend(from.room, 0, t);
      if (t === 1) this.loose = false;
    });
  }

  reset(): void {
    this.stop();
    Object.assign(this, { shape: shapeOf(START), big: START.big, built: 0, fit: 0, loose: false, seen: false, pulled: false });
    this.#room = 0;
    this.#zoom = 1;
    this.invalidate();
  }

  override zoom(factor: number): void {
    this.#zoom = Math.min(2.5, Math.max(1, this.#zoom * factor));
    this.invalidate();
  }

  /** Pull a corner to a place on the page. */
  #pull(corner: Corner, to: Vec): void {
    const { turn, apex } = this.shape;
    if (corner === 'P') this.#setApex(rotate(to, -turn), turn);
    else {
      // The long side turns around its middle. P stays where it is, unless an end pushes it along.
      const next = Math.atan2(to.y, to.x) + (corner === 'Q' ? Math.PI : 0);
      this.#setApex(rotate(apex, turn - next), next);
    }
  }

  #setApex(apex: Vec, turn: number): void {
    this.shape = { turn, apex: this.loose ? keepInReach(apex, (9 * this.unit) / this.#long) : keepOnCircle(apex) };
    this.pulled ||= this.fit === 1;
    this.invalidate();
  }

  // ── Pointers and keys ────────────────────────────────────────────────────

  #under(at: Vec): Corner | null {
    const corners = triangle(this.shape);
    const near = CORNERS.map((corner) => ({ corner, far: distance(at, this.stage.place(corners[corner])) })).sort(
      (a, b) => a.far - b.far,
    )[0]!;
    return near.far < 28 * this.unit ? near.corner : null;
  }

  #listen(): void {
    const { host } = this;
    host.style.touchAction = 'none';
    const pointers = new Map<number, Vec>();
    let held: Corner | null = null;
    /** From the finger to the middle of the corner it holds. */
    let slip: Vec = { x: 0, y: 0 };

    host.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || (event.target as Element).closest('[data-over-stage]')) return;
      const at = this.position(event);
      pointers.set(event.pointerId, at);
      host.setPointerCapture(event.pointerId);
      if (pointers.size > 1) return;
      held = this.#under(at);
      // A corner cannot be pulled while the squares are still unfolding or the pieces are on their way.
      if (held) {
        this.stop();
        slip = sub(this.stage.place(triangle(this.shape)[held]), at);
        this.invalidate();
      }
    });

    host.addEventListener('pointermove', (event) => {
      const at = this.position(event);
      const last = pointers.get(event.pointerId);
      if (!last) {
        if (event.pointerType === 'mouse') host.dataset.over = this.#under(at) ? 'dot' : 'empty';
        return;
      }
      if (pointers.size > 1) {
        const apart = () => {
          const [a, b] = [...pointers.values()] as [Vec, Vec];
          return Math.max(20, distance(a, b));
        };
        const before = apart();
        pointers.set(event.pointerId, at);
        return this.zoom(apart() / before);
      }
      pointers.set(event.pointerId, at);
      const { stage } = this;
      if (held) return this.#pull(held, stage.under({ x: at.x + slip.x, y: at.y + slip.y }));
      if (!stage.drag(sub(at, last))) {
        // There is nothing to look round in a flat drawing, so the triangle turns with the finger.
        const [from, to] = [stage.under(last), stage.under(at)];
        if (Math.hypot(from.x, from.y) < 0.1) return;
        this.shape = { ...this.shape, turn: this.shape.turn + Math.atan2(to.y, to.x) - Math.atan2(from.y, from.x) };
      }
      this.invalidate();
    });

    const release = (event: PointerEvent) => {
      if (pointers.delete(event.pointerId)) held = null;
    };
    host.addEventListener('pointerup', release);
    host.addEventListener('pointercancel', release);

    for (const [corner, grip] of Object.entries(this.#grips)) {
      grip.addEventListener('keydown', (event) => {
        const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!way) return;
        event.preventDefault();
        this.stop();
        const [x, y] = way as [number, number];
        const step = STEP * (event.shiftKey ? 5 : 1);
        const { turn, apex } = this.shape;
        if (corner === 'Q') this.shape = { apex, turn: turn + (x || y) * step };
        else if (this.loose && y) {
          // Out from the middle, or in. A step has to be longer than the pull of the circle, or it could never leave.
          const far = Math.hypot(apex.x, apex.y);
          this.#setApex(scale(apex, (far - y * Math.max(step / 2, (11 * this.unit) / this.#long)) / far), turn);
        } else if (this.loose) this.#setApex(rotate(apex, x * step), turn);
        else this.#setApex(onCircle(angleOf(apex) - (x || -y) * step), turn);
        this.invalidate();
      });
    }
  }
}
