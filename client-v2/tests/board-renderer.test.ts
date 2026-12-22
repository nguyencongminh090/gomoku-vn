// #672: ported from v1 board-incremental-draw (#378), board-optimistic-stone (#153/#155), board-renju-forbidden (#425)
// and board-viewer-peek. Each drives BoardRenderer the way room-store / tmatch-store do.
import { describe, expect, test, vi } from 'vitest';
import RenjuModule from '@shared/js/renju.js';
import type { RenjuApi } from '../src/types';
import { emptyBoard, loadBoard, mountBoard } from './load-board';

const Renju = RenjuModule as unknown as RenjuApi;

describe('one-move draw (#378)', () => {
  function setup(prefs: object) {
    const b = mountBoard();
    b.Prefs.set(prefs);
    const game = { board: emptyBoard(), hist: [] as object[] };
    b.r.setState({ board: game.board, moveHistory: game.hist, lastMove: null });
    return { ...b, game };
  }
  // What a store does after a move mutates the board in place.
  function play(r: any, game: { board: number[][]; hist: object[] }, x: number, y: number) {
    const color = game.hist.length % 2 ? 'WHITE' : 'BLACK';
    game.board[y]![x] = color === 'BLACK' ? 1 : 2;
    game.hist.push({ x, y, color });
    r.setState({ board: game.board, moveHistory: game.hist, lastMove: { x, y }, isMyTurn: true });
  }
  const fullRedraw = (r: any) => { r._draw(); return r.svg.innerHTML; };

  // Later stones land both after and before earlier ones in row-major order (overlap order matters).
  const MOVES: any[] = [[7, 7], [8, 8], [6, 6], [7, 8], [0, 0], [14, 14], [7, 6], [8, 7]];
  const LOOKS: object[] = [];
  for (const theme of ['paper', 'stone']) {
    for (const coords of ['edge', 'cell']) {
      for (const showMoveNumbers of [false, true]) {
        for (const showLastMove of [true, false]) LOOKS.push({ theme, coords, showMoveNumbers, showLastMove });
      }
    }
  }

  test.each(LOOKS.map((l) => [JSON.stringify(l), l] as const))('%s: patched markup equals a full redraw', (_, look) => {
    const { r, game } = setup(look);
    const draw = vi.spyOn(r, '_draw');
    for (const [x, y] of MOVES) {
      play(r, game, x, y);
      const patched = r.svg.innerHTML;
      expect(fullRedraw(r)).toBe(patched);
    }
    expect(draw).toHaveBeenCalledTimes(MOVES.length); // only the fullRedraw() calls: setState never rebuilt
  });

  test('a move keeps the existing stone nodes (no rebuild)', () => {
    const { r, game } = setup({ theme: 'stone' });
    play(r, game, 7, 7);
    const first = r.svg.querySelector('.gboard__pcs [data-c]');
    play(r, game, 8, 8);
    expect(r.svg.querySelector('.gboard__pcs [data-c]')).toBe(first);
    expect(r.svg.querySelectorAll('.gboard__pcs [data-c]')).toHaveLength(2);
  });

  test('the overlay is kept and still last', () => {
    const { r, game } = setup({ theme: 'paper' });
    play(r, game, 7, 7);
    const ov = r.svg.querySelector('.gboard__ov');
    play(r, game, 3, 3);
    expect(r.svg.lastElementChild).toBe(ov);
  });

  const FALLBACKS: [string, (ctx: any) => void][] = [
    ['two stones at once (resync)', ({ r, game }) => {
      game.board[1][1] = 1; game.board[2][2] = 2;
      game.hist.push({ x: 1, y: 1, color: 'BLACK' }, { x: 2, y: 2, color: 'WHITE' });
      r.setState({ board: game.board, moveHistory: game.hist, lastMove: { x: 2, y: 2 } });
    }],
    ['undo (stone removed)', ({ r, game }) => {
      game.board[7][7] = 0; game.hist.pop();
      r.setState({ board: game.board, moveHistory: game.hist, lastMove: null });
    }],
    ['new board array (new game)', ({ r, game }) => {
      game.board = emptyBoard(); game.hist = [];
      r.setState({ board: game.board, moveHistory: game.hist, lastMove: null });
    }],
    ['winning line appears', ({ r, game }) => {
      game.board[3][3] = 2; game.hist.push({ x: 3, y: 3, color: 'WHITE' });
      r.setState({ board: game.board, moveHistory: game.hist, lastMove: { x: 3, y: 3 }, winLine: [{ x: 3, y: 3 }] });
    }],
    ['history did not grow (state-only setState)', ({ r }) => { r.setState({ isMyTurn: false }); }],
    ['look changed between moves', ({ r, game, Prefs }) => {
      // Pinned look: no boardprefschange redraw, so only setState may notice the change.
      r._pinnedPrefs = { ...Prefs.get(), theme: 'stone' };
      game.board[3][3] = 2; game.hist.push({ x: 3, y: 3, color: 'WHITE' });
      r.setState({ board: game.board, moveHistory: game.hist, lastMove: { x: 3, y: 3 } });
    }],
  ];
  test.each(FALLBACKS)('falls back to a full draw: %s', (_, change) => {
    const b = setup({ theme: 'paper' });
    play(b.r, b.game, 7, 7);
    const draw = vi.spyOn(b.r, '_draw');
    change(b);
    expect(draw).toHaveBeenCalledTimes(1);
    const after = b.r.svg.innerHTML;
    expect(fullRedraw(b.r)).toBe(after);
  });
});

// /diag (standalone/js/diag/diag-board.js) still hands the renderer a <canvas>.
test('a <canvas> is swapped in place for an <svg> keeping its id', () => {
  const { Renderer } = loadBoard();
  document.body.innerHTML = '<div><canvas id="board"></canvas></div>';
  const r = new Renderer(document.getElementById('board'), { boardSize: 15 });
  expect(r.svg.tagName.toLowerCase()).toBe('svg');
  expect(document.getElementById('board')).toBe(r.svg);
  expect(document.querySelector('canvas')).toBeNull();
});

describe('optimistic stone (#153)', () => {
  function setup() {
    const b = mountBoard();
    b.r.setState({ board: emptyBoard() });
    return b;
  }
  const optimistic = (r: any) => r.svg.querySelector('.gboard__ov .gboard__optimistic');

  test('set draws it at once, null removes it (rollback)', () => {
    const { r } = setup();
    r.setOptimisticStone({ x: 3, y: 4, color: 'BLACK' });
    expect(optimistic(r).getAttribute('data-x')).toBe('3');
    expect(optimistic(r).getAttribute('data-y')).toBe('4');
    r.setOptimisticStone(null);
    expect(optimistic(r)).toBeNull();
  });

  test('markOptimisticWarning flips warning without moving the stone', () => {
    const { r } = setup();
    r.setOptimisticStone({ x: 3, y: 4, color: 'WHITE' });
    r.markOptimisticWarning();
    expect(r.optimisticStone).toEqual({ x: 3, y: 4, color: 'WHITE', warning: true });
    expect(optimistic(r).getAttribute('data-x')).toBe('3');
  });

  test('markOptimisticWarning is a no-op if the stone was already cleared', () => {
    const { r } = setup();
    r.markOptimisticWarning();
    expect(r.optimisticStone).toBeNull();
    expect(optimistic(r)).toBeNull();
  });

  test('survives a setState() that does not mention it', () => {
    const { r } = setup();
    r.setOptimisticStone({ x: 1, y: 1, color: 'BLACK' });
    r.setState({ isMyTurn: false });
    expect(optimistic(r)).not.toBeNull();
  });

  test('is never written into the confirmed board', () => {
    const { r } = setup();
    r.setOptimisticStone({ x: 2, y: 2, color: 'BLACK' });
    expect(r.board[2][2]).toBe(0);
  });

  test.each([['paper', 'BLACK', 1], ['paper', 'WHITE', 2], ['stone', 'BLACK', 1], ['stone', 'WHITE', 2]] as const)(
    '%s + %s: same shapes as the confirmed piece, no ring (#155)', (theme, color, value) => {
      const confirmedBoard = setup();
      confirmedBoard.Prefs.set({ theme });
      const board = emptyBoard(); board[4][3] = value;
      confirmedBoard.r.setState({ board });
      const confirmed = confirmedBoard.r.svg.innerHTML;
      // Gradient/filter ids carry the renderer's uid: compare on the same renderer.
      const r = confirmedBoard.r;
      r.setState({ board: emptyBoard() });
      r.setOptimisticStone({ x: 3, y: 4, color });
      const inner = optimistic(r).innerHTML;
      expect(inner.length).toBeGreaterThan(0);
      expect(confirmed).toContain(inner);
      expect(optimistic(r).querySelector('.gboard__warning')).toBeNull();
      expect(optimistic(r).getAttribute('opacity')).toBeNull();
    });

  test('warning adds one solid ring (retry cue), not a dashed one', () => {
    const { r } = setup();
    r.setOptimisticStone({ x: 3, y: 4, color: 'BLACK', warning: true });
    const ring = optimistic(r).querySelector('.gboard__warning');
    expect(ring).not.toBeNull();
    expect(ring.getAttribute('stroke-dasharray')).toBeNull();
  });

  test('the look follows BoardPrefs live', () => {
    const { r, Prefs } = setup();
    r.setOptimisticStone({ x: 3, y: 4, color: 'BLACK' });
    expect(optimistic(r).innerHTML).toContain('<path'); // paper X
    Prefs.set({ theme: 'stone' });
    expect(optimistic(r).innerHTML).toContain('<circle');
    expect(optimistic(r).innerHTML).not.toContain('<path');
  });
});

describe('Renju forbidden cells (#425)', () => {
  function setup() {
    const b = mountBoard({}, 400);
    const board = emptyBoard();
    for (const [x, y] of [[5, 7], [6, 7], [7, 5], [7, 6]]) board[y!]![x!] = 1; // double three at 7,7
    b.r.setState({ board, interactive: true });
    return { ...b, board };
  }
  const marks = (r: any) => r.svg.querySelectorAll('.gboard__forbidden path');

  test('the detector’s cells get a sign, nothing otherwise', () => {
    const { r, board } = setup();
    expect(marks(r)).toHaveLength(0);
    const pts = Renju.forbiddenPoints(board.map((row: number[]) => row.slice()));
    expect(pts.some((p) => p.x === 7 && p.y === 7)).toBe(true);
    r.setState({ forbidden: pts.map(({ x, y }) => ({ x, y })) });
    expect(marks(r)).toHaveLength(pts.length);
  });

  test('clearing the list removes the signs (opponent turn / game over)', () => {
    const { r } = setup();
    r.setState({ forbidden: [{ x: 7, y: 7 }] });
    expect(marks(r)).toHaveLength(1);
    r.setState({ forbidden: [] });
    expect(marks(r)).toHaveLength(0);
  });

  test('an occupied cell never shows a sign', () => {
    const { r } = setup();
    r.setState({ forbidden: [{ x: 5, y: 7 }] });
    expect(marks(r)).toHaveLength(0);
  });
});

describe('viewer peek: highlight only, nothing sent', () => {
  // 15×15 in a 400px box: cell (7,7) sits at the centre.
  function setup(state: object = { interactive: false, peek: true }) {
    const b = mountBoard({}, 400);
    b.r.setState({ board: emptyBoard(), ...state });
    return b;
  }
  const click = (r: any, x = 200, y = 200) => r._handlers.click({ clientX: x, clientY: y });
  const tap = (r: any) => r._handlers.touchend({ touches: [], changedTouches: [{ clientX: 200, clientY: 200 }], cancelable: true, preventDefault() {} });
  const hover = (r: any) => r._handlers.pointermove({ pointerType: 'mouse', pointerId: 1, clientX: 200, clientY: 200 });
  const mark = (r: any) => r.svg.querySelector('.gboard__mark');

  test('viewer click highlights a cell and sends nothing', () => {
    const { r, onCellClick } = setup();
    click(r);
    expect(r._markCell).toEqual({ x: 7, y: 7 });
    expect(mark(r)).not.toBeNull();
    expect(onCellClick).not.toHaveBeenCalled();
  });

  test('same cell again clears it; another cell moves it; the margin changes nothing', () => {
    const { r } = setup();
    click(r); click(r);
    expect(mark(r)).toBeNull();
    const right = 200 + (2 * 40 * 400) / r.geo.VW; // two cells to the right of the centre
    click(r); click(r, right, 200);
    expect(r._markCell).toEqual({ x: 9, y: 7 });
    click(r, 1, 1);
    expect(r._markCell).toEqual({ x: 9, y: 7 });
  });

  test('viewer tap highlights too, also on an occupied cell', () => {
    const { r, onCellClick } = setup();
    r.board[7][7] = 1;
    tap(r);
    expect(mark(r)).not.toBeNull();
    expect(onCellClick).not.toHaveBeenCalled();
  });

  test('viewer hover shows the ghost although it is not their turn', () => {
    const { r } = setup();
    hover(r);
    expect(r._hoverCell).toEqual({ x: 7, y: 7 });
  });

  test('without peek a non-interactive board stays inert', () => {
    const { r } = setup({ interactive: false });
    click(r); tap(r); hover(r);
    expect(r._markCell).toBeNull();
    expect(r._hoverCell).toBeNull();
  });

  test('a player never gets the viewer mark; the click still plays', () => {
    const { r, onCellClick } = setup({ interactive: true, isMyTurn: true, peek: true });
    click(r);
    expect(r._markCell).toBeNull();
    expect(onCellClick).toHaveBeenCalledWith(7, 7);
  });

  test('the mark clears when the viewer sits down', () => {
    const { r } = setup();
    click(r);
    r.setState({ interactive: true, peek: false });
    expect(r._markCell).toBeNull();
  });

  test('the mark survives a move redraw', () => {
    const { r } = setup();
    click(r);
    const board = emptyBoard(); board[3][3] = 1;
    r.setState({ board, lastMove: { x: 3, y: 3 } });
    expect(mark(r)).not.toBeNull();
  });
});
