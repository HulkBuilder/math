/** The three materials the site can be shown in. Their colours are in styles/tokens.css. */
export const LOOKS = ['popup', 'kites', 'plain'] as const;
export type Look = (typeof LOOKS)[number];

export const LOOK_NAMES: Record<Look, string> = { popup: 'Pop-up', kites: 'Kites', plain: 'Plain' };

const isLook = (name: unknown): name is Look => LOOKS.includes(name as Look);

/** Base.astro sets the attribute before the page is painted, so this is always up to date. */
export function currentLook(): Look {
  const { look } = document.documentElement.dataset;
  return isLook(look) ? look : 'popup';
}

/** Read a number from tokens.css, so script and page never drift apart. */
export const token = (name: string): number => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));

export function setLook(look: Look, remember = true): void {
  document.documentElement.dataset.look = look;
  const ground = getComputedStyle(document.documentElement).getPropertyValue('--ground').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', ground);
  if (!remember) return;
  try {
    localStorage.setItem('look', look);
  } catch {
    // Private windows may refuse storage. The look still changes for this page.
  }
}
