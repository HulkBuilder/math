# Math master plan

SPATIAL MATH is a mathematics playground that grows one demo at a time. Visitors build something with their own hands, change it, and find out why the rule holds. It starts with geometry and moves on to algebra, trigonometry and calculus. A second path lets beginners learn Python along the way.

Everything is free, open source ([MIT](../LICENSE)) and runs on the visitor's own device. There is no server, no database and no account.

## How it works

| Where | What runs | With |
| --- | --- | --- |
| On our computers and on GitHub, before publishing | Proofs, reference answers, tests, building the pages | Python with SymPy and mpmath, Vitest, Astro |
| In the visitor's browser, on the processor | The maths behind each drawing, dragging, sliders | TypeScript in `src/base/maths/` |
| In the visitor's browser, on the graphics chip | 3D scenes | Three.js with WebGPU, or WebGL 2 where there is none |

GitHub keeps the code, checks each change and publishes the site on GitHub Pages.

## Tools

| Tool | For | When |
| --- | --- | --- |
| Astro, TypeScript, native CSS, SVG | Pages, controls and flat drawings | In use |
| Three.js | 3D | In use |
| SymPy | Exact algebra and proofs | In use |
| mpmath | Answers with as many digits as needed | In use |
| NumPy, Matplotlib | Python lessons: lists of numbers, first graphs | With the first lesson |
| Pyodide | Python inside the browser, so a visitor can change the code on the page | With the first lesson |
| SciPy | Heavier calculations | When a demo needs it |
| Manim | Short films of a proof, made in advance | Optional. It does not run live in a browser |
| Plotly.js | Ready-made graphs | Only if our own drawings are not enough, because it brings its own look |

**Rules for Python in the browser**

- It loads only on pages where the visitor writes Python. It is a large download, so the demos do their maths in TypeScript and start at once, also on a phone.
- It runs in a Web Worker, in the background, so a slow calculation never freezes the page. The graphics chip does not make Python faster.
- Versions are pinned, and a library is added only if that Pyodide version supports it.
- Only code the visitor typed or chose to run is run. A link can never start code by itself.

## Demos

| Subject | Demo | State |
| --- | --- | --- |
| Geometry | Monge's theorem: three circles, one line | Live |
| Geometry | On the dot: what a point is, and what exact means | Live |
| Geometry | Pythagoras' theorem: two squares that fill a third | Live |
| Trigonometry | A dot on a turning wheel draws a wave: sine, cosine, height and speed | Next |
| Algebra | Pull a line and a parabola, and see where they cross and why | Planned |
| Calculus | Zoom in on a curve until it looks straight: slope and limits | Planned |
| Calculus | Fill the space under a curve with thinner and thinner strips | Planned |
| 3D | Arrows, planes and spheres: cut one solid with another | Planned |

The order is deliberate. The wave uses the right triangle from Pythagoras, and the slope uses the endless zoom from On the dot.

## Learning Python alongside

For someone who has never programmed. The learner writes and changes the Python. The page around it is ready-made. Every lesson has the same rhythm: **guess, run, compare, change one thing.**

1. **Solve.** Find the numbers that make x² − 4 zero, first by guessing, then with SymPy. Change the 4 and guess again.
2. **Draw.** Plot x² − 4 from 200 points with NumPy and Matplotlib, and see the answers where the curve crosses zero.
3. **Count.** Use a loop to find whole numbers that fit Pythagoras, like 3, 4 and 5.
4. **Exact or close?** Compare √2 as SymPy keeps it with √2 as a rounded number, and see which one squares to exactly 2.
5. **Prove.** Let SymPy show that a rule holds for every number, not only the ones we tried.

JavaScript and Three.js come later, for learners who want to build a demo of their own.

## Steps

1. Pythagoras' theorem. **Done.**
2. The wave.
3. The first Python lesson, on its own page. Try it on a phone before planning more.
4. Algebra, then calculus, then 3D.

## What every demo must do

- Work by touch, mouse and keyboard, on a phone and on a 4K screen, in all three looks.
- Ask for a guess before it shows the answer.
- Give a reason as well as a picture. A drawing that fits is not a proof.
- Have its claims proved in Python and its maths tested against the answers.
- Stay in its own folder and reuse `src/base/`. See [CONTRIBUTING.md](../CONTRIBUTING.md).
- Say things in words a ten-year-old can follow.
