/**
 * Which controls to show. Phones and tablets start in touch mode; a laptop with
 * a touchscreen switches when the glass is touched, and back when a key is used.
 */
const FORCED = import.meta.env.DEV && new URLSearchParams(location.search).has('touch');
const COARSE = FORCED || matchMedia('(pointer: coarse)').matches;

/** A phone or tablet: smaller textures and a lighter starting picture quality. */
export const HANDHELD = COARSE;

let touch = COARSE;

export const isTouch = (): boolean => touch;

function setTouch(on: boolean): void {
  touch = on;
  document.documentElement.classList.toggle('touch', on);
}

export function watchInputKind(): void {
  setTouch(touch);
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && !touch) setTouch(true);
  }, { capture: true });
  window.addEventListener('keydown', (e) => {
    const typing = e.target instanceof HTMLInputElement;
    if (touch && !typing && /^(Key|Arrow|Space|Enter)/.test(e.code)) setTouch(false);
  }, { capture: true });
}

/** Fill the screen and hold it sideways, where the browser allows it (iPhones do not). */
export async function goWide(): Promise<void> {
  if (!touch || document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    const o = screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> };
    await o.lock?.('landscape');
  } catch {
    // Not supported or refused: the game still plays in the page.
  }
}
