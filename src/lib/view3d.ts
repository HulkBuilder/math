/**
 * The camera used for 3D scenes, as plain maths. Three.js draws with exactly
 * these numbers, so a finger on the glass and a cone on the page always agree.
 * World space: x to the right, y up, z towards you. The floor is y = 0.
 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface View {
  /** The floor point the camera looks at. */
  x: number;
  z: number;
  distance: number;
  /** Turn around the target, in radians. 0 looks straight along -z. */
  turn: number;
  /** Lean away from straight above, in radians. 0 is a map view. */
  lean: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Stage size, and the pixel where the target should appear. */
export interface Screen {
  width: number;
  height: number;
  middle: Point;
}

export const FIELD_OF_VIEW = 26;
const HALF = Math.tan((FIELD_OF_VIEW * Math.PI) / 360);

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** Camera position and its axes: right, up, and back (away from the scene). */
export function pose({ x, z, distance, turn, lean }: View): { eye: Vec3; right: Vec3; up: Vec3; back: Vec3 } {
  const [sinT, cosT, sinL, cosL] = [Math.sin(turn), Math.cos(turn), Math.sin(lean), Math.cos(lean)];
  const back = { x: sinL * sinT, y: cosL, z: sinL * cosT };
  return {
    back,
    right: { x: cosT, y: 0, z: -sinT },
    up: { x: -cosL * sinT, y: sinL, z: -cosL * cosT },
    eye: { x: x + back.x * distance, y: back.y * distance, z: z + back.z * distance },
  };
}

/** Pixels per unit of slope, for a stage of this height. */
const focal = (screen: Screen): number => screen.height / 2 / HALF;

export function project(view: View, screen: Screen, p: Vec3): Point {
  const { eye, right, up, back } = pose(view);
  const from = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z };
  const scale = focal(screen) / Math.max(-dot(from, back), 1e-6);
  return { x: screen.middle.x + dot(from, right) * scale, y: screen.middle.y - dot(from, up) * scale };
}

/** The line of sight through a pixel. */
export function sight(view: View, screen: Screen, at: Point): { eye: Vec3; toward: Vec3 } {
  const { eye, right, up, back } = pose(view);
  const f = focal(screen);
  const a = (at.x - screen.middle.x) / f;
  const b = (screen.middle.y - at.y) / f;
  return {
    eye,
    toward: {
      x: right.x * a + up.x * b - back.x,
      y: right.y * a + up.y * b - back.y,
      z: right.z * a + up.z * b - back.z,
    },
  };
}

/** Where a pixel lands on the level plane at this height. */
export function land(view: View, screen: Screen, at: Point, height = 0): { x: number; z: number } {
  const { eye, toward } = sight(view, screen, at);
  // Above the horizon there is no floor, so stop just short of it.
  const t = (height - eye.y) / Math.min(toward.y, -0.02);
  return { x: eye.x + toward.x * t, z: eye.z + toward.z * t };
}

/** Pixels per world unit at the target. */
export const pixelsPerUnit = (view: View, screen: Screen): number => focal(screen) / view.distance;

/** Move and zoom so that every point sits inside the margins, keeping the angle. */
export function frame(
  view: View,
  size: { width: number; height: number },
  margins: { top: number; bottom: number; sides: number },
  points: readonly Vec3[],
): { view: View; screen: Screen } {
  const left = margins.sides;
  const width = Math.max(size.width - margins.sides * 2, size.width * 0.4);
  const height = Math.max(size.height - margins.top - margins.bottom, size.height * 0.4);
  const screen: Screen = { ...size, middle: { x: size.width / 2, y: margins.top + height / 2 } };
  let next = { ...view };
  // Perspective makes this nearly, not exactly, proportional. A few rounds settle it.
  for (let round = 0; round < 12; round++) {
    const seen = points.map((p) => project(next, screen, p));
    const box = {
      left: Math.min(...seen.map((p) => p.x)),
      right: Math.max(...seen.map((p) => p.x)),
      top: Math.min(...seen.map((p) => p.y)),
      bottom: Math.max(...seen.map((p) => p.y)),
    };
    const target = land(next, screen, { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });
    const zoom = Math.max((box.right - box.left) / width, (box.bottom - box.top) / height);
    next = { ...next, x: target.x, z: target.z, distance: next.distance * zoom };
  }
  screen.middle.x = left + width / 2;
  return { view: next, screen };
}
