/** The three points to aim at, and where your dot is compared with them. */
import { type Decimal, fromScreen, nearest, ONE, onScreen, placeOf, rootOf } from '../../base/maths/exact';

/** Zoom 100 is a googol times closer. The dot then has 101 digits, well inside what exact.ts can hold. */
export const DEEPEST = 100;

export const TARGETS = {
  half: ONE / 2n,
  third: ONE / 3n,
  root: rootOf(2n),
} as const;
export type Target = keyof typeof TARGETS;
export const isTarget = (name: unknown): name is Target => typeof name === 'string' && Object.hasOwn(TARGETS, name);

/** How far the dot is from the point, exactly. */
export const gapTo = (target: Target, dot: Decimal): bigint => placeOf(dot) - TARGETS[target];

/** True only when nothing at all is left over. */
export const onTheDot = (target: Target, dot: Decimal): boolean => gapTo(target, dot) === 0n;

/** How far right of the point the dot is, in squares on screen. */
export const missed = (target: Target, dot: Decimal, zoom: number): number => onScreen(gapTo(target, dot), zoom);

/** The best dot there is with this many digits. */
export const bestDot = (target: Target, digits: number): Decimal => nearest(TARGETS[target], digits);

/** The dot with this many digits that is closest to a spot on screen. */
export const dotAt = (target: Target, offset: number, zoom: number, digits: number): Decimal =>
  nearest(fromScreen(TARGETS[target], offset, zoom), digits);
