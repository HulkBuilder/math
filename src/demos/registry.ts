/**
 * Every demo on the site. The header menu and the home page are built from this
 * list. To add one: create src/pages/<slug>.astro, then add an entry here.
 */
export interface Demo {
  slug: string;
  name: string;
  /** The name on the menu, as short as it goes. */
  short: string;
  /** The idea in one line, for the home page. */
  hook: string;
  about: string;
  /** Demos that are not ready are listed as coming next, without a link. */
  ready: boolean;
}

export const DEMOS: readonly Demo[] = [
  {
    slug: 'monge',
    name: 'Monge’s theorem',
    short: 'Monge',
    hook: 'Three circles, one line',
    about: 'Draw any three circles and wrap each pair in straight lines. The crossing points always land in a row.',
    ready: true,
  },
  {
    slug: 'point',
    name: 'On the dot',
    short: 'Point',
    hook: 'How small is a point?',
    about: 'Put your dot right on a point. Then go ten times closer and see how far off you were.',
    ready: true,
  },
  {
    slug: 'pythagoras',
    name: 'Pythagoras’ theorem',
    short: 'Pythagoras',
    hook: 'Two squares that fill a third',
    about: 'Build squares on the sides of a right triangle and see the two small ones fit exactly into the big one.',
    ready: false,
  },
];
