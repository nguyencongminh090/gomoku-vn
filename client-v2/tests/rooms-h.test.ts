// @ts-nocheck -- ported from v1 jsdom JS (client/tests/rooms-h.test.js, #672)
/**
 * shared/js/rooms-h.js on v2's own markup (pages/home-rooms.ts): server counts, "Xem thêm", in-place patches,
 * the rules tab, the roster rail and the phone sheet. Dropped from v1: sort select and filter chips (not in the screen).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sheet } from './css-sheets';

vi.mock('../src/i18n', () => ({
  t: (k, v) => (v ? `${k}(${Object.keys(v).sort().map((x) => `${x}=${v[x]}`).join(',')})` : k),
}));
const { attachRooms } = await import('../src/pages/home-rooms');
const { me } = await import('../src/socket');

let client, created, screen;
const ruleEvents = [];
window.addEventListener('rooms:rule', (e) => ruleEvents.push(e.detail.rule));

function fakeClient() {
  const handlers = {};
  return {
    acks: [],
    emit: vi.fn(),
    on(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); },
    emitAck(ev, data, ms, cb) { this.acks.push({ ev, data, cb }); },
    fire(ev, d) { for (const fn of handlers[ev] || []) fn(d); },
  };
}

function mount({ rule = null, desktop = true } = {}) {
  screen?.detach();
  document.body.innerHTML = '<div id="host"></div>';
  localStorage.clear();
  if (rule) localStorage.setItem('gvn_rooms_rule', rule);
  vi.stubGlobal('matchMedia', () => ({ matches: desktop }));
  client = fakeClient();
  me.value = { userId: 'me', displayName: 'Me', isGuest: false };
  ruleEvents.length = 0;
  created = [];
  screen = attachRooms(document.getElementById('host'), client, { openCreate: (r) => created.push(r), openUser() {} });
  return { setOnline: (n) => screen.setOnline(n), rule: () => document.querySelector('#rooms-tabs [aria-selected=true]').dataset.tab };
}

afterEach(() => { screen?.detach(); screen = null; vi.useRealTimers(); vi.unstubAllGlobals(); });

const $ = (id) => document.getElementById(id);
const cards = () => [...document.querySelectorAll('#room-list .room-row')].map((n) => n.dataset.roomId);
const stats = (o = {}) => ({ rooms: 3, open: 1, live: 1, watch: 0, playing: 4, byRule: { freestyle: { open: 1, total: 3 }, caro: { open: 0, total: 2 }, standard: { open: 0, total: 0 }, renju: { open: 1, total: 1 } }, ...o });
const P = (name, o = {}) => ({ displayName: name, avatarUrl: null, rating: null, provisional: false, ...o });
const room = (id, o = {}) => ({ roomId: id, roomName: 'R' + id, state: 'idle', playerCount: 1, userCount: 1, players: [P('An', { rating: 1890 }), null],
  winningRule: 'freestyle', boardSize: 15, timerMode: 'per_move', timerSeconds: 90, timerIncrementSeconds: 0, ranked: true, ...o });


describe('stats bar + tabs', () => {
  it('online from lobby.js, playing + per-rule badges from the channel stats; no "Tất cả" tab', () => {
    const h = mount();
    h.setOnline(26);
    client.fire('lobby:update', { rooms: [room('#A3F')], stats: stats() });
    expect($('rooms-n-online').textContent).toBe('26');
    expect($('rooms-n-playing').textContent).toBe('4');
    const tabs = [...document.querySelectorAll('#rooms-tabs [role="tab"]')];
    expect(tabs.map((b) => b.dataset.tab)).toEqual(['freestyle', 'caro', 'standard', 'renju', 'rules']);
    expect(tabs.map((b) => (b.querySelector('.vtab__n') || {}).textContent)).toEqual(['3', '2', '0', '1', undefined]);
    expect(tabs[0].textContent).toContain('rule.freestyle');
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  });

  it('a later message without stats keeps the last counts (no flicker to 0)', () => {
    mount();
    client.fire('lobby:update', { rooms: [room('#A3F')], stats: stats() });
    client.fire('lobby:patch', { upserts: [room('#A3F', { userCount: 3 })], removed: [] });
    expect($('rooms-n-playing').textContent).toBe('4');
  });

  it('a rule tab switch remembers the rule, fires rooms:rule once, and the rule rides on rule()', () => {
    const h = mount();
    document.querySelector('[data-tab="renju"]').click();
    expect(h.rule()).toBe('renju');
    expect(ruleEvents).toEqual(['renju']);
    expect(localStorage.getItem('gvn_rooms_rule')).toBe('renju');
    document.querySelector('[data-tab="renju"]').click();
    expect(ruleEvents).toEqual(['renju']); // same tab: no re-subscribe
    expect(mount({ rule: 'caro' }).rule()).toBe('caro');
    expect(mount({ rule: 'nonsense' }).rule()).toBe('freestyle');
  });

  it('#432: "Luật chơi" shows the real guide with the selected rule marked "Đang chọn"; arrows move tabs', () => {
    mount({ rule: 'renju' });
    document.querySelector('[data-tab="rules"]').click();
    expect($('rooms-main').hidden).toBe(true);
    expect($('rooms-rules').hidden).toBe(false);
    const live = $('rooms-rules').querySelector('[data-rule="renju"] .rg-live');
    expect(live.textContent).toBe('guide.selected');
    expect($('rooms-rules').querySelector('[data-rule="renju"]').open).toBe(true);
    expect(ruleEvents).toEqual([]); // the guide is not a channel
    document.querySelector('[data-tab="rules"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(document.activeElement.dataset.tab).toBe('freestyle');
    expect($('rooms-main').hidden).toBe(false);
  });
});

describe('cards (card v3)', () => {
  it('header #ID + state + viewers + Vào; two seat lines with Elo; one-line footer time | mode; no board, no "vs"', () => {
    mount();
    client.fire('lobby:update', { stats: stats(), rooms: [
      room('#R5E', { players: [null, P('Hà Vy', { rating: 1203, provisional: true })], timerMode: 'per_move', timerSeconds: 90, ranked: false }),
      room('#A3F', { state: 'playing', playerCount: 2, userCount: 25, players: [P('Nguyên', { rating: 2104 }), P('Khách 1', { isGuest: true })], timerMode: 'blitz', timerSeconds: 300, timerIncrementSeconds: 5 }),
      room('#Q8Z', { playerCount: 2, userCount: 2, players: [P('Mới', { rating: null }), P('B', { rating: 1475 })], timerMode: 'per_game', timerSeconds: 600 }),
    ] });
    const [a, b, c] = document.querySelectorAll('#room-list .h-card');
    expect(a.querySelector('.vcode').textContent).toBe('#R5E');
    expect(a.querySelector('.vstate').className).toBe('vstate is-open');
    expect(b.querySelector('.vstate').className).toBe('vstate is-live');
    expect(c.querySelector('.vstate').className).toBe('vstate is-ready');
    // Vào on every state: filled on a waiting table, outlined otherwise; it is the join control
    expect([a, b, c].map((n) => n.querySelector('.vbtn').textContent)).toEqual(['lobby.btn_join', 'lobby.btn_join', 'lobby.btn_join']);
    expect([a, b, c].map((n) => n.querySelector('.vbtn').classList.contains('vbtn--primary'))).toEqual([true, false, false]);
    expect(a.querySelector('.vbtn').dataset).toMatchObject({ action: 'joinRoom', arg: '#R5E' });
    expect(a.getAttribute('role')).toBeNull(); // the card is not a button around a button
    // seats
    expect(a.querySelectorAll('.h-seat')).toHaveLength(2);
    expect(a.querySelector('.h-seat--empty').textContent).toBe('lobby.seat_empty');
    expect([...a.querySelectorAll('.ve')].map((x) => x.textContent)).toEqual(['1203?']);
    expect([...b.querySelectorAll('.ve')].map((x) => x.textContent)).toEqual(['2104', 'rooms.guest']);
    expect([...c.querySelectorAll('.ve')].map((x) => x.textContent)).toEqual(['rooms.elo_new', '1475']);
    // viewers in the header (watchers = people minus seated), none when 0
    expect(b.querySelector('.h-card__eye').textContent).toContain('23');
    expect(a.querySelector('.h-card__eye')).toBeNull();
    // footer = time | mode only (no board size)
    const foot = (n) => [...n.querySelectorAll('.h-spec__i')].map((x) => x.textContent);
    expect(foot(a)).toEqual(['rooms.per_move(t=rooms.sec(n=90))', 'rooms.mode_friendly']);
    expect(foot(b)).toEqual(['rooms.plus(a=rooms.min(n=5),b=rooms.sec(n=5))', 'rooms.mode_rated']);
    expect(foot(c)).toEqual(['rooms.min(n=10)', 'rooms.mode_rated']);
    const html = $('room-list').innerHTML;
    expect(html).not.toMatch(/<svg class="mb"|rvs|15×15|·/);
    expect(html).not.toMatch(/animate-fade-up|animation-delay/); // #390: a snapshot paints at once
  });

  it('F453: a "Club members" room adds a "Nhóm" item to the footer; other rooms do not', () => {
    mount();
    client.fire('lobby:update', { stats: stats(), rooms: [room('#C1B', { scope: 'clubs' }), room('#A11')] });
    const [club, open] = document.querySelectorAll('#room-list .h-card');
    const foot = (n) => [...n.querySelectorAll('.h-spec__i')].map((x) => x.textContent);
    expect(foot(club)).toEqual(['rooms.per_move(t=rooms.sec(n=90))', 'rooms.mode_rated', 'rooms.scope_clubs']);
    expect(club.querySelector('.h-spec__club')).not.toBeNull();
    expect(open.querySelector('.h-spec__club')).toBeNull();
    // still enterable: outsiders watch
    expect(club.querySelector('.vbtn').dataset).toMatchObject({ action: 'joinRoom', arg: '#C1B' });
  });

  it('names are escaped', () => {
    mount();
    client.fire('lobby:update', { stats: stats(), rooms: [room('#X', { players: [P('<img src=x onerror=alert(1)>'), null] })] });
    expect(document.querySelector('#room-list img[onerror*=alert], #room-list img[src=x]')).toBeNull();
    expect(document.querySelector('.h-seat__n').textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('B117: a patch updates the held card in place (same node, focus kept), removes, appends; other rules ignored', () => {
    mount();
    client.fire('lobby:update', { stats: stats(), rooms: [room('#A'), room('#B')] });
    const nodeA = document.querySelector('[data-room-id="#A"]');
    nodeA.querySelector('.vbtn').focus();
    client.fire('lobby:patch', { upserts: [room('#A', { state: 'playing', playerCount: 2, players: [P('An'), P('Bo')] }), room('#C'), room('#Z', { winningRule: 'renju' })], removed: ['#B'] });
    expect(cards()).toEqual(['#A', '#C']);
    expect(document.querySelector('[data-room-id="#A"]')).toBe(nodeA);
    expect(nodeA.className).toBe('room-row h-card h-card--live');
    expect(document.activeElement).toBe(nodeA.querySelector('.vbtn'));
  });

  it('snapshot of another rule (late, from the previous channel) draws nothing of it', () => {
    mount();
    client.fire('lobby:update', { stats: stats(), rooms: [room('#A'), room('#R', { winningRule: 'renju' })] });
    expect(cards()).toEqual(['#A']);
  });
});

describe('#382 "Xem thêm" + server-side sort', () => {
  it('"Xem thêm" counts the rule\'s tables beyond the page and fetches the next page for this rule', () => {
    mount();
    client.fire('lobby:update', { stats: stats({ rooms: 40 }), rooms: [room('#A'), room('#B')] });
    expect($('rooms-more').hidden).toBe(false);
    expect($('rooms-more').textContent).toBe('lobby.rooms_more(n=38)');
    $('rooms-more').click();
    expect(client.acks.at(-1)).toMatchObject({ ev: 'lobby:rooms_query', data: { rule: 'freestyle', offset: 2 } });
    client.acks.at(-1).cb(null, { rooms: [room('#B'), room('#C')], matched: 40, stats: stats({ rooms: 40 }) });
    expect(cards()).toEqual(['#A', '#B', '#C']);
    expect($('rooms-more').textContent).toBe('lobby.rooms_more(n=37)');
  });



  const staleMore = () => {
    mount();
    client.fire('lobby:update', { stats: stats({ rooms: 40 }), rooms: [room('#A')] });
    $('rooms-more').click();
    const stale = client.acks.at(-1);
    document.querySelector('[data-tab="caro"]').click();
    return stale;
  };

  it('a reply for a previous tab is dropped: no cards, counts unchanged', () => {
    // The stale room claims the new rule, so only the reply guard can keep it out.
    staleMore().cb(null, { rooms: [room('#OLD', { winningRule: 'caro' })], matched: 1, stats: stats({ playing: 99 }) });
    expect(cards()).toEqual([]);
    expect($('rooms-n-playing').textContent).toBe('4');
  });

  it('"Xem thêm" works again on the new tab after a dropped reply', () => {
    staleMore().cb(null, { rooms: [], matched: 0, stats: stats() });
    client.fire('lobby:update', { stats: stats({ rooms: 40 }), rooms: [room('#C', { winningRule: 'caro' })] });
    expect($('rooms-more').disabled).toBe(false);
  });

  it('#679: a tab switch while a page is loading frees the button; the old reply does not unlock the new request', () => {
    const stale = staleMore();
    client.fire('lobby:update', { stats: stats({ rooms: 40 }), rooms: [room('#C', { winningRule: 'caro' })] });
    expect($('rooms-more').disabled).toBe(false);
    $('rooms-more').click();
    const fresh = client.acks.at(-1);
    expect(fresh).toMatchObject({ ev: 'lobby:rooms_query', data: { rule: 'caro', offset: 1 } });
    stale.cb(null, { rooms: [], matched: 0, stats: stats() });
    expect($('rooms-more').disabled).toBe(true);
    fresh.cb(null, { rooms: [room('#D', { winningRule: 'caro' })], matched: 40, stats: stats({ rooms: 40 }) });
    expect(cards()).toEqual(['#C', '#D']);
    expect($('rooms-more').disabled).toBe(false);
  });
});

describe('empty tab', () => {
  it('names the rule and "Mở bàn <luật>" opens the create modal on that rule', () => {
    mount({ rule: 'renju' });
    client.fire('lobby:update', { stats: stats(), rooms: [] });
    expect(document.querySelector('.vempty b').textContent).toBe('rooms.empty(rule=rule.renju)');
    document.querySelector('[data-create-rule]').click();
    expect(created).toEqual(['renju']);
  });

  it('before the first snapshot the grid says nothing (no false "empty")', () => {
    mount();
    expect($('room-list').innerHTML).toBe('');
  });

  it('a tab switch shows no false "empty" until the new rule\'s snapshot lands', () => {
    mount();
    client.fire('lobby:update', { stats: stats(), rooms: [room('#A')] });
    document.querySelector('[data-tab="caro"]').click();
    expect(document.querySelector('#room-list .vempty')).toBeNull();
    client.fire('lobby:update', { stats: stats(), rooms: [room('#C', { winningRule: 'caro' })] });
    expect(cards()).toEqual(['#C']);
  });

});

describe('roster rail', () => {
  const U = (id, name, ratings, o = {}) => ({ userId: id, displayName: name, isGuest: false, avatarUrl: null, ratings, ...o });

  it('queries the rule\'s rank order on snapshot; groups ranked → "Chưa có hạng <luật>" → Khách; rank chips', () => {
    mount();
    client.fire('lobby:update', { stats: stats(), rooms: [] });
    const q = client.acks.find((a) => a.ev === 'lobby:online_query');
    expect(q.data).toEqual({ rule: 'freestyle', q: '', offset: 0 });
    q.cb(null, { total: 5, matched: 5, users: [
      U('a', 'An', { freestyle: [2104, 1, false] }),
      U('me', 'Me', { freestyle: [1842, 35, true] }),
      U('b', 'Bo', { freestyle: [1500, null, true] }), // rating, no rank → unranked group (server predicate)
      U('c', 'Cu', {}),
      U('g', 'Khách 1', undefined, { isGuest: true }),
    ] });
    const rows = [...document.querySelectorAll('#rooms-roster > li')];
    expect(rows.map((r) => r.className.split(' ')[0] + ':' + r.textContent)).toEqual([
      'vrow:An2104#1', 'vrow:Me rooms.you1842?#35?',
      'vgroup:rooms.group_none(rule=rule.freestyle)', 'vrow:Bo1500?rooms.no_rank', 'vrow:Curooms.no_rank',
      'vgroup:rooms.group_guest', 'vrow:Khách 1rooms.guest',
    ]);
    expect(document.querySelector('#rooms-roster .vr--top1')).not.toBeNull();
    // others are the #159 profile-card control; your own row is not
    expect(document.querySelector('[data-user-id="a"]').getAttribute('role')).toBe('button');
    expect(document.querySelector('[data-user-id="me"]')).toBeNull();
    expect(document.getElementById('rooms-roster').hasAttribute('data-online-roster')).toBe(true);
    expect($('rooms-rail-sub').textContent).toBe('rooms.rail_sub(n=5,rule=rule.freestyle)');
  });

  it('"Tải thêm" pages with offset; search re-queries (debounced) with q', () => {
    vi.useFakeTimers();
    mount();
    client.fire('lobby:update', { stats: stats(), rooms: [] });
    client.acks.find((a) => a.ev === 'lobby:online_query').cb(null, { total: 120, matched: 120, users: Array.from({ length: 50 }, (_, i) => U('u' + i, 'U' + i, {})) });
    const more = document.querySelector('[data-roster-more]');
    expect(more.textContent).toBe('rooms.roster_more(n=50)');
    more.click();
    expect(client.acks.at(-1).data).toEqual({ rule: 'freestyle', q: '', offset: 50 });
    $('rooms-q').value = 'ng';
    $('rooms-q').dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(250);
    expect(client.acks.at(-1).data).toEqual({ rule: 'freestyle', q: 'ng', offset: 0 });
  });

  it('presence changes re-query only while a roster is on screen (phone, sheet closed: once on open)', () => {
    vi.useFakeTimers();
    const h = mount();
    document.getElementById('rooms-rail').style.display = 'none'; // the phone CSS
    client.fire('lobby:update', { stats: stats(), rooms: [] });
    h.setOnline(3);
    vi.advanceTimersByTime(2000);
    expect(client.acks.filter((a) => a.ev === 'lobby:online_query')).toHaveLength(0);
    $('rooms-people').click();
    expect(client.acks.filter((a) => a.ev === 'lobby:online_query')).toHaveLength(1);
  });

  it('rail collapses to faces and back', () => {
    mount();
    $('rooms-rail-toggle').click();
    expect($('rooms-cols').classList.contains('is-rail-min')).toBe(true);
    expect($('rooms-rail-toggle').getAttribute('aria-expanded')).toBe('false');
    $('rooms-rail-toggle').click();
    expect($('rooms-cols').classList.contains('is-rail-min')).toBe(false);
  });

  it('phone: "Xem người online" opens the roster sheet; ✕ and Escape close it', () => {
    mount();
    client.fire('lobby:update', { stats: stats(), rooms: [] });
    client.acks.find((a) => a.ev === 'lobby:online_query').cb(null, { total: 1, matched: 1, users: [U('a', 'An', { freestyle: [2104, 1, false] })] });
    $('rooms-people').click();
    expect($('rooms-sheet').hidden).toBe(false);
    expect($('rooms-sheet-list').textContent).toContain('An');
    expect($('rooms-sheet-sub').textContent).toBe('rooms.sheet_sub(rule=rule.freestyle)');
    document.querySelector('#rooms-sheet .vicon-btn[data-sheet-close]').click();
    expect($('rooms-sheet').hidden).toBe(true);
    $('rooms-people').click();
    $('rooms-sheet').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect($('rooms-sheet').hidden).toBe(true);
    expect(document.body.classList.contains('rooms-sheet-open')).toBe(false);
    $('rooms-people').click();
    window.dispatchEvent(new HashChangeEvent('hashchange')); // Back to Home must not keep body's scroll lock
    expect($('rooms-sheet').hidden).toBe(true);
    expect(document.body.classList.contains('rooms-sheet-open')).toBe(false);
  });
});

describe('static guards', () => {
  const css = sheet('rooms-h.css');
  it('card text never wraps: header, seat names and footer are nowrap; time is the only ellipsis slot in the footer', () => {
    expect(css).toMatch(/\.h-card__top \{[^}]*white-space: nowrap/);
    expect(css).toMatch(/\.h-seat__n \{[^}]*white-space: nowrap/);
    expect(css).toMatch(/\.h-card__foot \{[^}]*white-space: nowrap/);
    expect(css).toMatch(/@container \(max-width: 244px\) \{ \.h-card__eye \{ display: none; \} \}/);
    expect(css).not.toMatch(/border-left: 3px/); // no coloured side stripe
  });
  it('the bars sit under the 56px nav; body overflow-x is never hidden (#215 sticky)', () => {
    expect(css).toMatch(/\.rooms-bar \{ position: sticky; top: 56px;/);
    expect(css).not.toMatch(/overflow-x: hidden/);
  });
});
