import { onCircle, type Shape } from './geometry';

export const SHAPE_NAMES = ['three-four-five', 'equal', 'five-twelve-thirteen'] as const;
export type ShapeName = (typeof SHAPE_NAMES)[number];

export interface Setup {
  /** Where P is on the circle. See `onCircle`. */
  angle: number;
  turn: number;
  /** What the big square holds. */
  big: number;
}

/** P for sides of these lengths. Seen from the middle of the circle, its angle is twice the one at Q. */
const sides = (pq: number, pr: number): Setup => ({ angle: 2 * Math.atan(pr / pq), turn: 0, big: pq ** 2 + pr ** 2 });

export const SHAPES: Record<ShapeName, Setup> = {
  'three-four-five': sides(4, 3),
  equal: sides(5, 5),
  'five-twelve-thirteen': sides(5, 12),
};

export const isShape = (name: unknown): name is ShapeName => SHAPE_NAMES.includes(name as ShapeName);

export const shapeOf = ({ angle, turn }: Setup): Shape => ({ turn, apex: onCircle(angle) });
