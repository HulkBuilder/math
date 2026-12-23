import type { Circle, Vec } from './geometry';

export interface Size {
  width: number;
  height: number;
}

/** (x, y) is the grid position at the middle of the stage; zoom is pixels per square. */
export interface Camera extends Vec {
  zoom: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const toScreen = (camera: Camera, size: Size, p: Vec): Vec => ({
  x: size.width / 2 + (p.x - camera.x) * camera.zoom,
  y: size.height / 2 + (p.y - camera.y) * camera.zoom,
});

export const toGrid = (camera: Camera, size: Size, p: Vec): Vec => ({
  x: camera.x + (p.x - size.width / 2) / camera.zoom,
  y: camera.y + (p.y - size.height / 2) / camera.zoom,
});

export const boxAround = (circles: readonly Circle[]): Box => ({
  left: Math.min(...circles.map((c) => c.x - c.r)),
  top: Math.min(...circles.map((c) => c.y - c.r)),
  right: Math.max(...circles.map((c) => c.x + c.r)),
  bottom: Math.max(...circles.map((c) => c.y + c.r)),
});

export const include = (box: Box, p: Vec): Box => ({
  left: Math.min(box.left, p.x),
  top: Math.min(box.top, p.y),
  right: Math.max(box.right, p.x),
  bottom: Math.max(box.bottom, p.y),
});

/** Pixels to keep clear along each edge of the stage. */
export interface Margins {
  top: number;
  bottom: number;
  sides: number;
}

/** Centre `box` in the part of the stage that is left inside the margins. */
export function fit(box: Box, size: Size, { top, bottom, sides }: Margins): Camera {
  const room = (length: number, taken: number) => Math.max(length - taken, length * 0.4);
  const zoom = Math.min(
    room(size.width, sides * 2) / (box.right - box.left),
    room(size.height, top + bottom) / (box.bottom - box.top),
  );
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom - (top - bottom) / zoom) / 2, zoom };
}

/** The view the drawing starts in. It holds the example scene with its dots. */
export const homeBox = (wide: boolean): Box =>
  wide ? { left: -10, top: -7.4, right: 10, bottom: 7.4 } : { left: -7.4, top: -10, right: 7.4, bottom: 10 };

/** Change zoom while keeping the grid position under `anchor` where it is. */
export function zoomAt(camera: Camera, size: Size, anchor: Vec, factor: number): Camera {
  const zoom = Math.min(400, Math.max(2, camera.zoom * factor));
  const fixed = toGrid(camera, size, anchor);
  return {
    x: fixed.x - (anchor.x - size.width / 2) / zoom,
    y: fixed.y - (anchor.y - size.height / 2) / zoom,
    zoom,
  };
}
