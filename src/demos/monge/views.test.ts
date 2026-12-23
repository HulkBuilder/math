import { rotate } from '../../base/maths/plane';
import { describe, expect, it } from 'vitest';
import { bookFor, corners, COVER, hitCone, lineOnBook } from './book';
import { levelTurn, toGrid, toScreen, zoomAt } from './camera';
import { CIRCLE_IDS, PAIR_IDS, solveMonge, wrapPair } from './geometry';
import { exampleFor, randomCircles } from './scenes';
import { frame, land, project, sight, type View } from '../../base/space/view3d';

let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (low: number, high: number) => low + (high - low) * random();
const many = (run: () => void) => Array.from({ length: 200 }, run);

describe('the turning flat camera', () => {
  it('finds the same grid spot under every pixel', () => {
    many(() => {
      const camera = { x: between(-9, 9), y: between(-9, 9), zoom: between(5, 90), turn: between(-3, 3) };
      const size = { width: 800, height: 500 };
      const p = { x: between(-20, 20), y: between(-20, 20) };
      const back = toGrid(camera, size, toScreen(camera, size, p));
      expect(Math.hypot(back.x - p.x, back.y - p.y)).toBeLessThan(1e-9);

      const anchor = toScreen(camera, size, p);
      const held = toScreen(zoomAt(camera, size, anchor, 1.7), size, p);
      expect(Math.hypot(held.x - anchor.x, held.y - anchor.y)).toBeLessThan(1e-6);
    });
  });

  it('lays the rope level with every kite above it', () => {
    many(() => {
      const circles = randomCircles(random() > 0.5, random);
      const line = solveMonge(circles).line!;
      const turn = levelTurn(line, Object.values(circles));
      expect(Math.abs(rotate(line.direction, turn).y)).toBeLessThan(1e-9);
      const rope = rotate(line.through, turn).y;
      for (const id of CIRCLE_IDS) expect(rotate(circles[id], turn).y).toBeLessThan(rope);
    });
  });
});

describe('the 3D camera', () => {
  const size = { width: 1200, height: 700 };
  const any = (): View => ({
    x: between(-5, 5),
    z: between(-5, 5),
    distance: between(20, 90),
    turn: between(-3, 3),
    lean: between(0.05, 1.1),
  });

  it('lands a finger exactly where it points, at any height', () => {
    many(() => {
      const view = any();
      const screen = { ...size, middle: { x: 580, y: 390 } };
      const p = { x: between(-6, 6), y: between(0, 4), z: between(-6, 6) };
      const spot = land(view, screen, project(view, screen, p), p.y);
      expect(Math.hypot(spot.x - p.x, spot.z - p.z)).toBeLessThan(1e-7);
    });
  });

  it('keeps the whole book inside the margins', () => {
    const margins = { top: 62, bottom: 22, sides: 16 };
    for (const stage of [size, { width: 390, height: 520 }, { width: 3000, height: 1900 }]) {
      const book = bookFor({ circles: {}, dots: [], line: null }, stage);
      const points = corners(book, COVER);
      const { view, screen } = frame({ x: 0, z: 0, distance: 50, turn: 0.3, lean: 0.8 }, stage, margins, points);
      for (const p of points.map((point) => project(view, screen, point))) {
        expect(p.x).toBeGreaterThan(margins.sides - 1);
        expect(p.x).toBeLessThan(stage.width - margins.sides + 1);
        expect(p.y).toBeGreaterThan(margins.top - 1);
        expect(p.y).toBeLessThan(stage.height - margins.bottom + 1);
      }
    }
  });

  it('touches a cone on its surface, and nowhere else', () => {
    const screen = { ...size, middle: { x: 600, y: 350 } };
    many(() => {
      const view = any();
      const cone = { x: between(-4, 4), y: between(-4, 4), r: between(0.5, 4) };
      const at = project(view, screen, { x: cone.x, y: cone.r * 0.5, z: cone.y });
      const { eye, toward } = sight(view, screen, at);
      const hit = hitCone(eye, toward, cone)!;
      const [x, z] = [eye.x + toward.x * hit.t, eye.z + toward.z * hit.t];
      expect(Math.hypot(x - cone.x, z - cone.y)).toBeCloseTo(cone.r - hit.height, 6);
      const beside = project(view, screen, { x: cone.x + cone.r * 3, y: 0, z: cone.y });
      const miss = sight(view, screen, beside);
      const wrong = hitCone(miss.eye, miss.toward, cone);
      if (wrong) expect(wrong.height).toBeGreaterThan(0);
    });
  });
});

describe('the examples', () => {
  it('put three separate dots on one line, in every look', () => {
    for (const look of ['popup', 'kites', 'plain'] as const) {
      for (const wide of [true, false]) {
        const circles = exampleFor(look, wide);
        const { line, gap } = solveMonge(circles);
        expect(gap).toBeLessThan(1e-9);
        for (const id of PAIR_IDS) expect(wrapPair(circles, id).kind).toBe('meet');
        if (look === 'kites') expect(Math.abs(levelTurn(line!, Object.values(circles)))).toBeLessThan(1e-9);
      }
    }
  });

  it('print the line past every dot', () => {
    const circles = exampleFor('popup', true);
    const { line, wraps } = solveMonge(circles);
    const dots = PAIR_IDS.map((id) => wraps[id].point!);
    const [from, to] = lineOnBook(line!, bookFor({ circles, dots, line }, { width: 1400, height: 800 }), dots);
    const along = (p: { x: number; y: number }) => p.x * line!.direction.x + p.y * line!.direction.y;
    for (const dot of dots) {
      expect(along(dot)).toBeGreaterThan(Math.min(along(from), along(to)));
      expect(along(dot)).toBeLessThan(Math.max(along(from), along(to)));
    }
  });
});
