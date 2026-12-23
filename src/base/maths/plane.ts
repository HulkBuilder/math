/**
 * Points, vectors, lines and circles on a flat page. No drawing code.
 * Coordinates are in grid squares, with y pointing down like the screen.
 */
export interface Vec {
  x: number;
  y: number;
}

export interface Circle extends Vec {
  r: number;
}

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
/** The place a share `t` of the way from `a` to `b`. */
export const mix = (a: Vec, b: Vec, t: number): Vec => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
/** Twice the area of the triangle from 0 to `a` to `b`. Zero means they are in line. */
export const cross = (a: Vec, b: Vec): number => a.x * b.y - a.y * b.x;

export const rotate = (p: Vec, angle: number): Vec => ({
  x: p.x * Math.cos(angle) - p.y * Math.sin(angle),
  y: p.x * Math.sin(angle) + p.y * Math.cos(angle),
});

/** The same direction with length 1, or null when there is no direction. */
export function unit(v: Vec): Vec | null {
  const length = Math.hypot(v.x, v.y);
  return length < 1e-12 ? null : scale(v, 1 / length);
}

/** Where the line through `a` and `b` crosses the line through `c` and `d`. Null when they are parallel. */
export function crossing(a: Vec, b: Vec, c: Vec, d: Vec): Vec | null {
  const one = sub(b, a);
  const two = sub(d, c);
  const turn = cross(one, two);
  if (Math.abs(turn) < 1e-12) return null;
  return add(a, scale(one, cross(sub(c, a), two) / turn));
}
