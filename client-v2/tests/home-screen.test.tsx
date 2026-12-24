/** #672: v1 lobby-home — the phone home screen (#screen-home), rendered from an /api/home payload. */
import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HomeScreen, type HomePayload } from '../src/pages/home-screen';
import { parseRoomCode } from '../src/pages/home';
import { setLang, t } from '../src/i18n';
import { route } from '../src/router';
import { raw } from './css-sheets';

const app = () => document.getElementById('app')!;
const $ = <T extends HTMLElement = HTMLElement>(s: string) => app().querySelector(s) as T;
const flush = () => new Promise((r) => setTimeout(r, 10));
const enter = vi.fn();
const show = (data: HomePayload | null, member = true, elsewhere: string | null = null) => {
  render(<HomeScreen data={data} displayName={member ? 'Me' : 'Khách 1'} member={member} error="" elsewhere={elsewhere} create={() => {}} parseCode={parseRoomCode} enter={enter} />, app());
};

beforeEach(async () => {
  document.body.innerHTML = '<div id="app"></div>';
  enter.mockClear();
  await setLang('vi');
});
afterEach(() => render(null, app()));

const GAME = { roomId: 'R1', roomName: 'My room', state: 'playing', opponent: '<img src=x>', myTurn: true, winningRule: 'caro', timerMode: 'blitz', timerSeconds: 300, timerIncrementSeconds: 3 };
const meta = (i: number) => [...app().querySelectorAll('#home-mine .prow')[i]!.querySelectorAll('.hrow__meta > span')].map((s) => s.textContent);

test('my game and tournament match rows: text only, rule and clock, round is 1-based, click opens', () => {
  show({ myGame: GAME, myMatches: [{ tournamentId: 't 1', tournamentName: 'Sat', pairingId: 'p', roundIndex: 2, opponent: 'Bob', state: 'Ready' }] });
  const rows = app().querySelectorAll<HTMLButtonElement>('#home-mine .prow');
  expect(rows).toHaveLength(2);
  expect(rows[0]!.querySelector('img')).toBeNull();
  expect(rows[0]!.querySelector('.prow__t')!.textContent).toBe(t('home.vs', { name: '<img src=x>' }));
  expect(meta(0)).toEqual([t('rankings.cat_caro'), '5+3', t('home.your_turn')]);
  expect(meta(1)).toEqual([t('home.round', { n: 3 }), t('home.vs', { name: 'Bob' }), t('home.match_Ready')]);
  expect(rows[1]!.querySelector('.hbullet.on')).not.toBeNull();
  rows[0]!.click();
  expect(enter).toHaveBeenCalledWith('/room?id=R1');
});

test.each([
  [{ timerMode: 'blitz', timerSeconds: 600, timerIncrementSeconds: 0 }, () => '10+0'],
  [{ timerMode: 'blitz', timerSeconds: 30, timerIncrementSeconds: 2 }, () => '30s+2'],
  [{ timerMode: 'per_game', timerSeconds: 600, timerIncrementSeconds: 5 }, () => t('home.per_game', { m: 10 })], // B196: no increment
  [{ timerMode: 'per_game', timerSeconds: 90 }, () => t('home.per_game_s', { s: 90 })],
  [{ timerMode: 'per_move', timerSeconds: 20 }, () => t('home.per_move', { s: 20 })],
])('clock label for %j', (clock, label) => {
  show({ myGame: { ...GAME, timerIncrementSeconds: undefined, ...clock } });
  expect(meta(0)[1]).toBe(label());
});

test('nothing to resume hides the card; a waiting room shows its name and "waiting"', () => {
  show({ myMatches: [] });
  expect($('#home-mine-card').hidden).toBe(true);
  show({ myGame: { roomId: 'R', roomName: 'My room', state: 'idle', opponent: null } });
  expect($('#home-mine-card').hidden).toBe(false);
  expect($('#home-mine .prow__t').textContent).toBe('My room');
  expect(meta(0)).toEqual([t('home.waiting')]);
});

test('news: text only, a link only for same-site paths, date as day/month, hidden when empty', () => {
  show({ news: [{ id: 2, body: '<img src=x>', link: '/forum', createdAt: '2026-11-15T08:00:00Z' }, { id: 1, body: 'A', createdAt: 'nope' }] });
  const lines = [...app().querySelectorAll('.hnews__line')];
  expect(lines.map((l) => l.tagName)).toEqual(['A', 'P']);
  expect($('#home-news img')).toBeNull();
  expect(lines[0]!.querySelector('time')!.textContent).toBe('15/11');
  expect(lines[1]!.querySelector('time')).toBeNull();
  for (const link of ['//evil.example', 'javascript:alert(1)', 'https://x.example', '/\\evil']) {
    show({ news: [{ id: 3, body: 'Hi', link }] });
    expect($('#home-news a')).toBeNull();
  }
  for (const news of [undefined, [], [{ id: 1, body: '' }]]) {
    show({ news });
    expect($('#home-news').hidden).toBe(true);
  }
});

test('counts: "–" before data, then digit plates; zero is dimmed and not a link; the live game opens', () => {
  const counts = () => ['#home-s-online', '#home-s-live', '#home-n-online', '#home-n-live'].map((s) => $(s).textContent);
  show(null);
  expect(counts()).toEqual(['–', '–', '–', '–']);
  expect($('#home-online').hidden).toBe(true);
  show({ stats: { online: 12, playing: 3 }, live: [{ roomId: 'L1', black: 'kim', white: 'sak', moves: 42 }] });
  expect(counts()).toEqual(['12', '3', '12', '3']);
  expect([...app().querySelectorAll('#home-n-online > i')].map((i) => i.textContent)).toEqual(['1', '2']);
  expect($('#home-n-live').classList.contains('is-1')).toBe(true);
  expect($('#home-online').textContent).toBe(t('home.online', { n: 12 }));
  expect($('#home-pulse-live').getAttribute('href')).toBe('#rooms');
  $('.hq-live').click();
  expect(enter).toHaveBeenCalledWith('/room?id=L1');
  show({ stats: { online: 5, playing: 0 } });
  expect($('#home-n-live').classList.contains('is-zero')).toBe(true);
  expect($('#home-pulse-live').hasAttribute('href')).toBe(false);
  expect($('#home-live-one').children).toHaveLength(0);
});

test('live card: seated games only, names as text, viewers, click spectates; empty state', () => {
  show({ live: [{ roomId: 'L1', black: '<b>kim</b>', white: 'sak', viewers: 120 }, { roomId: 'L2', black: 'an', white: 'binh' }, { roomId: 'L3', black: '', white: 'x' }] });
  const games = [...app().querySelectorAll<HTMLButtonElement>('#home-live .hh-game')];
  expect(games).toHaveLength(2);
  expect(games[0]!.querySelector('b')).toBeNull();
  expect(games.map((g) => g.querySelector('.hh-game__w')!.textContent)).toEqual(['120', '0']);
  expect(games[0]!.getAttribute('aria-label')).toBe(t('home.live_aria', { black: '<b>kim</b>', white: 'sak', n: 120 }));
  games[1]!.click();
  expect(enter).toHaveBeenCalledWith('/room?id=L2');
  $('#home-live-all').click();
  expect(enter).toHaveBeenLastCalledWith('/#rooms');
  show({ live: [] });
  expect($('#home-live .hh-live__empty').textContent).toBe(t('home.live_empty'));
});

test('mini board: stones and the last-move ring sit on grid crossings; a bad thumb is decorative', () => {
  const cells = 'b' + '.'.repeat(7) + 'w' + '.'.repeat(53) + 'b';
  const g = { roomId: 'L', black: 'a', white: 'b' };
  show({ live: [{ ...g, thumb: { cols: 9, rows: 7, cells, last: 62 } }, { ...g, roomId: 'M', thumb: { cols: 9, rows: 7, cells: 'bw', last: 0 } }] });
  const [real, fake] = [...app().querySelectorAll('.hh-mini')];
  expect(real!.getAttribute('viewBox')).toBe('0 0 90 70');
  const d = real!.querySelector('.hh-mini__grid')!.getAttribute('d')!;
  const xs = [...d.matchAll(/M([\d.]+) 0V/g)].map((m) => +m[1]!);
  const ys = [...d.matchAll(/M0 ([\d.]+)H/g)].map((m) => +m[1]!);
  expect([xs.length, ys.length]).toEqual([9, 7]);
  const circles = [...real!.querySelectorAll('.hh-mini__stones circle')];
  expect(circles).toHaveLength(4);
  for (const c of circles) {
    expect(xs).toContain(+c.getAttribute('cx')!);
    expect(ys).toContain(+c.getAttribute('cy')!);
    expect(+c.getAttribute('r')!).toBeLessThan(5);
  }
  expect(fake!.getAttribute('class')).toBe('hh-mini hh-mini--1');
});

test('room code: typing advances and upper-cases, Backspace steps back, paste fills, a bad code opens nothing', async () => {
  show(null);
  const boxes = () => [...app().querySelectorAll<HTMLInputElement>('.hq-code__box')];
  const type = async (i: number, v: string) => { boxes()[i]!.value = v; boxes()[i]!.dispatchEvent(new Event('input', { bubbles: true })); await flush(); };
  const submit = async () => { $('#home-code').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await flush(); };
  boxes()[0]!.focus();
  await type(0, 'a');
  expect([boxes()[0]!.value, document.activeElement]).toEqual(['A', boxes()[1]]);
  await type(1, '3');
  boxes()[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
  expect([boxes()[1]!.value, document.activeElement]).toEqual(['', boxes()[1]]);
  await type(1, '0'); await type(2, 'f'); // 0 is never generated
  await submit();
  expect(enter).not.toHaveBeenCalled();
  expect([$('#home-code-error').hidden, $('#home-code-error').textContent]).toEqual([false, t('lobby.join_code_invalid')]);
  await type(1, '3');
  expect($('#home-code-error').hidden).toBe(true);
  const paste = new Event('paste', { bubbles: true, cancelable: true });
  Object.assign(paste, { clipboardData: { getData: () => '#k9p' } });
  boxes()[0]!.dispatchEvent(paste);
  expect(boxes().map((b) => b.value)).toEqual(['K', '9', 'P']);
  await submit();
  expect(enter).toHaveBeenCalledWith('/room?id=%23K9P');
});

test('greeting, guest note, and the Puzzle / Tournament / Clubs links on phone and desktop blocks', () => {
  show(null, false);
  expect($('#home-hello').textContent).toBe(t('home.hello_anon'));
  expect($('#qm-line a.qm-line__login').getAttribute('href')).toContain('/login');
  for (const scope of ['.hq-tiles', '.hub-more']) {
    expect([...app().querySelectorAll(`${scope} a`)].map((a) => a.getAttribute('href'))).toEqual(['/puzzles', '/index.html#tournaments', '/clubs.html']);
    expect([...app().querySelectorAll(`${scope} a svg`)].every((s) => s.getAttribute('aria-hidden') === 'true')).toBe(true);
  }
  $<HTMLAnchorElement>('.hq-tiles a').click();
  expect(route.value.name).toBe('puzzles');
  show(null);
  expect($('#home-hello').textContent).toBe(t('home.hello', { name: 'Me' }));
});

const dict = raw('src/shared/js/i18n.js');

test('#552: every open pairing state has a home.match_ label in vi and en', () => {
  for (const st of ['Paired', 'Negotiating', 'Reported', 'Ready', 'InProgress']) {
    expect([st, dict.split(`'home.match_${st}':`).length - 1]).toEqual([st, 2]);
  }
});

test('#418: no key is defined twice in a locale (a later twin silently wins)', () => {
  for (const loc of ['vi', 'en']) {
    const start = dict.indexOf(`\n  ${loc}: {`);
    const block = dict.slice(start, dict.indexOf('\n  },', start));
    const keys = [...block.matchAll(/^ {4}'([^']+)':/gm)].map((m) => m[1]!);
    expect(keys.length).toBeGreaterThan(500);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual(['home.moves']); // identical twin, left as in v1
  }
});
