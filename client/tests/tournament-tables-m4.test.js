/**
 * #541 — standings, cross table and games history in the M4 style: me / Vô địch / Á quân are markers
 * (class + trophy label), not row colours; games history rows keep "A vs B"; pagination marks the current
 * page with aria-current, the gap is text (not a dead button), and only other pages load on click.
 * Phone row layout vs desktop table is CSS: checked in the browser pass (shoot-detail.js).
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament.html?id=t1"}
 */

'use strict';

const fs = require('fs');
const path = require('path');

const BODY_HTML = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8').match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
let sock;
let gamesResponse;

function setup(userId) {
  document.body.innerHTML = BODY_HTML;
  window.GvnSession = { requireAuth: jest.fn(), getUser: jest.fn(() => ({ userId, displayName: 'X', isGuest: false })) };
  window.t = jest.fn((key, p) => (p ? `${key}:${Object.values(p).join(',')}` : key));
  window.TournamentLabels = require('../js/tournament-labels.js');
  window.SchedulePicker = require('../js/schedule-picker.js');
  window.EscapeUtils = { escapeAttr: (s) => String(s).replace(/"/g, '&quot;') };
  gamesResponse = { games: [], pagination: { page: 1, totalPages: 1 } };
  window.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(gamesResponse) }));
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  window.SocketClient = class {
    constructor() { this._h = {}; sock = this; }
    emit() {}
    on(ev, cb) { (this._h[ev] = this._h[ev] || []).push(cb); }
    bindStatusBanner() {}
    trigger(ev, p) { (this._h[ev] || []).forEach((cb) => cb(p)); }
  };
  jest.resetModules();
  require('../js/tournament-detail.js');
}

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const flush = () => new Promise((r) => setTimeout(r, 0));
const E = (n) => ({ entryId: `e${n}`, userId: `u${n}`, displayName: `P${n}`, isGuest: false, seed: n, finalRank: null, withdrawn: false });
const T = (format, o = {}) => ({ tournamentId: 't1', name: 'Cup', format, organizerId: 'u9', organizerName: 'Org', status: 'active',
  totalRounds: 3, currentRoundIndex: 3, entries: [1, 2, 3, 4].map(E), ruleSet: {}, ...o });
const detail = (tournament, pairings = []) => sock.trigger('tournament:detail', { tournament, pairings });

let pc = 0;
const played = (a, b, winner, round = 1) => ({ pairingId: `p${++pc}`, roundIndex: round, bracketMatchId: null, player1EntryId: a, player2EntryId: b,
  state: 'Completed', result: { winnerEntryId: winner, reason: 'win' }, seriesScore: winner ? { [winner]: 1, [winner === a ? b : a]: 0 } : { [a]: 0.5, [b]: 0.5 },
  games: [], readyPlayers: [], pairedAt: `2026-12-0${round}T00:00:0${pc % 10}Z` });
// Round robin, 4 players: e1 beats everyone, e2 beats e3/e4, e3 beats e4 → ranks 1..4.
const rr = () => [played('e1', 'e2', 'e1'), played('e1', 'e3', 'e1'), played('e1', 'e4', 'e1'), played('e2', 'e3', 'e2'), played('e2', 'e4', 'e2'), played('e3', 'e4', 'e3')];
const rowOf = (sel, name) => $$(sel).find((tr) => tr.textContent.includes(name));

describe('standings markers', () => {
  test.each(['swiss', 'round_robin'])('%s completed: champion + runner-up get a trophy label, me a class, no other rows marked', (format) => {
    setup('u3');
    detail(T(format, { status: 'completed' }), rr());
    const rows = format === 'swiss' ? '.standings-table tbody tr' : '.cross-table tbody tr';
    const p1 = rowOf(rows, 'P1');
    const p2 = rowOf(rows, 'P2');
    expect(p1.classList.contains('is-champion')).toBe(true);
    expect(p1.querySelector('.tm4-place--champion').textContent).toBe('tdetail.cross_table_champion');
    expect(p2.classList.contains('is-runner-up')).toBe(true);
    expect(p2.querySelector('.tm4-place--runner-up').textContent).toBe('tdetail.cross_table_runner_up');
    expect($$(`${rows} .tm4-place`)).toHaveLength(2);
    expect($$(`${rows}.is-me`).map((tr) => tr.textContent.includes('P3'))).toEqual([true]);
  });

  test.each(['swiss', 'round_robin'])('%s still active: no place markers (rank is provisional)', (format) => {
    setup('u1');
    detail(T(format), rr());
    expect($$('#standings-container .tm4-place')).toHaveLength(0);
    expect($$('#standings-container tr.is-champion, #standings-container tr.is-runner-up')).toHaveLength(0);
  });

  test('a tie at rank 1 marks every tied player champion', () => {
    setup('u9');
    detail(T('round_robin', { status: 'completed', entries: [1, 2].map(E) }), [played('e1', 'e2', null)]);
    expect($$('.cross-table tbody .tm4-place--champion')).toHaveLength(2);
    expect($$('.cross-table tbody .tm4-place--runner-up')).toHaveLength(0);
  });

  test.each(['swiss', 'round_robin'])('%s: the official finalRank wins over the computed rank (matches the podium)', (format) => {
    setup('u9');
    const entries = [1, 2, 3, 4].map(E).map((e) => ({ ...e, finalRank: { e3: 1, e1: 2 }[e.entryId] || 3 }));
    detail(T(format, { status: 'completed', entries }), rr());
    const rows = format === 'swiss' ? '.standings-table tbody tr' : '.cross-table tbody tr';
    expect(rowOf(rows, 'P3').querySelector('.tm4-place--champion')).not.toBeNull();
    expect(rowOf(rows, 'P1').querySelector('.tm4-place--runner-up')).not.toBeNull();
    expect($$(`${rows} .tm4-place`)).toHaveLength(2);
  });

  test('cross table: wins and losses are marked by class only, the total cell carries the score', () => {
    setup('u1');
    detail(T('round_robin'), rr());
    const p1 = rowOf('.cross-table tbody tr', 'P1');
    expect(p1.querySelectorAll('.cross-table__win')).toHaveLength(3);
    expect(p1.querySelector('th').getAttribute('scope')).toBe('row');
    expect(p1.querySelectorAll('.cross-table__total')[0].textContent).toBe('3');
  });
});

describe('games history', () => {
  const G = (n) => ({ id: `g${n}`, pairing_id: 'p-x', black_player_name: `Black${n}`, white_player_name: `White${n}`, winner: 'BLACK', reason: 'win', ended_at: '2026-12-01T10:00:00Z' });
  async function openGames(resp) {
    setup('u1');
    detail(T('swiss'), []);
    gamesResponse = resp;
    $('#games-more').hidden = false;
    $('#games-more').open = true;
    $('#games-more').dispatchEvent(new Event('toggle'));
    await flush(); await flush();
  }

  test('one row per game: label, "A vs B", result, time, replay link', async () => {
    await openGames({ games: [G(1), G(2)], pagination: { page: 1, totalPages: 1 } });
    const rows = $$('.tm4-games tbody tr.tm4-games__row');
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.tm4-games__players').textContent.replace(/\s+/g, ' ').trim()).toBe('Black1 vs White1');
    expect(rows[0].querySelector('.tm4-games__out').textContent).toBe('history.x_won:Black1');
    expect(rows[0].querySelector('.tm4-games__why').textContent).toBe('history.reason_normal');
    expect(rows[0].querySelector('.tm4-games__replay').getAttribute('href')).toBe('/replay/g1?source=tournament');
    expect($('#games-pagination').children).toHaveLength(0);
  });

  test('pagination: current page = aria-current, steps labelled, other pages load', async () => {
    await openGames({ games: [G(1)], pagination: { page: 2, totalPages: 3 } });
    const pages = $('#games-pagination');
    expect(pages.tagName).toBe('NAV');
    expect($$('#games-pagination [aria-current="page"]').map((b) => b.textContent)).toEqual(['2']);
    expect($$('#games-pagination .active')).toHaveLength(0);
    const [prev, next] = $$('#games-pagination .tm4-pages__step');
    expect([prev.getAttribute('aria-label'), next.getAttribute('aria-label')]).toEqual(['tdetail.games_prev', 'tdetail.games_next']);
    expect(prev.disabled || next.disabled).toBe(false);
    window.fetch.mockClear();
    pages.querySelector('[aria-current="page"]').click();
    expect(window.fetch).not.toHaveBeenCalled();
    pages.querySelector('[data-page="3"]:not(.tm4-pages__step)').click();
    expect(window.fetch.mock.calls[0][0]).toContain('page=3');
  });

  test('pagination: long runs collapse into a text gap, not a disabled button; ends disable the steps', async () => {
    await openGames({ games: [G(1)], pagination: { page: 1, totalPages: 10 } });
    expect($$('#games-pagination .tm4-pages__gap')).toHaveLength(1);
    expect($$('#games-pagination button').filter((b) => b.textContent === '…')).toHaveLength(0);
    expect($('#games-pagination .tm4-pages__step[data-page="0"]').disabled).toBe(true);
    expect($$('#games-pagination button:not(.tm4-pages__step)').map((b) => b.textContent)).toEqual(['1', '2', '3', '10']);
  });
});
