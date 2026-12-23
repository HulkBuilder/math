import { defineConfig } from 'astro/config';
import { fonts } from './src/styles/fonts';

// The deploy workflow asks GitHub Pages for the address and passes it in, so
// moving from hulkbuilder.github.io/math to a custom domain needs no edit here.
const { SITE_ORIGIN, BASE_PATH } = process.env;

export default defineConfig({
  output: 'static',
  site: SITE_ORIGIN || undefined,
  base: BASE_PATH || '/',
  trailingSlash: 'always',
  fonts,
});
