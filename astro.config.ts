import { defineConfig, fontProviders } from 'astro/config';

// The deploy workflow asks GitHub Pages for the address and passes it in, so
// moving from hulkbuilder.github.io/math to a custom domain needs no edit here.
const { SITE_ORIGIN, BASE_PATH } = process.env;

const fontsource = (family: string) => (file: string) =>
  `./node_modules/@fontsource-variable/${family}/files/${family}-${file}.woff2`;
const jost = fontsource('jost');
const atkinson = fontsource('atkinson-hyperlegible-next');

export default defineConfig({
  output: 'static',
  site: SITE_ORIGIN || undefined,
  base: BASE_PATH || '/',
  trailingSlash: 'always',
  fonts: [
    {
      // Drawn from circles and straight lines, like the demos.
      name: 'Jost',
      cssVariable: '--font-display',
      provider: fontProviders.local(),
      fallbacks: ['Futura', 'sans-serif'],
      options: { variants: [{ src: [jost('latin-wght-normal')], weight: '100 900', style: 'normal' }] },
    },
    {
      // Made by the Braille Institute so that similar letters are hard to mix up.
      name: 'Atkinson Hyperlegible Next',
      cssVariable: '--font-body',
      provider: fontProviders.local(),
      fallbacks: ['Verdana', 'sans-serif'],
      options: { variants: [{ src: [atkinson('latin-wght-normal')], weight: '200 800', style: 'normal' }] },
    },
    {
      // Stretches fractions and brackets properly. Only downloaded when a formula is on screen.
      name: 'Noto Sans Math',
      cssVariable: '--font-math',
      provider: fontProviders.local(),
      fallbacks: ['math', 'serif'],
      optimizedFallbacks: false,
      options: {
        variants: [
          {
            src: ['./node_modules/@fontsource/noto-sans-math/files/noto-sans-math-latin-400-normal.woff2'],
            weight: '400',
            style: 'normal',
          },
        ],
      },
    },
  ],
});
