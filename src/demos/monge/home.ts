import { wireLooks } from '../../lib/looks';
import { Board } from './board';

/** The home page: the finished theorem, ready to be pulled about. */
export function startHome(root: HTMLElement): void {
  let sync = () => {};
  const board = new Board(root.querySelector<HTMLElement>('[data-stage]')!, {
    start: 'finished',
    scrolls: true,
    onChange: () => sync(),
  });
  sync = wireLooks(root, board);
}
