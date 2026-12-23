import { existsSync, readdirSync } from 'node:fs';
import type { AstroIntegration } from 'astro';
import { defineConfig } from 'astro/config';
import { fonts } from './src/styles/fonts';

// The deploy workflow asks GitHub Pages for the address and passes it in, so
// moving from hulkbuilder.github.io/math to a custom domain needs no edit here.
const { SITE_ORIGIN, BASE_PATH } = process.env;

/** Every folder in src/demos that has a Page.astro becomes a page with the folder's name. */
const demoPages: AstroIntegration = {
  name: 'demo-pages',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      for (const slug of readdirSync('src/demos')) {
        const entrypoint = `./src/demos/${slug}/Page.astro`;
        if (existsSync(entrypoint)) injectRoute({ pattern: `/${slug}`, entrypoint });
      }
    },
  },
};

export default defineConfig({
  output: 'static',
  site: SITE_ORIGIN || undefined,
  base: BASE_PATH || '/',
  trailingSlash: 'always',
  fonts,
  integrations: [demoPages],
});
