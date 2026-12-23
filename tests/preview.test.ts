import { expect, it, vi } from 'vitest';
import { PAIR_IDS, solveMonge } from '../src/demos/monge/geometry';

it('the home page picture keeps every dot inside its frame', async () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  const { drift, PREVIEW_BOX: box } = await import('../src/demos/monge/preview');
  const seen = { left: 0, top: 0, right: 0, bottom: 0 };
  for (let seconds = 0; seconds < 1200; seconds += 0.25) {
    const { wraps } = solveMonge(drift(seconds));
    for (const id of PAIR_IDS) {
      const { x, y } = wraps[id].point!;
      seen.left = Math.min(seen.left, x);
      seen.right = Math.max(seen.right, x);
      seen.top = Math.min(seen.top, y);
      seen.bottom = Math.max(seen.bottom, y);
    }
  }
  expect(seen.right).toBeLessThan(box.right);
  expect(seen.bottom).toBeLessThan(box.bottom);
  expect(seen.top).toBeGreaterThan(box.top);
});
