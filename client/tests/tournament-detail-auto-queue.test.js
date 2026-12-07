/**
 * #561 — auto-queue tournament page: tradeoff banner, register confirm, no appointment controls,
 * "waiting for pairing" / "assigned" wording, play mode in the rules.
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament.html?id=t1"}
 */

'use strict';

const fs = require('fs');
const path = require('path');

const BODY_HTML = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8').match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
let sock;

function setup(userId = 'u1') {
  history.replaceState(null, '', '/tournament.html?id=t1');
  document.body.innerHTML = BODY_HTML;
  window.GvnSession = { requireAuth: jest.fn(), getUser: jest.fn(() => (userId ? { userId, displayName: 'X', isGuest: false } : null)) };
  window.t = jest.fn((key, p) => (p ? `${key}:${Object.values(p).join(',')}` : key));
  window.TournamentLabels = require('../js/tournament-labels.js');
  window.SchedulePicker = require('../js/schedule-picker.js');
  window.EscapeUtils = { escapeAttr: (s) => String(s).replace(/"/g, '&quot;') };
  window.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ games: [], pagination: {} }) }));
  window.confirm = jest.fn(() => true);
  window.alert = jest.fn();
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  window.SocketClient = class {
    constructor() { this._h = {}; this.sent = []; sock = this; }
    emit(ev, p) { this.sent.push([ev, p]); }
    on(ev, cb) { (this._h[ev] = this._h[ev] || []).push(cb); }
    bindStatusBanner() {}
    trigger(ev, p) { (this._h[ev] || []).forEach((cb) => cb(p)); }
  };
  jest.resetModules();
  require('../js/tournament-detail.js');
}

const E = (n, o = {}) => ({ entryId: `e${n}`, userId: `u${n}`, displayName: `P${n}`, isGuest: false, seed: n, finalRank: null, withdrawn: false, ...o });
const P = (id, p2, o = {}) => ({ pairingId: id, roundIndex: null, bracketMatchId: null, player1EntryId: 'e1', player2EntryId: p2, state: 'Negotiating', readyPlayers: [],
  agreedTime: null, proposedTime: null, reportedBy: null, disputed: false, rescheduleRequest: null, deadline: '2030-01-20T23:59:59.999Z',
  result: null, seriesScore: null, games: [], pairedAt: '2026-12-01T00:00:00Z', endedAt: null, ...o });
const RS = { timerMode: 'per_move', timerSeconds: 60, timerIncrementSeconds: 0, boardSize: 15, winningRule: 'caro', schedulingWindowMs: 48 * 3600e3, endsAt: null };
const T = (o = {}, rs = {}) => ({ tournamentId: 't1', name: 'Auto', format: 'round_robin', scheduleMode: 'open', organizerId: 'u9', organizerName: 'Org', status: 'active',
  totalRounds: null, currentRoundIndex: null, entries: [E(1), E(2), E(3)], ruleSet: { ...RS, playMode: 'autoQueue', ...rs }, ...o });
const detail = (tournament, pairings = []) => sock.trigger('tournament:detail', { tournament, pairings });
const $ = (s) => document.querySelector(s);

describe('#561 auto-queue tournament page', () => {
  test('banner explains the tradeoff while the event runs', () => {
    setup('u1');
    detail(T());
    expect($('#auto-queue-banner')).not.toBeNull();
    expect($('#auto-queue-banner').textContent).toMatch(/tdetail\.auto_banner_title/);
    expect($('#auto-queue-banner').textContent).toMatch(/tdetail\.auto_banner_sub/);
  });

  test.each([['draft'], ['active']])('banner also on %s', (status) => {
    setup('u5');
    detail(T({ status, entries: status === 'draft' ? [] : [E(1), E(2)] }));
    expect($('#auto-queue-banner')).not.toBeNull();
  });

  test('no banner once completed, nor in a scheduled tournament', () => {
    setup('u1');
    detail(T({ status: 'completed' }));
    expect($('#auto-queue-banner')).toBeNull();
    detail(T({}, { playMode: 'scheduled' }));
    expect($('#auto-queue-banner')).toBeNull();
  });

  test('register asks to accept the tradeoff first; cancel sends nothing', () => {
    setup('u5');
    detail(T({ status: 'draft', entries: [] }));
    window.confirm.mockReturnValueOnce(false);
    $('#btn-register').click();
    expect(window.confirm).toHaveBeenCalledWith('tdetail.auto_register_confirm');
    expect(sock.sent.find(([ev]) => ev === 'tournament:register')).toBeUndefined();
    $('#btn-register').click();
    expect(sock.sent.find(([ev]) => ev === 'tournament:register')).toEqual(['tournament:register', { tournamentId: 't1' }]);
  });

  test('scheduled tournaments register without the confirm', () => {
    setup('u5');
    detail(T({ status: 'draft', entries: [] }, { playMode: 'scheduled' }));
    $('#btn-register').click();
    expect(window.confirm).not.toHaveBeenCalled();
  });

  test('a waiting match has no "report time" and says it waits for the server', () => {
    setup('u1');
    detail(T(), [P('neg', 'e2')]);
    expect(document.querySelector('[data-action="report"]')).toBeNull();
    expect($('#path-list').textContent).toMatch(/tdetail\.auto_waiting/);
    expect($('#pairings-container').textContent).toMatch(/tdetail\.state_auto_waiting/);
  });

  test('an assigned match offers check-in, never a reschedule', () => {
    setup('u1');
    detail(T(), [P('rd', 'e2', { state: 'Ready', agreedTime: '2030-01-01T00:00:00Z' })]);
    expect(document.querySelector('#path-list [data-action="ready"]')).not.toBeNull();
    expect(document.querySelector('[data-action="reschedule"]')).toBeNull();
    expect($('#path-list').textContent).toMatch(/tdetail\.auto_assigned/);
  });

  test('a scheduled tournament keeps report and reschedule', () => {
    setup('u1');
    detail(T({}, { playMode: 'scheduled', endsAt: '2030-01-20' }), [P('neg', 'e2'), P('rd', 'e3', { state: 'Ready', agreedTime: '2030-01-01T00:00:00Z' })]);
    expect(document.querySelector('[data-action="report"]')).not.toBeNull();
    expect(document.querySelector('[data-action="reschedule"]')).not.toBeNull();
  });

  test('rules list the play mode and omit scheduling window for autoQueue', () => {
    setup('u1');
    detail(T());
    expect(document.body.textContent).toMatch(/tournaments\.play_mode_label/);
    expect(document.body.textContent).toMatch(/tournaments\.play_mode_auto/);
    expect($('#rules-list').textContent).not.toMatch(/tdetail\.rule_window/);
    detail(T({}, { playMode: 'scheduled' }));
    expect($('#rules-list').textContent).toMatch(/tdetail\.rule_window/);
  });

  test('draft steps omit scheduling window and self-schedule copy for autoQueue', () => {
    setup('u1');
    detail(T({ status: 'draft', format: 'swiss', scheduleMode: 'rounds', entries: [E(1)] }));
    expect($('#path-list').textContent).not.toMatch(/tdetail\.step_window/);
    detail(T({ status: 'draft', format: 'round_robin', scheduleMode: 'open', entries: [E(1)] }));
    expect($('#path-list').textContent).not.toMatch(/tdetail\.step_rr_open_t/);
  });
});
