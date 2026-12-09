import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { formatClock, RoomClock } from '../src/clock';
import { href, parse, replayPath, roomPath } from '../src/router';
import type { TimerSync } from '../src/types';

const url = (s: string) => new URL(s, 'http://x');

describe('router', () => {
  test.each([
    ['/v2', 'home'], ['/v2/', 'home'], ['/en/v2/rankings', 'rankings'], ['/v2/rankings/', 'rankings'],
    ['/v2/login.html', 'login'], ['/v2/room?id=x', 'room'], ['/v2/replay/g1', 'replay'], ['/en/v2/replay/g1?move=3', 'replay'],
    ['/v2/replay?id=g2', 'replay'], ['/v2/admin', 'admin'], ['/v2/admin.html', 'admin'], ['/en/v2/admin', 'admin'],
    ['/v2/replay/a/b', 'missing'], ['/v2/x', 'missing'], ['/v2x', 'missing'],
  ])(
    '%s → %s', (u, name) => expect(parse(url(u)).name).toBe(name));
  test('replay path decodes id and keeps source/move query', () => {
    const p = parse(url('/v2' + replayPath('g#1', { source: 'tournament', move: 4 })));
    expect([p.name, p.query.get('id'), p.query.get('source'), p.query.get('move')]).toEqual(['replay', 'g#1', 'tournament', '4']);
  });
  test('a room id keeps its #', () => expect(parse(url('/v2' + roomPath('#AB1'))).query.get('id')).toBe('#AB1'));
  test('links keep the language prefix', () => {
    history.replaceState(null, '', '/en/v2/'); expect(href('/lab')).toBe('/en/v2/lab');
    history.replaceState(null, '', '/v2/'); expect(href('/lab')).toBe('/v2/lab');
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
