// #672: ported from v1 board-prefs (#216): shared board look, quiet WCAG audit, renderer hit-testing and double-tap.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { emptyBoard, loadBoard, mountBoard, N } from './load-board';

const KEY = 'play3cr_board_prefs';
beforeEach(() => localStorage.clear());

describe('presets meet WCAG 2.2 AA on their own background', () => {
  const { Prefs } = loadBoard();
  for (const theme of ['paper', 'stone']) {
    for (const p of Prefs.PRESETS[theme]) {
      test.each(['edge', 'cell'])(`${theme}/${p.id} with coords=%s has no problems`, (coords) => {
        const s = Prefs.set({ theme, [theme + 'Preset']: p.id, coords });
        expect(Prefs.problems(s)).toEqual([]);
      });
    }
  }
});

describe('BoardPrefs store', () => {
  test('defaults: paper, cream preset, edge coordinates, last move on', () => {
    expect(loadBoard().Prefs.get()).toMatchObject({ theme: 'paper', paperPreset: 'cream', stonePreset: 'kaya', coords: 'edge', showLastMove: true, showMoveNumbers: false });
  });

  // loadBoard() clears storage, but the store reads it lazily: seed after loading.
  test('migrates the pre-#216 Paper/Stone key', () => {
    const { Prefs } = loadBoard();
    localStorage.setItem('play3cr_board_display', 'stone');
    expect(Prefs.get().theme).toBe('stone');
  });

  test('corrupt or hostile stored values fall back per field', () => {
    const { Prefs } = loadBoard();
    localStorage.setItem(KEY, JSON.stringify({ theme: 'neon', coords: 'cell', paper: { bg: 'red; x', xColor: '#ABCDEF', style: 'sparkle' }, showLastMove: 'yes' }));
    const s = Prefs.get();
    expect(s.theme).toBe('paper');
    expect(s.coords).toBe('cell');
    expect(s.paper.bg).toBe('#fbf8f1');
    expect(s.paper.xColor).toBe('#abcdef');
    expect(s.paper.style).toBe('classic');
    expect(s.showLastMove).toBe(true);
  });

  test('unparseable JSON → defaults', () => {
    const { Prefs } = loadBoard();
    localStorage.setItem(KEY, '{nope');
    expect(Prefs.get().theme).toBe('paper');
  });

  test('picking a preset copies its colours; editing one colour marks the look custom', () => {
    const { Prefs } = loadBoard();
    let s = Prefs.set({ paperPreset: 'kraft' });
    expect(s.paper.bg).toBe('#e7d3ad');
    s = Prefs.set({ paper: { oColor: '#000000' } });
    expect(s.paperPreset).toBe('custom');
    expect(s.paper.bg).toBe('#e7d3ad');
    expect(s.paper.oColor).toBe('#000000');
  });

  test('changing only the symbol style keeps the preset', () => {
    const s = loadBoard().Prefs.set({ paper: { style: 'hand' } });
    expect(s.paperPreset).toBe('cream');
    expect(s.paper.style).toBe('hand');
  });

  test('set() persists, keeps the legacy key in sync and fires boardprefschange', () => {
    const { Prefs } = loadBoard();
    const seen = vi.fn();
    window.addEventListener('boardprefschange', seen);
    Prefs.set({ theme: 'stone' });
    window.removeEventListener('boardprefschange', seen);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(KEY)!).theme).toBe('stone');
    expect(localStorage.getItem('play3cr_board_display')).toBe('stone');
  });

  test('another tab writing the key → live update here', () => {
    const { Prefs } = loadBoard();
    Prefs.get();
    localStorage.setItem(KEY, JSON.stringify({ theme: 'stone' }));
    const seen = vi.fn();
    window.addEventListener('boardprefschange', seen);
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    window.removeEventListener('boardprefschange', seen);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(Prefs.get().theme).toBe('stone');
  });
});

describe('quiet contrast audit', () => {
  test('a pale O on cream is reported with a passing suggestion', () => {
    const { Prefs } = loadBoard();
    const s = Prefs.set({ paper: { oColor: '#9fc3f0' } });
    const probs = Prefs.problems(s);
    expect(probs.map((p: any) => p.key)).toEqual(['paper.oColor']);
    const { ratio } = (window as any).BoardContrast;
    expect(ratio('#9fc3f0', s.paper.bg)).toBeLessThan(3);
    expect(ratio(probs[0].suggestion, s.paper.bg)).toBeGreaterThanOrEqual(3);
  });

  test('a light grid is advisory only — never reported', () => {
    const { Prefs } = loadBoard();
    expect(Prefs.problems(Prefs.set({ paper: { grid: '#f5f5f5' } }))).toEqual([]);
  });

  test('a stone board too dark for black stones is reported', () => {
    const { Prefs } = loadBoard();
    const probs = Prefs.problems(Prefs.set({ theme: 'stone', stone: { bg: '#2a2a2a' } }));
    expect(probs.some((p: any) => p.what === 'blackStone')).toBe(true);
  });
});

describe('renderer input', () => {
  function setup(clickMode: string) {
    const b = mountBoard({ clickMode });
    b.r.setState({ board: emptyBoard(), interactive: true, isMyTurn: true, myColor: 'BLACK' });
    // 1 css px = 1 viewBox unit, pitch 40.
    const { m, VW } = b.r.geo;
    b.r.svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: VW, height: VW });
    const at = (x: number, y: number) => ({ clientX: m + x * 40 + 20, clientY: m + y * 40 + 20 });
    return { ...b, at };
  }

  test('a click maps to the cell under it', () => {
    const { r, at } = setup('single');
    expect(r._cellFromClient(at(0, 0).clientX, at(0, 0).clientY)).toEqual({ x: 0, y: 0 });
    expect(r._cellFromClient(at(14, 7).clientX, at(14, 7).clientY)).toEqual({ x: 14, y: 7 });
    expect(r._cellFromClient(1, 1)).toBeNull(); // in the label margin
  });

  test('single mode places on the first click', () => {
    const { r, onCellClick, at } = setup('single');
    r._onClick(at(5, 6));
    expect(onCellClick).toHaveBeenCalledWith(5, 6);
  });

  test('double mode: first click marks pending, second on the same cell places', () => {
    const { r, onCellClick, at } = setup('double');
    r._onClick(at(5, 6));
    expect(onCellClick).not.toHaveBeenCalled();
    expect(r._pendingCell).toEqual({ x: 5, y: 6 });
    r._onClick(at(5, 6));
    expect(onCellClick).toHaveBeenCalledWith(5, 6);
    expect(r._pendingCell).toBeNull();
  });

  test('occupied cells and walls are ignored', () => {
    const { r, onCellClick, at } = setup('single');
    const board = emptyBoard();
    board[1][1] = 2; board[2][2] = -1;
    r.setState({ board });
    r._onClick(at(1, 1));
    r._onClick(at(2, 2));
    expect(onCellClick).not.toHaveBeenCalled();
  });

  test('a second renderer on the same element replaces the first (no double placement)', () => {
    const { r, onCellClick, Renderer, at } = setup('single');
    const second = vi.fn();
    const r2 = new Renderer(r.svg, { boardSize: N, onCellClick: second, clickMode: 'single' });
    r2.setState({ board: r.board, interactive: true, isMyTurn: true });
    r.svg.dispatchEvent(new MouseEvent('click', at(3, 3)));
    expect(onCellClick).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(3, 3);
  });

  test('cell coordinates mode numbers empty cells only', () => {
    const { r, Prefs } = setup('single');
    Prefs.set({ coords: 'cell' });
    const board = emptyBoard();
    board[7][7] = 1;
    r.setState({ board });
    const texts = [...r.svg.querySelectorAll('text')].map((t: any) => t.textContent);
    expect(texts).not.toContain('1'); // centre is occupied
    expect(texts).toContain('2');
    expect(texts.length).toBe(N * N - 1);
  });
});
