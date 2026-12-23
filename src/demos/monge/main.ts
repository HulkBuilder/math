import { prefersReducedMotion, tween } from '../../lib/tween';
import { boxAround, type Camera, fit, homeBox, include, zoomAt } from './camera';
import {
  add,
  CIRCLE_IDS,
  type CircleId,
  type Circles,
  distance,
  mapOf,
  mix,
  moveDot,
  moveLine,
  type Monge,
  PAIR_IDS,
  PAIR_MEMBERS,
  type PairId,
  solveMonge,
  sub,
  type Vec,
} from './geometry';
import { isSceneName, MAX_RADIUS, MIN_RADIUS, randomCircles, scene, type SceneName, snapRadius } from './scenes';
import { Stage2D } from './stage2d';
import type { Stage3D } from './stage3d';

type Step = 'draw' | 'wrap' | 'line' | 'play';

/** One finger or the mouse, from press to release. Positions are in pixels. */
interface Gesture {
  move(at: Vec): void;
  end(at: Vec, moved: boolean): void;
  cancel(): void;
}

const TAP_SLOP = 6;

function find<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing ${selector}`);
  return element;
}

/** Screen readers announce changes, so only touch the text when it is different. */
function write(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

export function startMonge(root: HTMLElement): void {
  const area = find<HTMLElement>(root, '[data-stage]');
  const svg = find<SVGSVGElement>(root, '[data-flat]');
  const solid = find<HTMLElement>(root, '[data-solid]');
  const engine = find<HTMLElement>(root, '[data-gpu]');
  const title = find<HTMLElement>(root, '[data-prompt-title]');
  const body = find<HTMLElement>(root, '[data-prompt-body]');
  const gap = find<HTMLElement>(root, '[data-gap]');
  const flatButton = find<HTMLButtonElement>(root, '[data-show="flat"]');
  const solidButton = find<HTMLButtonElement>(root, '[data-show="solid"]');
  const slots = mapOf(CIRCLE_IDS, (id) => {
    const slot = find<HTMLElement>(root, `[data-slot="${id}"]`);
    return {
      slot,
      range: find<HTMLInputElement>(slot, 'input'),
      value: find<HTMLElement>(slot, 'output'),
    };
  });

  const stage = new Stage2D(svg, { interactive: true });
  let stage3d: Stage3D | null = null;

  let circles: Partial<Circles> = {};
  let wrapped = mapOf(PAIR_IDS, () => 0);
  let line = 0;
  let selected: CircleId | null = null;
  let pending: CircleId | null = null;
  let ruler: { from: Vec; to: Vec } | null = null;
  let monge: Monge | null = null;
  let view: 'flat' | 'solid' = 'flat';
  /** While true the camera keeps everything in frame by itself. */
  let follow = true;
  let gesture: Gesture | null = null;
  let motion: { stop: () => void } | null = null;
  let queued = false;
  let lastFrame = 0;

  const isComplete = (some: Partial<Circles>): some is Circles => CIRCLE_IDS.every((id) => some[id]);
  const nextId = (): CircleId | undefined => CIRCLE_IDS.find((id) => !circles[id]);
  const isWide = (): boolean => stage.size.width > stage.size.height;
  const step = (): Step => {
    if (!isComplete(circles)) return 'draw';
    if (PAIR_IDS.some((id) => wrapped[id] === 0)) return 'wrap';
    return line === 0 ? 'line' : 'play';
  };
  const ghost = () => {
    const id = nextId();
    return id && !gesture ? { id, circle: scene('example', isWide())[id] } : null;
  };

  // ── Drawing loop ─────────────────────────────────────────────────────────

  function invalidate(): void {
    if (queued) return;
    queued = true;
    requestAnimationFrame(render);
  }

  function wantedCamera(): Camera {
    // The buttons along the top edge must never cover a circle or a dot.
    const top = 66 * stage.unit;
    const edge = 12 * stage.unit;
    const margins = { top: top + edge, bottom: 34 * stage.unit, sides: 58 * stage.unit };
    const home = fit(homeBox(isWide()), stage.size, { top, bottom: edge, sides: edge });
    if (!isComplete(circles) || !monge) return home;
    let box = boxAround(CIRCLE_IDS.map((id) => (circles as Circles)[id]));
    const closest = fit(box, stage.size, margins).zoom;
    const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    const dots = PAIR_IDS.flatMap((id) => {
      const point = wrapped[id] > 0 ? monge?.wraps[id].point : null;
      return point ? [point] : [];
    }).sort((a, b) => distance(a, middle) - distance(b, middle));
    // Zoom out to reach a dot, but not so far that the circles turn into specks.
    for (const dot of dots) {
      const wider = include(box, dot);
      if (fit(wider, stage.size, margins).zoom > closest * 0.36) box = wider;
    }
    const camera = fit(box, stage.size, margins);
    return { ...camera, zoom: Math.min(camera.zoom, home.zoom * 1.35) };
  }

  function followCamera(now: number): void {
    if (!follow || gesture) return;
    const wanted = wantedCamera();
    const { camera } = stage;
    const settled =
      distance(camera, wanted) * wanted.zoom < 0.3 && Math.abs(camera.zoom / wanted.zoom - 1) < 0.001;
    if (settled || prefersReducedMotion()) {
      stage.camera = wanted;
      return;
    }
    const ease = 1 - Math.exp(-Math.min(now - lastFrame, 50) / 130);
    stage.camera = {
      ...mix(camera, wanted, ease),
      zoom: camera.zoom * (wanted.zoom / camera.zoom) ** ease,
    };
    invalidate();
  }

  function render(now: number): void {
    queued = false;
    monge = isComplete(circles) ? solveMonge(circles, monge?.line?.direction) : null;
    followCamera(now);
    lastFrame = now;
    if (view === 'flat') {
      stage.draw({ circles, monge, wrapped, line, selected, pending, ghost: ghost(), ruler });
    } else if (isComplete(circles) && monge) {
      stage3d?.update(circles, monge);
    }
    syncPanel();
  }

  function syncPanel(): void {
    const current = step();
    root.dataset.step = current;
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
    const [heading, text] = prompt(current);
    write(title, heading);
    write(body, text);
    write(gap, gapText());
  }

  function gapText(): string {
    if (monge?.gap != null) return `${monge.gap.toFixed(5)} squares`;
    return monge?.line?.oneSpot ? 'nothing, they share one spot' : 'nothing, there is no third dot';
  }

  function prompt(current: Step): readonly [string, string] {
    if (current === 'draw') {
      const id = nextId()!;
      const heading = { A: 'Draw circle A', B: 'Now circle B', C: 'Last one, circle C' }[id];
      return [
        heading,
        id === 'A'
          ? 'Press and drag on the grid to draw it, or just tap.'
          : 'Put it anywhere and make it any size you like.',
      ];
    }
    if (current === 'wrap') {
      if (pending) return [`Wrap ${pending} with…`, 'Tap another circle to stretch two straight lines around both.'];
      const left = PAIR_IDS.filter((id) => wrapped[id] === 0).length;
      return left === 3
        ? ['Wrap two circles together', 'Tap one circle, then another. Two straight lines will hug them both and cross at a gold dot.']
        : [left === 2 ? 'Now wrap another pair' : 'One pair left', 'Tap two circles that are not wrapped together yet.'];
    }
    if (current === 'line') {
      return ['Join the dots', 'Drag from one gold dot to another. Will the line hit the third?'];
    }
    return playPrompt();
  }

  function playPrompt(): readonly [string, string] {
    if (!monge) return ['', ''];
    const same = PAIR_IDS.filter((id) => monge!.wraps[id].kind === 'parallel');
    const nested = PAIR_IDS.map((id) => monge!.wraps[id]).filter((wrap) => wrap.kind === 'nested');
    const oneSpot = !!monge.line?.oneSpot;

    if (view === 'solid') {
      if (!monge.line) {
        return ['The sheet lies level', 'All three hats are the same height, so the sheet on top never comes down to touch the floor.'];
      }
      if (oneSpot) {
        return ['The tips are in a row', 'A sheet resting on them can tilt either way, so there are many lines through the one gold dot.'];
      }
      return [
        'Why the dots line up',
        'Each circle wears a hat as tall as its radius. A flat sheet resting on the tips meets the floor in one straight line.',
      ];
    }
    if (!monge.line) {
      return ['No dots at all', 'All three circles are the same size. Every pair of lines is parallel, so nothing ever meets.'];
    }
    if (oneSpot) {
      return ['Everything meets in one spot', 'All six lines cross at the same place, so the three dots are stacked on top of each other.'];
    }
    if (same[0]) {
      const [first, second] = PAIR_MEMBERS[same[0]];
      return [
        `${first} and ${second} are the same size`,
        'Their two lines are parallel and never meet. Look at the gold line: it runs in exactly the same direction.',
      ];
    }
    if (nested[0]) {
      const { larger, smaller } = nested[0];
      return [
        `${smaller} is inside ${larger}`,
        'No straight line can hug them both from outside. Their dot still has a place, and it is still on the gold line.',
      ];
    }
    return ['Now try to break it', 'Drag a circle, a gold dot or the gold line. The three dots always stay in a row.'];
  }

  // ── Changing the drawing ─────────────────────────────────────────────────

  function stopMotion(): void {
    motion?.stop();
    motion = null;
    // A half-finished move can leave sizes between steps. Put them back on a step.
    for (const id of CIRCLE_IDS) {
      const circle = circles[id];
      if (circle) circles = { ...circles, [id]: { ...circle, r: snapRadius(circle.r) } };
    }
  }

  function animate(ms: number, change: (t: number) => void): Promise<boolean> {
    stopMotion();
    const running = tween(ms, (t) => {
      change(t);
      invalidate();
    });
    motion = running;
    return running.done;
  }

  function placeCircle(id: CircleId, circle: { x: number; y: number; r: number }): void {
    circles = { ...circles, [id]: circle };
    selected = isComplete(circles) ? null : id;
    invalidate();
  }

  function wrap(pair: PairId): void {
    pending = null;
    if (wrapped[pair] > 0) return invalidate();
    // Finish any pair that is still being drawn, so none is left half done.
    for (const id of PAIR_IDS) if (wrapped[id] > 0) wrapped = { ...wrapped, [id]: 1 };
    void animate(800, (t) => (wrapped = { ...wrapped, [pair]: Math.max(t, 0.001) }));
  }

  function drawLine(): void {
    ruler = null;
    wrapped = mapOf(PAIR_IDS, () => 1);
    void animate(700, (t) => (line = Math.max(t, 0.001)));
  }

  function choose(id: CircleId): void {
    if (step() !== 'wrap') {
      selected = id;
      return invalidate();
    }
    selected = null;
    if (!pending || pending === id) {
      pending = pending ? null : id;
      return invalidate();
    }
    const pair = PAIR_IDS.find((key) => PAIR_MEMBERS[key].includes(id) && PAIR_MEMBERS[key].includes(pending!));
    if (pair) wrap(pair);
  }

  /** Glide to a set of circles. With `finish`, also complete the lines. */
  function glideTo(target: Circles, finish: boolean): void {
    stopMotion();
    follow = true;
    pending = null;
    ruler = null;
    selected = null;
    const from = mapOf(CIRCLE_IDS, (id) => circles[id] ?? { ...target[id], r: MIN_RADIUS });
    circles = from;
    const startWraps = { ...wrapped };
    const startLine = line;
    void animate(900, (t) => {
      circles =
        t === 1
          ? target
          : mapOf(CIRCLE_IDS, (id) => ({
              ...mix(from[id], target[id], t),
              r: from[id].r + (target[id].r - from[id].r) * t,
            }));
      if (!finish) return;
      wrapped = mapOf(PAIR_IDS, (id) => Math.max(startWraps[id], t, 0.001));
      line = Math.max(startLine, t, 0.001);
    });
  }

  const showScene = (name: SceneName): void => glideTo(scene(name, isWide()), true);

  function startOver(): void {
    stopMotion();
    circles = {};
    wrapped = mapOf(PAIR_IDS, () => 0);
    line = 0;
    selected = pending = ruler = null;
    follow = true;
    void setView('flat');
    invalidate();
  }

  async function setView(next: 'flat' | 'solid'): Promise<void> {
    if (next === view) return;
    if (next === 'solid') {
      if (step() !== 'play') showScene('example');
      if (!stage3d) {
        solidButton.setAttribute('aria-busy', 'true');
        try {
          const { Stage3D } = await import('./stage3d');
          stage3d = await Stage3D.create(solid);
          engine.textContent = `Drawn on your device with ${stage3d.engine}`;
          // Go back to the drawing. Pressing 3D again starts afresh.
          stage3d.onLost = () => {
            stage3d = null;
            void setView('flat');
          };
        } catch (error) {
          console.error(error);
          write(title, 'The 3D view could not start');
          write(body, 'This browser has WebGPU and WebGL turned off. The flat drawing still works.');
          return;
        } finally {
          solidButton.removeAttribute('aria-busy');
        }
      }
    }
    view = next;
    area.dataset.view = next;
    flatButton.setAttribute('aria-pressed', String(next === 'flat'));
    solidButton.setAttribute('aria-pressed', String(next === 'solid'));
    if (next === 'flat') stage3d?.hide();
    else if (stage3d && isComplete(circles)) {
      stage3d.update(circles, solveMonge(circles, monge?.line?.direction));
      void stage3d.show();
    }
    invalidate();
  }

  // ── Pointers ─────────────────────────────────────────────────────────────

  const position = (event: MouseEvent): Vec => {
    const box = svg.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  function begin(at: Vec): Gesture {
    const hit = stage.hit(at);
    const start = stage.grid(at);
    const before = circles;
    const restore = () => (circles = before);
    const current = step();

    if (hit.on === 'handle') {
      const { id } = hit;
      return {
        move(to) {
          const circle = circles[id]!;
          circles = { ...circles, [id]: { ...circle, r: snapRadius(distance(stage.grid(to), circle)) } };
        },
        end: () => {},
        cancel: restore,
      };
    }

    if (hit.on === 'circle') {
      const { id } = hit;
      const grip = sub(before[id]!, start);
      return {
        move(to) {
          if (current !== 'wrap') selected = id;
          circles = { ...circles, [id]: { ...before[id]!, ...add(stage.grid(to), grip) } };
        },
        end: (_, moved) => !moved && choose(id),
        cancel: restore,
      };
    }

    if (hit.on === 'dot' && isComplete(before)) {
      const { id } = hit;
      const dot = monge!.wraps[id].point!;
      if (current === 'line') {
        return {
          move(to) {
            const others = PAIR_IDS.filter((key) => key !== id).map((key) => monge!.wraps[key].point);
            const near = others.find((point) => point && distance(stage.screen(point), to) < 30 * stage.unit);
            ruler = { from: dot, to: near ?? stage.grid(to) };
          },
          end(to) {
            const reached = PAIR_IDS.some((key) => {
              const point = monge!.wraps[key].point;
              return key !== id && point && distance(stage.screen(point), to) < 30 * stage.unit;
            });
            ruler = null;
            if (reached) drawLine();
          },
          cancel: () => (ruler = null),
        };
      }
      const grip = sub(dot, start);
      return {
        move: (to) => (circles = moveDot(before, id, add(stage.grid(to), grip))),
        end: () => {},
        cancel: restore,
      };
    }

    if (hit.on === 'line' && isComplete(before)) {
      return {
        move: (to) => (circles = moveLine(before, sub(stage.grid(to), start))),
        end: () => {},
        cancel: restore,
      };
    }

    const id = nextId();
    if (id) {
      const outline = scene('example', isWide())[id];
      return {
        move(to) {
          selected = id;
          circles = { ...before, [id]: { ...start, r: snapRadius(distance(stage.grid(to), start)) } };
        },
        end(_, moved) {
          if (moved) return placeCircle(id, circles[id]!);
          const onOutline = distance(start, outline) < outline.r;
          placeCircle(id, onOutline ? outline : { ...start, r: outline.r });
        },
        cancel: restore,
      };
    }

    const from = stage.camera;
    return {
      move(to) {
        follow = false;
        stage.camera = { ...from, x: from.x - (to.x - at.x) / from.zoom, y: from.y - (to.y - at.y) / from.zoom };
      },
      end(_, moved) {
        if (!moved) selected = pending = null;
      },
      cancel: () => {},
    };
  }

  const pointers = new Map<number, Vec>();
  let pressedAt: Vec | null = null;
  let moved = false;

  svg.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const at = position(event);
    pointers.set(event.pointerId, at);
    svg.setPointerCapture(event.pointerId);
    if (pointers.size === 1) {
      stopMotion();
      wrapped = mapOf(PAIR_IDS, (id) => (wrapped[id] > 0 ? 1 : 0));
      if (line > 0) line = 1;
      pressedAt = at;
      moved = false;
      gesture = begin(at);
    } else {
      gesture?.cancel();
      gesture = null;
      pressedAt = null;
      follow = false;
    }
    invalidate();
  });

  svg.addEventListener('pointermove', (event) => {
    const at = position(event);
    const last = pointers.get(event.pointerId);
    if (!last) {
      if (event.pointerType === 'mouse') svg.dataset.over = stage.hit(at).on;
      return;
    }
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()] as [Vec, Vec];
      const middle = mix(a, b, 0.5);
      const spread = distance(a, b);
      pointers.set(event.pointerId, at);
      const [c, d] = [...pointers.values()] as [Vec, Vec];
      const now = mix(c, d, 0.5);
      const zoomed = zoomAt(stage.camera, stage.size, middle, distance(c, d) / Math.max(spread, 1));
      stage.camera = { ...zoomed, x: zoomed.x - (now.x - middle.x) / zoomed.zoom, y: zoomed.y - (now.y - middle.y) / zoomed.zoom };
      return invalidate();
    }
    pointers.set(event.pointerId, at);
    if (!gesture || !pressedAt) return;
    if (!moved && distance(at, pressedAt) < TAP_SLOP) return;
    moved = true;
    gesture.move(at);
    invalidate();
  });

  function release(event: PointerEvent, cancelled: boolean): void {
    if (!pointers.delete(event.pointerId)) return;
    const active = gesture;
    gesture = null;
    if (cancelled) active?.cancel();
    else active?.end(position(event), moved);
    invalidate();
  }
  svg.addEventListener('pointerup', (event) => release(event, false));
  svg.addEventListener('pointercancel', (event) => release(event, true));

  svg.addEventListener(
    'wheel',
    (event) => {
      // Plain scrolling moves the page. Trackpad pinches arrive with ctrlKey set.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoom(Math.exp(-event.deltaY * 0.01), position(event));
    },
    { passive: false },
  );

  function zoom(factor: number, anchor?: Vec): void {
    follow = false;
    const middle = { x: stage.size.width / 2, y: stage.size.height / 2 };
    stage.camera = zoomAt(stage.camera, stage.size, anchor ?? middle, factor);
    invalidate();
  }

  // ── Keyboard ─────────────────────────────────────────────────────────────

  svg.addEventListener('keydown', (event) => {
    const id = (event.target as Element).getAttribute('data-circle') as CircleId | null;
    const circle = id && circles[id];
    if (!id || !circle) return;
    const stride = event.shiftKey ? 1 : 0.25;
    const moves: Record<string, Partial<typeof circle>> = {
      ArrowLeft: { x: circle.x - stride },
      ArrowRight: { x: circle.x + stride },
      ArrowUp: { y: circle.y - stride },
      ArrowDown: { y: circle.y + stride },
      '+': { r: snapRadius(circle.r + 0.1) },
      '=': { r: snapRadius(circle.r + 0.1) },
      '-': { r: snapRadius(circle.r - 0.1) },
    };
    const change = moves[event.key];
    if (change) {
      stopMotion();
      circles = { ...circles, [id]: { ...circles[id]!, ...change } };
      invalidate();
    } else if (event.key === 'Enter' || event.key === ' ') {
      choose(id);
    } else return;
    event.preventDefault();
  });

  // ── Controls ─────────────────────────────────────────────────────────────

  for (const id of CIRCLE_IDS) {
    const { slot, range } = slots[id];
    range.addEventListener('input', () => {
      stopMotion();
      const circle = circles[id];
      if (!circle) return;
      if (step() !== 'wrap') selected = id;
      circles = { ...circles, [id]: { ...circle, r: snapRadius(Number(range.value)) } };
      invalidate();
    });
    find<HTMLButtonElement>(slot, '[data-pick]').addEventListener('click', () => choose(id));
    find<HTMLButtonElement>(slot, '[data-place]').addEventListener('click', () => {
      placeCircle(id, scene('example', isWide())[id]);
      range.focus({ preventScroll: true });
    });
  }

  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-wrap]')) {
    button.addEventListener('click', () => wrap(button.dataset.wrap as PairId));
  }

  const actions: Record<string, () => void> = {
    line: drawLine,
    random: () => glideTo(randomCircles(isWide()), step() === 'play'),
    finish: () => (isComplete(circles) ? glideTo(circles, true) : showScene('example')),
    reset: startOver,
    'zoom-in': () => zoom(1.3),
    'zoom-out': () => zoom(1 / 1.3),
    fit: () => {
      follow = true;
      invalidate();
    },
  };
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-action]')) {
    button.addEventListener('click', () => actions[button.dataset.action!]?.());
  }
  flatButton.addEventListener('click', () => void setView('flat'));
  solidButton.addEventListener('click', () => void setView('solid'));

  // Buttons further down the page that set something up on the stage.
  document.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-scene], [data-open-solid]');
    if (!button) return;
    root.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    if ('openSolid' in button.dataset) return void setView('solid');
    if (isSceneName(button.dataset.scene)) {
      void setView('flat');
      showScene(button.dataset.scene);
    }
  });

  new ResizeObserver(() => {
    const first = stage.size.width <= 1;
    stage.size = { width: area.clientWidth, height: area.clientHeight };
    stage.unit = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
    if (first) stage.camera = wantedCamera();
    stage3d?.resize();
    // Draw now rather than next frame, so the picture never stretches mid-resize.
    render(performance.now());
  }).observe(area);
}
