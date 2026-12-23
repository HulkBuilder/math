import { wireLooks } from '../../base/draw/look';
import { MongeBoard } from './board';

/** The home page: the finished theorem, ready to be pulled about. */
export function startHome(root: HTMLElement): void {
  let sync = () => {};
  const board = new MongeBoard(root.querySelector<HTMLElement>('[data-stage]')!, {
    start: 'finished',
    scrolls: true,
    onChange: () => sync(),
  });
  sync = wireLooks(root, board);
}
