# Add a demo

Every demo lives in its own folder, `src/demos/<name>/`. The folder's name is the page's address. The menu, the home page and the page itself come from that folder, so **adding a demo changes no other file**. A test checks that demos stay apart, so nothing you do in yours can break someone else's.

You need Node 22.23 or newer. Python proofs also need [uv](https://docs.astral.sh/uv/).

```sh
npm install
npm run dev        # http://localhost:4321
```

## The smallest demo that works

Here is one that shows the middle of two points. Make the folder `src/demos/middle/` with these four files, then restart `npm run dev` so it finds the new page.

`demo.ts` is the card for the menu and the home page:

```ts
import type { DemoCard } from '..';

export default {
  name: 'The middle',
  short: 'Middle',
  hook: 'Halfway, wherever you go',
  about: 'Move one end of a line and watch its middle move half as far.',
  order: 40,
  ready: true,
} satisfies DemoCard;
```

`Picture.astro` is the still picture on the home page:

```astro
<svg viewBox="0 0 16 9" role="img" aria-label="">
  <path d="M3 6 13 3" stroke="var(--white)" stroke-width="0.1"></path>
  <circle cx="8" cy="4.5" r="0.25" fill="var(--answer)"></circle>
</svg>
```

`board.ts` is the demo. `Board` takes care of screen sizes, looks and drawing only when needed:

```ts
import { Board, type LookStage, type Size } from '../../base/draw/board';
import { make, set, show } from '../../base/draw/svg';
import { mix, type Vec } from '../../base/maths/plane';

class Flat implements LookStage {
  readonly #svg;
  readonly #line;
  readonly #dot;

  constructor(host: HTMLElement) {
    this.#svg = make('svg', host, { class: 'drawing' });
    this.#line = make('line', this.#svg, { stroke: 'var(--string)', 'stroke-width': 2 });
    this.#dot = make('circle', this.#svg, { class: 'dot', r: 7 });
  }

  draw(from: Vec, to: Vec): void {
    const middle = mix(from, to, 0.5);
    set(this.#line, { x1: from.x, y1: from.y, x2: to.x, y2: to.y });
    set(this.#dot, { cx: middle.x, cy: middle.y });
  }

  resize({ width, height }: Size): void {
    set(this.#svg, { viewBox: `0 0 ${width} ${height}` });
  }

  show(): void {
    show(this.#svg, true);
  }

  hide(): void {
    show(this.#svg, false);
  }
}

export class MiddleBoard extends Board<Flat> {
  #end: Vec = { x: 300, y: 200 };

  constructor(host: HTMLElement) {
    // One flat drawing for all three looks. The colours still change with the look.
    const flat = new Flat(host);
    super(host, { popup: flat, kites: flat, plain: flat }, {});
    host.addEventListener('pointermove', (event) => {
      this.#end = this.position(event);
      this.invalidate();
    });
  }

  protected override draw(): void {
    this.stage.draw({ x: this.size.width / 2, y: this.size.height / 2 }, this.#end);
  }

  override zoom(): void {}
}
```

`Page.astro` is the page:

```astro
---
import Looks from '../../components/Looks.astro';
import Base from '../../layouts/Base.astro';
import '../../styles/lab.css';
import '../../styles/stage.css';
---

<Base title="The middle" description="Move one end of a line and watch its middle.">
  <section class="lab" data-middle>
    <div class="intro" data-panel>
      <h1>The middle</h1>
      <p>Move over the drawing.</p>
    </div>
    <div class="stage" data-stage>
      <div class="tools" data-over-stage>
        <Looks />
      </div>
    </div>
    <div class="panel" data-panel></div>
  </section>
</Base>

<script>
  import { wireLooks } from '../../base/draw/look';
  import { MiddleBoard } from './board';

  const lab = document.querySelector<HTMLElement>('[data-middle]')!;
  wireLooks(lab, new MiddleBoard(lab.querySelector<HTMLElement>('[data-stage]')!));
</script>
```

For a full example with 3D and touch, read `src/demos/point/`. It is the shorter of the two.

## What you can build on

Look here before writing your own.

| File | What it gives you |
| --- | --- |
| `src/base/maths/plane.ts` | Points, circles, distances, turning, where two lines cross |
| `src/base/maths/exact.ts` | Exact places with 130 digits, for zooming without end |
| `src/base/draw/board.ts` | The board every demo extends: sizes, looks, movement, 3D loading and its fallback |
| `src/base/draw/svg.ts`, `tween.ts`, `look.ts` | Making SVG parts, movement that respects reduced motion, the looks |
| `src/base/space/view3d.ts` | The 3D camera as plain maths: from a place to a pixel and back |
| `src/base/space/gpu-stage.ts`, `lazy.ts` | The graphics chip: WebGPU, or WebGL 2 where there is none, loaded only when wanted |
| `src/base/space/paper.ts`, `light.ts` | Paper sheets, printed squares, folds, and the one light every scene shares |
| `src/styles/tokens.css` | Every colour, size, space and line width |
| `src/styles/lab.css`, `stage.css` | The layout of a demo page, and the drawing parts that look the same everywhere |
| `python/src/geometry_checks/base.py` | Exact crossings, points in a row, decimals of any length |

If something in your demo would help others too, move it into `src/base/` and give it a test there. The base may not import from any demo.

## Prove it

The site claims that its rules always hold, so each demo should show that they do.

1. Put `python/src/geometry_checks/demos/<name>.py` next to the others, with a `prove()` that returns each claim with `True` or `False`. If the drawing has numbers worth checking, add a `reference()` that works them out in a different way.
2. Run `npm run proof`. It finds your file by itself. `npm run reference` saves the answers as `reference.json` in your demo's folder.
3. Test your own maths against them in `src/demos/<name>/*.test.ts`.

## Before you send it

```sh
npm run format
npm run check
npm test
npm run proof
```

- Try it on a phone and on a large screen, in all three looks, by touch and with the keyboard.
- Read `DESIGN.md`. The short version: yellow is only for the answer, only circles are round, and no colour or size is written outside `tokens.css`.
- Use plain words that a ten-year-old can follow and an adult does not find childish.

Then open a pull request. GitHub runs the same checks on it. The site is published only after a change is merged.
