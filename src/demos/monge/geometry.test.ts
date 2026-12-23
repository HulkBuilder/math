import { add, cross, distance, sub, type Vec } from '../../base/maths/plane';
import { describe, expect, it } from 'vitest';
import { type Circles, crossingOf, moveDot, moveLine, PAIR_IDS, type PairId, solveMonge, wrapPair } from './geometry';
import { randomCircles, scene, snapRadius } from './scenes';
import fixtures from './reference.json';

const cases = fixtures as { circles: Circles; dots: Record<PairId, Vec | null> }[];
const closeTo = (actual: Vec, expected: Vec) =>
  expect(distance(actual, expected) / Math.max(1, Math.hypot(expected.x, expected.y))).toBeLessThan(1e-9);

describe('against the high-precision answers from Python', () => {
  it('finds every dot, by formula and by crossing the drawn lines', () => {
    for (const { circles, dots } of cases) {
      for (const id of PAIR_IDS) {
        const wrap = wrapPair(circles, id);
        const expected = dots[id];
        if (!expected) {
          expect(wrap.kind).toBe('parallel');
          expect(wrap.point).toBeNull();
          continue;
        }
        expect(wrap.kind).toBe('meet');
        closeTo(wrap.point!, expected);
        closeTo(crossingOf(wrap.tangents!)!, expected);
      }
    }
  });

  it('puts the third dot on the line every time', () => {
    const gaps = cases.map(({ circles }) => solveMonge(circles).gap).filter((gap) => gap !== null);
    expect(gaps.length).toBeGreaterThan(150);
    expect(Math.max(...gaps)).toBeLessThan(5e-6);
  });
});

describe('tangent lines', () => {
  it('touch each circle once, at a right angle to the radius', () => {
    const circles = scene('example', false);
    for (const id of PAIR_IDS) {
      const { larger, smaller, tangents } = wrapPair(circles, id);
      for (const { onLarger, onSmaller } of tangents!) {
        const along = sub(onSmaller, onLarger);
        for (const [touch, circle] of [
          [onLarger, circles[larger]],
          [onSmaller, circles[smaller]],
        ] as const) {
          const radius = sub(touch, circle);
          expect(Math.hypot(radius.x, radius.y)).toBeCloseTo(circle.r, 12);
          expect(radius.x * along.x + radius.y * along.y).toBeCloseTo(0, 10);
        }
      }
    }
  });
});

describe('special cases', () => {
  it('two circles of the same size: the line runs parallel to their tangents', () => {
    const { wraps, line } = solveMonge(scene('same-size', false));
    expect(wraps.AB.kind).toBe('parallel');
    expect(cross(line!.direction, wraps.AB.direction)).toBeCloseTo(0, 12);
  });

  it('three circles of the same size: no dots and no line', () => {
    const { line, gap } = solveMonge({ A: { x: 0, y: 0, r: 1 }, B: { x: 5, y: 0, r: 1 }, C: { x: 0, y: 5, r: 1 } });
    expect(line).toBeNull();
    expect(gap).toBeNull();
  });

  it('all dots on one spot: keeps the previous direction', () => {
    const { line } = solveMonge(scene('one-spot', true), { x: 0, y: 1 });
    expect(line).toMatchObject({ oneSpot: true, direction: { x: 0, y: 1 } });
    closeTo(line!.through, { x: 9, y: 0 });
  });

  it('one circle inside another: no tangents, but the dot is still on the line', () => {
    const { wraps, gap } = solveMonge(scene('nested', false));
    expect(wraps.AC.kind).toBe('nested');
    expect(wraps.AC.tangents).toBeNull();
    expect(gap).toBeLessThan(1e-9);
  });

  it('never produces NaN when circles share a centre', () => {
    for (const r of [1, 2]) {
      const { wraps } = solveMonge({ A: { x: 0, y: 0, r: 1 }, B: { x: 0, y: 0, r }, C: { x: 4, y: 1, r: 3 } });
      expect(JSON.stringify(wraps)).not.toMatch(/NaN|Infinity/);
      expect(Number.isNaN(wraps.AB.direction.x)).toBe(false);
    }
  });
});

describe('dragging', () => {
  const circles = scene('example', true);

  it('a dragged dot lands exactly where it is dropped', () => {
    for (const id of PAIR_IDS) {
      const target = { x: 7, y: -3 };
      closeTo(wrapPair(moveDot(circles, id, target), id).point!, target);
    }
  });

  it('a dragged line moves every dot by the same amount and keeps the largest circle still', () => {
    const by = { x: 1.5, y: -2.25 };
    const moved = moveLine(circles, by);
    expect(moved.A).toEqual(circles.A);
    for (const id of PAIR_IDS) {
      closeTo(wrapPair(moved, id).point!, add(wrapPair(circles, id).point!, by));
    }
  });
});

describe('scenes', () => {
  it('snaps radii so that equal sizes are exactly equal', () => {
    expect(snapRadius(2.2000001)).toBe(snapRadius(2.24));
    expect(snapRadius(99)).toBe(4);
    expect(snapRadius(0)).toBe(0.5);
  });

  it('random circles always give three visible dots', () => {
    for (let i = 0; i < 100; i++) {
      const { wraps, line } = solveMonge(randomCircles(i % 2 === 0));
      expect(line?.oneSpot).toBe(false);
      for (const id of PAIR_IDS) expect(wraps[id].kind).toBe('meet');
    }
  });
});
