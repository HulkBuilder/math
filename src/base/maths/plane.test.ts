import { expect, it } from 'vitest';
import { add, cross, crossing, distance, dot, mix, rotate, scale, sub, unit } from './plane';

const a = { x: 3, y: 4 };
const b = { x: -1, y: 2 };

it('adds, takes away and measures', () => {
  expect(add(a, b)).toEqual({ x: 2, y: 6 });
  expect(sub(a, b)).toEqual({ x: 4, y: 2 });
  expect(distance(a, { x: 0, y: 0 })).toBe(5);
  expect(mix(a, b, 0.5)).toEqual({ x: 1, y: 3 });
  expect(dot(a, b)).toBe(5);
  expect(cross(a, scale(a, 7))).toBe(0);
});

it('turns and shortens', () => {
  const turned = rotate({ x: 1, y: 0 }, Math.PI / 2);
  expect(distance(turned, { x: 0, y: 1 })).toBeLessThan(1e-12);
  expect(distance(unit(a)!, { x: 0.6, y: 0.8 })).toBeLessThan(1e-12);
  expect(unit({ x: 0, y: 0 })).toBeNull();
});

it('finds where two lines cross', () => {
  expect(crossing({ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 4 }, { x: 4, y: 0 })).toEqual({ x: 2, y: 2 });
  expect(crossing({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 2 })).toBeNull();
});
