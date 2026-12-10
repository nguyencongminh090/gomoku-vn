import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { formatClock, RoomClock } from '../src/clock';
import { href, navigate, parse, puzzleEditPath, puzzlePath, registerNavGuard, replayPath, roomPath, route } from '../src/router';
import type { TimerSync } from '../src/types';

const url = (s: string) => new URL(s, 'http://x');

describe('router', () => {
  test.each([
    ['/v2', 'home'], ['/v2/', 'home'], ['/en/v2/rankings', 'rankings'], ['/v2/rankings/', 'rankings'],
    ['/v2/login.html', 'login'], ['/v2/room?id=x', 'room'], ['/v2/replay/g1', 'replay'], ['/en/v2/replay/g1?move=3', 'replay'],
    ['/v2/replay?id=g2', 'replay'], ['/v2/admin', 'admin'], ['/v2/admin.html', 'admin'], ['/en/v2/admin', 'admin'],
    ['/v2/replay/a/b', 'missing'],
    ['/v2/puzzles', 'puzzles'], ['/v2/puzzles.html', 'puzzles'],
    ['/v2/puzzles/mine', 'puzzles_mine'], ['/v2/puzzles-mine.html', 'puzzles_mine'],
    ['/v2/puzzles/new', 'puzzles_editor'], ['/v2/puzzle-editor.html', 'puzzles_editor'],
    ['/v2/puzzle/42', 'puzzles_play'], ['/en/v2/puzzle/pz-1', 'puzzles_play'], ['/v2/puzzle.html?id=7', 'puzzles_play'],
    ['/v2/puzzle/a/b', 'missing'], ['/v2/x', 'missing'], ['/v2x', 'missing'],
    // #599 V2_ROOT: the same build at `/`.
    ['/', 'home'], ['/en', 'home'], ['/en/', 'home'], ['/rankings', 'rankings'], ['/en/u/bob', 'profile'], ['/c/club-a', 'club'],
    ['/room.html?id=x', 'room'], ['/profile.html', 'profile'], ['/puzzle/7', 'puzzles_play'], ['/english', 'missing'], ['/x', 'missing'],
  ])(
    '%s → %s', (u, name) => expect(parse(url(u)).name).toBe(name));
  test('replay path decodes id and keeps source/move query', () => {
    const p = parse(url('/v2' + replayPath('g#1', { source: 'tournament', move: 4 })));
    expect([p.name, p.query.get('id'), p.query.get('source'), p.query.get('move')]).toEqual(['replay', 'g#1', 'tournament', '4']);
  });
  test('a room id keeps its #', () => expect(parse(url('/v2' + roomPath('#AB1'))).query.get('id')).toBe('#AB1'));
  test('puzzle paths encode id and registerNavGuard blocks SPA navigation unless forced', () => {
    vi.stubGlobal('scrollTo', () => {});
    const p1 = parse(url('/v2' + puzzlePath('pz#9')));
    expect([p1.name, p1.query.get('id')]).toEqual(['puzzles_play', 'pz#9']);
    const p2 = parse(url('/v2' + puzzleEditPath('pz#9')));
    expect([p2.name, p2.query.get('id')]).toEqual(['puzzles_editor', 'pz#9']);
    expect(puzzleEditPath()).toBe('/puzzles/new');

    navigate('/puzzles/new', { replace: true, force: true });
    const off = registerNavGuard(() => false);
    expect(navigate('/puzzles')).toBe(false);
    expect(route.value.name).toBe('puzzles_editor');
    expect(navigate('/puzzles', { force: true })).toBe(true);
    expect(route.value.name).toBe('puzzles');
    off();
    expect(navigate('/puzzles/mine')).toBe(true);
    expect(route.value.name).toBe('puzzles_mine');
  });
  test('links keep the language prefix', () => {
    history.replaceState(null, '', '/en/v2/'); expect(href('/lab')).toBe('/en/v2/lab');
    history.replaceState(null, '', '/v2/'); expect(href('/lab')).toBe('/v2/lab');
  });
  test('#599: at the root (V2_ROOT) links stay at the root', () => {
    history.replaceState(null, '', '/rankings'); expect(href('/room?id=1')).toBe('/room?id=1');
    history.replaceState(null, '', '/en/u/bob'); expect(href('/lab')).toBe('/en/lab');
    history.replaceState(null, '', '/en'); expect(href('/')).toBe('/en/');
    history.replaceState(null, '', '/v2x'); expect(href('/lab')).toBe('/lab');
  });
});

describe('RoomClock', () => {
  beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
  afterEach(() => { vi.useRealTimers(); });
  const view = () => ({ text: document.createElement('span'), card: document.createElement('div') });
  const sync = (o: Partial<TimerSync> = {}): TimerSync => ({ black: 60, white: 50, activeColor: 'BLACK'.toLowerCase(), running: true, deadline: Date.now() + 60_000, serverTime: Date.now(), ...o } as TimerSync);
  function setup() {
    const c = new RoomClock(); const b = view(); const w = view();
    c.live = true; c.bind('black', b); c.bind('white', w);
    return { c, b, w, shown: () => [b.text.textContent, w.text.textContent] };
  }

  test.each([[0, '0:00'], [-3, '0:00'], [9.9, '0:09'], [60, '1:00'], [600, '10:00']])('format %d', (s, out) => expect(formatClock(s)).toBe(out));
  test('only the active side runs, from the deadline', () => {
    const { c, shown, b, w } = setup();
    c.sync(sync()); vi.advanceTimersByTime(5000);
    expect(shown()).toEqual(['0:55', '0:50']);
    expect([b.card.className, w.card.className]).toEqual(['is-turn', '']);
  });
  test('a skewed device clock does not matter', () => {
    const { c, shown } = setup();
    const server = Date.now() + 3_600_000;
    c.sync(sync({ serverTime: server, deadline: server + 60_000 })); vi.advanceTimersByTime(2000);
    expect(shown()[0]).toBe('0:58');
  });
  test('never ticks up within a turn, except for granted time', () => {
    const { c, shown } = setup();
    c.sync(sync()); vi.advanceTimersByTime(5000);
    c.sync(sync({ black: 56, deadline: Date.now() + 56_000 }));
    expect(shown()[0]).toBe('0:55');
    c.sync(sync({ black: 75, deadline: Date.now() + 75_000 }));
    expect(shown()[0]).toBe('1:15');
  });
  test('own move: my side freezes, the opponent is shown to move; a refusal undoes it', () => {
    const { c, b, w } = setup();
    c.sync(sync()); c.predict('white'); vi.advanceTimersByTime(3000);
    expect([b.text.textContent, w.text.textContent]).toEqual(['1:00', '0:47']);
    expect([b.card.className, w.card.className]).toEqual(['', 'is-turn']);
    c.predict(null); vi.advanceTimersByTime(1000);
    expect([b.text.textContent, w.text.textContent]).toEqual(['0:56', '0:50']);
  });
  test('paused and reset clocks do not run', () => {
    const { c, shown } = setup();
    c.sync(sync({ running: false, deadline: null })); vi.advanceTimersByTime(5000);
    expect(shown()).toEqual(['1:00', '0:50']);
    c.sync(sync()); c.reset();
    expect([shown(), vi.getTimerCount()]).toEqual([['0:00', '0:00'], 0]);
  });
  test('low time at 10 s, only in a live game', () => {
    const { c, b } = setup();
    c.sync(sync({ black: 10, deadline: Date.now() + 10_000 }));
    expect(b.card.classList.contains('is-low')).toBe(true);
    c.live = false; c.paint();
    expect(b.card.className).toBe('');
  });
});
