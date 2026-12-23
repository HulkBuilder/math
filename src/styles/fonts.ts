/**
 * The font files. To change a font: install it from Fontsource, point `src` at
 * its file and change the name. Sizes and weights live in tokens.css.
 */
import { fontProviders } from 'astro/config';

/** One font file that covers these weights. */
const from = (path: string, weight: string) => {
  const variant = { src: [`./node_modules/${path}.woff2`] as [string], weight, style: 'normal' as const };
  return { variants: [variant] as [typeof variant] };
};

export const fonts = [
  {
    // Fat, cheerful and cut like paper. Headings, and the letters on the shapes.
    name: 'Dela Gothic One',
    cssVariable: '--font-display' as const,
    provider: fontProviders.local(),
    fallbacks: ['Verdana', 'sans-serif'],
    options: from('@fontsource/dela-gothic-one/files/dela-gothic-one-latin-400-normal', '400'),
  },
  {
    // Made by the Braille Institute so that similar letters are hard to mix up.
    name: 'Atkinson Hyperlegible Next',
    cssVariable: '--font-body' as const,
    provider: fontProviders.local(),
    fallbacks: ['Verdana', 'sans-serif'],
    options: from(
      '@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal',
      '200 800',
    ),
  },
  {
    // Stretches fractions and brackets properly. Only downloaded when a formula is on screen.
    name: 'Noto Sans Math',
    cssVariable: '--font-math' as const,
    provider: fontProviders.local(),
    fallbacks: ['math', 'serif'],
    optimizedFallbacks: false,
    options: from('@fontsource/noto-sans-math/files/noto-sans-math-latin-400-normal', '400'),
  },
];
