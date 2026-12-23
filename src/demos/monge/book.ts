/** The pop-up book as plain numbers: where it lies, and what lies on it. */
import type { Vec3 } from '../../lib/view3d';
import { type Size, worthSeeing } from './camera';
import { add, CIRCLE_IDS, type Circle, type MongeLine, scale, type Vec } from './geometry';
import type { Subject } from './stage';

/** Grid x is world x, grid y is world z, and height is up. */
export interface Book {
  x: number;
  y: number;
  /** Across the gutter, both pages together. */
  across: number;
  /** Along the gutter. */
  along: number;
  /** Wide stages have the gutter running away from you, tall ones from side to side. */
  wide: boolean;
}

/** How far the cover sticks out around the pages. */
export const COVER = 0.32;
/** Shadow length for something one unit tall, and the way shadows fall. */
export const SHADOW = 1.6;
export const SHADOW_WAY: Vec = { x: 0.9, y: 0.436 };

const SHAPE = 1.42;
const HOME = 20.5;

export const extent = (book: Book): { x: number; y: number } =>
  book.wide ? { x: book.across, y: book.along } : { x: book.along, y: book.across };

/** The smallest open book that holds the drawing, with room around it. */
export function bookFor({ circles, dots }: Subject, size: Size): Book {
  const wide = size.width > size.height;
  const all = CIRCLE_IDS.flatMap((id) => circles[id] ?? []);
  if (all.length < 3) return { x: 0, y: 0, across: HOME, along: HOME / SHAPE, wide };
  const ratio = wide ? SHAPE : 1 / SHAPE;
  const box = worthSeeing(all, dots, ratio);
  const pad = 1.5;
  const height = Math.max((box.right - box.left + pad * 2) / ratio, box.bottom - box.top + pad * 2);
  const across = Math.max(wide ? height * ratio : height, HOME * 0.72);
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, across, along: across / SHAPE, wide };
}

export function mixBook(a: Book, b: Book, t: number): Book {
  const blend = (from: number, to: number) => from + (to - from) * t;
  return {
    x: blend(a.x, b.x),
    y: blend(a.y, b.y),
    across: blend(a.across, b.across),
    along: blend(a.along, b.along),
    wide: b.wide,
  };
}

export function corners(book: Book, margin = 0): Vec3[] {
  const { x, y } = extent(book);
  const [w, d] = [x / 2 + margin, y / 2 + margin];
  return [
    { x: book.x - w, y: 0, z: book.y - d },
    { x: book.x + w, y: 0, z: book.y - d },
    { x: book.x + w, y: 0, z: book.y + d },
    { x: book.x - w, y: 0, z: book.y + d },
  ];
}

/** The part of the line to print: across the book, and always past every dot. */
export function lineOnBook({ through, direction }: MongeLine, book: Book, dots: readonly Vec[]): readonly [Vec, Vec] {
  const size = extent(book);
  const over = 0.75;
  let low = -Infinity;
  let high = Infinity;
  for (const axis of ['x', 'y'] as const) {
    const slope = direction[axis];
    const edges = [-1, 1].map((side) => book[axis] + side * (size[axis] / 2 + over) - through[axis]);
    if (Math.abs(slope) < 1e-9) {
      if (edges[0]! > 0 || edges[1]! < 0) [low, high] = [Infinity, -Infinity];
      continue;
    }
    const [a, b] = edges.map((edge) => edge / slope).sort((p, q) => p - q);
    low = Math.max(low, a!);
    high = Math.min(high, b!);
  }
  const places = dots.map((p) => (p.x - through.x) * direction.x + (p.y - through.y) * direction.y);
  const reach = low < high ? [low, high] : [];
  const ends = [...reach, ...places.flatMap((p) => [p - over, p + over])];
  return [add(through, scale(direction, Math.min(...ends))), add(through, scale(direction, Math.max(...ends)))];
}

/** Where a line of sight first meets a cone as tall as its circle is wide from the centre. */
export function hitCone(eye: Vec3, toward: Vec3, { x, y, r }: Circle): { t: number; height: number } | null {
  const [ox, oz, oy] = [eye.x - x, eye.z - y, r - eye.y];
  const a = toward.x ** 2 + toward.z ** 2 - toward.y ** 2;
  const b = 2 * (ox * toward.x + oz * toward.z + oy * toward.y);
  const c = ox ** 2 + oz ** 2 - oy ** 2;
  const root = b * b - 4 * a * c;
  if (root < 0) return null;
  const candidates = Math.abs(a) < 1e-9 ? [-c / b] : [(-b - Math.sqrt(root)) / (2 * a), (-b + Math.sqrt(root)) / (2 * a)];
  return (
    candidates
      .map((t) => ({ t, height: eye.y + toward.y * t }))
      .filter(({ t, height }) => t > 0 && height >= 0 && height <= r)
      .sort((p, q) => p.t - q.t)[0] ?? null
  );
}
