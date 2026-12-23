/**
 * Keeps demos apart, so work on one can never break another: a demo may use
 * itself, the base and the shared page parts, and the base may use only itself.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEMOS } from '.';

const filesIn = (folder: string): string[] =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((name) => join(folder, name))
    .filter((path) => statSync(path).isFile() && /\.(ts|astro)$/.test(path));

/** The project files that this file imports, as paths from the project's root. */
const importsOf = (path: string): string[] =>
  [...readFileSync(path, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]*)['"]/g)].map(([, to]) =>
    normalize(join(dirname(path), to!)),
  );

const inside = (path: string, folder: string) => path === normalize(folder) || path.startsWith(normalize(folder) + sep);

describe('every demo stands on its own', () => {
  it.each(DEMOS.map((demo) => demo.slug))('%s uses only itself and the shared parts', (slug) => {
    const allowed = [`src/demos/${slug}`, 'src/base', 'src/components', 'src/layouts', 'src/styles', 'src/assets', 'src/site'];
    for (const path of filesIn(`src/demos/${slug}`)) {
      // demo.ts takes the type of its card from the index.
      const strangers = importsOf(path).filter(
        (to) => to !== normalize('src/demos') && !allowed.some((folder) => inside(to, folder)),
      );
      expect(strangers, path).toEqual([]);
    }
  });

  it.each(DEMOS)('$slug has a picture, and a page if it is ready', ({ slug, ready }) => {
    expect(slug).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(existsSync(`src/demos/${slug}/Picture.astro`)).toBe(true);
    expect(existsSync(`src/demos/${slug}/Page.astro`)).toBe(ready);
  });

  it('the base knows nothing about any demo or page', () => {
    for (const path of filesIn('src/base')) {
      expect(
        importsOf(path).filter((to) => !inside(to, 'src/base')),
        path,
      ).toEqual([]);
    }
  });

  it('only paper and gpu-stage pull in Three.js, so flat looks stay light', () => {
    const heavy = [...filesIn('src/base')].filter((path) => /^import \* as THREE|from 'three/m.test(readFileSync(path, 'utf8')));
    expect(heavy.map((path) => path.split(sep).at(-1)).sort()).toEqual(['gpu-stage.ts', 'paper.ts']);
  });
});
