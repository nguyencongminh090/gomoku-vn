/**
 * #550 — open round robin on the tournament page: no round labels, one flat pairing list,
 * my matches ordered by state then time, draft path without "Vòng 1", SCHEDULE_CONFLICT message.
 * Legacy round-mode round robin (scheduleMode 'rounds') keeps its round groups.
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
    constructor() { this._h = {}; sock = this; }
    emit() {}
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
const T = (o = {}) => ({ tournamentId: 't1', name: 'RR', format: 'round_robin', scheduleMode: 'open', organizerId: 'u9', organizerName: 'Org', status: 'active',
  totalRounds: null, currentRoundIndex: null, entries: [E(1), E(2), E(3), E(4), E(5)],
  ruleSet: { timerMode: 'per_move', timerSeconds: 60, timerIncrementSeconds: 0, boardSize: 15, winningRule: 'caro', schedulingWindowMs: 48 * 3600e3, endsAt: '2030-01-20' }, ...o });
const detail = (tournament, pairings = []) => sock.trigger('tournament:detail', { tournament, pairings });
const $ = (s) => document.querySelector(s);

const OPEN = [
  P('neg', 'e5'),
  P('late', 'e3', { state: 'Ready', agreedTime: '2030-01-05T10:00:00Z' }),
  P('done', 'e2', { state: 'Completed', result: { winnerEntryId: 'e1', reason: 'normal' }, endedAt: '2026-12-02T00:00:00Z' }),
  P('soon', 'e4', { state: 'Ready', agreedTime: '2030-01-03T10:00:00Z' }),
];

describe('#550 open round robin', () => {
  test('pairing list is one flat group with no round label or title', () => {
    setup('u9');
    detail(T(), OPEN);
    const titles = [...document.querySelectorAll('#pairings-container .round-group__title')].map((e) => e.textContent);
    expect(titles).toEqual([]);
    expect(document.querySelectorAll('#pairings-container .round-group')).toHaveLength(1);
    expect($('#pairings-container').textContent).not.toMatch(/tdetail\.round_word/);
    // live/agreed first by time, unscheduled after, finished last
    expect([...document.querySelectorAll('#pairings-container [data-pairing-id]')].map((e) => e.dataset.pairingId)
      .filter((v, i, a) => a.indexOf(v) === i)).toEqual(['soon', 'late', 'neg', 'done']);
  });

  test('my path: finished first, then agreed matches by time, then unscheduled; no round labels; ends on "every match done"', () => {
    setup('u1');
    detail(T(), OPEN);
    const ids = [...document.querySelectorAll('#path-list > li[data-pairing-id]')].map((li) => li.dataset.pairingId);
    expect(ids).toEqual(['done', 'soon', 'late', 'neg']);
    expect($('#path-list').textContent).not.toMatch(/tdetail\.round_word/);
    expect($('#path-list').textContent).toMatch(/tdetail\.step_rr_open_end/);
    expect($('#path-list').textContent).not.toMatch(/next_round_wait/);
  });

  test('the one filled button is the check-in of the earliest agreed match', () => {
    setup('u1');
    detail(T(), [OPEN[0], OPEN[1], OPEN[3]]); // 'late' arrives before 'soon'
    const f = [...document.querySelectorAll('.tm4-btn--primary')];
    expect(f).toHaveLength(1);
    expect(f[0].closest('[data-pairing-id]').dataset.pairingId).toBe('soon');
  });

  test('no "Vòng X / Y" fact anywhere on the page', () => {
    setup('u1');
    detail(T(), OPEN);
    expect(document.body.textContent).not.toMatch(/tdetail\.round_label/);
  });

  test('draft path: all matches open at once, no "Vòng 1", no per-match window', () => {
    setup('u7');
    detail(T({ status: 'draft', entries: [E(1), E(2)] }), []);
    const text = $('#path-list').textContent;
    expect(text).toMatch(/tdetail\.step_rr_open_start/);
    expect(text).toMatch(/tdetail\.step_rr_open_t/);
    expect(text).not.toMatch(/tdetail\.round_word/);
    expect(text).not.toMatch(/tdetail\.step_window/);
  });

  test('SCHEDULE_CONFLICT shows the translated message with the window', () => {
    setup('u1');
    detail(T(), OPEN);
    window.t = jest.fn((key, p) => (key === 'err.schedule_conflict' ? `${key}:${p ? p.windowMinutes : ''}` : key));
    sock.trigger('tournament:error', { code: 'SCHEDULE_CONFLICT', message: 'x', windowMinutes: 60 });
    expect(window.alert).toHaveBeenCalledWith(expect.stringMatching(/^err\.schedule_conflict:.*60/));
  });

  test('legacy round-mode round robin keeps its round groups', () => {
    setup('u9');
    detail(T({ scheduleMode: 'rounds', totalRounds: 3, currentRoundIndex: 0 }), [P('r1', 'e2', { roundIndex: 0 })]);
    const titles = [...document.querySelectorAll('#pairings-container .round-group__title')].map((e) => e.textContent);
    expect(titles[0]).toMatch(/tdetail\.round_word 1/);
  });
});
