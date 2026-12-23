import type { DemoCard } from '..';

export default {
  name: 'Monge’s theorem',
  short: 'Monge',
  hook: 'Three circles, one line',
  about: 'Draw any three circles and wrap each pair in straight lines. The crossing points always land in a row.',
  order: 10,
  ready: true,
} satisfies DemoCard;
