/**
 * Places on the line, as exact whole numbers.
 *
 * An ordinary computer number is full after about 16 digits, and this demo
 * zooms in a hundred times. So every place is a BigInt that counts steps of
 * one over 10^PLACES. Only the distance to the point, measured in squares on
 * screen, is ever turned into an ordinary number.
 */
export const PLACES = 130;
/** Zoom 100 is a googol times closer. The dot then has 101 digits, well inside PLACES. */
export const DEEPEST = 100;
const ONE = 10n ** BigInt(PLACES);

const power = (n: number): bigint => 10n ** BigInt(n);

/** The whole part of a square root, by Newton's method. */
export function wholeRoot(n: bigint): bigint {
  if (n < 2n) return n;
  let guess = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const next = (guess + n / guess) >> 1n;
    if (next >= guess) return guess;
    guess = next;
  }
}

export const TARGETS = {
  half: ONE / 2n,
  third: ONE / 3n,
  root: wholeRoot(2n * ONE * ONE),
} as const;
export type Target = keyof typeof TARGETS;
export const isTarget = (name: unknown): name is Target => typeof name === 'string' && Object.hasOwn(TARGETS, name);

/** A dot with a written address: `steps` steps of 10^-digits. */
export interface Dot {
  steps: bigint;
  digits: number;
}

const place = ({ steps, digits }: Dot): bigint => steps * power(PLACES - digits);

/** The closest address with this many digits. */
export function nearest(target: Target, digits: number): Dot {
  const step = power(PLACES - digits);
  return { steps: (TARGETS[target] + step / 2n) / step, digits };
}

export const samePlace = (a: Dot, b: Dot): boolean => place(a) === place(b);

/** True only when nothing at all is left over. */
export const onTheDot = (target: Target, dot: Dot): boolean => place(dot) === TARGETS[target];

/** An exact distance as an ordinary number of squares on screen, at this zoom. */
const onScreen = (distance: bigint, zoom: number): number => Number(distance) / 10 ** (PLACES - zoom);

/** How far right of the point the dot is, in squares on screen. */
export const missed = (target: Target, dot: Dot, zoom: number): number => onScreen(place(dot) - TARGETS[target], zoom);

/** The dot with this many digits that is closest to a spot on screen. */
export function dotAt(target: Target, offset: number, zoom: number, digits: number): Dot {
  const whole = Math.floor(zoom);
  const fine = 1e9;
  const from = BigInt(Math.round((offset / 10 ** (zoom - whole)) * fine)) * power(PLACES - whole - 9);
  const step = power(PLACES - digits);
  const at = TARGETS[target] + from;
  const half = at < 0n ? -step / 2n : step / 2n;
  return { steps: (at + half) / step, digits };
}

export const moveBy = ({ steps, digits }: Dot, by: number): Dot => ({ steps: steps + BigInt(by), digits });

/** The address, written out: -0.25 */
export function write({ steps, digits }: Dot): string {
  const size = (steps < 0n ? -steps : steps).toString().padStart(digits + 1, '0');
  const whole = size.slice(0, size.length - digits);
  return `${steps < 0n ? '−' : ''}${whole}${digits ? `.${size.slice(size.length - digits)}` : ''}`;
}

/** The distance left, rounded to three telling digits, with the zeros in front counted. */
export function writeGap(target: Target, dot: Dot): string {
  const gap = place(dot) - TARGETS[target];
  if (gap === 0n) return '0';
  const size = gap < 0n ? -gap : gap;
  const round = (step: bigint) => (size + step / 2n) / step;
  if (size >= ONE) return (Number(round(ONE / 100n)) / 100).toFixed(2);
  let zeros = PLACES - size.toString().length;
  let telling = round(power(PLACES - zeros - 3)).toString();
  // 0.0999… rounds up to 0.100, which has one zero fewer.
  if (telling.length > 3) [zeros, telling] = [zeros - 1, '100'];
  return zeros <= 7 ? `0.${'0'.repeat(zeros)}${telling}` : `0.000…${telling} (${zeros} zeros)`;
}

/** One mark on the ruler. */
export interface Tick {
  /** Squares on screen, right of the point. */
  x: number;
  /** Its last digit, or the whole number for the coarsest marks. */
  label: string;
  /** Squares on screen between marks of this kind. */
  gap: number;
}

/** Marks for every size of step that can be seen, from `-reach` to `reach` squares. */
export function ticks(target: Target, zoom: number, reach: number): Tick[] {
  const found: Tick[] = [];
  const finest = Math.floor(zoom) + 1;
  for (let digits = Math.max(0, finest - 2); digits <= finest; digits++) {
    const gap = 10 ** (zoom - digits);
    if (gap < 0.4) continue;
    const { steps } = dotAt(target, 0, zoom, digits);
    const count = Math.ceil(reach / gap);
    for (let i = -count; i <= count; i++) {
      const at = steps + BigInt(i);
      // Every tenth mark belongs to the next size up.
      if (digits > 0 && at % 10n === 0n) continue;
      const x = missed(target, { steps: at, digits }, zoom);
      if (Math.abs(x) > reach) continue;
      const size = at < 0n ? -at : at;
      found.push({ x, gap, label: digits ? (size % 10n).toString() : `${at < 0n ? '−' : ''}${size}` });
    }
  }
  return found;
}

/** For drawing squares: the gap between lines, and where the first one falls, 0 to 1. */
export interface Rule {
  gap: number;
  phase: number;
}

/** The squares, in three sizes that take over from one another as you zoom. */
export function rules(target: Target, zoom: number): Rule[] {
  const coarse = Math.floor(zoom) - 1;
  return [0, 1, 2].map((i) => {
    const digits = coarse + i;
    const one = power(PLACES - digits);
    return { gap: 10 ** (zoom - digits), phase: Number(((TARGETS[target] % one) * power(17)) / one) / 1e17 };
  });
}

/** How strongly to draw squares of this size: nothing when tiny, full when large. */
export const strength = (gap: number): number => Math.min(1, Math.max(0, (Math.log10(gap) + 1) / 1.6));
