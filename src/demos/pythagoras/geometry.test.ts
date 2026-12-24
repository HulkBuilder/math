import { describe, expect, it } from 'vitest';
import { add, distance, dot, sub, type Vec } from '../../base/maths/plane';
import {
  area,
  contents,
  isRight,
  keepInReach,
  keepOnCircle,
  middle,
  onCircle,
  outline,
  patches,
  pieces,
  printed,
  tiles,
  triangle,
  written,
} from './geometry';
import { SHAPES, SHAPE_NAMES, shapeOf } from './shapes';
import reference from './reference.json';

const cases = reference as { angle: number; turn: number; cuts: Vec[]; hole: Vec[]; big: Vec[] }[];
const nearest = (at: Vec, among: Vec[]) => Math.min(...among.map((other) => distance(at, other)));

/** Whether a place is inside a shape without dents, and not on its edge. */
const covers = (corners: Vec[], at: Vec): boolean => {
  const sides = corners
    .map((a, i) => [a, corners[(i + 1) % 4]!] as const)
    .filter(([a, b]) => distance(a, b) > 1e-9)
    .map(([a, b]) => (b.x - a.x) * (at.y - a.y) - (b.y - a.y) * (at.x - a.x));
  return sides.every((side) => side > 0) || sides.every((side) => side < 0);
};

describe('against the high-precision answers from Python', () => {
  it('cuts the larger square in the right places, and leaves the right hole', () => {
    for (const { angle, turn, cuts, hole, big } of cases) {
      const corners = triangle({ turn, apex: onCircle(angle) });
      const [small, ...four] = pieces(corners);
      for (const piece of four) expect(nearest(piece.corners[1]!, cuts)).toBeLessThan(1e-9);
      for (const corner of small!.corners) expect(nearest(add(corner, small!.by), hole)).toBeLessThan(1e-9);
      for (const corner of outline(tiles(corners).QR)) expect(nearest(corner, big)).toBeLessThan(1e-9);
    }
  });
});

describe('the five pieces', () => {
  it('hold exactly as much as the big square', () => {
    for (const { angle, turn } of cases) {
      const total = pieces(triangle({ turn, apex: onCircle(angle) })).reduce((sum, piece) => sum + area(piece.corners), 0);
      expect(total).toBeCloseTo(1, 12);
    }
  });

  it('cover every place in it once: no gap and no overlap', () => {
    for (const { angle, turn } of cases.slice(0, 40)) {
      const corners = triangle({ turn, apex: onCircle(angle) });
      const placed = pieces(corners).map((piece) => piece.corners.map((corner) => add(corner, piece.by)));
      const { from, along, out } = tiles(corners).QR;
      for (let i = 0; i < 15; i++) {
        for (let j = 0; j < 15; j++) {
          // Uneven steps, so that no place falls on a cut.
          const [a, b] = [(i + 0.3713) / 15, (j + 0.6197) / 15];
          const at = { x: from.x + along.x * a + out.x * b, y: from.y + along.y * a + out.y * b };
          expect(placed.filter((piece) => covers(piece, at)).length).toBe(1);
        }
      }
    }
  });

  it('start inside their own squares', () => {
    for (const { angle, turn } of cases) {
      const corners = triangle({ turn, apex: onCircle(angle) });
      const squares = tiles(corners);
      for (const piece of pieces(corners)) {
        for (const corner of piece.corners) {
          const away = sub(corner, middle(squares[piece.side]));
          const { along, out, size } = squares[piece.side];
          expect(Math.max(Math.abs(dot(away, along)), Math.abs(dot(away, out)))).toBeLessThan(size / 2 + 1e-9);
        }
      }
    }
  });
});

describe('what the squares hold', () => {
  it('always adds up on the screen when the corner is right', () => {
    for (const { angle, turn } of cases) {
      const apex = onCircle(angle);
      const { PQ, PR, QR } = contents(triangle({ turn, apex }), 25, isRight(apex));
      expect(PQ + PR).toBe(QR);
    }
  });

  it('gives the whole numbers people know', () => {
    const numbers = SHAPE_NAMES.map((name) => {
      const shape = shapeOf(SHAPES[name]);
      const { PQ, PR, QR } = contents(triangle(shape), SHAPES[name].big, true);
      return [PQ, PR, QR].map(written);
    });
    expect(numbers).toEqual([
      ['16', '9', '25'],
      ['25', '25', '50'],
      ['25', '144', '169'],
    ]);
  });

  it('is too much for a narrow corner and too little for a wide one', () => {
    const left = (y: number) => {
      const { PQ, PR, QR } = contents(triangle({ turn: 0.3, apex: { x: 0.1, y } }), 25, false);
      return PQ + PR - QR;
    };
    expect(left(-0.65)).toBeGreaterThan(0);
    expect(left(-0.3)).toBeLessThan(0);
  });
});

describe('moving the corner', () => {
  it('stays on the circle and above the long side, wherever you pull it', () => {
    for (const at of [
      { x: 3, y: 1 },
      { x: -3, y: 0.01 },
      { x: 0.1, y: -9 },
      { x: 0, y: 0 },
    ]) {
      const kept = keepOnCircle(at);
      expect(isRight(kept)).toBe(true);
      expect(kept.y).toBeLessThan(-0.1);
    }
  });

  it('catches the circle when it is loose and close', () => {
    expect(isRight(keepInReach({ x: 0.3, y: -0.41 }, 0.03))).toBe(true);
    expect(isRight(keepInReach({ x: 0.3, y: -0.6 }, 0.03))).toBe(false);
  });
});

describe('the printed squares', () => {
  it('has as many lines and patches as a square of 4 by 4 should', () => {
    const corners = triangle(shapeOf(SHAPES['three-four-five']));
    const square = tiles(corners).PQ;
    expect(printed(square, outline(square), 1 / 5)).toHaveLength(6);
    const dark = patches(square, outline(square), 1 / 5);
    expect(dark).toHaveLength(8);
    expect(dark.reduce((sum, cell) => sum + area(cell), 0)).toBeCloseTo(8 / 25, 12);
  });
});
