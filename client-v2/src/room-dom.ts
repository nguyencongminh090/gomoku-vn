/**
 * room-dom.ts — the room's imperative views (#600), like clock.ts: room-store feeds them and no component renders
 * for a move or a reaction.
 */
import type { Cell, Color } from './types';
import { pieceSvg } from './v1';

export type Move = Cell & { color: Color };
export interface MovesView { update(history: Move[], boardSize: number): void }

/** Edge coordinates, A1 bottom-left (= GameUI.moveLabel). */
export const moveLabel = (m: Cell, n: number): string => String.fromCharCode(65 + m.x) + (n - m.y);

/**
 * Move list (= GameUI.renderMoves): black/white pairs, and on phones (room page) one cell per move in `grid`. One more
 * move appends; anything else (undo, resync, a new game) rebuilds.
 */
export function movesView(list: HTMLElement, pane: HTMLElement, empty: () => string, grid?: HTMLElement): MovesView {
  let count = -1;
  let size = 0;
  let last = '';
  let scrolling = false;
  const key = (m: Move) => `${m.x},${m.y},${m.color}`;
  const el = (tag: string, text = '', cls = ''): HTMLElement => {
    const n = document.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const row = (i: number, a: Move, b: Move | undefined, n: number) => {
    const li = el('li');
    li.append(el('span', String(i / 2 + 1), 'moves__n'), el('span', moveLabel(a, n)), el('span', b ? moveLabel(b, n) : ''));
    return li;
  };
  const gridRow = (m: Move, i: number, n: number) => {
    const li = el('li');
    li.innerHTML = pieceSvg(m.color === 'BLACK' ? 1 : 2, 'moves-grid__pc'); // board.js's own markup
    li.prepend(el('em', `${i + 1}.`));
    li.append(el('b', moveLabel(m, n)));
    return li;
  };
  const mark = (k: number) => {
    list.querySelector('.moves__cur')?.classList.remove('moves__cur');
    list.lastElementChild!.children[(k - 1) % 2 ? 2 : 1]!.classList.add('moves__cur');
    grid?.querySelector('.moves-grid__cur')?.classList.remove('moves-grid__cur');
    grid?.lastElementChild!.classList.add('moves-grid__cur');
  };
  const toEnd = () => {
    if (scrolling) return;
    scrolling = true;
    requestAnimationFrame(() => { scrolling = false; pane.scrollTop = pane.scrollHeight; });
  };
  return {
    update(history, n) {
      const k = history.length;
      const grows = count > 0 && size === n && !!history[count - 1] && key(history[count - 1]!) === last;
      if (grows && k === count) return;
      if (!k) {
        list.replaceChildren(el('li', empty(), 'moves__empty'));
        grid?.replaceChildren(el('li', empty(), 'moves__empty'));
      } else {
        if (grows && k === count + 1) {
          const i = k - 1;
          if (i % 2) list.lastElementChild!.children[2]!.textContent = moveLabel(history[i]!, n);
          else list.appendChild(row(i, history[i]!, undefined, n));
          grid?.appendChild(gridRow(history[i]!, i, n));
        } else {
          const rows: HTMLElement[] = [];
          for (let i = 0; i < k; i += 2) rows.push(row(i, history[i]!, history[i + 1], n));
          list.replaceChildren(...rows);
          grid?.replaceChildren(...history.map((m, i) => gridRow(m, i, n)));
        }
        mark(k);
        toEnd();
      }
      count = k; size = n; last = k ? key(history[k - 1]!) : '';
    },
  };
}

export const REACTIONS: Record<string, string> = { clap: '👏', heart: '❤️', fire: '🔥', wow: '😮' };
// = room-stage.js: one tap is a small burst, the tapped kind leads.
const BURST: Array<[string | 0, number]> = [[0, 0], ['fire', 150], ['heart', 300], [0, 500], ['wow', 700]];
const REACT_MAX = 25;

export function burst(box: HTMLElement, kind: string): void {
  if (!REACTIONS[kind]) return;
  BURST.forEach(([k, delay], i) => {
    const el = document.createElement('span');
    el.className = 'react';
    el.textContent = REACTIONS[k || kind]!;
    el.style.animationDelay = `${delay}ms`;
    el.style.left = `${[0, 20, 8, 28, 4][i % 5]! + Math.round(Math.random() * 6)}px`;
    el.style.setProperty('--drift', `${Math.round(Math.random() * 24 - 12)}px`);
    box.appendChild(el);
    el.addEventListener('animationend', () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 2400 + delay);
  });
  while (box.children.length > REACT_MAX) box.firstElementChild!.remove();
}
