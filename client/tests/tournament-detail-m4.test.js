/**
 * #539 slice 2 — tournament detail page, M4 "Hành trình": one filled button per state
 * (features/tournaments-redesign/diagram/state-primary-action.md), register / unregister from the page,
 * my path timeline, sections instead of tabs, and the pairing list's organizer tools never filled.
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament.html?id=t1"}
 */

'use strict';

const fs = require('fs');
const path = require('path');

const BODY_HTML = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8').match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
let sock;
let emitted;

function setup(userId = 'u2') {
  history.replaceState(null, '', '/tournament.html?id=t1');
  document.body.innerHTML = BODY_HTML;
  window.GvnSession = { requireAuth: jest.fn(), getUser: jest.fn(() => (userId ? { userId, displayName: 'X', isGuest: false } : null)) };
  window.t = jest.fn((key, p) => (p ? `${key}:${Object.values(p).join(',')}` : key));
  window.TournamentLabels = require('../js/tournament-labels.js');
  window.SchedulePicker = require('../js/schedule-picker.js');
  window.EscapeUtils = { escapeAttr: (s) => String(s).replace(/"/g, '&quot;') };
  window.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ games: [], pagination: {} }) }));
  window.confirm = jest.fn(() => true);
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  emitted = [];
  window.SocketClient = class {
    constructor() { this._h = {}; sock = this; }
    emit(ev, p) { emitted.push([ev, p]); }
    on(ev, cb) { (this._h[ev] = this._h[ev] || []).push(cb); }
    bindStatusBanner() {}
    trigger(ev, p) { (this._h[ev] || []).forEach((cb) => cb(p)); }
  };
  jest.resetModules();
  require('../js/tournament-detail.js');
}

const E = (n, o = {}) => ({ entryId: `e${n}`, userId: `u${n}`, displayName: `P${n}`, isGuest: false, seed: n, finalRank: null, withdrawn: false, ...o });
const P = (o) => ({ pairingId: 'p1', roundIndex: 1, bracketMatchId: null, player1EntryId: 'e1', player2EntryId: 'e2', state: 'Ready', readyPlayers: [],
  agreedTime: '2030-01-01T12:00:00Z', proposedTime: null, reportedBy: null, disputed: false, rescheduleRequest: null, deadline: '2030-01-02T00:00:00Z',
  result: null, seriesScore: null, games: [], pairedAt: '2026-12-01T00:00:00Z', ...o });
const T = (o = {}) => ({ tournamentId: 't1', name: 'Cup', format: 'swiss', organizerId: 'u9', organizerName: 'Org', status: 'active',
  totalRounds: 3, currentRoundIndex: 1, entries: [E(1), E(2), E(3)], ruleSet: { timerMode: 'blitz', timerSeconds: 600, timerIncrementSeconds: 5, boardSize: 15, winningRule: 'caro', schedulingWindowMs: 48 * 3600e3 }, ...o });
const detail = (tournament, pairings = []) => sock.trigger('tournament:detail', { tournament, pairings });
const emits = (name) => emitted.filter(([ev]) => ev === name);
const filled = () => [...document.querySelectorAll('.tm4-btn--primary')];
const $ = (s) => document.querySelector(s);

describe('one filled button per state (state-primary-action.md)', () => {
  test.each([
    ['draft, not registered: Đăng ký', 'u3', T({ status: 'draft', entries: [E(1), E(2)] }), [], '#btn-register'],
    ['active, my match Ready: Sẵn sàng', 'u2', T(), [P()], '[data-action="ready"]'],
    ['active, my match Negotiating: Báo giờ', 'u2', T(), [P({ state: 'Negotiating' })], '[data-action="report"]'],
    ['active, opponent reported a time: Xác nhận', 'u2', T(), [P({ state: 'Reported', proposedTime: '2030-01-01T10:00:00Z', reportedBy: 'e1' })], '[data-action="confirm"]'],
    ['active, spectator: Xem nhánh đấu', 'u5', T(), [P()], '#btn-view-bracket'],
    ['completed: Xem nhánh đấu', 'u2', T({ status: 'completed', entries: [E(1, { finalRank: 2 }), E(2, { finalRank: 1 }), E(3)] }), [P({ state: 'Completed', result: { winnerEntryId: 'e2', reason: 'win' } })], '#btn-view-bracket'],
  ])('%s', (_, user, tour, pairings, sel) => {
    setup(user);
    detail(tour, pairings);
    const f = filled();
    expect(f).toHaveLength(1);
    expect(f[0].matches(sel)).toBe(true);
  });

  test.each([
    ['draft, registered', 'u2', T({ status: 'draft', entries: [E(1), E(2)] }), []],
    ['draft, full', 'u3', T({ status: 'draft', entries: [E(1), E(2)], ruleSet: { maxPlayers: 2 } }), []],
    ['draft, registration closed', 'u3', T({ status: 'draft', entries: [E(1)], ruleSet: { registrationClosesAt: '2020-01-01' } }), []],
    ['active, I checked in', 'u2', T(), [P({ readyPlayers: ['e2'] })]],
    ['active, I reported the time', 'u2', T(), [P({ state: 'Reported', proposedTime: '2030-01-01T10:00:00Z', reportedBy: 'e2' })]],
    ['active, time disputed', 'u2', T(), [P({ state: 'Reported', proposedTime: '2030-01-01T10:00:00Z', reportedBy: 'e1', disputed: true })]],
    ['cancelled', 'u2', T({ status: 'cancelled', cancelReason: 'x' }), []],
  ])('%s: no filled button', (_, user, tour, pairings) => {
    setup(user);
    detail(tour, pairings);
    expect(filled()).toHaveLength(0);
  });

  test('the organizer\'s open dispute is a quiet row; organizer tools in the list are never filled', () => {
    setup('u9');
    detail(T(), [P({ state: 'Reported', proposedTime: '2030-01-01T10:00:00Z', reportedBy: 'e1', disputed: true })]);
    expect($('#action-banner-btn').className).toMatch(/tm4-btn--quiet/);
    const tools = [...document.querySelectorAll('#pairings-container .organizer-tools .tm4-btn')];
    expect(tools.map((b) => b.dataset.action)).toEqual(['resolve', 'adjust']);
    tools.forEach((b) => expect(b.className).not.toMatch(/primary|btn-confirm/));
    expect($('#btn-manage').className).toMatch(/tm4-btn--quiet/);
    $('#action-banner-btn').click();
    expect($('#pairings-more').open).toBe(true);   // reveals the card inside its section
  });

  test('the pairing list joins no facts with a middle dot', () => {
    setup('u2');
    detail(T(), [P({ readyPlayers: ['e2'], rescheduleRequest: { requestedBy: 'e1', newTime: '2030-01-03T00:00:00Z' } })]);
    expect($('#pairings-container').textContent).not.toMatch(/·/);
    expect($('#pairings-container').querySelectorAll('.pairing-card__fact').length).toBeGreaterThan(1);
  });
});

describe('player actions in my path', () => {
  test('Sẵn sàng emits tournament:ready; Xin đổi lịch opens its dialog', () => {
    setup('u2');
    detail(T(), [P()]);
    $('#path [data-action="ready"]').click();
    expect(emits('tournament:ready')).toEqual([['tournament:ready', { tournamentId: 't1', pairingId: 'p1' }]]);
    $('#path [data-action="reschedule"]').click();
    expect($('#modal-reschedule').classList.contains('visible')).toBe(true);
  });

  test('my own pairing keeps no player buttons in the full list (they live in the path)', () => {
    setup('u2');
    detail(T(), [P()]);
    expect($('#pairings-container [data-action="ready"]')).toBeNull();
    expect($('#path li.is-now[data-pairing-id="p1"]')).not.toBeNull();
  });

  test('done steps show my result; the summary counts it; the next round waits', () => {
    setup('u2');
    detail(T({ currentRoundIndex: 1 }), [P({ state: 'Completed', result: { winnerEntryId: 'e2', reason: 'win' } })]);
    const steps = [...document.querySelectorAll('#path-list > li')];
    expect(steps[0].className).toBe('is-done');
    expect(steps[0].textContent).toMatch('tdetail.res_win');
    expect(steps[1].textContent).toMatch('tdetail.next_round_wait:1');
    expect(steps[2].textContent).toMatch('tdetail.step_last_round:3');
    expect($('#path-sum').textContent).toMatch(/1\s*tdetail\.n_wins/);
  });

  test('past rounds stay collapsed behind one toggle; the open match shows first (audit U7)', () => {
    setup('u2');
    const done = (r, o) => P({ pairingId: 'd' + r, roundIndex: r, player1EntryId: o, state: 'Completed', result: { winnerEntryId: 'e2', reason: 'win' } });
    detail(T({ totalRounds: 5, currentRoundIndex: 4, entries: [E(1), E(2), E(3), E(4), E(5)] }),
      [done(1, 'e3'), done(2, 'e4'), done(3, 'e5'), P({ pairingId: 'p4', roundIndex: 4 })]);
    const visible = () => [...document.querySelectorAll('#path-list > li')].filter((li) => !li.classList.contains('is-older') || $('#path-list').classList.contains('is-expanded'));
    expect([...document.querySelectorAll('#path-list > li.is-older')].map((li) => li.dataset.pairingId)).toEqual(['d1', 'd2', 'd3']);
    expect($('[data-path-more]').textContent).toBe('tdetail.path_more:3');
    expect(visible().map((li) => li.dataset.pairingId || li.className)).toEqual(['is-more', 'p4', 'is-end']);
    $('[data-path-more]').click();
    sock.trigger('tournament:pairings_patch', { tournamentId: 't1', pairings: [] });   // a live re-render keeps it open
    expect($('#path-list').classList.contains('is-expanded')).toBe(true);
  });

  test('double elimination: round names come from the bracket and the next match is announced', () => {
    setup('u1');
    const bracket = {
      playersBySeed: ['e1', 'e2', 'e3', 'e4'],
      winners: [[{ id: 'W1', slotA: { type: 'seed', seed: 1 }, slotB: { type: 'seed', seed: 4 } }, { id: 'W2', slotA: { type: 'seed', seed: 2 }, slotB: { type: 'seed', seed: 3 } }],
        [{ id: 'W3', slotA: { type: 'winner', matchId: 'W1' }, slotB: { type: 'winner', matchId: 'W2' } }]],
      losers: [[{ id: 'L1', slotA: { type: 'loser', matchId: 'W1' }, slotB: { type: 'loser', matchId: 'W2' } }]],
      grandFinal: { id: 'GF', slotA: { type: 'winner', matchId: 'W3' }, slotB: { type: 'winner', matchId: 'L1' } },
    };
    detail(T({ format: 'double_elim', totalRounds: null, currentRoundIndex: null, entries: [E(1), E(2), E(3), E(4)], bracket }),
      [P({ bracketMatchId: 'W1', player1EntryId: 'e1', player2EntryId: 'e4', state: 'Completed', result: { winnerEntryId: 'e1', reason: 'win' } }),
        P({ pairingId: 'p2', bracketMatchId: 'W2', player1EntryId: 'e2', player2EntryId: 'e3', state: 'InProgress' })]);
    const steps = [...document.querySelectorAll('#path-list > li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim());
    expect(steps[0]).toMatch('tdetail.de_winners_round:1');
    expect(steps[1]).toMatch('tdetail.de_winners_round:2');
    expect(steps[1]).toMatch('tdetail.bracket_winner_of');
    expect(steps[2]).toMatch('tdetail.bracket_grand_final');
  });
});

describe('register from the detail page', () => {
  test('Đăng ký emits once, waits for the server\'s entry list, then pops "Đã đăng ký"', () => {
    setup('u3');
    detail(T({ status: 'draft', entries: [E(1), E(2)], ruleSet: { maxPlayers: 8 } }));
    expect($('#detail-primary').textContent).toMatch('tdetail.seats_left:6');
    $('#btn-register').click();
    $('#btn-register').click();
    expect(emits('tournament:register')).toEqual([['tournament:register', { tournamentId: 't1' }]]);
    expect($('#btn-register').getAttribute('aria-busy')).toBe('true');
    sock.trigger('tournament:updated', { tournamentId: 't1', status: 'draft', entries: { upserts: [E(3)], removed: [] } });
    expect($('#btn-register')).toBeNull();
    expect($('#detail-primary [role="status"]').className).toMatch(/is-pop/);
    expect($('#path-title').textContent).toBe('tdetail.sec_path');
    expect($('#entrants-list').textContent).toMatch('tdetail.you');
  });

  test('Huỷ đăng ký emits unregister, then asks for the tournament again (the server dropped this page from the room)', () => {
    setup('u2');
    detail(T({ status: 'draft', entries: [E(1), E(2)] }));
    const before = emits('tournament:get').length;
    $('#btn-unregister').click();
    expect(emits('tournament:unregister')).toEqual([['tournament:unregister', { tournamentId: 't1' }]]);
    sock.trigger('tournament:unregistered', { tournamentId: 't1' });
    expect(emits('tournament:get')).toHaveLength(before + 1);
    detail(T({ status: 'draft', entries: [E(1)] }));
    expect($('#btn-register')).not.toBeNull();
    expect($('#btn-register').getAttribute('aria-busy')).toBeNull();
  });

  test('a refused registration gives the button back', () => {
    setup('u3');
    window.alert = jest.fn();
    detail(T({ status: 'draft', entries: [E(1)] }));
    $('#btn-register').click();
    sock.trigger('tournament:error', { code: 'TOURNAMENT_FULL', message: 'full' });
    expect($('#btn-register').getAttribute('aria-busy')).toBeNull();
  });

  test('draft path explains the run with real fields; rules list them', () => {
    setup('u3');
    detail(T({ status: 'draft', entries: [E(1)], ruleSet: { ...T().ruleSet, registrationClosesAt: '2030-02-01', startsAt: '2030-02-03' } }));
    const text = $('#path-list').textContent;
    expect(text).toMatch('tdetail.step_register_until:01/02');
    expect(text).toMatch('tdetail.step_window:48');
    expect(text).toMatch('tdetail.step_rounds_range:3');
    const dl = $('#rules-list').textContent;
    expect(dl).toMatch('15 × 15');
    expect(dl).toMatch('tournaments.tc_blitz:10,5');
    expect($('#bracket').hidden).toBe(true);
    expect($('#games-more').hidden).toBe(true);
  });

  test('draft path and rules show auto-start time when startsAt is an ISO timestamp', () => {
    setup('u3');
    const iso = new Date(2030, 1, 3, 19, 30).toISOString();
    detail(T({ status: 'draft', entries: [E(1)], ruleSet: { ...T().ruleSet, startsAt: iso, endsAt: '2030-02-05' } }));
    expect($('#path-list').textContent).toContain('tdetail.step_start_auto:');
    expect($('#rules-list').textContent).toContain('03/02 19:30');
  });
});

describe('sections', () => {
  test('spectators get the standings open; a playing participant gets them closed', () => {
    setup('u5');
    detail(T(), [P()]);
    expect($('#bracket-more').open).toBe(true);
    expect($('#path').hidden).toBe(true);
    setup('u2');
    detail(T(), [P()]);
    expect($('#bracket-more').open).toBe(false);
    expect([...document.querySelectorAll('#detail-anchors a')].map((a) => a.getAttribute('href'))).toEqual(['#path', '#around', '#bracket-more', '#pairings-more', '#rules-more']);
  });

  test('games history loads on the first open only', async () => {
    setup('u2');
    detail(T(), [P()]);
    const g = $('#games-more');
    g.open = true; g.dispatchEvent(new window.Event('toggle'));
    g.open = false; g.dispatchEvent(new window.Event('toggle'));
    g.open = true; g.dispatchEvent(new window.Event('toggle'));
    expect(window.fetch.mock.calls.filter(([u]) => /\/games\?/.test(u))).toHaveLength(1);
  });
});
