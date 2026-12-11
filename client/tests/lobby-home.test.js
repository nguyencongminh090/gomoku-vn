/**
 * B195 — lobby screens (Chơi / Phòng / Giải đấu) and the "Chơi" dashboard (lobby-home.js).
 * Replaces B193's tab-sync suite: the shell nav's hashes now pick one of three screens.
 *
 * @jest-environment jsdom
 */

'use strict';

const fs = require('fs');
const path = require('path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const BODY = read('index.html').match(/<body[^>]*>([\s\S]*)<\/body>/i)[1].replace(/<script[\s\S]*?<\/script>/g, '');
const SHELL = read('js/platform-shell.js');
// ES module → classic script: swap the lobby.js import for a stub, expose the exports.
const HOME = read('js/lobby-home.js')
  .replace(/^import [^\n]*lobby\.js[^\n]*\n/m, 'const { client, setHeroTab, roomsRule } = window.__lobbyStub;\n')
  .replace(/^export (function|async function) (\w+)/gm, (m, kw, name) => `window.__home = window.__home || {}; window.__home.${name} = ${name};\n${kw} ${name}`);

const EMPTY = { myGame: null, myMatches: [], tournaments: [], live: [] };
const flush = () => new Promise((r) => setTimeout(r, 0));

async function boot(url = '/index.html', data = EMPTY, user = null, opts = {}) {
  jest.useRealTimers();
  window.history.replaceState(null, '', url);
  document.body.innerHTML = BODY;
  window.t = (k, v) => k + (v ? JSON.stringify(v) : '');
  window.GvnSession = { getUser: () => user };
  window.joinRoom = jest.fn();
  const handlers = {};
  window.__lobbyStub = {
    setHeroTab: jest.fn(), roomsRule: () => window.__roomsRule || null,
    client: { emitted: [], on(ev, fn) { handlers[ev] = fn; }, emit(ev, d) { this.emitted.push([ev, d]); }, fire(ev, d) { handlers[ev](d); } },
  };
  try { localStorage.clear(); } catch { /* ignore */ }
  window.__home = {};
  global.fetch = jest.fn((u, init) => {
    const api = opts.api && opts.api(String(u), init);
    if (api) return Promise.resolve(api);
    return Promise.resolve(String(u).startsWith('/api/home')
      ? { ok: true, json: () => Promise.resolve(data) }
      : { ok: false, json: () => Promise.resolve({}) });
  });
  window.eval(SHELL);
  window.PlatformShell.build('lobby');
  window.eval(HOME);
  await flush();
}

const visible = () => ['screen-home', 'panel-tables', 'panel-tournaments'].filter((id) => {
  const n = document.getElementById(id);
  return n.classList.contains('is-active') && !n.hidden;
});
const actions = () => ['btn-create-tournament'].filter((id) => !document.getElementById(id).hidden); // rooms create = the grid card #btn-create, shown with its screen (#364)
const navOn = () => [...document.querySelectorAll('#pl-shell .is-active')].map((a) => a.dataset.tab);

afterEach(() => { window.__home.showScreen && window.__home.showScreen('rooms'); }); // stop polling

/** Ticket meta segments (separate spans — no "·"-joined strings in the DOM). */
const segs = (row) => [...row.querySelectorAll('.hrow__meta > span')].map((x) => x.textContent);

describe('screens ↔ hash ↔ shell nav', () => {
  it.each([
    ['/index.html', 'screen-home', [], ['lobby', 'lobby'], 'home'],
    ['/index.html#rooms', 'panel-tables', [], ['rooms', 'rooms'], 'tables'],
    ['/index.html#tournaments', 'panel-tournaments', ['btn-create-tournament'], ['tournaments', 'tournaments'], 'tournaments'],
    ['/index.html#bogus', 'screen-home', [], ['lobby', 'lobby'], 'home'],
  ])('%s → %s', async (url, screen, acts, nav, hero) => {
    await boot(url);
    expect(visible()).toEqual([screen]);
    expect(actions()).toEqual(acts);
    expect(document.getElementById('lobby-bar').hidden).toBe(!acts.includes('btn-create-tournament')); // rooms actions live in the rooms .pbar now
    expect(navOn()).toEqual(nav);
    expect(window.__lobbyStub.setHeroTab).toHaveBeenLastCalledWith(hero);
  });

  it('legacy ?tab=tournaments lands on tournaments and is rewritten to #tournaments', async () => {
    await boot('/index.html?tab=tournaments');
    expect(visible()).toEqual(['panel-tournaments']);
    expect(location.search).toBe('');
    expect(location.hash).toBe('#tournaments');
  });

  it('hashchange switches screens; home clears the hash', async () => {
    await boot('/index.html');
    window.history.replaceState(null, '', '/index.html#rooms');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(visible()).toEqual(['panel-tables']);
    window.__home.showScreen('home');
    expect(location.hash).toBe('');
  });

  it('"Chơi" link on the lobby switches to home without reloading', async () => {
    await boot('/index.html#tournaments');
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('.pnav__links a[data-tab="lobby"]').dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(visible()).toEqual(['screen-home']);
  });

  it('old section tabs and topnav are gone', async () => {
    await boot();
    expect(document.querySelector('.section-tabs')).toBeNull();
    expect(document.querySelector('.topnav')).toBeNull();
  });

  it('fetches /api/home only on the home screen', async () => {
    await boot('/index.html#rooms');
    expect(global.fetch.mock.calls.some((c) => c[0] === '/api/home')).toBe(false);
    window.__home.showScreen('home');
    expect(global.fetch.mock.calls.some((c) => c[0] === '/api/home')).toBe(true);
  });
});

describe('dashboard rendering', () => {
  const DATA = {
    myGame: { roomId: 'R1', roomName: 'x', state: 'playing', opponent: '<img src=x onerror=alert(1)>', myTurn: true,
      winningRule: 'caro', timerMode: 'blitz', timerSeconds: 300, timerIncrementSeconds: 3 },
    myMatches: [{ tournamentId: 't 1', tournamentName: 'Sat', pairingId: 'p', roundIndex: 2, opponent: 'Bob', state: 'Ready' }],
    tournaments: [
      { tournamentId: 't1', name: 'Sat', format: 'swiss', status: 'active', playerCount: 64, registered: true },
      { tournamentId: 't2', name: 'Oct', format: 'swiss', status: 'draft', playerCount: 3, registered: false },
    ],
    live: [{ roomId: 'L1', black: 'kim', white: 'sak', viewers: 120, boardSize: 15, moves: 42,
      winningRule: 'freestyle', timerMode: 'per_move', timerSeconds: 30 }],
  };

  it('my game row: opponent as text, rule line, your-turn meta; click joins the room', async () => {
    await boot('/index.html', DATA);
    const rows = document.querySelectorAll('#home-mine .prow');
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('img')).toBeNull();
    expect(rows[0].querySelector('.prow__t').textContent)
      .toBe('home.vs{"name":"<img src=x onerror=alert(1)>"}');
    expect(segs(rows[0])).toEqual(['rankings.cat_caro', '5+3', 'home.your_turn']);
    rows[0].click();
    expect(window.joinRoom).toHaveBeenCalledWith('R1');
  });

  it('tournament match row: round is 1-based, state label, links to the tournament', async () => {
    await boot('/index.html', DATA);
    const row = document.querySelectorAll('#home-mine .prow')[1];
    expect(row.querySelector('.prow__t').textContent).toBe('Sat');
    expect(segs(row)).toEqual(['home.round{"n":3}', 'home.vs{"name":"Bob"}', 'home.match_Ready']);
    expect(row.querySelector('.hbullet.on')).not.toBeNull();
  });

  it('#552: every open pairing state has a home.match_ label in vi and en', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../js/i18n.js'), 'utf8');
    for (const st of ['Paired', 'Negotiating', 'Reported', 'Ready', 'InProgress']) {
      expect([st, src.split(`'home.match_${st}':`).length - 1]).toEqual([st, 2]);
    }
  });

  it('#366 scoreboard: online / playing as digit plates (textContent = number), labels name the count, one live game (click watches); dashes without stats', async () => {
    const num = (id) => document.getElementById(id).textContent;
    const lbl = (id) => [...document.querySelectorAll('#' + id + ' > span')].map((s) => s.textContent);
    const cls = (id, c) => document.getElementById(id).classList.contains(c);
    await boot('/index.html', { ...DATA, stats: { online: 12, playing: 3 } });
    expect([num('home-n-online'), num('home-n-live')]).toEqual(['12', '3']);
    expect([document.getElementById('home-online').hidden, document.getElementById('home-online').textContent]).toEqual([false, 'home.online{"n":12}']); // phone tag
    expect([...document.querySelectorAll('#home-n-online > i')].map((i) => i.textContent)).toEqual(['1', '2']);
    expect([cls('home-n-online', 'is-1'), cls('home-n-live', 'is-1')]).toEqual([false, true]); // 1 digit → CSS "0" plate
    expect(lbl('home-n-live-l')).toEqual(['home.pulse_playing']);
    const live = document.querySelector('#home-live-one .hq-live');
    expect([live.querySelector('.hq-live__t').textContent, live.querySelector('.hq-live__m').textContent]).toEqual(['kim vs sak', 'home.moves{"n":42}']);
    live.click();
    expect(window.joinRoom).toHaveBeenCalledWith('L1');
    await boot('/index.html', { ...EMPTY, stats: { online: 5, playing: 0 } }); // #292: zero counts dimmed, label kept
    expect(['home-n-online', 'home-n-live'].map((id) => cls(id, 'is-zero'))).toEqual([false, true]);
    expect(lbl('home-n-live-l')).toEqual(['home.pulse_playing']);
    expect(document.getElementById('home-live-one').children).toHaveLength(0);
    await boot('/index.html', DATA);
    expect([num('home-n-online'), num('home-n-live')]).toEqual(['–', '–']);
    expect(document.getElementById('home-online').hidden).toBe(true);
  });
  it('no game to resume → the resume card stays hidden; the empty payload renders without throwing', async () => {
    await boot('/index.html', EMPTY);
    expect(document.getElementById('home-mine-card').hidden).toBe(true);
    await boot('/index.html', { ...EMPTY, myGame: { roomId: 'R', roomName: 'x', state: 'idle', opponent: null, myTurn: false } });
    expect(document.getElementById('home-mine-card').hidden).toBe(false);
  });

  it('fetch failure on first load still renders (hidden resume card), no throw', async () => {
    await boot('/index.html#rooms');
    global.fetch = jest.fn(() => Promise.reject(new Error('net')));
    window.__home.showScreen('home');
    await flush();
    expect(document.getElementById('home-mine-card').hidden).toBe(true);
  });

  it('waiting room (no opponent) shows the room name and "waiting"', async () => {
    await boot('/index.html', { ...EMPTY, myGame: { roomId: 'R', roomName: 'My room', state: 'idle', opponent: null, myTurn: false } });
    const row = document.querySelector('#home-mine .prow');
    expect(row.querySelector('.prow__t').textContent).toBe('My room');
    expect(row.querySelector('.prow__m').textContent).toBe('home.waiting');
  });
});

describe('news, forum, learn, about (#224)', () => {
  const XSS = '<img src=x onerror=alert(1)>';
  const FORUM = [
    { id: 't 1', title: XSS, category: 'tactics', replyCount: 3, lastPostAt: '2026-10-10T00:00:00Z', author: 'Kim' },
    { id: 't2', title: 'Two', category: 'general', replyCount: 0, lastPostAt: '2026-10-09T00:00:00Z', author: 'Sak' },
  ];

  it('news line: text via textContent, link only for same-site paths, hidden when empty/null', async () => {
    await boot('/index.html', { ...EMPTY, news: [{ id: 'n', body: XSS, link: '/forum/t/abc' }] });
    const box = document.getElementById('home-news');
    expect(box.hidden).toBe(false);
    expect(box.querySelector('img')).toBeNull();
    const a = box.querySelector('a.hnews__line');
    expect(a.getAttribute('href')).toBe('/forum/t/abc');
    expect(a.querySelector('.hnews__body').textContent).toBe(XSS);

    for (const link of ['//evil.example', 'javascript:alert(1)', 'https://x.example', null]) {
      await boot('/index.html', { ...EMPTY, news: [{ id: 'n', body: 'Hi', link }] });
      expect(document.querySelector('#home-news a')).toBeNull();
      expect(document.querySelector('#home-news p.hnews__line .hnews__body').textContent).toBe('Hi');
    }
    for (const news of [null, [], [{ id: 'n', body: '' }]]) {
      await boot('/index.html', { ...EMPTY, news });
      expect(document.getElementById('home-news').hidden).toBe(true);
    }
    await boot('/index.html', EMPTY); // older payload without the key
    expect(document.getElementById('home-news').hidden).toBe(true);
  });

  it('no About block on the home page', async () => {
    await boot('/index.html', EMPTY);
    expect(document.getElementById('home-about')).toBeNull();
  });
});

describe('ruleLine()', () => {
  // B196: only blitz carries an increment (TimerManager); per_game is a bare total.
  it.each([
    [{ winningRule: 'caro', timerMode: 'blitz', timerSeconds: 300, timerIncrementSeconds: 3 }, 'rankings.cat_caro · 5+3'],
    [{ winningRule: 'caro', timerMode: 'blitz', timerSeconds: 600, timerIncrementSeconds: 0 }, 'rankings.cat_caro · 10+0'],
    [{ winningRule: 'caro', timerMode: 'blitz', timerSeconds: 30, timerIncrementSeconds: 2 }, 'rankings.cat_caro · 30s+2'],
    [{ winningRule: 'caro', timerMode: 'per_game', timerSeconds: 600, timerIncrementSeconds: 5 }, 'rankings.cat_caro · home.per_game{"m":10}'],
    [{ winningRule: 'caro', timerMode: 'per_game', timerSeconds: 90 }, 'rankings.cat_caro · home.per_game_s{"s":90}'],
    [{ winningRule: 'standard', timerMode: 'per_move', timerSeconds: 20 }, 'rankings.cat_standard · home.per_move{"s":20}'],
    [{ winningRule: 'freestyle', timerMode: 'none' }, 'rankings.cat_freestyle'],
    [{}, ''],
  ])('%j → %s', async (r, out) => {
    await boot('/index.html#rooms');
    expect(window.__home.ruleLine(r)).toBe(out);
  });
});

/** #358 M4 helpers: the quick-match options are the blanks of the #home-q sentence, chosen in the #qm-pick listbox. */
const blank = (k) => document.querySelector('#home-q [data-blank="' + k + '"]');
const opts = () => [...document.querySelectorAll('#qm-pick [role="option"]')];
const optTexts = (k) => { blank(k).click(); const r = opts().map((o) => o.textContent); document.body.click(); return r; };
const chosen = (k) => { blank(k).click(); const r = opts().filter((o) => o.getAttribute('aria-selected') === 'true').map((o) => o.textContent); document.body.click(); return r; };
const pick = (k, text) => { blank(k).click(); opts().find((o) => o.textContent === text).click(); };
const key = (node, k) => node.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

describe('home M4 "Câu lệnh" (#358)', () => {
  it('shape: greeting row, news, resume strip, heading + Vào chơi + room code, count cards', async () => {
    await boot('/index.html', EMPTY, { userId: 'u', isGuest: false, displayName: 'Me' });
    const home = document.getElementById('screen-home');
    expect([...home.children].map((n) => n.id || n.className)).toEqual(['hq-hello', 'home-news', 'home-mine-card', 'hq-main', 'home-live-card', 'home-stats']); // #418 adds the phone live card
    expect(home.getAttribute('aria-labelledby')).toBe('home-q');
    expect(document.getElementById('home-q').tagName).toBe('H1');
    expect(document.getElementById('home-hello').textContent).toBe('home.hello{"name":"Me"}');
    expect(document.querySelector('#home-code').querySelectorAll('input.hq-code__box')).toHaveLength(3);
    expect(document.querySelectorAll('.hub-btn, #qm-menu, #qm-menu-btn, .hstats')).toHaveLength(0);
  });

  it('#622: Vào chơi goes to the rooms screen; no quick-match control is left', async () => {
    await boot('/index.html', EMPTY, { userId: 'u', isGuest: false, displayName: 'Me' });
    document.getElementById('home-play').click();
    expect(visible()).toEqual(['panel-tables']);
    expect(document.querySelector('#qm-play, #qm-pick, #qm-challenge, #qm-search, #home-chips, #home-s-search')).toBeNull();
    expect(document.getElementById('qm-line').textContent).toBe('');
  });

  it('#622: a guest reads the casual-only reason with a login link', async () => {
    await boot('/index.html', EMPTY, { userId: 'g', isGuest: true, displayName: 'G' });
    const line = document.getElementById('qm-line');
    expect(line.textContent).toContain('qm.guest_casual_only');
    expect(line.querySelector('a.qm-line__login').getAttribute('href')).toBe('/login.html');
  });

  it('#622: every data-i18n key on the home screen exists in v1 i18n (vi + en)', () => {
    const dict = read('js/i18n.js');
    const home = BODY.slice(BODY.indexOf('id="screen-home"'), BODY.indexOf('id="panel-tables"'));
    const keys = [...home.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
    expect(keys).toContain('home.play');
    for (const key of keys) expect([key, dict.split(`'${key}':`).length - 1]).toEqual([key, 2]);
  });

  it('guest greeting has no name', async () => {
    await boot('/index.html', EMPTY, { userId: 'g', isGuest: true, displayName: 'Khách 1' });
    expect(document.getElementById('home-hello').textContent).toBe('home.hello_anon');
  });

  it('"Xem phòng đang mở" goes to the rooms screen', async () => {
    await boot('/index.html', EMPTY);
    document.getElementById('hub-rooms').click();
    expect(visible()).toEqual(['panel-tables']);
  });

  it('#366 secondary features: 3 labelled chips under the scoreboard (desktop right column), no icon-only links left', async () => {
    await boot('/index.html', EMPTY);
    const links = [...document.querySelectorAll('#home-stats .hub-more a.hq-chip')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/puzzles', '/index.html#tournaments', '/clubs.html']);
    expect(links.map((a) => a.querySelector('span').dataset.i18n)).toEqual(['shell.learn', 'tabs.tournaments', 'lobby.clubs']);
    expect(document.querySelectorAll('.hq-hello nav, .hub-ico')).toHaveLength(0);
    expect(document.querySelector('#home-stats .hub-more').previousElementSibling.classList.contains('hq-board')).toBe(true);
  });

});

describe('Vào phòng bằng mã on Home (#358)', () => {
  const boxes = () => [...document.querySelectorAll('#home-code .hq-code__box')];
  const type = (i, v) => { boxes()[i].value = v; boxes()[i].dispatchEvent(new Event('input')); };
  const submit = () => document.getElementById('home-code').dispatchEvent(new Event('submit', { cancelable: true }));
  const err = () => document.getElementById('home-code-error');

  it('typing advances, upper-cases; Backspace on an empty box clears the previous one', async () => {
    await boot('/index.html', EMPTY);
    boxes()[0].focus();
    type(0, 'a');
    expect([boxes()[0].value, document.activeElement]).toEqual(['A', boxes()[1]]);
    type(1, '3');
    key(boxes()[2], 'Backspace');
    expect([boxes()[1].value, document.activeElement]).toEqual(['', boxes()[1]]);
  });

  it('pasting "#a3f" fills all three boxes', async () => {
    await boot('/index.html', EMPTY);
    const e = new Event('paste', { cancelable: true, bubbles: true });
    e.clipboardData = { getData: () => '#a3f' };
    boxes()[0].dispatchEvent(e);
    expect(boxes().map((b) => b.value)).toEqual(['A', '3', 'F']);
    submit();
    expect(window.joinRoom).toHaveBeenCalledWith('#A3F');
  });

  it('an invalid or incomplete code shows the rooms-form error and joins nothing; typing clears it', async () => {
    await boot('/index.html', EMPTY);
    type(0, 'a'); type(1, '0'); type(2, 'f'); // 0 is never generated
    submit();
    expect([window.joinRoom.mock.calls.length, err().hidden, err().textContent]).toEqual([0, false, 'lobby.join_code_invalid']);
    type(1, '3');
    expect(err().hidden).toBe(true);
    boxes()[2].value = '';
    submit();
    expect([err().hidden, document.activeElement]).toEqual([false, boxes()[2]]);
  });
});

describe('Phòng screen entry points (#440: join-by-code dropped, B210 → #364 → #440)', () => {
  const $ = (id) => document.getElementById(id);

  it('#440: no code form on Phòng; the only create entry is "Mở bàn" #btn-create in the stats bar', async () => {
    await boot('/index.html#rooms', EMPTY, null);
    expect($('join-code-form')).toBeNull();
    expect($('join-code-1')).toBeNull();
    expect($('btn-join-code')).toBeNull();
    expect($('btn-create').closest('.rooms-bar')).not.toBeNull();
    expect($('btn-create').hasAttribute('data-create-room')).toBe(true);
    expect(document.querySelectorAll('#panel-tables [data-create-room]')).toHaveLength(1);
    expect($('home-code')).not.toBeNull(); // Home keeps its own code form (#358)
  });

  it('parseRoomCode accepts "#a3f", "a3f", " A3F " and rejects ambiguous / wrong-length codes', async () => {
    await boot('/index.html#rooms', EMPTY, null);
    const { parseRoomCode } = window.__home;
    expect(['#a3f', 'a3f', ' A3F ', '#A3F'].map(parseRoomCode)).toEqual(['#A3F', '#A3F', '#A3F', '#A3F']);
    for (const bad of ['', 'A3', 'A3FF', 'A0F', 'A1F', 'AIF', 'AOF', '#', 'A F', null, undefined]) expect(parseRoomCode(bad)).toBeNull();
  });

});

describe('live push (B225)', () => {
  const subs = () => window.__lobbyStub.client.emitted.map(([ev]) => ev).filter((ev) => ev.startsWith('home:'));
  const nums = () => ['home-n-online', 'home-n-live'].map((id) => document.getElementById(id).textContent);
  const setHidden = (v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); };
  afterEach(() => { delete document.hidden; });

  it('home screen subscribes once; leaving it unsubscribes; coming back resubscribes', async () => {
    await boot('/index.html');
    expect(subs()).toEqual(['home:subscribe']);
    window.__home.showScreen('rooms');
    window.__home.showScreen('tournaments');
    window.__home.showScreen('home');
    expect(subs()).toEqual(['home:subscribe', 'home:unsubscribe', 'home:subscribe']);
  });

  it('starting on #rooms never subscribes', async () => {
    await boot('/index.html#rooms');
    expect(subs()).toEqual([]);
  });

  it('home:stats redraws the strip with the pushed absolute values', async () => {
    await boot('/index.html', { ...EMPTY, stats: { online: 1, playing: 0 } });
    window.__lobbyStub.client.fire('home:stats', { online: 7, playing: 2 });
    expect(nums()).toEqual(['7', '2']);
  });

  it('hidden tab unsubscribes; visible again resubscribes and refetches', async () => {
    await boot('/index.html');
    setHidden(true);
    expect(subs()).toEqual(['home:subscribe', 'home:unsubscribe']);
    fetch.mockClear();
    setHidden(false);
    expect(subs()).toEqual(['home:subscribe', 'home:unsubscribe', 'home:subscribe']);
    expect(fetch).toHaveBeenCalledWith('/api/home', expect.anything());
  });

  it('socket reconnect resubscribes and refetches /api/home', async () => {
    await boot('/index.html');
    fetch.mockClear();
    window.__lobbyStub.client.fire('connect'); // still subscribed → no-op
    expect(subs()).toEqual(['home:subscribe']);
    window.__lobbyStub.client.fire('disconnect');
    window.__lobbyStub.client.fire('connect');
    expect(subs()).toEqual(['home:subscribe', 'home:subscribe']);
    expect(fetch).toHaveBeenCalledWith('/api/home', expect.anything());
  });

  describe('lobby room only on the rooms screen (B229)', () => {
    const lsubs = () => window.__lobbyStub.client.emitted.map(([ev]) => ev).filter((ev) => ev.startsWith('lobby:'));

    it('subscribes entering rooms, unsubscribes leaving; dashboard/tournaments never join', async () => {
      await boot('/index.html');
      expect(lsubs()).toEqual([]);
      window.__home.showScreen('rooms');
      window.__home.showScreen('tournaments');
      window.__home.showScreen('rooms');
      window.__home.showScreen('home');
      expect(lsubs()).toEqual(['lobby:subscribe', 'lobby:unsubscribe', 'lobby:subscribe', 'lobby:unsubscribe']);
    });

    it('starting on #rooms subscribes once', async () => {
      await boot('/index.html#rooms');
      expect(lsubs()).toEqual(['lobby:subscribe']);
    });

    it('#440: subscribe carries the rule tab; a tab switch (rooms:rule) re-subscribes only while on rooms', async () => {
      window.__roomsRule = 'renju';
      await boot('/index.html#rooms');
      const sent = () => window.__lobbyStub.client.emitted.filter(([ev]) => ev.startsWith('lobby:'));
      expect(sent()).toEqual([['lobby:subscribe', { rule: 'renju' }]]);
      window.__roomsRule = 'caro';
      window.dispatchEvent(new CustomEvent('rooms:rule', { detail: { rule: 'caro' } }));
      expect(sent()).toEqual([['lobby:subscribe', { rule: 'renju' }], ['lobby:subscribe', { rule: 'caro' }]]);
      window.__home.showScreen('home');
      window.dispatchEvent(new CustomEvent('rooms:rule', { detail: { rule: 'standard' } }));
      expect(sent().map(([ev]) => ev)).toEqual(['lobby:subscribe', 'lobby:subscribe', 'lobby:unsubscribe']);
      window.__roomsRule = null;
    });

    it('hidden tab leaves, visible rejoins; reconnect rejoins only on rooms', async () => {
      await boot('/index.html#rooms');
      setHidden(true);
      setHidden(false);
      expect(lsubs()).toEqual(['lobby:subscribe', 'lobby:unsubscribe', 'lobby:subscribe']);
      const c = window.__lobbyStub.client;
      c.fire('disconnect'); c.fire('connect');
      expect(lsubs()).toHaveLength(4);
      window.__home.showScreen('home');
      c.fire('disconnect'); c.fire('connect');
      expect(lsubs().filter((e) => e === 'lobby:subscribe')).toHaveLength(3);
    });
  });
});

describe('#360/#503 phone links → secondary pill row after Tạo phòng', () => {
  it('3 tiles (same hrefs as the desktop chips) sit right after #hh-create inside .hq-main', async () => {
    await boot('/index.html');
    const tiles = [...document.querySelectorAll('.hq-tiles a.hq-tile')];
    const icons = [...document.querySelectorAll('#home-stats .hub-more a')];
    expect(tiles.map((a) => a.getAttribute('href'))).toEqual(icons.map((a) => a.getAttribute('href')));
    expect(tiles.map((a) => a.querySelector('span').dataset.i18n)).toEqual(['shell.learn', 'tabs.tournaments', 'lobby.clubs']);
    const tilesNav = document.querySelector('.hq-tiles');
    expect(tilesNav.parentElement.classList.contains('hq-main')).toBe(true);
    expect(tilesNav.previousElementSibling.id).toBe('hh-create');
    expect(tilesNav.nextElementSibling.id).toBe('home-stats-phone');
  });

  it('#503 Puzzle (/puzzles) and Clubs (/clubs.html) links exist in both desktop .hub-more and phone .hq-tiles with correct href, label and aria-hidden icon', async () => {
    await boot('/index.html');
    for (const scope of ['#home-stats .hub-more', '.hq-main .hq-tiles']) {
      const puzzle = document.querySelector(`${scope} a[href="/puzzles"]`);
      const clubs = document.querySelector(`${scope} a[href="/clubs.html"]`);
      expect(puzzle).not.toBeNull();
      expect(clubs).not.toBeNull();
      expect(puzzle.tagName).toBe('A');
      expect(clubs.tagName).toBe('A');
      expect(puzzle.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
      expect(clubs.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
      expect(puzzle.querySelector('span').dataset.i18n).toBe('shell.learn');
      expect(clubs.querySelector('span').dataset.i18n).toBe('lobby.clubs');
      expect(puzzle.textContent.trim()).toBe('Học');
      expect(clubs.textContent.trim()).toBe('Hội nhóm');
      expect(puzzle.textContent).not.toContain('·');
      expect(clubs.textContent).not.toContain('·');
    }
    const heroCss = read('css/home-hero.css');
    const phoneHero = heroCss.slice(heroCss.indexOf('@media (max-width: 860px)'));
    expect(phoneHero).not.toMatch(/\.hq-tiles[^{]*\{[^}]*display:\s*none/);
    expect(phoneHero).toMatch(/#screen-home \.hq-tiles \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
    expect(phoneHero).toMatch(/#screen-home \.hq-tile \{ display: none; \}/);
    expect(phoneHero).toMatch(/#screen-home \.hq-tile:is\(\[href="\/puzzles"\], \[href="\/clubs\.html"\]\) \{ display: flex;/);
  });

  it('CSS: tiles hidden by default (desktop) and shown ≤860px (desktop chips live in #home-stats, hidden there)', () => {
    const css = read('css/shell.css');
    expect(css).toMatch(/^body\.zen-lobby \.hq-tiles \{ display: none; \}/m);
    const phone = css.slice(css.indexOf('@media (max-width: 860px)'));
    expect(phone).toMatch(/\.hq-tiles \{ display: grid;/);
  });
});

describe('#362 phone: counts as one status line, links in one card', () => {
  const part = (id) => [...document.getElementById(id).children].map((n) => n.textContent);
  it('line sits right after .hq-go with "–" placeholders before data (B261: no reflow)', async () => {
    await boot('/index.html');
    const p = document.getElementById('home-pulse');
    expect(p.previousElementSibling.id).toBe('home-stats-phone'); // #418: counts sit between (the line itself is hidden on phones now)
    expect(p.querySelectorAll('b')).toHaveLength(1);
    expect(p.querySelector('b').textContent).toBe('–');
  });

  it('renders the same counts as the cards "M ván đang chơi" links to Phòng', async () => {
    await boot('/index.html', { ...EMPTY, stats: { online: 9, playing: 3 } });
    expect(part('home-pulse-live')).toEqual(['3', 'home.pulse_playing']);
    const live = document.getElementById('home-pulse-live');
    expect(live.getAttribute('href')).toBe('#rooms'); // Phòng lists live games under "Đang chơi" (no Quan sát filter since #364)
  });

  it('zero counts: de-emphasised numbers, the playing part is plain text (no href)', async () => {
    await boot('/index.html', { ...EMPTY, stats: { online: 1, playing: 0 } });
    const live = document.getElementById('home-pulse-live');
    expect(live.hasAttribute('href')).toBe(false);
    expect([...document.querySelectorAll('#home-pulse b')].every((b) => b.classList.contains('is-zero'))).toBe(true);
  });

  it('CSS: line hidden on desktop; ≤860px shows it, hides the count cards, and lays the 3 links in one 3-column card', () => {
    const css = read('css/shell.css');
    expect(css).toMatch(/^body\.zen-lobby \.hq-pulse \{ display: none; \}/m);
    const phone = css.slice(css.indexOf('@media (max-width: 860px)'));
    expect(phone).toMatch(/\.hq > \.hq-side \{ display: none; \}/);
    expect(phone).toMatch(/\.hq-pulse \{ display: flex;/);
    expect(phone).toMatch(/\.hq-tiles \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
  });
});

describe('#366 desktop scoreboard vs phone', () => {
  it('CSS: the greeting-row online tag is hidden ≥861px (board shows it); ≤860px still hides #home-stats', () => {
    const css = read('css/shell.css');
    expect(css).toMatch(/@media \(min-width: 861px\) \{ body\.zen-lobby \.hq-online \{ display: none; \} \}/);
    const phone = css.slice(css.indexOf('@media (max-width: 860px)'));
    expect(phone).toMatch(/\.hq > \.hq-side \{ display: none; \}/);
    expect(css).toMatch(/prefers-reduced-motion[\s\S]*\.hq-board__live i \{ animation: none; \}/);
  });
});

describe('#418 phone hero: counts, live card, news card', () => {
  const member = { userId: 'u', isGuest: false, displayName: 'Me' };
  const LIVE = [
    { roomId: 'L1', black: '<b>kim</b>', white: 'sak', viewers: 120, boardSize: 15, moves: 42 },
    { roomId: 'L2', black: 'an', white: 'binh', viewers: 0, boardSize: 15, moves: 3 },
    { roomId: 'L3', black: null, white: 'x', viewers: 5, boardSize: 15, moves: 1 }, // half-seated: skipped
  ];

  it('body.is-home follows the screen (the transparent nav is scoped to it)', async () => {
    await boot('/index.html');
    expect(document.body.classList.contains('is-home')).toBe(true);
    window.__home.showScreen('rooms');
    expect(document.body.classList.contains('is-home')).toBe(false);
  });

  it('ui/home-phone-create-room: Tạo phòng sits right after Vào chơi, carries data-create-room', async () => {
    await boot('/index.html', EMPTY, member);
    expect(document.querySelector('.hq-go').nextElementSibling.id).toBe('hh-create');
    const create = document.getElementById('hh-create');
    expect(create.hasAttribute('data-create-room')).toBe(true);
    expect(create.id).not.toBe('btn-create');
    expect(create.disabled).toBe(false);
  });

  it('counts: "–" before data, then online / playing (0 when missing)', async () => {
    const ids = ['home-s-online', 'home-s-live'];
    const text = () => ids.map((id) => document.getElementById(id).textContent);
    expect(BODY).toMatch(/id="home-s-online">–</);
    await boot('/index.html', { ...EMPTY, stats: { online: 128 } });
    expect(text()).toEqual(['128', '0']);
  });

  it('live card: seated games only, names as text, viewers, click spectates; "Xem tất cả" → Phòng', async () => {
    await boot('/index.html', { ...EMPTY, live: LIVE });
    const games = [...document.querySelectorAll('#home-live .hh-game')];
    expect(games).toHaveLength(2);
    expect([...games[0].querySelectorAll('.hh-game__n')].map((n) => n.textContent)).toEqual(['<b>kim</b>', 'sak']);
    expect(games[0].querySelector('b')).toBeNull();
    expect(games.map((g) => g.querySelector('.hh-game__w').textContent)).toEqual(['120', '0']);
    expect(games[0].getAttribute('aria-label')).toBe('home.live_aria{"black":"<b>kim</b>","white":"sak","n":120}');
    expect(games.map((g) => g.querySelector('.hh-mini').className)).toEqual(['hh-mini hh-mini--0', 'hh-mini hh-mini--1']);
    games[1].click();
    expect(window.joinRoom).toHaveBeenCalledWith('L2');
    document.getElementById('home-live-all').click();
    expect(visible()).toEqual(['panel-tables']);
  });

  it('live card: empty state, then follows the home:live push', async () => {
    await boot('/index.html');
    expect(document.querySelector('#home-live .hh-live__empty').textContent).toBe('home.live_empty');
    window.__lobbyStub.client.fire('home:live', LIVE.slice(0, 1));
    expect(document.querySelectorAll('#home-live .hh-game')).toHaveLength(1);
    window.__lobbyStub.client.fire('home:live', null); // odd payload → empty, no throw
    expect(document.querySelector('#home-live .hh-live__empty')).not.toBeNull();
  });

  it('news card: title + day/month of createdAt; a bad date shows no time', async () => {
    await boot('/index.html', { ...EMPTY, news: [{ id: 1, body: 'Giải đấu', link: '/tournament.html', createdAt: '2026-11-15T08:00:00Z' }] });
    expect(document.querySelector('#home-news .hnews__head').textContent).toBe('home.news_title');
    expect(document.querySelector('#home-news time').textContent).toBe('15/11');
    await boot('/index.html', { ...EMPTY, news: [{ id: 1, body: 'x', link: null, createdAt: 'nope' }] });
    expect(document.querySelector('#home-news time')).toBeNull();
  });

  it('#419 news card lists up to 2 items in server order; desktop CSS keeps one line', async () => {
    await boot('/index.html', { ...EMPTY, news: [{ id: 2, body: 'B', link: '/forum' }, { id: 1, body: 'A', link: null }] });
    expect([...document.querySelectorAll('#home-news .hnews__line')].map((l) => [l.tagName, l.querySelector('.hnews__body').textContent])).toEqual([['A', 'B'], ['P', 'A']]);
    expect(document.querySelectorAll('#home-news .hnews__head')).toHaveLength(1);
    expect(read('css/shell.css')).toMatch(/body\.zen-lobby \.hnews__line \+ \.hnews__line \{ display: none; \}/);
    expect(read('css/home-hero.css')).toMatch(/#screen-home \.hnews__line \+ \.hnews__line \{ display: flex;/);
  });

  it('#419 live card: real mini board from thumb (stones, last move); bad/missing thumb → decorative', async () => {
    const cells = '.'.repeat(30) + 'b' + 'w' + '.'.repeat(31);
    const thumb = { x: 3, y: 4, cols: 9, rows: 7, cells, last: 31 };
    await boot('/index.html', { ...EMPTY, live: [{ ...LIVE[0], thumb }, { ...LIVE[1], thumb: { ...thumb, cells: 'bw' } }] });
    const [real, fake] = [...document.querySelectorAll('#home-live .hh-mini')];
    expect(real.getAttribute('class')).toBe('hh-mini hh-mini--real');
    expect(real.getAttribute('aria-hidden')).toBe('true');
    expect(real.getAttribute('viewBox')).toBe('0 0 90 70');
    const stones = [...real.querySelectorAll('.hh-mini__stones circle')].map((s) => [s.getAttribute('class'), s.getAttribute('data-c')]);
    expect(stones).toEqual([['is-b', '30'], ['is-w', '31'], ['is-last', null]]);
    expect(fake.className).toBe('hh-mini hh-mini--1');
  });

  it('#419 mini board: every stone and the last-move ring sit exactly on a grid-line crossing (room-board geometry)', async () => {
    const cells = 'b' + '.'.repeat(7) + 'w' + '.'.repeat(53) + 'b'; // corners + bottom-right
    await boot('/index.html', { ...EMPTY, live: [{ ...LIVE[0], thumb: { x: 0, y: 0, cols: 9, rows: 7, cells, last: 62 } }] });
    const svg = document.querySelector('#home-live .hh-mini--real');
    const d = svg.querySelector('.hh-mini__grid').getAttribute('d');
    const xs = new Set([...d.matchAll(/M([\d.]+) 0V/g)].map((m) => +m[1]));
    const ys = new Set([...d.matchAll(/M0 ([\d.]+)H/g)].map((m) => +m[1]));
    expect([xs.size, ys.size]).toEqual([9, 7]);
    const circles = [...svg.querySelectorAll('.hh-mini__stones circle')];
    expect(circles).toHaveLength(4);
    for (const c of circles) {
      expect(xs.has(+c.getAttribute('cx'))).toBe(true);
      expect(ys.has(+c.getAttribute('cy'))).toBe(true);
      expect(+c.getAttribute('r')).toBeLessThan(5); // smaller than half a cell (10)
    }
    // two boards on one page → distinct gradient ids
    expect(svg.querySelector('radialGradient').id).toMatch(/^hm\d+b$/);
  });

  it('i18n: no key defined twice in a locale (#418 shipped "{a} vs {b}": a later twin silently won)', () => {
    const src = read('js/i18n.js');
    for (const loc of ['vi', 'en']) {
      const start = src.indexOf('\n  ' + loc + ': {');
      const block = src.slice(start, src.indexOf('\n  },', start));
      const keys = [...block.matchAll(/^    '([^']+)':/gm)].map((m) => m[1]);
      const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
      expect(dupes).toEqual(['home.moves']); // pre-existing twin with identical text — left as is
    }
  });

  it('tab bar active item = --c-tab-on, ≥ 4.5:1 on every skin background (dark + light)', () => {
    expect(read('css/platform-shell.css')).toMatch(/\.ptabbar a\.is-active \{ color: var\(--c-tab-on, var\(--c-strong\)\);/);
    const tokens = read('css/tokens.css');
    const dark = tokens.match(/:root \{ --c-tab-on: (#[0-9a-f]{6}); \}/)[1];
    const light = tokens.match(/:root\[data-mode="light"\] \{ --c-tab-on: (#[0-9a-f]{6}); \}/)[1];
    const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    // every --c-bg of a block: blocks with data-mode="light" (or the arena light block) pair with the light value
    for (const m of tokens.matchAll(/(:root[^{]*)\{[^}]*?--c-bg:\s*(#[0-9a-f]{6})/g)) {
      const isLight = /data-mode="light"/.test(m[1]);
      expect([m[1].trim(), ratio(isLight ? light : dark, m[2]) >= 4.5]).toEqual([m[1].trim(), true]);
    }
  });

  it('CSS: every .hh-* part is hidden on desktop; the photo loads only inside the phone media query', () => {
    const css = read('css/home-hero.css');
    const phoneAt = css.indexOf('@media (max-width: 860px)');
    expect(css.slice(0, phoneAt)).toMatch(/\.hh-title, \.hh-sub, \.hh-create, \.hh-stats, \.hh-card, \.hnews__head, \.hnews__at \{ display: none; \}/);
    expect(css.indexOf('home-hero-720.webp')).toBeGreaterThan(phoneAt);
    expect(css.slice(phoneAt)).toMatch(/body\.zen-lobby\.is-home \.pnav \{/);
  });
});
