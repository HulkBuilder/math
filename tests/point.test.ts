import { describe, expect, it } from 'vitest';
import { DEEPEST, dotAt, isTarget, missed, moveBy, nearest, onTheDot, rules, TARGETS, type Target, ticks, wholeRoot, write, writeGap } from '../src/demos/point/number';

const ROOT = '1.41421356237309504880168872420969807856967187537694807317667973799073247846210703885038753432764157273';
const all = Object.keys(TARGETS) as Target[];

describe('exact places', () => {
  it('knows the digits of √2, far past an ordinary number', () => {
    expect(write(dotAt('root', 0, 0, 100)).slice(0, 100)).toBe(ROOT.slice(0, 100));
    expect(wholeRoot(99n)).toBe(9n);
    expect(wholeRoot(100n)).toBe(10n);
  });

  it('writes addresses out in full', () => {
    expect(write({ steps: 33n, digits: 2 })).toBe('0.33');
    expect(write({ steps: -5n, digits: 2 })).toBe('−0.05');
    expect(write({ steps: 30n, digits: 1 })).toBe('3.0');
    expect(write(moveBy(nearest('half', 1), 1))).toBe('0.6');
  });

  it('hits one half and never the others, at every depth', () => {
    for (let digits = 1; digits <= DEEPEST + 1; digits++) {
      expect(onTheDot('half', nearest('half', digits))).toBe(true);
      expect(onTheDot('third', nearest('third', digits))).toBe(false);
      expect(onTheDot('root', nearest('root', digits))).toBe(false);
    }
  });

  it('looks right where it is placed, and off after coming closer', () => {
    for (const target of all) {
      for (const level of [0, 1, 7, 16, 40, DEEPEST]) {
        const dot = nearest(target, level + 1);
        expect(Math.abs(missed(target, dot, level))).toBeLessThanOrEqual(0.05);
        expect(missed(target, dot, level + 1)).toBeCloseTo(missed(target, dot, level) * 10, 9);
      }
    }
    expect(missed('third', nearest('third', 1), 1)).toBeCloseTo(-1 / 3, 9);
  });

  it('turns a spot on screen into the closest address and back', () => {
    for (const target of all) {
      for (const zoom of [0, 2.4, 33.7, 99.5]) {
        for (const offset of [-4, -0.31, 0, 2.77]) {
          const digits = Math.round(zoom) + 1;
          expect(Math.abs(missed(target, dotAt(target, offset, zoom, digits), zoom) - offset)).toBeLessThanOrEqual(0.51 * 10 ** (zoom - digits));
        }
      }
    }
  });

  it('writes the distance left in a way that can be read', () => {
    expect(writeGap('third', { steps: 30n, digits: 1 })).toBe('2.67');
    expect(writeGap('third', nearest('third', 2))).toBe('0.00333');
    expect(writeGap('third', nearest('third', 101))).toBe('0.000…333 (101 zeros)');
    expect(writeGap('half', nearest('half', 9))).toBe('0');
    expect(writeGap('root', nearest('root', 3))).toBe('0.000214');
  });

  it('rules the sheet without a jump as the zoom passes a whole step', () => {
    for (const target of all) {
      const before = rules(target, 6.999999);
      const after = rules(target, 7);
      expect(before[1]!.gap).toBeCloseTo(after[0]!.gap, 3);
      expect(before[1]!.phase).toBeCloseTo(after[0]!.phase, 9);
    }
    const marks = ticks('third', 5, 5);
    expect(marks.find((mark) => Math.abs(mark.x + 1 / 3) < 1e-6)?.label).toBe('3');
    expect(new Set(marks.map((mark) => mark.x.toFixed(6))).size).toBe(marks.length);
  });

  it('only takes known targets', () => {
    expect(isTarget('root')).toBe(true);
    expect(isTarget('toString')).toBe(false);
    expect(isTarget(undefined)).toBe(false);
  });
});
