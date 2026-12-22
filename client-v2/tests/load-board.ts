// board.js is a classic IIFE that fills window: evaluate a fresh copy, so no prefs cache survives a test.
import { vi } from 'vitest';
import src from '../src/shared/js/board.js?raw';

export const N = 15;
export const emptyBoard = (): any => Array.from({ length: N }, () => Array<number>(N).fill(0));

export function loadBoard() {
  const w = window as any;
  delete w.BoardRenderer;
  delete w.BoardPrefs;
  localStorage.clear();
  (0, eval)(src);
  return { Renderer: w.BoardRenderer, Prefs: w.BoardPrefs };
}

/** A renderer on a bare <svg>. `px` = the on-screen size; without it jsdom reports a 0×0 box. */
export function mountBoard(opts: object = {}, px?: number) {
  const { Renderer, Prefs } = loadBoard();
  document.body.innerHTML = '<div><svg id="board"></svg></div>';
  const onCellClick = vi.fn();
  const r = new Renderer(document.getElementById('board'), { boardSize: N, clickMode: 'single', onCellClick, ...opts });
  if (px) r.svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: px, height: px });
  return { r, onCellClick, Renderer, Prefs };
}
