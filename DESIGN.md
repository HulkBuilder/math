---
name: SPATIAL MATH
description: Geometry you can pull on, in three materials by one designer.
colors:
  ink: "#101a7a"
  cobalt: "#2336d9"
  sky: "#6ec3ff"
  mint: "#a9f0d6"
  green: "#1fc48b"
  white: "#ffffff"
  yellow: "#ffc700"
typography:
  display:
    fontFamily: "Dela Gothic One"
    fontWeight: 400
    lineHeight: 1.08
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Atkinson Hyperlegible Next"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
rounded:
  none: "0"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.9rem"
  "4": "1.4rem"
  "5": "2.4rem"
components:
  button:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    height: "2.75rem"
  button-strong:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.white}"
    rounded: "{rounded.none}"
  button-answer:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
---

# Design System: SPATIAL MATH

The values live in `src/styles/tokens.css`. This file says what they are for. If a number here and there disagree, `tokens.css` is what visitors see, so fix this file.

## Overview

**Creative North Star: "One designer, three materials"**

The same drawing can be a paper pop-up book, kites on strings, or plain lines on graph paper. Type, layout, controls and wording stay the same. Only the material changes.

The drawing is the page. It fills the first screen, it can be pulled at once, and the words stay out of its way.

## Colors

Everything is cool except the answer.

- **Ink** (#101a7a): text, outlines, the main button, the book's cover.
- **Cobalt** (#2336d9): the book's pages and the explanation section.
- **Mint** (#a9f0d6): the page around the pop-up book.
- **Green** (#1fc48b): circle A. **White**: circle B. **Sky** (#6ec3ff): circle C.
- **Yellow** (#ffc700): the answer.

**The Answer Rule.** Yellow is only for the answer: the dots, the line, and the button that draws them. It is the one warm colour on the site, so the eye goes there first. In "On the dot" the dot turns yellow only when it is exactly on the point. In "Pythagoras" the mark in the corner is yellow only while the angle is right.

**The One Shade Rule.** Each shape has its colour and one shade. The shade is a fold on the paper cone and a sewn panel on the kite.

Pink and red were tried and rejected by the owner.

## Typography

**Dela Gothic One** is heavy and wide, like letters cut from card. It is for headings, circle letters and dot labels. **Atkinson Hyperlegible Next** is made to be easy to read, and is for everything else. Numbers that change while you drag use figures of equal width.

The base size grows with the window, so a 4K screen gets larger text and thicker lines instead of a tiny page.

## Layout

The stage takes all the space left by the title bar and the panel. The panel sits beside it on wide screens and under it on upright ones. On phones the main button waits at the bottom, under the thumb. Spaces inside a group are small and spaces between groups are large.

## Elevation & Depth

No drop shadows and no glass. Depth comes from the real 3D scene, whose shadows are worked out from the cones.

## Shapes

**The Circle Rule.** Only circles are round. Buttons, panels and pictures have square corners, as if cut from paper.

**The Thin Line Rule.** The yellow line is 3 units wide with a 1.25 unit ink edge, and the other lines are 1.5. A wide line would hide whether the dots are really on it.

## Components

- **Buttons** are flat pieces of card, at least 2.75rem high. White for normal, ink for the main action, yellow only for the button that draws the answer.
- **The switch** is one strip of card with the chosen part in ink. It is a group of radio buttons.
- **Sliders** carry the colour of the circle they change.
- **The measurement box** is ink with a yellow number, because the number is the answer.

## Do's and Don'ts

### Do:

- **Do** change values in `tokens.css` and nowhere else.
- **Do** keep every label readable without colour. Circles and dots carry letters.
- **Do** check a new drawing in all three looks, on a phone and on a large screen.

### Don't:

- **Don't** use yellow for decoration, or add another warm colour.
- **Don't** round anything that is not a circle.
- **Don't** add gradients, borders around boxes, drop shadows, badges or small labels above headings.
