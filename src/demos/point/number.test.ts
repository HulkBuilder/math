import { describe, expect, it } from 'vitest';
import { moveBy, rules, ticks, wholeRoot, write, writeDistance } from '../../base/maths/exact';
import { bestDot, DEEPEST, dotAt, gapTo, isTarget, missed, onTheDot, TARGETS, type Target } from './number';
import reference from './reference.json';

const all = Object.keys(TARGETS) as Target[];

describe('exact places', () => {
  it('agrees with Python on the best decimal of every length', () => {
    for (const { target, digits, nearest } of reference) expect(write(bestDot(target as Target, digits))).toBe(nearest);
  });

  it('takes whole roots', () => {
    expect([0n, 1n, 99n, 100n, 101n].map(wholeRoot)).toEqual([0n, 1n, 9n, 10n, 10n]);
  });

  it('writes addresses out in full', () => {
    expect(write({ steps: 33n, digits: 2 })).toBe('0.33');
    expect(write({ steps: -5n, digits: 2 })).toBe('−0.05');
    expect(write({ steps: 30n, digits: 1 })).toBe('3.0');
    expect(write(moveBy(bestDot('half', 1), 1))).toBe('0.6');
  });

  it('hits one half and never the others, at every depth', () => {
    for (let digits = 1; digits <= DEEPEST + 1; digits++) {
      expect(onTheDot('half', bestDot('half', digits))).toBe(true);
      expect(onTheDot('third', bestDot('third', digits))).toBe(false);
      expect(onTheDot('root', bestDot('root', digits))).toBe(false);
    }
  });

  it('looks right where it is placed, and off after coming closer', () => {
    for (const target of all) {
      for (const level of [0, 1, 7, 16, 40, DEEPEST]) {
        const dot = bestDot(target, level + 1);
        expect(Math.abs(missed(target, dot, level))).toBeLessThanOrEqual(0.05);
        expect(missed(target, dot, level + 1)).toBeCloseTo(missed(target, dot, level) * 10, 9);
      }
    }
    expect(missed('third', bestDot('third', 1), 1)).toBeCloseTo(-1 / 3, 9);
  });

  it('turns a spot on screen into the closest address and back', () => {
    for (const target of all) {
      for (const zoom of [0, 2.4, 33.7, 99.5]) {
        for (const offset of [-4, -0.31, 0, 2.77]) {
          const digits = Math.round(zoom) + 1;
          expect(Math.abs(missed(target, dotAt(target, offset, zoom, digits), zoom) - offset)).toBeLessThanOrEqual(
            0.51 * 10 ** (zoom - digits),
          );
        }
      }
    }
  });

  it('writes the distance left in a way that can be read', () => {
    expect(writeDistance(gapTo('third', { steps: 30n, digits: 1 }))).toBe('2.67');
    expect(writeDistance(gapTo('third', bestDot('third', 2)))).toBe('0.00333');
    expect(writeDistance(gapTo('third', bestDot('third', 101)))).toBe('0.000…333 (101 zeros)');
    expect(writeDistance(gapTo('half', bestDot('half', 9)))).toBe('0');
    expect(writeDistance(gapTo('root', bestDot('root', 3)))).toBe('0.000214');
  });

  it('rules the sheet without a jump as the zoom passes a whole step', () => {
    for (const target of all) {
      const before = rules(TARGETS[target], 6.999999);
      const after = rules(TARGETS[target], 7);
      expect(before[1]!.gap).toBeCloseTo(after[0]!.gap, 3);
      expect(before[1]!.phase).toBeCloseTo(after[0]!.phase, 9);
    }
    const marks = ticks(TARGETS.third, 5, 5);
    expect(marks.find((mark) => Math.abs(mark.x + 1 / 3) < 1e-6)?.label).toBe('3');
    expect(new Set(marks.map((mark) => mark.x.toFixed(6))).size).toBe(marks.length);
  });

  it('only takes known targets', () => {
    expect(isTarget('root')).toBe(true);
    expect(isTarget('toString')).toBe(false);
    expect(isTarget(undefined)).toBe(false);
  });
});
