# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Kids and adults who are curious about geometry, on their own or together: on a phone or iPad on the sofa, on a laptop, or on a large 4K screen. No maths background is assumed. Their job is to play with a theorem until they believe it, and then find out why it is true.

## Product Purpose

SPATIAL MATH is a growing collection of interactive geometry demos. Each one lets the visitor build a construction by hand, change it, and see that the rule still holds. It succeeds when someone tries to break a theorem, fails, and wants to know why.

## Positioning

The visitor constructs the theorem themselves and can then pull on any part of it: the shapes, the crossing points and the line itself. Many flat results are explained by stepping into the third dimension, which is where the name comes from.

## Operating Context

Opened from a shared link or a search, often on a phone or tablet, by touch. Published on GitHub Pages first, and on its own domain later.

## Capabilities and Constraints

- Live demos: Monge's theorem, On the dot (what a point is, and what exact means), and Pythagoras' theorem (two squares, cut into five pieces, fill a third). `docs/MATH-MASTER-PLAN.md` lists what follows.
- Monge demo: draw three circles, wrap each pair, join the dots, then drag circles, dots or the line. One size slider each for Circle A, Circle B and Circle C. Three looks: a 3D pop-up book, kites for the youngest, and plain lines on graph paper. An information section about Gaspard Monge.
- Fully static Astro 7 site with TypeScript 7. No server. All drawing runs on the visitor's own device, using WebGPU with WebGL 2 as fallback.
- Python (managed by uv) proves the theorems and writes reference answers for the tests. It does not run on the site.
- Must work very well on iPhone, iPad, desktop, FHD and UHD.
- Site files are served from a subfolder on GitHub Pages, so internal links go through `link()`.

## Brand Commitments

- Name: SPATIAL MATH (chosen by the owner).
- The home page is a working demo: something to play with, before any reading.
- One designer, three materials. The looks change the material, never the rules, the type or the layout.
- No pink and no red (rejected by the owner).
- Voice: plain, warm and direct. Short sentences a child can follow, and nothing an adult finds childish.

## Evidence on Hand

- `src/demos/monge/`: working demo and geometry, tested against 200 high-precision cases.
- `python/`: symbolic proofs of what each demo claims.
- `src/assets/gaspard-monge.jpg`: 1820 portrait, Rijksmuseum, CC0.
- `src/assets/babylonian-square.jpg`: tablet YBC 7289, Yale Peabody Museum, CC0.
- Biography facts checked against MacTutor, Wikipedia and the Stanford Encyclopedia of Philosophy.
- There are no testimonials, user numbers, school partners or press. Do not invent any.

## Product Principles

1. Touch first, explain second.
2. Every claim on screen is computed live from what is on screen.
3. Edge cases are lessons, not errors.
4. One explanation for kids and one for adults, both correct.
5. It must feel instant on a phone.

## Accessibility & Inclusion

Works by touch, mouse and keyboard. Controls are finger-sized. Colour is never the only signal: circles and dots carry letters. Motion respects the reduced-motion setting.
