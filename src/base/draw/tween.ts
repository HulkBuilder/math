const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

export const prefersReducedMotion = (): boolean => calm.matches;

const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** Quick off the mark, gentle at the end: for things that answer a press. */
export const easeOut = (t: number): number => 1 - (1 - t) ** 4;
export const steady = (t: number): number => t;

/** Runs `step` from 0 to 1. Resolves true when finished, false when stopped. */
export function tween(
  ms: number,
  step: (t: number) => void,
  ease: (t: number) => number = easeInOut,
): { stop: () => void; done: Promise<boolean> } {
  if (prefersReducedMotion() || ms <= 0) {
    step(1);
    return { stop: () => {}, done: Promise.resolve(true) };
  }
  let frame = 0;
  let settle: (finished: boolean) => void = () => {};
  const done = new Promise<boolean>((resolve) => (settle = resolve));
  let start: number | null = null;
  const tick = (now: number) => {
    start ??= now;
    const t = Math.min(1, (now - start) / ms);
    step(ease(t));
    if (t < 1) frame = requestAnimationFrame(tick);
    else settle(true);
  };
  frame = requestAnimationFrame(tick);
  return {
    stop: () => {
      cancelAnimationFrame(frame);
      settle(false);
    },
    done,
  };
}
