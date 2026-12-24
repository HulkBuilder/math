# SPATIAL MATH

Interactive geometry demos for kids and adults. Static Astro site on GitHub Pages. `PRODUCT.md` says who it is for, `docs/MATH-MASTER-PLAN.md` what comes next, `README.md` says how to run it, `CONTRIBUTING.md` how to add a demo.

## Structure

- `src/demos/<name>/` is one demo, complete with its page, picture, maths and tests. Adding or removing one changes no other file. `src/demos/index.ts` and `astro.config.ts` find demos by folder.
- `src/base/` is what demos share: `maths`, `draw`, `space`. It never imports from a demo, and a demo never imports from another. `src/demos/modules.test.ts` enforces this.
- Before writing maths, drawing or 3D code in a demo, look in `src/base/`. When a second demo needs something, move it there with a test.
- Each demo has a Python file of the same name in `python/src/geometry_checks/demos/` that proves its claims.
- When the shared parts change, keep `CONTRIBUTING.md` true. Its example must still build.

## Before finishing a change

Run `npm run format`, then `npm run check`, `npm test` and `npm run proof`. Look at the page on a phone size and a desktop size.

## Design skills: who decides what

Three design skills are installed. Each decision has one owner.

| Decision | Owner |
| --- | --- |
| Look: colour, type, layout, imagery, page structure, copy, `DESIGN.md` | Impeccable |
| Movement and touch: whether something moves, easing, duration, order, interruption, dragging, press feedback, layout shift, phone behaviour | Emil Kowalski's skills |
| Last check before a push: does anything look or read machine-made? | Kill AI Slop |

- For motion, use `animate`, `choreograph` or `gestures`, not `/impeccable animate`, `delight` or `overdrive`. Finish with `review-animations`.
- Emil's skills do not change colours, type or layout. Impeccable does not change easing or timing.
- Kill AI Slop only finds and removes. It does not pick a new look. Run `node .claude/skills/kill-ai-slop/scripts/scan.mjs src`, read every hit, and keep the ones that do a job (the slider fill, the selection ring, line gradients that show which circles a line belongs to).
- Every colour, size, space, line width and duration lives in `src/styles/tokens.css`. Nothing else holds one, not even the 3D code, which reads it with `css()` and `token()`.
- `DESIGN.md` is the shared record. If the two disagree, `DESIGN.md` wins, and after that the owner in the table.
- The geometry wins over both. Nothing decorative may make a tangent, a dot or a line look wrong.

Not installed from Emil's repo, on purpose: `apple-design`, `prototype`, `ui-research` and `learn-taste`, because they also set the look or write `DESIGN.md`, and the Swift, Expo, Sonner and React library skills, because this project does not use them.

## Looks

Pop-up (3D), Kites and Plain are three materials by one designer. They share type, layout, controls and copy, and differ only in their block at the end of `tokens.css` and in how the stage draws. A demo keeps its state in one place and draws it through a stage for each look (`Board` and `LookStage` in `src/base/draw/board.ts`), so switching never loses the visitor's work.

## 3D

- Every 3D view builds on `src/base/space/gpu-stage.ts`: Three.js with WebGPU, falling back to WebGL 2. Do not start a second renderer.
- Write custom materials and GPU effects in TSL, so one version runs on both.
- Add another tool only when a demo needs it: Rapier for physics, Manifold for cutting solids apart. Load it lazily.
- Draw only when something changed, so phones stay cool.
- Check 3D on WebGL 2 and on a real WebGPU device.

## No generic AI look or copy

- Every element has a job. No filler sections, badges, taglines, icon cards, gradients or glass.
- No invented claims, numbers, quotes or users.
- Plain words a ten-year-old can follow and an adult does not find childish.
