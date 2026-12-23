import { wireLooks } from '../../base/draw/look';
import { prefersReducedMotion } from '../../base/draw/tween';
import { write, writeDistance } from '../../base/maths/exact';
import { PointBoard } from './board';
import { DEEPEST, gapTo, isTarget, type Target } from './number';
import { closer, sizeAt } from './sizes';

function find<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing ${selector}`);
  return element;
}

/** Screen readers announce changes, so only touch the text when it is different. */
function put(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** Long addresses keep both ends, because the last digit is the one that changes. */
const shorten = (text: string, digits: number): string =>
  text.length > 26 ? `${text.slice(0, 12)}…${text.slice(-8)} (${digits} digits)` : text;

const NAMES: Record<Target, string> = { half: '½', third: '⅓', root: '√2' };

/** The side panel: what to do next, the buttons, the measurement and the zoom. */
export function startPoint(root: HTMLElement): void {
  const title = find<HTMLElement>(root, '[data-prompt-title]');
  const body = find<HTMLElement>(root, '[data-prompt-body]');
  const engine = find<HTMLElement>(root, '[data-gpu]');
  const address = find<HTMLElement>(root, '[data-address]');
  const gap = find<HTMLElement>(root, '[data-gap]');
  const size = find<HTMLElement>(root, '[data-size]');
  const zoom = find<HTMLInputElement>(root, '[data-zoom]');
  const times = find<HTMLElement>(root, '[data-times]');
  const buttons = new Map(
    [...root.querySelectorAll<HTMLButtonElement>('[data-action]')].map((button) => [button.dataset.action!, button]),
  );
  let noGpu = false;
  let syncLook = () => {};

  const board = new PointBoard(find<HTMLElement>(root, '[data-stage]'), {
    onChange: sync,
    onNoGpu: () => {
      noGpu = true;
      sync();
    },
  });
  syncLook = wireLooks(root, board);

  function sync(): void {
    const { dot, target, level, placed, exact } = board;
    root.dataset.step = board.cut === 0 ? 'cut' : 'aim';
    const [heading, text] = prompt();
    put(title, heading);
    put(body, text);
    put(engine, board.engine && `Drawn on your device with ${board.engine}`);
    put(address, shorten(write(dot), dot.digits));
    put(gap, exact ? 'nothing at all' : `${writeDistance(gapTo(target, dot))} squares`);
    put(size, sizeAt(level));
    put(times, closer(level));
    if (document.activeElement !== zoom || Math.abs(Number(zoom.value) - board.depth) > 0.01) zoom.value = String(board.depth);
    zoom.style.setProperty('--fill', String(board.depth / DEEPEST));
    zoom.setAttribute('aria-valuetext', `${closer(level)} closer`);
    // The next thing to do is the dark button.
    const next = placed || exact ? 'closer' : 'slide';
    for (const name of ['closer', 'slide']) buttons.get(name)!.classList.toggle('strong', name === next);
    buttons.get('slide')!.disabled = placed || exact;
    buttons.get('closer')!.disabled = buttons.get('ten')!.disabled = board.depth >= DEEPEST;
    board.describe(`${write(dot)}, off by ${exact ? 'nothing' : writeDistance(gapTo(target, dot))}`);
    for (const radio of root.querySelectorAll<HTMLInputElement>('[name="target"]')) radio.checked = radio.value === target;
    syncLook();
  }

  function prompt(): readonly [string, string] {
    const { cut, look, level, placed, exact, target, miss, reach } = board;
    if (cut === 0) {
      if (noGpu && look === 'plain') {
        return [
          'A line',
          'The pop-up sheets need WebGPU or WebGL, which this browser has turned off. The flat looks work just the same.',
        ];
      }
      return look === 'popup'
        ? [
            'Two sheets meet in a line',
            'Paper sheets are a little thick. These are not: they have no thickness at all, so the line has no width.',
          ]
        : ['A line has no width', 'We have to draw it a little wide, or you could not see it. Now cut it with a second line.'];
    }
    if (exact && level >= 2) {
      return [
        'Still on the dot',
        'The dot you drew is now wider than the stage, and you are inside it. Its middle is still exactly on the point.',
      ];
    }
    if (exact) {
      return ['On the dot', 'Your dot is at exactly ½. Go as close as you like: it will never be off, because its digits stop.'];
    }
    if (!placed) {
      if (level === 0) return ['Hit the point', 'Slide your dot along the line until it sits at the tip of the yellow arrow.'];
      return Math.abs(miss) > reach
        ? ['Out of sight', 'You were so close before! Slide your dot back onto the point. It gets one more digit each time.']
        : ['Not on the dot after all', 'Look where the arrow points. Slide your dot onto it again.'];
    }
    if (level === DEEPEST) {
      return [
        'A googol times closer',
        'That is a 1 with 100 zeros. Your dot is still not on the point. We stop here, but the digits do not.',
      ];
    }
    if (level === 16) {
      return [
        'Past an ordinary computer',
        'Computer numbers are usually full after about 16 digits. This page counts in whole numbers instead, so it can go on.',
      ];
    }
    if (level >= 3 && target === 'third') {
      return ['Another 3', `${NAMES.third} is 0.333… and the 3s never end. Every dot you can write down stops too soon.`];
    }
    if (level >= 3) {
      return [
        'No pattern, no end',
        `The digits of ${NAMES.root} never stop and never start to repeat. Go closer to see the next one.`,
      ];
    }
    return level === 0
      ? ['It looks right on the dot', 'Does it? Go 10 times closer and check.']
      : ['Now it looks right again', 'The lines look the same as before. They always will. Go closer and check your dot.'];
  }

  const actions: Record<string, () => void> = {
    cut: () => board.cutThrough(),
    closer: () => void board.closer(),
    slide: () => void board.slide(),
    ten: () => void board.goOn(10),
    reset: () => board.reset(),
  };
  for (const [name, button] of buttons) button.addEventListener('click', () => actions[name]?.());
  zoom.addEventListener('input', () => board.goTo(Number(zoom.value)));
  for (const radio of root.querySelectorAll<HTMLInputElement>('[name="target"]')) {
    radio.addEventListener('change', () => isTarget(radio.value) && board.setTarget(radio.value));
  }

  // Buttons further down the page that set up one of the three points.
  document.addEventListener('click', (event) => {
    const target = (event.target as Element).closest<HTMLElement>('[data-target]')?.dataset.target;
    if (!isTarget(target)) return;
    root.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    board.setTarget(target);
    if (board.cut < 1) board.cutThrough();
  });
}
