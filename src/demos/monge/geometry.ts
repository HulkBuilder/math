/**
 * Pure geometry for Monge's theorem. No DOM, no rendering.
 * Coordinates are in grid squares, with y pointing down like the screen.
 */
export interface Vec {
  x: number;
  y: number;
}

export interface Circle extends Vec {
  r: number;
}

export const CIRCLE_IDS = ['A', 'B', 'C'] as const;
export type CircleId = (typeof CIRCLE_IDS)[number];
export type Circles = Record<CircleId, Circle>;

export const PAIR_IDS = ['AB', 'AC', 'BC'] as const;
export type PairId = (typeof PAIR_IDS)[number];
export const PAIR_MEMBERS: Record<PairId, readonly [CircleId, CircleId]> = {
  AB: ['A', 'B'],
  AC: ['A', 'C'],
  BC: ['B', 'C'],
};

/** Build a record with one entry per key, such as one per circle or per pair. */
export const mapOf = <K extends string, V>(keys: readonly K[], build: (key: K) => V): Record<K, V> =>
  Object.fromEntries(keys.map((key) => [key, build(key)])) as Record<K, V>;

/** Radii closer than this count as equal, so the two lines count as parallel. */
const SAME_SIZE = 1e-6;
/** Points closer than this count as one point. */
const SAME_SPOT = 1e-6;

export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
export const mix = (a: Vec, b: Vec, t: number): Vec => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export const distance = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
export const cross = (a: Vec, b: Vec): number => a.x * b.y - a.y * b.x;

function unit(v: Vec): Vec | null {
  const length = Math.hypot(v.x, v.y);
  return length < 1e-12 ? null : scale(v, 1 / length);
}

/** One outer tangent, given by the two places where it touches the circles. */
export interface Tangent {
  onLarger: Vec;
  onSmaller: Vec;
}

export interface Wrap {
  larger: CircleId;
  smaller: CircleId;
  /**
   * meet:     the two lines cross at `point`
   * parallel: the circles are the same size, so the lines never cross
   * nested:   one circle is inside the other, so no line touches both from
   *           outside. `point` (the centre of similarity) still exists.
   */
  kind: 'meet' | 'parallel' | 'nested';
  point: Vec | null;
  /** Unit vector from the larger circle's centre towards the smaller one's. */
  direction: Vec;
  tangents: readonly [Tangent, Tangent] | null;
}

export function wrapPair(circles: Circles, pair: PairId): Wrap {
  const [first, second] = PAIR_MEMBERS[pair];
  const larger = circles[first].r >= circles[second].r ? first : second;
  const smaller = larger === first ? second : first;
  const big = circles[larger];
  const small = circles[smaller];

  const apart = distance(big, small);
  const direction = unit(sub(small, big)) ?? { x: 1, y: 0 };
  const difference = big.r - small.r;
  const sameSize = difference < SAME_SIZE;
  const point = sameSize ? null : add(big, scale(sub(small, big), big.r / difference));

  if (apart <= difference || apart < 1e-9) {
    return { larger, smaller, kind: sameSize ? 'parallel' : 'nested', point, direction, tangents: null };
  }

  // Both touch points sit in the same direction from their centres. The angle
  // between that direction and the line of centres has cosine difference/apart.
  const cos = difference / apart;
  const sin = Math.sqrt(1 - cos * cos);
  const tangentOn = (side: 1 | -1): Tangent => {
    const normal = {
      x: direction.x * cos - direction.y * sin * side,
      y: direction.y * cos + direction.x * sin * side,
    };
    return { onLarger: add(big, scale(normal, big.r)), onSmaller: add(small, scale(normal, small.r)) };
  };

  return {
    larger,
    smaller,
    kind: sameSize ? 'parallel' : 'meet',
    point,
    direction,
    tangents: [tangentOn(1), tangentOn(-1)],
  };
}

/** Where two tangents cross, found only from their touch points. */
export function crossingOf([a, b]: readonly [Tangent, Tangent]): Vec | null {
  const da = sub(a.onSmaller, a.onLarger);
  const db = sub(b.onSmaller, b.onLarger);
  const denominator = cross(da, db);
  if (Math.abs(denominator) < 1e-12) return null;
  return add(a.onLarger, scale(da, cross(sub(b.onLarger, a.onLarger), db) / denominator));
}

export interface MongeLine {
  through: Vec;
  /** Unit vector along the line. */
  direction: Vec;
  /** All the dots landed on one spot, so many lines would fit. */
  oneSpot: boolean;
}

export interface Monge {
  wraps: Record<PairId, Wrap>;
  line: MongeLine | null;
  /**
   * Distance from the third dot to the line through the other two. The dots are
   * measured by crossing the drawn tangents, not by the formula, so this is a
   * real check. Null when there are not three separate dots.
   */
  gap: number | null;
}

/** `previousDirection` keeps the line steady when all the dots share one spot. */
export function solveMonge(circles: Circles, previousDirection?: Vec): Monge {
  const wraps = {
    AB: wrapPair(circles, 'AB'),
    AC: wrapPair(circles, 'AC'),
    BC: wrapPair(circles, 'BC'),
  };
  const dots = PAIR_IDS.flatMap((id) => {
    const { point, tangents } = wraps[id];
    return point ? [(tangents && crossingOf(tangents)) ?? point] : [];
  });

  const [first, second, third] = dots;
  if (!first || !second) return { wraps, line: null, gap: null };

  // Use the two dots that are furthest apart: that is the steadiest baseline.
  let base: readonly [Vec, Vec] = [first, second];
  let other = third;
  if (third) {
    if (distance(first, third) > distance(...base)) [base, other] = [[first, third], second];
    if (distance(second, third) > distance(...base)) [base, other] = [[second, third], first];
  }

  const along = distance(...base) > SAME_SPOT ? unit(sub(base[1], base[0])) : null;
  if (!along) {
    const fallback = { x: -wraps.AB.direction.y, y: wraps.AB.direction.x };
    return { wraps, line: { through: first, direction: previousDirection ?? fallback, oneSpot: true }, gap: null };
  }
  return {
    wraps,
    line: { through: base[0], direction: along, oneSpot: false },
    gap: other ? Math.abs(cross(along, sub(other, base[0]))) : null,
  };
}

/** Drag a dot: the larger circle of the pair stays put and the smaller one follows. */
export function moveDot(circles: Circles, pair: PairId, to: Vec): Circles {
  const { larger, smaller } = wrapPair(circles, pair);
  const big = circles[larger];
  const small = circles[smaller];
  return { ...circles, [smaller]: { ...mix(to, big, small.r / big.r), r: small.r } };
}

/**
 * Drag the whole line: the largest circle stays put and the others slide just
 * enough for every dot to move by exactly `by`.
 */
export function moveLine(circles: Circles, by: Vec): Circles {
  const largest = Math.max(circles.A.r, circles.B.r, circles.C.r);
  const slide = (c: Circle): Circle => ({ ...add(c, scale(by, 1 - c.r / largest)), r: c.r });
  return { A: slide(circles.A), B: slide(circles.B), C: slide(circles.C) };
}
