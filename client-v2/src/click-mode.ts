import { signal } from '@preact/signals';

/** Single/double tap to place: v1's `gomoku_click_mode` key and `clickmodechange` event, one writer in v2 (#611). */
export type ClickMode = 'single' | 'double';

const KEY = 'gomoku_click_mode';
// Bumped by every writer's event, so a component that reads the mode re-renders with it (#620).
const changes = signal(0);
window.addEventListener('clickmodechange', () => { changes.value = changes.peek() + 1; });

export function getClickMode(): ClickMode {
  void changes.value;
  try { return localStorage.getItem(KEY) === 'single' ? 'single' : 'double'; } catch { return 'double'; }
}

export function setClickMode(mode: string): void {
  try { localStorage.setItem(KEY, mode); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent('clickmodechange', { detail: { mode } }));
}
