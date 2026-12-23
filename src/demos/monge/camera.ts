import { add, type Circle, type MongeLine, scale, sub, type Vec } from './geometry';

export interface Size {
  width: number;
  height: number;
}

/** (x, y) is the grid position at the middle of the stage; zoom is pixels per square. */
export interface Camera extends Vec {
  zoom: number;
  /** How far the grid is turned on screen, in radians, clockwise. */
  turn: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const rotate = (p: Vec, angle: number): Vec => ({
  x: p.x * Math.cos(angle) - p.y * Math.sin(angle),
  y: p.x * Math.sin(angle) + p.y * Math.cos(angle),
});

const middle = ({ width, height }: Size): Vec => ({ x: width / 2, y: height / 2 });

export const toScreen = (camera: Camera, size: Size, p: Vec): Vec =>
  add(middle(size), scale(rotate(sub(p, camera), camera.turn), camera.zoom));

export const toGrid = (camera: Camera, size: Size, p: Vec): Vec =>
  add(camera, rotate(scale(sub(p, middle(size)), 1 / camera.zoom), -camera.turn));

/** A box around circles, measured after turning the grid by `turn`. */
export function boxAround(circles: readonly Circle[], turn = 0): Box {
  const placed = circles.map((c) => ({ ...rotate(c, turn), r: c.r }));
  return {
    left: Math.min(...placed.map((c) => c.x - c.r)),
    top: Math.min(...placed.map((c) => c.y - c.r)),
    right: Math.max(...placed.map((c) => c.x + c.r)),
    bottom: Math.max(...placed.map((c) => c.y + c.r)),
  };
}

export const include = (box: Box, p: Vec): Box => ({
  left: Math.min(box.left, p.x),
  top: Math.min(box.top, p.y),
  right: Math.max(box.right, p.x),
  bottom: Math.max(box.bottom, p.y),
});

/**
 * The part of the drawing worth looking at: all the circles, and each dot that
 * can be reached without shrinking the circles to specks.
 */
export function worthSeeing(circles: readonly Circle[], dots: readonly Vec[], aspect: number, turn = 0): Box {
  const span = (box: Box) => Math.max((box.right - box.left) / aspect, box.bottom - box.top);
  let box = boxAround(circles, turn);
  const closest = span(box);
  const centre = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  const away = (p: Vec) => Math.hypot(p.x - centre.x, p.y - centre.y);
  for (const dot of dots.map((p) => rotate(p, turn)).sort((a, b) => away(a) - away(b))) {
    const wider = include(box, dot);
    if (span(wider) * 0.36 < closest) box = wider;
  }
  return box;
}

/** Pixels to keep clear along each edge of the stage. */
export interface Margins {
  top: number;
  bottom: number;
  sides: number;
}

/** Centre `box` in the part of the stage that is left inside the margins. */
export function fit(box: Box, size: Size, { top, bottom, sides }: Margins, turn = 0): Camera {
  const room = (length: number, taken: number) => Math.max(length - taken, length * 0.4);
  const zoom = Math.min(
    room(size.width, sides * 2) / (box.right - box.left),
    room(size.height, top + bottom) / (box.bottom - box.top),
  );
  const centre = { x: (box.left + box.right) / 2, y: (box.top + box.bottom - (top - bottom) / zoom) / 2 };
  return { ...rotate(centre, -turn), zoom, turn };
}

/** The view the drawing starts in. It holds the example scene with its dots. */
export const homeBox = (wide: boolean): Box =>
  wide ? { left: -10, top: -7.4, right: 10, bottom: 7.4 } : { left: -7.4, top: -10, right: 7.4, bottom: 10 };

/** Change zoom while keeping the grid position under `anchor` where it is. */
export function zoomAt(camera: Camera, size: Size, anchor: Vec, factor: number): Camera {
  const next = { ...camera, zoom: Math.min(400, Math.max(2, camera.zoom * factor)) };
  const fixed = toGrid(camera, size, anchor);
  return { ...next, ...add(camera, sub(fixed, toGrid(next, size, anchor))) };
}

/** Points from the line towards the circles. They are always all on the same side of it. */
export function skyward({ through, direction }: MongeLine, circles: readonly Circle[]): Vec {
  const normal = { x: -direction.y, y: direction.x };
  const sum = circles.reduce((total, c) => total + (c.x - through.x) * normal.x + (c.y - through.y) * normal.y, 0);
  return sum < 0 ? scale(normal, -1) : normal;
}

/** The turn that lays the line level with the circles above it. */
export function levelTurn(line: MongeLine, circles: readonly Circle[]): number {
  const up = skyward(line, circles);
  return nearestTurn(-Math.PI / 2 - Math.atan2(up.y, up.x), 0);
}

/** The same angle, written as the one closest to `to`, so turning never takes the long way round. */
export const nearestTurn = (angle: number, to: number): number =>
  angle - Math.round((angle - to) / (2 * Math.PI)) * 2 * Math.PI;
