import type { Size } from '../../base/draw/board';
import { make, set, show } from '../../base/draw/svg';
import type { Vec } from '../../base/maths/plane';
import { Lazy } from '../../base/space/lazy';
import { frame, land, pixelsPerUnit, project, type Screen, type View } from '../../base/space/view3d';
import { CORNERS, outline } from './geometry';
import { Marks, path, type Picture, ROOM, SIDES, type Stage } from './stage';
import type { Table } from './table';

/** How thick the paper tiles are, next to a long side of 1. */
export const THICK = 0.05;

/** Half the page's width and depth. */
export interface Page {
  x: number;
  y: number;
}

/** The pop-up look: thick paper tiles on a page. table.ts draws them on the graphics chip. */
export class Space3D implements Stage {
  readonly #svg: SVGSVGElement;
  /** Flat stand-ins, until the graphics chip is ready. */
  readonly #blank;
  readonly #marks: Marks;
  readonly #lazy: Lazy<Table>;
  #size: Size = { width: 1, height: 1 };
  #unit = 1;
  #turn = 0;
  #lean = 0.62;
  #view: View = { x: 0, z: 0, distance: 6, turn: 0, lean: 0.62 };
  #screen: Screen = { width: 1, height: 1, middle: { x: 0, y: 0 } };
  #page: Page = { x: 1, y: 1 };

  constructor(host: HTMLElement) {
    this.#lazy = new Lazy(async () => (await import('./table')).Table.create(host));
    this.#svg = make('svg', host, { class: 'drawing pythagoras popup', 'aria-hidden': 'true' });
    const blank = make('g', this.#svg);
    this.#blank = {
      group: blank,
      page: make('path', blank, { class: 'sheet' }),
      squares: SIDES.map((side) => ({
        side,
        face: make('path', make('g', blank, { class: `patch ${side}` }), { class: 'face' }),
      })),
      triangle: make('path', blank, { class: 'triangle' }),
    };
    this.#marks = new Marks(this.#svg);
    this.hide();
  }

  get engine(): string {
    return this.#table?.engine ?? '';
  }

  get #table() {
    return this.#lazy.scene;
  }

  load(onLost: () => void): Promise<void> {
    return this.#lazy.load(async (table) => {
      table.resize(this.#size);
      await table.warmUp(this.#view, this.#screen);
    }, onLost);
  }

  resize(size: Size, unit: number): void {
    this.#size = size;
    this.#unit = unit;
    set(this.#svg, { viewBox: `0 0 ${size.width} ${size.height}` });
    this.#table?.resize(size);
  }

  frame(room: number, zoom: number): void {
    const { width, height } = this.#size;
    const u = this.#unit;
    const reach = ROOM.circle + (ROOM.loose - ROOM.circle) * room;
    const wide = width > height * 1.25;
    // On a wide stage the whole page is in view. A narrow one is filled by the drawing instead.
    this.#page = wide
      ? { x: reach * Math.min(1.5, Math.max(1, (0.8 * width) / height)), y: reach * 0.97 }
      : { x: reach * 1.04, y: reach * 1.04 };
    const { x, y } = this.#page;
    const edge = [-x, x].flatMap((a) => [-y, y].map((b) => ({ x: a, y: 0, z: b })));
    const rim = Array.from({ length: 16 }, (_, i) => ({
      x: Math.cos((i / 8) * Math.PI) * reach,
      y: 0,
      z: Math.sin((i / 8) * Math.PI) * reach,
    }));
    const margins = { top: (wide ? 16 : 58) * u, bottom: (wide ? 22 : 14) * u, sides: 8 * u };
    const { view, screen } = frame(
      { x: 0, z: 0, distance: 6, turn: this.#turn, lean: this.#lean },
      this.#size,
      margins,
      wide ? edge : rim,
    );
    this.#view = { ...view, distance: view.distance / zoom };
    this.#screen = screen;
  }

  #at(p: Vec, height: number): Vec {
    return project(this.#view, this.#screen, { x: p.x, y: height, z: p.y });
  }

  place(p: Vec): Vec {
    return this.#at(p, THICK);
  }

  under(at: Vec): Vec {
    const { x, z } = land(this.#view, this.#screen, at, THICK);
    return { x, y: z };
  }

  drag(by: Vec): boolean {
    this.#turn -= by.x * 0.006;
    this.#lean = Math.min(1.05, Math.max(0.1, this.#lean - by.y * 0.004));
    return true;
  }

  draw(picture: Picture): void {
    this.#marks.draw(picture, {
      unit: this.#unit,
      scale: pixelsPerUnit(this.#view, this.#screen) * Math.cos(this.#lean * 0.6),
      at: (p, onTop) => this.#at(p, onTop ? THICK : 0),
    });
    show(this.#blank.group, !this.#table);
    if (!this.#table) this.#drawBlank(picture);
    this.#table?.draw(picture, this.#page, this.#view, this.#screen);
  }

  #drawBlank({ corners, squares, built }: Picture): void {
    const flat = (points: Vec[]) => path(points.map((p) => this.#at(p, 0)));
    const { x, y } = this.#page;
    const { page, squares: faces, triangle } = this.#blank;
    set(page, {
      d: flat([
        { x: -x, y: -y },
        { x, y: -y },
        { x, y },
        { x: -x, y },
      ]),
    });
    for (const { side, face } of faces) {
      show(face, built > 0);
      set(face, { d: flat(outline(squares[side], built)) });
    }
    set(triangle, { d: flat(CORNERS.map((corner) => corners[corner])) });
  }

  show(): void {
    show(this.#svg, true);
    this.#table?.show(true);
  }

  hide(): void {
    show(this.#svg, false);
    this.#table?.show(false);
  }
}
