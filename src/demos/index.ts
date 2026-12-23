/**
 * Every demo on the site, found by looking at the folders next to this file.
 * Nothing here needs to change when a demo is added: see CONTRIBUTING.md.
 */
export interface DemoCard {
  name: string;
  /** The name on the menu, as short as it goes. */
  short: string;
  /** The idea in one line, for the home page. */
  hook: string;
  about: string;
  /** Its place on the menu and the home page. Leave gaps, so others fit between. */
  order: number;
  /** False while there is no page yet. It is then listed as coming next, without a link. */
  ready: boolean;
}

export interface Demo extends DemoCard {
  /** The folder's name, which is also the page's address. */
  slug: string;
}

const cards = import.meta.glob<DemoCard>('./*/demo.ts', { eager: true, import: 'default' });

export const DEMOS: readonly Demo[] = Object.entries(cards)
  .map(([path, card]) => ({ ...card, slug: path.split('/')[1]! }))
  .sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
