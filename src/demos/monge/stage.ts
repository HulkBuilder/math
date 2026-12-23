import type { Size } from './camera';
import type { Circle, CircleId, Circles, Monge, MongeLine, PairId, Vec } from './geometry';

/** Everything there is to see. The same drawing goes to every look. */
export interface Drawing {
  circles: Partial<Circles>;
  monge: Monge | null;
  /** How much of each pair of lines is drawn, 0 to 1. */
  wrapped: Record<PairId, number>;
  /** How much of the yellow line is drawn, 0 to 1. */
  line: number;
  selected: CircleId | null;
  pending: CircleId | null;
  /** The dashed outline that shows where the next circle could go. */
  ghost: { id: CircleId; circle: Circle } | null;
  ruler: { from: Vec; to: Vec } | null;
}

export type Hit =
  | { on: 'circle'; id: CircleId; /** How high above the page it was grabbed. */ height: number }
  | { on: 'handle'; id: CircleId }
  | { on: 'dot'; id: PairId }
  | { on: 'line' | 'empty' };

/** What the camera should keep in view. */
export interface Subject {
  circles: Partial<Circles>;
  dots: readonly Vec[];
  line: MongeLine | null;
}

/**
 * One way of showing the drawing. Pixels are measured from the stage's top left
 * corner. The board does not know which look it is talking to.
 */
export interface Stage {
  resize(size: Size, unit: number): void;
  draw(drawing: Drawing): void;
  hit(at: Vec): Hit;
  /** The grid position under a pixel. In 3D, on the level plane at `height`. */
  grid(at: Vec, height?: number): Vec;
  screen(p: Vec): Vec;
  /** The radius a circle gets when its handle is pulled to this pixel. */
  radiusAt(circle: Circle, at: Vec): number;
  /** Where a circle is on screen, for the keyboard focus ring. */
  outline(circle: Circle): Circle;
  /** How far the grid is turned on screen, so arrow keys follow the eye. */
  readonly turn: number;
  /** Ease the camera towards the subject. Returns true once it is there. */
  follow(subject: Subject, ease: number): boolean;
  /** Drag on an empty spot, in pixels since the last call. */
  drag(by: Vec): void;
  zoom(factor: number, anchor: Vec): void;
  show(): void;
  hide(): void;
}

type Attributes = Record<string, string | number>;

export function set(element: Element, attributes: Attributes): void {
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, typeof value === 'number' ? value.toFixed(2) : value);
  }
}

export function make<K extends keyof SVGElementTagNameMap>(
  tag: K,
  parent: Element,
  attributes: Attributes = {},
): SVGElementTagNameMap[K] {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  set(element, attributes);
  parent.append(element);
  return element;
}

export const show = (element: SVGElement, visible: boolean): void => {
  element.style.display = visible ? '' : 'none';
};

export const paint = (id: CircleId): string =>
  `--c: var(--circle-${id.toLowerCase()}); --c2: var(--circle-${id.toLowerCase()}-shade)`;

/** Letters grow with their circle, between readable and calm. */
export const letterSize = (r: number, unit: number): number => Math.min(Math.max(r * 0.8, 13 * unit), 76 * unit);
