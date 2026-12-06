/**
 * Live games section at the top of tournament.html:
 * surfaces InProgress pairings immediately for viewers without expanding "All pairings",
 * updates live on tournament:pairings_patch, and respects M4 one-filled-button-per-state.
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament.html?id=t1"}
 */

'use strict';

const fs = require('fs');
const path = require('path');

const BODY_HTML = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8').match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
let sock;

function setup(userId = 'u5') {
  history.replaceState(null, '', '/tournament.html?id=t1');
  document.body.innerHTML = BODY_HTML;
  window.GvnSession = {
    requireAuth: jest.fn(),
    hasBelievedSession: () => Boolean(userId),
    getUser: jest.fn(() => (userId ? { userId, displayName: 'Viewer', isGuest: false } : null)),
  };
  window.t = jest.fn((key, p) => (p ? `${key}:${Object.values(p).join(',')}` : key));
  window.TournamentLabels = require('../js/tournament-labels.js');
  window.SchedulePicker = require('../js/schedule-picker.js');
  window.EscapeUtils = { escapeAttr: (s) => String(s).replace(/"/g, '&quot;') };
  window.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ games: [], pagination: {} }) }));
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
const P = (o = {}) => ({
  pairingId: 'p1', roundIndex: 1, bracketMatchId: null, player1EntryId: 'e1', player2EntryId: 'e2',
  state: 'Ready', readyPlayers: [], agreedTime: '2030-01-01T12:00:00Z', proposedTime: null,
  reportedBy: null, disputed: false, rescheduleRequest: null, deadline: '2030-01-02T00:00:00Z',
  result: null, seriesScore: null, games: [], pairedAt: '2026-12-01T00:00:00Z', startedAt: null,
  ...o,
});
const T = (o = {}) => ({
  tournamentId: 't1', name: 'Cup', format: 'swiss', organizerId: 'u9', organizerName: 'Org', status: 'active',
  totalRounds: 3, currentRoundIndex: 1, entries: [E(1), E(2), E(3), E(4)],
  ruleSet: { timerMode: 'blitz', timerSeconds: 600, timerIncrementSeconds: 5, boardSize: 15, winningRule: 'caro', schedulingWindowMs: 48 * 3600e3 },
  ...o,
});
const detail = (tournament, pairings = []) => sock.trigger('tournament:detail', { tournament, pairings });
const $ = (s) => document.querySelector(s);

describe('tournament detail — live games section at top', () => {
  test('stays hidden when no pairings are InProgress or tournament is not active', () => {
    setup('u5');
    detail(T(), [P({ state: 'Ready' }), P({ pairingId: 'p2', player1EntryId: 'e3', player2EntryId: 'e4', state: 'Completed' })]);
    expect($('#live-games').hidden).toBe(true);
    expect($('#live-games-list').children).toHaveLength(0);

    detail(T({ status: 'completed' }), [P({ state: 'InProgress' })]);
    expect($('#live-games').hidden).toBe(true);
  });

  test('renders InProgress pairings at the top for spectators without adding a second filled button', () => {
    setup('u5');
    detail(T(), [
      P({ pairingId: 'p1', roundIndex: 2, player1EntryId: 'e1', player2EntryId: 'e2', state: 'InProgress', startedAt: '2026-12-01T00:05:00Z' }),
      P({ pairingId: 'p2', roundIndex: 2, player1EntryId: 'e3', player2EntryId: 'e4', state: 'InProgress', startedAt: '2026-12-01T00:01:00Z' }),
      P({ pairingId: 'p3', roundIndex: 1, player1EntryId: 'e1', player2EntryId: 'e3', state: 'Completed' }),
    ]);

    expect($('#live-games').hidden).toBe(false);
    expect($('#live-games-count').textContent).toBe('tdetail.live_count:2');

    // Sorted by startedAt ascending (p2 started earlier, then p1)
    const rows = [...document.querySelectorAll('#live-games-list > li')];
    expect(rows.map((r) => r.dataset.pairingId)).toEqual(['p2', 'p1']);
    expect(rows[0].textContent).toContain('P3');
    expect(rows[0].textContent).toContain('P4');
    expect(rows[0].textContent).toContain('tdetail.round_word 2');
    expect(rows[0].querySelector('[data-action="enter"]').textContent).toContain('tdetail.btn_watch_match');

    // #live-games sits before #path and #bracket in DOM order
    expect($('#live-games').compareDocumentPosition($('#path')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect($('#live-games').compareDocumentPosition($('#bracket')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Anchor chip links to #live-games first
    const anchors = [...document.querySelectorAll('#detail-anchors a')].map((a) => a.getAttribute('href'));
    expect(anchors[0]).toBe('#live-games');

    // One filled button per state preserved (only #btn-view-bracket is primary)
    const primaries = [...document.querySelectorAll('.tm4-btn--primary')];
    expect(primaries).toHaveLength(1);
    expect(primaries[0].id).toBe('btn-view-bracket');
  });

  test('shows series score and current game number for multi-game series', () => {
    setup('u5');
    detail(
      T({ ruleSet: { ...T().ruleSet, seriesMode: 'fixedCount', seriesGameCount: 3 } }),
      [P({
        pairingId: 'p1', roundIndex: 1, state: 'InProgress',
        seriesScore: { e1: 1, e2: 0.5 },
        games: [{ gameIndex: 1 }, { gameIndex: 2 }],
      })],
    );
    const row = $('#live-games-list > li');
    expect(row.querySelector('.tm4-live-row__score').textContent).toBe('1 – 0.5');
    expect(row.querySelector('.tm4-live-row__meta').textContent).toContain('tdetail.live_game_num:3');
  });

  test('sorts team live games by boardNumber and shows board label', () => {
    setup('u5');
    const teamTour = T({
      format: 'team',
      teams: [
        { teamId: 'tm1', clubName: 'Alpha', clubTag: 'ALP', entries: ['e1', 'e3'] },
        { teamId: 'tm2', clubName: 'Beta', clubTag: 'BET', entries: ['e2', 'e4'] },
      ],
      entries: [
        E(1, { teamId: 'tm1', boardNumber: 2 }),
        E(2, { teamId: 'tm2', boardNumber: 2 }),
        E(3, { teamId: 'tm1', boardNumber: 1 }),
        E(4, { teamId: 'tm2', boardNumber: 1 }),
      ],
    });
    detail(teamTour, [
      P({ pairingId: 'pB2', boardNumber: 2, player1EntryId: 'e1', player2EntryId: 'e2', state: 'InProgress' }),
      P({ pairingId: 'pB1', boardNumber: 1, player1EntryId: 'e3', player2EntryId: 'e4', state: 'InProgress' }),
    ]);
    const rows = [...document.querySelectorAll('#live-games-list > li')];
    expect(rows.map((r) => r.dataset.pairingId)).toEqual(['pB1', 'pB2']);
    expect(rows[0].textContent).toContain('tdetail.team_board:1');
  });

  test('updates live when pairings start and finish via tournament:pairings_patch', () => {
    setup('u5');
    detail(T(), [P({ pairingId: 'p1', state: 'Ready' })]);
    expect($('#live-games').hidden).toBe(true);

    sock.trigger('tournament:pairings_patch', {
      tournamentId: 't1',
      pairings: [P({ pairingId: 'p1', state: 'InProgress', startedAt: '2026-12-01T00:10:00Z' })],
    });
    expect($('#live-games').hidden).toBe(false);
    expect(document.querySelectorAll('#live-games-list > li')).toHaveLength(1);

    sock.trigger('tournament:pairings_patch', {
      tournamentId: 't1',
      pairings: [P({ pairingId: 'p1', state: 'Completed', result: { winnerEntryId: 'e1', reason: 'win' } })],
    });
    expect($('#live-games').hidden).toBe(true);
    expect(document.querySelectorAll('#live-games-list > li')).toHaveLength(0);
  });

  test('participant whose own match is live sees is-me highlight and enter-match label', () => {
    // Suppress jsdom navigation error from checkAutoEnterMatch
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    setup('u2');
    detail(T(), [
      P({ pairingId: 'p1', player1EntryId: 'e1', player2EntryId: 'e2', state: 'InProgress' }),
      P({ pairingId: 'p2', player1EntryId: 'e3', player2EntryId: 'e4', state: 'InProgress' }),
    ]);
    err.mockRestore();

    const myRow = $('#live-games-list > li[data-pairing-id="p1"]');
    const otherRow = $('#live-games-list > li[data-pairing-id="p2"]');
    expect(myRow.classList.contains('is-me')).toBe(true);
    expect(myRow.querySelector('[data-action="enter"]').textContent).toContain('tdetail.btn_enter_match');
    expect(otherRow.classList.contains('is-me')).toBe(false);
    expect(otherRow.querySelector('[data-action="enter"]').textContent).toContain('tdetail.btn_watch_match');
  });
});
