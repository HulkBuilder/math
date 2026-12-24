/**
 * A triangle with a square on each side, and the cut that turns the two small
 * squares into the big one. No drawing code.
 *
 * The long side always has length 1 here, with its middle at 0, so the drawing
 * fits the stage whatever the numbers are. y points down, like the screen.
 */
import { add, cross, distance, dot, mix, rotate, scale, sub, unit, type Vec } from '../../base/maths/plane';

/** P is the corner on the circle. Q and R are the ends of the long side. */
export const CORNERS = ['P', 'Q', 'R'] as const;
export type Corner = (typeof CORNERS)[number];
export type Triangle = Record<Corner, Vec>;

/** The triangle as the visitor holds it. */
export interface Shape {
  /** How far the long side is turned, in radians. */
  turn: number;
  /** P, seen with the long side lying level. It is always above it, so y is negative. */
  apex: Vec;
}

/** The two small squares are on PQ and PR, the big one is on QR. */
export type Side = 'PQ' | 'PR' | 'QR';

/** A square on a side of the triangle, facing away from it. */
export interface Tile {
  /** One corner on the triangle, with the ways its edges run. */
  from: Vec;
  along: Vec;
  out: Vec;
  size: number;
}

export interface Piece {
  side: 'PQ' | 'PR';
  corners: Vec[];
  /** Slide it this far, without turning, and it is in its place in the big square. */
  by: Vec;
}

/** The least and most P may lean to one side, so that no square shrinks to nothing. */
const LEAST = 0.22;
const LOW = 0.14;
const FAR = 0.72;

const quarter = ({ x, y }: Vec): Vec => ({ x: -y, y: x });

export function triangle({ turn, apex }: Shape): Triangle {
  const half = rotate({ x: 0.5, y: 0 }, turn);
  return { P: rotate(apex, turn), Q: scale(half, -1), R: half };
}

/** P on the circle, at this angle around the middle. 0 is at R and π is at Q. */
export const onCircle = (angle: number): Vec => ({ x: Math.cos(angle) / 2, y: -Math.sin(angle) / 2 });
export const angleOf = (apex: Vec): number => Math.atan2(-apex.y, apex.x);

/** The nearest place on the circle where P may be. */
export function keepOnCircle(apex: Vec): Vec {
  // Below the long side there is no angle to keep, so take the nearer end.
  const angle = apex.y > 0 ? (apex.x > 0 ? 0 : Math.PI) : angleOf(apex);
  return onCircle(Math.min(Math.PI - LEAST, Math.max(LEAST, angle)));
}

/** The nearest place for a loose P. Closer to the circle than `catches`, it lands on it. */
export function keepInReach(apex: Vec, catches: number): Vec {
  const raised = { x: apex.x, y: Math.min(-LOW, apex.y) };
  const far = Math.hypot(raised.x, raised.y);
  if (Math.abs(far - 0.5) < catches) return keepOnCircle(raised);
  return far > FAR ? scale(raised, FAR / far) : raised;
}

/** On the circle means a right angle. Places there are made by `onCircle`, so only rounding can differ. */
export const isRight = (apex: Vec): boolean => Math.abs(Math.hypot(apex.x, apex.y) - 0.5) < 1e-9;

export function tile(from: Vec, to: Vec, inside: Vec): Tile {
  const along = unit(sub(to, from))!;
  const turned = quarter(along);
  const out = dot(turned, sub(inside, from)) > 0 ? scale(turned, -1) : turned;
  return { from, along, out, size: distance(from, to) };
}

export function tiles({ P, Q, R }: Triangle): Record<Side, Tile> {
  return { PQ: tile(P, Q, R), PR: tile(P, R, Q), QR: tile(Q, R, P) };
}

/** A place on a tile: this far along the triangle's side, and this far out from it. */
export const onTile = ({ from, along, out }: Tile, a: number, b: number): Vec => add(from, add(scale(along, a), scale(out, b)));

/** And back again. */
export const within = ({ from, along, out }: Tile, at: Vec): Vec => {
  const way = sub(at, from);
  return { x: dot(way, along), y: dot(way, out) };
};

/** Corners in order round the edge. `grown` is how much of it has come out, 0 to 1. */
export const outline = (square: Tile, grown = 1): Vec[] => [
  onTile(square, 0, 0),
  onTile(square, square.size, 0),
  onTile(square, square.size, square.size * grown),
  onTile(square, 0, square.size * grown),
];

/** The three edges that do not touch the triangle, for the empty place a square leaves behind. */
export const emptied = (square: Tile): Vec[] => {
  const [a, b, c, d] = outline(square) as [Vec, Vec, Vec, Vec];
  return [b, c, d, a];
};

export const middle = (square: Tile): Vec => onTile(square, square.size / 2, square.size / 2);

/**
 * Henry Perigal's cut. Two straight cuts through the middle of the larger small
 * square, one in the direction of the long side and one square to it, make four
 * equal pieces. They go into the corners of the big square, and the smallest
 * square fills the hole they leave. This needs a right angle at P.
 */
export function pieces(corners: Triangle): Piece[] {
  const { PQ, PR, QR } = tiles(corners);
  const [larger, side, smaller, other] = PQ.size > PR.size ? ([PQ, 'PQ', PR, 'PR'] as const) : ([PR, 'PR', PQ, 'PQ'] as const);
  const centre = middle(larger);
  const goal = middle(QR);
  const half = QR.size / 2;
  // The cut and the first diagonal are less than a quarter turn apart, and turn together.
  let cut = dot(QR.along, larger.along) < 0 ? scale(QR.along, -1) : QR.along;
  let corner = scale(add(larger.along, quarter(larger.along)), larger.size / 2);
  const parts: Piece[] = [{ side: other, corners: outline(smaller), by: sub(goal, middle(smaller)) }];
  for (let i = 0; i < 4; i++) {
    const next = quarter(cut);
    parts.push({
      side,
      corners: [centre, add(centre, scale(cut, half)), add(centre, corner), add(centre, scale(next, half))],
      // Its square corner in the middle becomes a corner of the big square.
      by: sub(sub(goal, scale(add(cut, next), half)), centre),
    });
    cut = next;
    corner = quarter(corner);
  }
  return parts;
}

export function area(corners: readonly Vec[]): number {
  let twice = 0;
  corners.forEach((corner, i) => (twice += cross(corner, corners[(i + 1) % corners.length]!)));
  return Math.abs(twice) / 2;
}

/** The part of a shape without dents where `value` is at least 0. */
function keep(corners: readonly Vec[], value: (p: Vec) => number): Vec[] {
  return corners.flatMap((here, i) => {
    const next = corners[(i + 1) % corners.length]!;
    const [a, b] = [value(here), value(next)];
    const kept = a >= 0 ? [here] : [];
    if (a >= 0 !== b >= 0) kept.push(mix(here, next, a / (a - b)));
    return kept;
  });
}

/** The printed lines on a piece, one every `gap`, cut off at its edges. */
export function printed(square: Tile, corners: readonly Vec[], gap: number): [Vec, Vec][] {
  const lines: [Vec, Vec][] = [];
  for (const axis of ['x', 'y'] as const) {
    for (let at = gap; at < square.size - 1e-6; at += gap) {
      const ends: Vec[] = [];
      corners.forEach((here, i) => {
        const next = corners[(i + 1) % corners.length]!;
        const [a, b] = [within(square, here)[axis] - at, within(square, next)[axis] - at];
        if (a >= 0 !== b >= 0) ends.push(mix(here, next, a / (a - b)));
      });
      if (ends.length === 2) lines.push([ends[0]!, ends[1]!]);
    }
  }
  return lines;
}

/** Every second little square on a piece, like a chessboard. */
export function patches(square: Tile, corners: readonly Vec[], gap: number): Vec[][] {
  const cells: Vec[][] = [];
  const count = Math.ceil(square.size / gap - 1e-6);
  for (let row = 0; row < count; row++) {
    const strip = keep(
      keep(corners, (p) => within(square, p).y - row * gap),
      (p) => (row + 1) * gap - within(square, p).y,
    );
    if (strip.length < 3) continue;
    for (let column = row % 2; column < count; column += 2) {
      const cell = keep(
        keep(strip, (p) => within(square, p).x - column * gap),
        (p) => (column + 1) * gap - within(square, p).x,
      );
      if (cell.length > 2 && area(cell) > 1e-9) cells.push(cell);
    }
  }
  return cells;
}

/**
 * How much each square holds, in hundredths, for a long side of √`big`.
 * With a right angle, what is not in one small square is in the other. Using
 * that, instead of rounding both, keeps the sum on the screen exactly right.
 */
export function contents({ P, Q, R }: Triangle, big: number, right: boolean): Record<Side, number> {
  const all = Math.round(big * 100);
  const round = (length: number) => Math.round(length ** 2 * big * 100);
  const PQ = round(distance(P, Q));
  return { PQ, PR: right ? all - PQ : round(distance(P, R)), QR: all };
}

/** Hundredths as people write them: 9, or 6.25. */
export const written = (hundredths: number): string =>
  hundredths % 100 === 0 ? String(hundredths / 100) : (hundredths / 100).toFixed(2);
