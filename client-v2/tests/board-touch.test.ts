// #672: ported from v1 board-pinch-zoom (#400), board-touch-scroll-page and board-touch-scroll-prevention (#104).
import { describe, expect, test, vi } from 'vitest';
import { emptyBoard, mountBoard } from './load-board';

function setup() {
  const b = mountBoard({}, 400);
  b.r.setState({ board: emptyBoard(), interactive: true, isMyTurn: true });
  return b;
}
const ptr = (r: any, type: string, id: number, x: number, y: number) => r._handlers[type]({ pointerType: 'touch', pointerId: id, clientX: x, clientY: y });
const vb = (r: any): any => r.svg.getAttribute('viewBox').split(' ').map(Number);
const pts = (list: number[][]) => list.map(([x, y]) => ({ clientX: x, clientY: y }));
const tev = (list: number[][]) => ({ touches: pts(list), cancelable: true, preventDefault: vi.fn() });
const end = (r: any, x: number, y: number, { left = 0, cancelable = true } = {}) => {
  const e = { touches: Array(left).fill({}), changedTouches: pts([[x, y]]), cancelable, preventDefault: vi.fn() };
  r._handlers.touchend(e); return e;
};
const zoom2x = (r: any) => {
  ptr(r, 'pointerdown', 1, 150, 200); ptr(r, 'pointerdown', 2, 250, 200);
  ptr(r, 'pointermove', 1, 100, 200); ptr(r, 'pointermove', 2, 300, 200);
};
const lift = (r: any) => {
  ptr(r, 'pointerup', 1, 0, 0); end(r, 0, 0, { left: 1 }); ptr(r, 'pointerup', 2, 0, 0); end(r, 0, 0);
};

describe('pinch zoom (#400)', () => {
  test('spreading two fingers zooms in, clamped to 4×', () => {
    const { r } = setup();
    const full = vb(r);
    zoom2x(r);
    expect(vb(r)[2]).toBeCloseTo(full[2] / 2, 5);
    ptr(r, 'pointermove', 1, -2000, 200); ptr(r, 'pointermove', 2, 2400, 200);
    expect(vb(r)[2]).toBeCloseTo(full[2] / 4, 5);
  });

  test('pinching back to about 1× snaps to the full board', () => {
    const { r } = setup();
    const full = vb(r);
    zoom2x(r);
    ptr(r, 'pointermove', 1, 149, 200); ptr(r, 'pointermove', 2, 251, 200); // 1.02×
    expect(vb(r)).toEqual(full);
  });

  test('cell hit-testing follows the zoomed view', () => {
    const { r } = setup();
    const before = r._cellFromClient(200, 200);
    zoom2x(r); // anchored at the centre
    expect(r._cellFromClient(200, 200)).toEqual(before);
    expect(r._cellFromClient(0, 200).x).toBeGreaterThan(before.x - 5);
    expect(r._cellFromClient(0, 200).x).not.toBe(0);
  });

  test('the touchend of a pinch places no stone; the next plain tap does', () => {
    const { r, onCellClick } = setup();
    zoom2x(r);
    ptr(r, 'pointerup', 1, 100, 200); end(r, 100, 200, { left: 1 });
    ptr(r, 'pointerup', 2, 300, 200); end(r, 300, 200);
    expect(onCellClick).not.toHaveBeenCalled();
    ptr(r, 'pointerdown', 3, 200, 200); ptr(r, 'pointerup', 3, 200, 200); end(r, 200, 200);
    expect(onCellClick).toHaveBeenCalledTimes(1);
  });

  test('one-finger drag pans a zoomed board and places no stone; no pan at 1×', () => {
    const { r, onCellClick } = setup();
    ptr(r, 'pointerdown', 1, 200, 200); ptr(r, 'pointermove', 1, 100, 200);
    expect(vb(r)[0]).toBe(r.geo.vx);
    ptr(r, 'pointerup', 1, 100, 200);
    zoom2x(r); lift(r);
    const x0 = vb(r)[0];
    ptr(r, 'pointerdown', 5, 300, 200); ptr(r, 'pointermove', 5, 200, 200);
    expect(vb(r)[0]).toBeGreaterThan(x0);
    ptr(r, 'pointerup', 5, 200, 200); end(r, 200, 200);
    expect(onCellClick).not.toHaveBeenCalled();
  });

  test('double-tap on a non-actionable spot resets the zoom', () => {
    const { r, onCellClick } = setup();
    r.interactive = false; // spectator: taps never act
    zoom2x(r); lift(r);
    expect(r._zoom).toBeGreaterThan(1);
    end(r, 200, 200); end(r, 201, 201);
    expect(r._zoom).toBe(1);
    expect(vb(r)).toEqual([r.geo.vx, r.geo.vy, r.geo.VW, r.geo.VH]);
    expect(onCellClick).not.toHaveBeenCalled();
  });
});

describe('a touch on the board lets the page scroll', () => {
  test('full-size board allows one-finger page pan', () => {
    expect(setup().r.svg.style.touchAction).toBe('pan-x pan-y');
  });

  test('one-finger drag at 1× is not cancelled and places no stone', () => {
    const { r, onCellClick } = setup();
    r._handlers.touchstart(tev([[200, 200]]));
    const move = tev([[200, 260]]);
    r._handlers.touchmove(move);
    expect(move.preventDefault).not.toHaveBeenCalled();
    const e = end(r, 200, 260, { cancelable: false }); // the browser scrolled
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(onCellClick).not.toHaveBeenCalled();
  });

  test('pointercancel (scroll took over) also means no stone', () => {
    const { r, onCellClick } = setup();
    r._handlers.touchstart(tev([[200, 200]]));
    ptr(r, 'pointerdown', 1, 200, 200); ptr(r, 'pointercancel', 1, 200, 205);
    end(r, 200, 205);
    expect(onCellClick).not.toHaveBeenCalled();
  });

  test('a jitter under 10px is still a tap, also right after a scroll', () => {
    const { r, onCellClick } = setup();
    r._handlers.touchstart(tev([[200, 200]]));
    r._handlers.touchmove(tev([[200, 260]]));
    end(r, 200, 260, { cancelable: false });
    r._handlers.touchstart(tev([[200, 200]]));
    r._handlers.touchmove(tev([[204, 203]]));
    const e = end(r, 204, 203);
    expect(e.preventDefault).toHaveBeenCalledTimes(1);
    expect(onCellClick).toHaveBeenCalledTimes(1);
  });

  test('a two-finger move is cancelled (the page does not scroll)', () => {
    const { r } = setup();
    const move = tev([[150, 200], [250, 200]]);
    r._handlers.touchmove(move);
    expect(move.preventDefault).toHaveBeenCalled();
  });

  test('zoomed: touch-action none and one-finger moves cancelled; reset restores the pan', () => {
    const { r } = setup();
    zoom2x(r);
    expect(r.svg.style.touchAction).toBe('none');
    const move = tev([[200, 260]]);
    r._handlers.touchmove(move);
    expect(move.preventDefault).toHaveBeenCalled();
    r.resetZoom();
    expect(r.svg.style.touchAction).toBe('pan-x pan-y');
  });
});

// Without this the browser adds a synthetic click ~300ms later, which focused the chat box (#104).
describe('touchend always calls preventDefault (#104)', () => {
  test.each([
    ['spectator / pre-game', { interactive: false, isMyTurn: false }, true],
    ['not my turn', { interactive: true, isMyTurn: false }, true],
    ['no click handler', { interactive: true, isMyTurn: true }, false],
    ['my turn', { interactive: true, isMyTurn: true }, true],
  ])('%s', (_, state, handler) => {
    const { r } = setup();
    Object.assign(r, state);
    if (!handler) r.onCellClick = undefined;
    expect(end(r, 50, 50).preventDefault).toHaveBeenCalledTimes(1);
  });
});
