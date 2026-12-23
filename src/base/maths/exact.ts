/**
 * Places on a line as exact whole numbers, for zooming in as far as you like.
 *
 * An ordinary computer number is full after about 16 digits. Here every place
 * is a BigInt that counts steps of one over 10^PLACES. Only the distance to the
 * middle of the view, in squares on screen, ever becomes an ordinary number.
 *
 * Zoom 0 shows one square as one unit. Each whole step is ten times closer.
 */
export const PLACES = 130;
export const ONE = 10n ** BigInt(PLACES);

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

/** The square root of a whole number, as an exact place. */
export const rootOf = (n: bigint): bigint => wholeRoot(n * ONE * ONE);

/** A place written with a fixed number of digits: `steps` steps of 10^-digits. */
export interface Decimal {
  steps: bigint;
  digits: number;
}

export const placeOf = ({ steps, digits }: Decimal): bigint => steps * power(PLACES - digits);

export const samePlace = (a: Decimal, b: Decimal): boolean => placeOf(a) === placeOf(b);

/** The closest decimal with this many digits. */
export function nearest(place: bigint, digits: number): Decimal {
  const step = power(PLACES - digits);
  return { steps: (place + (place < 0n ? -step : step) / 2n) / step, digits };
}

export const moveBy = ({ steps, digits }: Decimal, by: number): Decimal => ({ steps: steps + BigInt(by), digits });

/** An exact distance as an ordinary number of squares on screen, at this zoom. */
export const onScreen = (distance: bigint, zoom: number): number => Number(distance) / 10 ** (PLACES - zoom);

/** The exact place this many squares right of `centre` on screen. */
export function fromScreen(centre: bigint, offset: number, zoom: number): bigint {
  const whole = Math.floor(zoom);
  return centre + BigInt(Math.round((offset / 10 ** (zoom - whole)) * 1e9)) * power(PLACES - whole - 9);
}

/** The digits, written out: −0.25 */
export function write({ steps, digits }: Decimal): string {
  const size = (steps < 0n ? -steps : steps).toString().padStart(digits + 1, '0');
  const whole = size.slice(0, size.length - digits);
  return `${steps < 0n ? '−' : ''}${whole}${digits ? `.${size.slice(size.length - digits)}` : ''}`;
}

/** A distance, rounded to three telling digits, with the zeros in front counted. */
export function writeDistance(distance: bigint): string {
  if (distance === 0n) return '0';
  const size = distance < 0n ? -distance : distance;
  const round = (step: bigint) => (size + step / 2n) / step;
  if (size >= ONE) return (Number(round(ONE / 100n)) / 100).toFixed(2);
  let zeros = PLACES - size.toString().length;
  let telling = round(power(PLACES - zeros - 3)).toString();
  // 0.0999… rounds up to 0.100, which has one zero fewer.
  if (telling.length > 3) [zeros, telling] = [zeros - 1, '100'];
  return zeros <= 7 ? `0.${'0'.repeat(zeros)}${telling}` : `0.000…${telling} (${zeros} zeros)`;
}

/** One mark on a ruler. */
export interface Tick {
  /** Squares on screen, right of the centre. */
  x: number;
  /** Its last digit, or the whole number for the coarsest marks. */
  label: string;
  /** Squares on screen between marks of this kind. */
  gap: number;
}

/** Marks for every size of step that can be seen, from `-reach` to `reach` squares. */
export function ticks(centre: bigint, zoom: number, reach: number): Tick[] {
  const found: Tick[] = [];
  const finest = Math.floor(zoom) + 1;
  for (let digits = Math.max(0, finest - 2); digits <= finest; digits++) {
    const gap = 10 ** (zoom - digits);
    if (gap < 0.4) continue;
    const { steps } = nearest(centre, digits);
    const count = Math.ceil(reach / gap);
    for (let i = -count; i <= count; i++) {
      const at = steps + BigInt(i);
      // Every tenth mark belongs to the next size up.
      if (digits > 0 && at % 10n === 0n) continue;
      const x = onScreen(placeOf({ steps: at, digits }) - centre, zoom);
      if (Math.abs(x) > reach) continue;
      const size = at < 0n ? -at : at;
      found.push({ x, gap, label: digits ? (size % 10n).toString() : `${at < 0n ? '−' : ''}${size}` });
    }
  }
  return found;
}

/** Ruled squares of one size: the gap between lines, and where they fall, 0 to 1. */
export interface Rule {
  gap: number;
  phase: number;
}

/** Squares in three sizes that take over from one another, so a zoom never ends. */
export function rules(centre: bigint, zoom: number): Rule[] {
  const coarse = Math.floor(zoom) - 1;
  return [0, 1, 2].map((i) => {
    const digits = coarse + i;
    const one = power(PLACES - digits);
    return { gap: 10 ** (zoom - digits), phase: Number(((((centre % one) + one) % one) * power(17)) / one) / 1e17 };
  });
}

/** How strongly to draw squares of this size: nothing when tiny, full when large. */
export const strength = (gap: number): number => Math.min(1, Math.max(0, (Math.log10(gap) + 1) / 1.6));
