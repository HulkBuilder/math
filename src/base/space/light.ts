import type { Vec } from '../maths/plane';

/** One light for every 3D scene, so all shadows on the site fall the same way. */
export const LIGHT: { way: Vec; length: number } = {
  /** The way shadows fall on the floor: x to the right, y towards you. */
  way: { x: 0.9, y: 0.436 },
  /** Shadow length for something one unit tall. */
  length: 1.6,
};
