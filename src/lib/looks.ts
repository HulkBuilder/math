import { LOOKS, type Look } from './look';

interface Board {
  readonly look: Look;
  setLook(look: Look): void;
}

/** Wire up the material switch that sits on the stage. */
export function wireLooks(root: HTMLElement, board: Board): () => void {
  const radios = new Map(LOOKS.map((look) => [look, root.querySelector<HTMLInputElement>(`[name="look"][value="${look}"]`)]));
  for (const [look, radio] of radios) radio?.addEventListener('change', () => board.setLook(look));
  const sync = (look: Look) => {
    const radio = radios.get(look);
    if (radio && !radio.checked) radio.checked = true;
  };
  sync(board.look);
  return () => sync(board.look);
}
