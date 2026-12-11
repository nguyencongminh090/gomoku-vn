/** Single/double tap to place: v1's `gomoku_click_mode` key and `clickmodechange` event, one writer in v2 (#611). */
export type ClickMode = 'single' | 'double';

const KEY = 'gomoku_click_mode';

export function getClickMode(): ClickMode {
  try { return localStorage.getItem(KEY) === 'single' ? 'single' : 'double'; } catch { return 'double'; }
}

export function setClickMode(mode: string): void {
  try { localStorage.setItem(KEY, mode); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent('clickmodechange', { detail: { mode } }));
}
