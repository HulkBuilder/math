# SPATIAL MATH

Interactive geometry demos for kids and grown-ups, at **https://hulkbuilder.github.io/math/**.

- **Monge's theorem**: draw any three circles, wrap each pair in straight lines, and the three crossing points always land on one line.
- **On the dot**: a point has no size. Zoom in as far as you like and find out which numbers land on it exactly, and which only come close.
- **Pythagoras' theorem**: cut two squares into five pieces and slide them into a third. They fill it every time, as long as the corner is right.

[docs/MATH-MASTER-PLAN.md](docs/MATH-MASTER-PLAN.md) says what comes next.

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
| `npm run check` | Checks formatting and types |
| `npm run format` | Formats every file |
| `npm test` | Tests the maths against the Python answers, and that demos stay apart |
| `npm run proof` | Proves what each demo claims, with SymPy and mpmath, and runs the Python tests |
| `npm run reference` | Recalculates each demo's `reference.json` |

To try it on a phone or tablet on the same Wi-Fi, run `npm run dev -- --host` and open the network address it prints. Browsers only offer WebGPU on `https` or `localhost`, so a phone will use WebGL 2 there and WebGPU on the published site.

## Change the design

Everything is in `src/styles/tokens.css`: colours, text sizes, spaces, line widths, dot sizes and durations. The pages, the flat drawings and the 3D book all read it, so one edit changes them together. Each look has its own small block at the end of that file.

To change a font, install it from [Fontsource](https://fontsource.org), list its files in `src/styles/fonts.ts`, and the rest follows. The site uses native CSS, with no framework. `DESIGN.md` explains the rules behind the values.

## Add a demo

Make a folder in `src/demos/`. The menu, the home page and the demo's own page come from it, and no other file changes. [CONTRIBUTING.md](CONTRIBUTING.md) has a small working example and a list of what you can build on.

## Where things are

| Path | Contents |
| --- | --- |
| `src/demos/<name>/` | One demo: its page, drawing, maths and tests. Demos never use each other |
| `src/base/maths/` | Points, circles and crossings, and places with 130 exact digits |
| `src/base/draw/` | The board every demo extends, the three looks, SVG parts and movement |
| `src/base/space/` | The 3D camera, the graphics chip, paper and light |
| `src/styles/tokens.css`, `fonts.ts` | The whole design in one place |
| `src/components/`, `src/layouts/` | The header, footer, look switch and page frame |
| `python/` | The proofs and the reference answers, managed by uv |

Links inside the site use `link()` from `src/site.ts`, because GitHub Pages serves it from a subfolder. The site's name is in that file too.

## Publishing

`.github/workflows/deploy.yml` checks and publishes every push to `main`. In the repository settings, **Pages → Source** must be set to **GitHub Actions**. The workflow asks GitHub for the site's address, so adding a custom domain later needs no code change.

## TypeScript 7

The project uses TypeScript 7. Astro's checker for `.astro` files only supports TypeScript 5 and 6 for now, so `npm run check:astro` runs it with its own copy of version 6. Once `@astrojs/check` supports 7, install it normally and simplify that script.

## Credits

Portrait of Gaspard Monge: [Rijksmuseum, RP-P-1911-972](https://commons.wikimedia.org/wiki/File:Portret_van_de_wiskundige_Gaspard_Monge,_graaf_van_P%C3%A9luse_Le_Comte_de_Peluse,_Gaspard_Monge_(titel_op_object)_Leden_van_het_Institut_Royal_de_France_(serietitel)_Iconographie_de_l%27Institut_royal_de_France_(serietitel_,_RP-P-1911-972.jpg) (CC0). Babylonian tablet YBC 7289: [A. Urcia, Yale Peabody Museum](https://commons.wikimedia.org/wiki/File:YBC-7289-OBV-REV.jpg) (CC0), cropped and made grey. Fonts: Dela Gothic One and Atkinson Hyperlegible Next (SIL Open Font License).

## Licence

The code is released under the [MIT License](LICENSE).
