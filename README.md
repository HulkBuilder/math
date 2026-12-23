# SPATIAL MATH

Interactive geometry demos for kids and grown-ups. The first one is **Monge's theorem**: draw any three circles, wrap each pair in straight lines, and the three crossing points always land on one line.

Every demo comes in three materials, and the switch sits on the drawing:

| Look | What it is | Link to it |
| --- | --- | --- |
| Pop-up | A paper book in 3D | `?look=popup` |
| Kites | Kites pegged to a hill, for the youngest | `?look=kites` |
| Plain | Clean lines on graph paper | `?look=plain` |

The site is fully static. There is no server, and all drawing happens in the visitor's browser: the flat looks are SVG, and the pop-up book uses WebGPU (NVIDIA, AMD, Apple and others) with WebGL 2 as the fallback.

## Run it

You need Node 22.23 or newer, and [uv](https://docs.astral.sh/uv/) for the Python part.

```sh
npm install
npm run dev        # http://localhost:4321
```

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the site into `dist/` |
| `npm run check` | Type-checks everything |
| `npm test` | Tests the geometry against the Python answers |
| `npm run proof` | Proves the theorem with SymPy and runs the Python tests |
| `npm run fixtures` | Recalculates the reference answers in `tests/fixtures/` |

To try it on a phone or tablet on the same Wi-Fi, run `npm run dev -- --host` and open the network address it prints. Browsers only offer WebGPU on `https` or `localhost`, so a phone will use WebGL 2 there and WebGPU on the published site.

## Change the design

Everything is in `src/styles/tokens.css`: colours, text sizes, spaces, line widths, dot sizes and durations. The pages, the flat drawings and the 3D book all read it, so one edit changes them together. Each look has its own small block at the end of that file.

To change a font, install it from [Fontsource](https://fontsource.org), list its files in `src/styles/fonts.ts`, and the rest follows. The site uses native CSS, with no framework. `DESIGN.md` explains the rules behind the values.

## Add a demo

1. Add an entry to `src/demos/registry.ts`. The header menu and the home page are built from it. Pythagoras is already listed with `ready: false`.
2. Create `src/pages/<slug>.astro` and put its code in `src/demos/<slug>/`.
3. Set `ready: true`.

Use `link()` from `src/site.ts` for links inside the site, because GitHub Pages serves it from a subfolder. The site's name is in that file too.

## Where things are

| Path | Contents |
| --- | --- |
| `src/styles/tokens.css`, `fonts.ts` | The whole design in one place |
| `src/lib/gpu-stage.ts`, `view3d.ts` | The 3D base every demo shares: the graphics chip and the camera |
| `src/lib/look.ts` | The three looks, and remembering which one was chosen |
| `src/demos/monge/geometry.ts` | The maths, with no drawing code |
| `src/demos/monge/board.ts` | The construction: steps, dragging, keyboard and changing looks |
| `src/demos/monge/main.ts`, `home.ts` | The demo page's panel, and the playable home page |
| `src/demos/monge/stage2d.ts` | Kites and plain |
| `src/demos/monge/stage3d.ts`, `paper.ts`, `book.ts` | The pop-up book: camera and touch, drawing, sizes |
| `src/components/monge/` | The sections of the page |
| `python/` | The proof and the reference answers, managed by uv |

## Publishing

`.github/workflows/deploy.yml` checks and publishes every push to `main`. In the repository settings, **Pages → Source** must be set to **GitHub Actions**. The workflow asks GitHub for the site's address, so adding a custom domain later needs no code change.

## TypeScript 7

The project uses TypeScript 7. Astro's checker for `.astro` files only supports TypeScript 5 and 6 for now, so `npm run check:astro` runs it with its own copy of version 6. Once `@astrojs/check` supports 7, install it normally and simplify that script.

## Credits

Portrait of Gaspard Monge: [Rijksmuseum, RP-P-1911-972](https://commons.wikimedia.org/wiki/File:Portret_van_de_wiskundige_Gaspard_Monge,_graaf_van_P%C3%A9luse_Le_Comte_de_Peluse,_Gaspard_Monge_(titel_op_object)_Leden_van_het_Institut_Royal_de_France_(serietitel)_Iconographie_de_l%27Institut_royal_de_France_(serietitel_,_RP-P-1911-972.jpg) (CC0). Fonts: Dela Gothic One and Atkinson Hyperlegible Next (SIL Open Font License).
