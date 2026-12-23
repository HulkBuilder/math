import { wireLooks } from '../../base/draw/look';
import { prefersReducedMotion } from '../../base/draw/tween';
import { MongeBoard, isComplete, type Step } from './board';
import { CIRCLE_IDS, mapOf, PAIR_IDS, PAIR_MEMBERS, type PairId } from './geometry';
import { isSceneName, MAX_RADIUS, MIN_RADIUS, randomCircles } from './scenes';

function find<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing ${selector}`);
  return element;
}

/** Screen readers announce changes, so only touch the text when it is different. */
function write(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** The side panel: what to do next, a slider per circle, and the buttons. */
export function startMonge(root: HTMLElement): void {
  const title = find<HTMLElement>(root, '[data-prompt-title]');
  const body = find<HTMLElement>(root, '[data-prompt-body]');
  const gap = find<HTMLElement>(root, '[data-gap]');
  const engine = find<HTMLElement>(root, '[data-gpu]');
  const sheet = find<HTMLButtonElement>(root, '[data-action="sheet"]');
  const slots = mapOf(CIRCLE_IDS, (id) => {
    const slot = find<HTMLElement>(root, `[data-slot="${id}"]`);
    return { slot, range: find<HTMLInputElement>(slot, 'input'), value: find<HTMLElement>(slot, 'output') };
  });
  let noGpu = false;
  let syncLook = () => {};

  const board = new MongeBoard(find<HTMLElement>(root, '[data-stage]'), {
    start: 'empty',
    scrolls: false,
    onChange: sync,
    onNoGpu: () => {
      noGpu = true;
      sync();
    },
  });
  syncLook = wireLooks(root, board);

  function sync(): void {
    const { step, circles, selected, wrapped } = board;
    root.dataset.step = step;
    for (const id of CIRCLE_IDS) {
      const { slot, range, value } = slots[id];
      const circle = circles[id];
      slot.dataset.empty = String(!circle);
      slot.dataset.selected = String(!!circle && selected === id);
      if (!circle) continue;
      const text = circle.r.toFixed(1);
      if (document.activeElement !== range || Number(range.value) !== circle.r) range.value = String(circle.r);
      range.style.setProperty('--fill', String((circle.r - MIN_RADIUS) / (MAX_RADIUS - MIN_RADIUS)));
      range.setAttribute('aria-valuetext', `radius ${text} squares`);
      write(value, text);
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-wrap]')) {
      button.disabled = wrapped[button.dataset.wrap as PairId] > 0;
    }
    const [heading, text] = prompt(step);
    write(title, heading);
    write(body, text);
    write(gap, gapText());
    write(engine, board.engine && `Drawn on your device with ${board.engine}`);
    sheet.setAttribute('aria-pressed', String(board.sheet));
    syncLook();
  }

  function gapText(): string {
    const { monge } = board;
    if (monge?.gap != null) return `${monge.gap.toFixed(5)} squares`;
    return monge?.line?.oneSpot ? 'nothing, they share one spot' : 'nothing, there is no third dot';
  }

  function prompt(step: Step): readonly [string, string] {
    if (noGpu && board.look === 'plain' && step === 'draw' && !board.circles.A) {
      return [
        'Draw circle A',
        'The pop-up book needs WebGPU or WebGL, which this browser has turned off. The flat looks work just the same.',
      ];
    }
    if (step === 'draw') {
      const id = board.nextId()!;
      const heading = { A: 'Draw circle A', B: 'Now circle B', C: 'Last one, circle C' }[id];
      return [
        heading,
        id === 'A'
          ? 'Press and drag to draw it, or just tap the dashed circle.'
          : 'Put it anywhere and make it any size you like.',
      ];
    }
    if (step === 'wrap') {
      const { pending } = board;
      if (pending) return [`Wrap ${pending} with…`, 'Tap another circle to stretch two straight lines around both.'];
      const left = PAIR_IDS.filter((id) => board.wrapped[id] === 0).length;
      return left === 3
        ? ['Wrap two circles', 'Tap one circle, then another. Two straight lines will hug them both and cross at a yellow dot.']
        : [left === 2 ? 'Wrap another pair' : 'One pair left', 'Tap two circles that are not wrapped together yet.'];
    }
    if (step === 'line') return ['Join the dots', 'Drag from one yellow dot to another. Will the line hit the third?'];
    return playPrompt();
  }

  function playPrompt(): readonly [string, string] {
    const { monge } = board;
    if (!monge) return ['', ''];
    const same = PAIR_IDS.filter((id) => monge.wraps[id].kind === 'parallel');
    const nested = PAIR_IDS.map((id) => monge.wraps[id]).filter((wrap) => wrap.kind === 'nested');

    if (board.look === 'popup' && board.sheet) {
      if (!monge.line) {
        return [
          'The sheet lies level',
          'All three cones are the same height, so the sheet on top never comes down to touch the page.',
        ];
      }
      if (monge.line.oneSpot) {
        return [
          'The tips are in a row',
          'A sheet resting on them can tilt either way, so there are many lines through the one yellow dot.',
        ];
      }
      return [
        'Why the dots line up',
        'Every cone is as tall as its radius. A flat sheet resting on the tips meets the page in one straight line.',
      ];
    }
    if (!monge.line) {
      return ['No dots at all', 'All three circles are the same size. Every pair of lines is parallel, so nothing ever meets.'];
    }
    if (monge.line.oneSpot) {
      return ['All in one spot', 'All six lines cross at the same place, so the three dots are stacked on top of each other.'];
    }
    if (same[0]) {
      const [first, second] = PAIR_MEMBERS[same[0]];
      return [
        `${first} and ${second} are equal`,
        'Their two lines are parallel and never meet. Look at the yellow line: it runs in exactly the same direction.',
      ];
    }
    if (nested[0]) {
      const { larger, smaller } = nested[0];
      return [
        `${smaller} is inside ${larger}`,
        'No straight line can hug them both from outside. Their dot still has a place, and it is still on the yellow line.',
      ];
    }
    return ['Now try to break it', 'Drag a circle, a yellow dot or the yellow line. The three dots always stay in a row.'];
  }

  for (const id of CIRCLE_IDS) {
    const { slot, range } = slots[id];
    range.addEventListener('input', () => board.resize(id, Number(range.value)));
    find<HTMLButtonElement>(slot, '[data-pick]').addEventListener('click', () => board.choose(id));
    find<HTMLButtonElement>(slot, '[data-place]').addEventListener('click', () => {
      board.place(id);
      range.focus({ preventScroll: true });
    });
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-wrap]')) {
    button.addEventListener('click', () => board.wrap(button.dataset.wrap as PairId));
  }

  const actions: Record<string, () => void> = {
    line: () => board.drawLine(),
    random: () => board.goTo(randomCircles(board.isWide), board.step === 'play'),
    finish: () => (isComplete(board.circles) ? finishLines() : board.showScene('example')),
    reset: () => board.reset(),
    sheet: () => (board.sheet = !board.sheet),
    'zoom-in': () => board.zoom(1.3),
    'zoom-out': () => board.zoom(1 / 1.3),
    fit: () => board.fit(),
  };
  function finishLines(): void {
    for (const id of PAIR_IDS) board.wrapped = { ...board.wrapped, [id]: 1 };
    board.drawLine();
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-action]')) {
    button.addEventListener('click', () => actions[button.dataset.action!]?.());
  }

  // Buttons further down the page that set something up on the stage.
  document.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-scene], [data-lay-sheet]');
    if (!button) return;
    root.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    if (isSceneName(button.dataset.scene)) {
      board.sheet = false;
      return board.showScene(button.dataset.scene);
    }
    if (board.step !== 'play') board.showScene('example');
    board.setLook('popup');
    board.sheet = true;
  });
}
