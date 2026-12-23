/**
 * What the stage would be as wide as, if one square on the paper were 1 cm.
 * The stage is about ten squares wide, so zoom 0 is 10 cm and each step is ten
 * times smaller. All are round sizes, good to about a factor of two.
 */
const SIZES: readonly (readonly [zoom: number, name: string])[] = [
  [0, 'your hand'],
  [1, 'a fingernail'],
  [2, 'a grain of sand'],
  [3, 'a hair'],
  [4, 'a droplet of fog'],
  [5, 'a bacterium'],
  [6, 'a virus'],
  [7, 'the skin around one cell'],
  [8, 'a sugar molecule'],
  [9, 'an atom'],
  [10, 'part of an atom'],
  [13, 'the core of a gold atom'],
  [14, 'a proton'],
  [15, 'a speck inside a proton'],
  [34, 'less than physics has a ruler for'],
];

export const sizeAt = (zoom: number): string => SIZES.findLast(([from]) => from <= Math.round(zoom))![1];

/** 1, 10, 100 … then words, then a power of ten. */
export function closer(zoom: number): string {
  const level = Math.round(zoom);
  if (level === 0) return 'nothing yet';
  if (level <= 6) return `${(10 ** level).toLocaleString('en')} times`;
  if (level === 9) return 'a billion times';
  if (level === 12) return 'a trillion times';
  if (level === 100) return 'a googol times';
  return `1 with ${level} zeros`;
}
