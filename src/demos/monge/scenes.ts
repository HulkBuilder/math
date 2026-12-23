import { type Circle, distance, type Vec } from '../../base/maths/plane';
import type { Look } from '../../base/draw/look';
import { type Circles, PAIR_IDS, solveMonge } from './geometry';

export const MIN_RADIUS = 0.5;
export const MAX_RADIUS = 4;
export const RADIUS_STEP = 0.1;

export const snapRadius = (r: number): number =>
  Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, Math.round(r / RADIUS_STEP) / (1 / RADIUS_STEP)));

export type SceneName = 'example' | 'same-size' | 'one-spot' | 'nested';

/** Every scene is written for a tall stage. Wide stages get it turned a quarter. */
const SCENES: Record<SceneName, Circles> = {
  example: {
    A: { x: -3.5, y: 6, r: 3.3 },
    B: { x: 1.1, y: -0.2, r: 1.8 },
    C: { x: -1.1, y: -3.8, r: 1.1 },
  },
  'same-size': {
    A: { x: -3.4, y: 4.6, r: 2.2 },
    B: { x: 3.2, y: 2.6, r: 2.2 },
    C: { x: -0.6, y: -1.6, r: 1.1 },
  },
  // Radius is always a quarter of the distance to (0, -9), so all six lines
  // pass through that one spot.
  'one-spot': {
    A: { x: 0, y: 5, r: 3.5 },
    B: { x: 0, y: -1, r: 2 },
    C: { x: 0, y: -5, r: 1 },
  },
  nested: {
    A: { x: -1.8, y: 4, r: 3.8 },
    B: { x: 2.4, y: -3.4, r: 1.9 },
    C: { x: -0.8, y: 3, r: 1 },
  },
};

/** Kites fly above a level rope, y = 0. Size is the same share of the height for all three. */
const FLYING = {
  wide: { A: { x: 0, y: -8, r: 3.6 }, B: { x: 5.5, y: -40 / 9, r: 2 }, C: { x: 1.9, y: -20 / 9, r: 1 } },
  tall: { A: { x: 0, y: -64 / 9, r: 3.2 }, B: { x: 3.4, y: -32 / 9, r: 1.6 }, C: { x: 0.6, y: -20 / 9, r: 1 } },
} satisfies Record<string, Circles>;

const quarterTurn = (c: Circle): Circle => ({ x: -c.y, y: c.x, r: c.r });

const turned = (circles: Circles, wide: boolean): Circles =>
  wide ? { A: quarterTurn(circles.A), B: quarterTurn(circles.B), C: quarterTurn(circles.C) } : circles;

export const scene = (name: SceneName, wide: boolean): Circles => turned(SCENES[name], wide);

/** The arrangement that suits a look best. The rule holds in all of them. */
export const exampleFor = (look: Look, wide: boolean): Circles =>
  look === 'kites' ? FLYING[wide ? 'wide' : 'tall'] : scene('example', wide);

export const isSceneName = (name: string | undefined): name is SceneName => !!name && name in SCENES;

/** Three separate circles whose dots all land near enough to see together. */
export function randomCircles(wide: boolean, random: () => number = Math.random): Circles {
  const between = (low: number, high: number) => low + (high - low) * random();
  const circle = (): Circle => ({ x: between(-5, 5), y: between(-7, 7), r: snapRadius(between(0.7, 3.4)) });

  for (let attempt = 0; attempt < 2000; attempt++) {
    const circles: Circles = { A: circle(), B: circle(), C: circle() };
    const { wraps, line } = solveMonge(circles);
    const dots = PAIR_IDS.map((id) => wraps[id].point);
    const roomy = (['AB', 'AC', 'BC'] as const).every((id) => {
      const { larger, smaller } = wraps[id];
      return distance(circles[larger], circles[smaller]) > circles[larger].r + circles[smaller].r + 0.5;
    });
    const inReach = dots.every((dot): dot is Vec => !!dot && Math.hypot(dot.x, dot.y) < 13);
    const spread = inReach && distance(dots[0]!, dots[1]!) > 1.5 && distance(dots[1]!, dots[2]!) > 1.5;
    if (line && roomy && spread) return turned(circles, wide);
  }
  return scene('example', wide);
}
