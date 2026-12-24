import { wireLooks } from '../../base/draw/look';
import { prefersReducedMotion } from '../../base/draw/tween';
import { PythagorasBoard } from './board';
import { contents, triangle, written } from './geometry';
import { isShape } from './shapes';

function find<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing ${selector}`);
  return element;
}

/** Screen readers announce changes, so only touch the text when it is different. */
function put(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** The side panel: what to do next, the buttons, the sum and the slider. */
export function startPythagoras(root: HTMLElement): void {
  const title = find<HTMLElement>(root, '[data-prompt-title]');
  const body = find<HTMLElement>(root, '[data-prompt-body]');
  const engine = find<HTMLElement>(root, '[data-gpu]');
  const small = find<HTMLElement>(root, '[data-small]');
  const large = find<HTMLElement>(root, '[data-large]');
  const spare = find<HTMLElement>(root, '[data-spare]');
  const slider = find<HTMLInputElement>(root, '[data-fit]');
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-action]')];
  let noGpu = false;
  let syncLook = () => {};

  const board = new PythagorasBoard(find<HTMLElement>(root, '[data-stage]'), {
    onChange: sync,
    onNoGpu: () => {
      noGpu = true;
      sync();
    },
  });
  syncLook = wireLooks(root, board);

  function sync(): void {
    const { built, fit, loose, right, shape, big, seen } = board;
    root.dataset.step = built === 0 ? 'build' : loose ? 'loose' : fit === 1 ? 'full' : 'fit';
    root.toggleAttribute('data-guess', !seen);
    const { PQ, PR, QR } = contents(triangle(shape), big, right);
    const left = PQ + PR - QR;
    const [heading, text] = prompt(left);
    put(title, heading);
    put(body, text);
    put(engine, board.engine && `Drawn on your device with ${board.engine}`);
    put(small, `${written(PQ)} + ${written(PR)} = ${written(PQ + PR)}`);
    put(large, written(QR));
    put(spare, left === 0 ? 'nothing at all' : `${written(Math.abs(left))} too ${left > 0 ? 'much' : 'little'}`);
    if (document.activeElement !== slider || Math.abs(Number(slider.value) - fit) > 0.01) slider.value = String(fit);
    slider.style.setProperty('--fill', String(fit));
    slider.setAttribute('aria-valuetext', fit === 1 ? 'All in the big square' : `${Math.round(fit * 100)}% of the way`);
    board.describe(
      seen
        ? `${small.textContent}, and the big square holds ${written(QR)}`
        : `The small squares hold ${written(PQ)} and ${written(PR)}`,
    );
    syncLook();
  }

  function prompt(left: number): readonly [string, string] {
    const { built, fit, loose, pulled, seen, look } = board;
    if (built === 0) {
      if (noGpu && look === 'plain') {
        return [
          'Three dots on a circle',
          'The pop-up look needs WebGPU or WebGL, which this browser has turned off. The flat looks work just the same.',
        ];
      }
      return [
        'Three dots on a circle',
        'Two of them are always opposite each other. Pull the third one along: its corner stays square, like the corner of a page.',
      ];
    }
    if (loose) {
      if (left === 0) {
        return [
          'The yellow square fits',
          'It lies exactly on the edge of the big one. And look at the corner: it is a right angle.',
        ];
      }
      return left > 0
        ? [
            'Too much',
            'The yellow square holds as much as the two small ones together. The corner is too narrow, so it is too big.',
          ]
        : [
            'Not enough',
            'The yellow square holds as much as the two small ones together. The corner is too wide, so it is too small.',
          ];
    }
    if (fit === 1) {
      return pulled
        ? ['Still full', 'You changed all five pieces, and they still fill it exactly. Can any corner on the circle spoil it?']
        : ['Nothing left over', 'The two small squares fill the big one exactly. Now pull a dot. Will it still fit?'];
    }
    if (fit > 0) return ['Slide, do not turn', 'Every piece goes straight to its place. Not one of them has to be turned.'];
    if (seen) return ['Back home', 'Pull a dot to make other squares, then fit them in again.'];
    return [
      'Take a guess first',
      'Do the two small squares together hold more than the big one, less, or the same? Count the little squares.',
    ];
  }

  const actions: Record<string, () => void> = {
    build: () => void board.build(),
    fit: () => void board.slide(true),
    back: () => void board.slide(false),
    loosen: () => void board.loosen(),
    tighten: () => void board.tighten(),
    reset: () => board.reset(),
  };
  for (const button of buttons) button.addEventListener('click', () => actions[button.dataset.action!]?.());
  slider.addEventListener('input', () => board.setFit(Number(slider.value)));

  // Buttons further down the page that set something up.
  document.addEventListener('click', (event) => {
    const name = (event.target as Element).closest<HTMLElement>('[data-shape]')?.dataset.shape;
    if (!name) return;
    root.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    if (isShape(name)) void board.setUp(name);
    else {
      board.stop();
      board.built = 1;
      void board.loosen();
    }
  });
}
