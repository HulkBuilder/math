import { expect, it } from 'vitest';
import { frame, land, pixelsPerUnit, project, type Screen, type View } from './view3d';

const view: View = { x: 1, z: -2, distance: 20, turn: 0.4, lean: 0.9 };
const screen: Screen = { width: 1200, height: 800, middle: { x: 600, y: 420 } };

it('puts the target in the middle, and a pixel lands where it came from', () => {
  const middle = project(view, screen, { x: 1, y: 0, z: -2 });
  expect(middle.x).toBeCloseTo(600, 9);
  expect(middle.y).toBeCloseTo(420, 9);
  const floor = land(view, screen, project(view, screen, { x: 3, y: 0, z: 1.5 }));
  expect(floor.x).toBeCloseTo(3, 9);
  expect(floor.z).toBeCloseTo(1.5, 9);
});

it('frames every point inside the margins', () => {
  const corners = [-5, 5].flatMap((x) => [-3, 3].map((z) => ({ x, y: 0, z })));
  const margins = { top: 60, bottom: 20, sides: 30 };
  const framed = frame(view, screen, margins, corners);
  for (const corner of corners) {
    const { x, y } = project(framed.view, framed.screen, corner);
    expect(x).toBeGreaterThan(margins.sides - 1);
    expect(x).toBeLessThan(screen.width - margins.sides + 1);
    expect(y).toBeGreaterThan(margins.top - 1);
    expect(y).toBeLessThan(screen.height - margins.bottom + 1);
  }
  expect(pixelsPerUnit(framed.view, framed.screen)).toBeGreaterThan(0);
});
