import { prefersReducedMotion } from '../../lib/tween';
import { fit } from './camera';
import { type Circles, mapOf, PAIR_IDS, solveMonge } from './geometry';
import { scene } from './scenes';
import { Stage2D } from './stage2d';

/** The example scene, drifting slowly. Sizes never cross, so the dots stay in view. */
export function drift(seconds: number): Circles {
  const wave = (period: number, phase: number) => Math.sin((seconds / period) * Math.PI * 2 + phase);
  const { A, B, C } = scene('example', true);
  return {
    A: { x: A.x + 0.18 * wave(11, 0), y: A.y + 0.3 * wave(13, 1), r: A.r + 0.12 * wave(9, 2) },
    B: { x: B.x + 0.18 * wave(12, 3), y: B.y + 0.21 * wave(10, 0.4), r: B.r + 0.042 * wave(14, 1) },
    C: { x: C.x + 0.12 * wave(9, 5), y: C.y + 0.18 * wave(15, 2.6), r: C.r + 0.03 * wave(12, 0) },
  };
}

/** Holds the circles and every dot for the whole drift (checked in tests/preview.test.ts). */
export const PREVIEW_BOX = { left: -10, top: -7.6, right: 11.4, bottom: 8.6 };

/** The moving picture on the home page. Pauses whenever it is out of sight. */
export function startPreview(svg: SVGSVGElement): void {
  const stage = new Stage2D(svg, { interactive: false });
  const wrapped = mapOf(PAIR_IDS, () => 1);
  let visible = false;
  let frame = 0;
  let elapsed = 0;
  let last = 0;

  const draw = () => {
    const circles = drift(elapsed);
    // Wide screens have words over the left part, so the picture keeps to the right.
    const { width, height } = stage.size;
    const words = width > height * 1.35 ? width * 0.38 : 0;
    const margin = 14 * stage.unit;
    const camera = fit(PREVIEW_BOX, { width: width - words, height }, { top: margin, bottom: margin, sides: margin });
    stage.camera = { ...camera, x: camera.x - words / 2 / camera.zoom };
    stage.draw({ circles, monge: solveMonge(circles), wrapped, line: 1, selected: null, pending: null, ghost: null, ruler: null });
  };
  const tick = (now: number) => {
    elapsed += Math.min(now - last, 100) / 1000;
    last = now;
    draw();
    frame = visible ? requestAnimationFrame(tick) : 0;
  };

  new ResizeObserver(() => {
    stage.size = { width: svg.clientWidth, height: svg.clientHeight };
    stage.unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
    draw();
  }).observe(svg);
  new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting && !prefersReducedMotion();
    if (!visible || frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }).observe(svg);
}
