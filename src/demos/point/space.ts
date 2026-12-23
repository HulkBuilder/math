import { make, set, show } from '../../lib/svg';
import { FIELD_OF_VIEW, type Point, project, type Screen, sight, type Vec3, type View } from '../../lib/view3d';
import { DOT, Marks, type Picture, scaleFor, type Size, type Stage } from './stage';

type Room = import('./room').Room;

/** The paper at the start, in squares. Ten times closer, it is ten times larger. */
const PAPER = { side: 4.4, back: 2.2, front: 3.5, up: 3.2, down: 1.6 };
/** Paper past this is out of sight anyway. */
const FAR = 45;

export interface Extent {
  side: number;
  back: number;
  front: number;
  up: number;
  down: number;
}

/** The real thing: three sheets of paper in space. */
export class Space3D implements Stage {
  readonly #host: HTMLElement;
  readonly #svg: SVGSVGElement;
  readonly #marks: Marks;
  /** Flat stand-ins for the first two sheets, until the graphics chip is ready. */
  readonly #blank: SVGPathElement[];
  #room: Room | null = null;
  #loading: Promise<Room> | null = null;
  #size: Size = { width: 1, height: 1 };
  #unit = 1;
  #view: View = { x: 0, z: 0, distance: 20, turn: -0.42, lean: 1 };
  #screen: Screen = { width: 1, height: 1, middle: { x: 0, y: 0 } };
  scale = 100;

  constructor(host: HTMLElement) {
    this.#host = host;
    this.#svg = make('svg', host, { class: 'monge-stage point-stage popup', 'aria-hidden': 'true' });
    this.#blank = ['book-page', 'book-page second'].map((name) => make('path', this.#svg, { class: name }));
    this.#marks = new Marks(this.#svg);
    this.hide();
  }

  get engine(): string {
    return this.#room?.engine ?? '';
  }

  /** Fetch Three.js and start the graphics chip. Rejects when there is none to use. */
  async load(onLost: () => void): Promise<void> {
    this.#loading ??= import('./room').then(({ Room }) => Room.create(this.#host));
    try {
      const room = await this.#loading;
      room.onLost = () => {
        this.#room = this.#loading = null;
        onLost();
      };
      room.resize(this.#size);
      this.#room = room;
    } catch (error) {
      this.#loading = null;
      throw error;
    }
  }

  resize(size: Size, unit: number): void {
    this.#size = size;
    this.#unit = unit;
    this.scale = scaleFor(size, unit);
    this.#screen = { ...size, middle: { x: size.width / 2, y: size.height * 0.56 } };
    this.#view.distance = size.height / 2 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360) / this.scale;
    set(this.#svg, { viewBox: `0 0 ${size.width} ${size.height}` });
    this.#room?.resize(size);
  }

  #at(x: number, y = 0, z = 0): Point {
    return project(this.#view, this.#screen, { x, y, z });
  }

  place(x: number): Point {
    return this.#at(Math.min(FAR, Math.max(-FAR, x)));
  }

  /** The spot on the line that comes closest to the line of sight. */
  along(at: Point): number {
    const { eye, toward } = sight(this.#view, this.#screen, at);
    const size = (v: Vec3) => v.x * v.x + v.y * v.y + v.z * v.z;
    const c = size(toward);
    const w = toward.x * eye.x + toward.y * eye.y + toward.z * eye.z;
    const x = (eye.x * c - toward.x * w) / Math.max(c - toward.x ** 2, 1e-6);
    return Math.min(FAR, Math.max(-FAR, x));
  }

  drag(by: Point): void {
    const { turn, lean } = this.#view;
    // Stay in the corner where all three sheets can be seen.
    this.#view.turn = Math.min(0.9, Math.max(-0.9, turn - by.x * 0.005));
    this.#view.lean = Math.min(1.35, Math.max(0.45, lean - by.y * 0.004));
  }

  draw(picture: Picture): void {
    const grown = 10 ** Math.min(picture.zoom, 2);
    const size = (length: number) => Math.min(length * grown, FAR);
    const paper: Extent = {
      side: size(PAPER.side),
      back: size(PAPER.back),
      front: size(PAPER.front),
      up: size(PAPER.up),
      down: size(PAPER.down),
    };
    const pixel = 1 / this.scale;
    // The far end of the line is short of the camera, so perspective stays well behaved.
    const reach = Math.min(paper.side, this.#size.width / this.scale);
    const lift = (1 - picture.cut) * PAPER.up * 1.6;
    this.#marks.draw(picture, {
      unit: this.#unit,
      reach,
      place: (x) => this.place(x),
      below: (x, pixels) => this.#at(x, 0, pixels * pixel * 1.25),
      cuts: (amount) =>
        amount < 1
          ? []
          : [
              [this.#at(0), this.#at(0, 0, Math.min(paper.front, this.#view.distance * 0.6))],
              [this.#at(0), this.#at(0, paper.up)],
            ],
    });
    const { side, back, front, up, down } = paper;
    const flat = (corners: [number, number, number][]) => `M${corners.map((p) => Object.values(this.#at(...p)).join(' ')).join('L')}Z`;
    this.#blank.forEach((sheet) => show(sheet, !this.#room));
    if (!this.#room) {
      set(this.#blank[0]!, { d: flat([[-side, -down, 0], [side, -down, 0], [side, up, 0], [-side, up, 0]]) });
      set(this.#blank[1]!, { d: flat([[-side, 0, -back], [side, 0, -back], [side, 0, front], [-side, 0, front]]) });
      return;
    }
    this.#room.draw({
      picture,
      paper,
      lift,
      least: DOT * this.#unit * pixel,
      view: this.#view,
      screen: this.#screen,
    });
  }

  show(): void {
    show(this.#svg, true);
    this.#room?.show(true);
  }

  hide(): void {
    show(this.#svg, false);
    this.#room?.show(false);
  }
}
