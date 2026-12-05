/**
 * #539 — the lobby's next-match hero hands its action to tournament.html (?ready= / ?report= / ?pairing=),
 * which owns check-in + auto-enter; and the organizer's Start moved from the list card into Quản lý.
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

function setup(search, userId = 'u2') {
  history.replaceState(null, '', '/tournament.html' + search);
  document.body.innerHTML = BODY_HTML;
  window.GvnSession = { requireAuth: jest.fn(), getUser: jest.fn(() => ({ userId, displayName: 'X', isGuest: false })) };
  window.t = jest.fn((key, p) => (p ? `${key}:${Object.values(p).join(',')}` : key));
  window.TournamentLabels = require('../js/tournament-labels.js');
  window.SchedulePicker = require('../js/schedule-picker.js');
  window.EscapeUtils = { escapeAttr: (s) => String(s).replace(/"/g, '&quot;') };
  window.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ games: [], pagination: {} }) }));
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

const entries = [1, 2, 3].map((n) => ({ entryId: `e${n}`, userId: `u${n}`, displayName: `P${n}`, isGuest: false, seed: n, finalRank: null, withdrawn: false }));
const P = (o) => ({ pairingId: 'p1', roundIndex: 1, player1EntryId: 'e1', player2EntryId: 'e2', state: 'Ready', readyPlayers: [], agreedTime: '2026-12-03T12:00:00Z', deadline: null, result: null, pairedAt: '2026-12-01T00:00:00Z', ...o });
const detail = (pairings, extra = {}) => sock.trigger('tournament:detail', {
  tournament: { tournamentId: 't1', name: 'T', format: 'swiss', organizerId: 'u1', organizerName: 'P1', ruleSet: {}, status: 'active', totalRounds: 3, currentRoundIndex: 1, entries, ...extra },
  pairings,
});
const readyEmits = () => emitted.filter(([ev]) => ev === 'tournament:ready');

const INTENT = 'gvn_tournament_ready_intent';
const intent = (o = {}) => sessionStorage.setItem(INTENT, JSON.stringify({ tournamentId: 't1', pairingId: 'p1', ts: Date.now(), ...o }));
beforeEach(() => sessionStorage.clear());

describe('?ready= from the lobby hero', () => {
  test('with the hero-click intent: checks in once for my Ready pairing, then drops the param + intent', () => {
    intent();
    setup('?id=t1&ready=p1');
    detail([P()]);
    expect(sessionStorage.getItem(INTENT)).toBeNull();
    expect(readyEmits()).toEqual([['tournament:ready', { tournamentId: 't1', pairingId: 'p1' }]]);
    expect(location.search).toBe('?id=t1');
    detail([P({ readyPlayers: ['e2'] })]); // the next snapshot never re-sends it
    expect(readyEmits()).toHaveLength(1);
  });

  test.each([
    ['already checked in', P({ readyPlayers: ['e2'] }), 'u2'],
    ['not Ready any more', P({ state: 'Completed' }), 'u2'],
    ['not my pairing', P(), 'u3'],
  ])('no check-in when %s', (_, pairing, user) => {
    intent();
    setup('?id=t1&ready=p1', user);
    detail([pairing]);
    expect(readyEmits()).toHaveLength(0);
  });
});

// #542: anyone can post a ?ready= link; without a user gesture it must not check the viewer in.
describe('#542 bare ?ready= link (no hero click)', () => {
  test('emits nothing, focuses my Sẵn sàng button instead', () => {
    setup('?id=t1&ready=p1');
    detail([P()]);
    expect(readyEmits()).toHaveLength(0);
    expect(location.search).toBe('?id=t1');
    expect(document.activeElement.matches('[data-action="ready"][data-pairing-id="p1"]')).toBe(true);
  });

  test.each([
    ['stale (> 30 s)', { ts: Date.now() - 31_000 }],
    ['for another pairing', { pairingId: 'p2' }],
    ['for another tournament', { tournamentId: 't2' }],
    ['malformed', null],
  ])('intent %s: emits nothing and is cleared', (_, o) => {
    if (o) intent(o); else sessionStorage.setItem(INTENT, '{bad');
    setup('?id=t1&ready=p1');
    detail([P()]);
    expect(readyEmits()).toHaveLength(0);
    expect(sessionStorage.getItem(INTENT)).toBeNull();
  });
});

test('?report= opens Báo giờ for my negotiating pairing', () => {
  setup('?id=t1&report=p1');
  detail([P({ state: 'Negotiating', deadline: '2026-12-05T00:00:00Z' })]);
  expect(document.getElementById('modal-report-time').classList.contains('visible')).toBe(true);
  expect(readyEmits()).toHaveLength(0);
});

describe('organizer Start in Quản lý (moved from the list card)', () => {
  test('draft with 2+ entries: Start item emits tournament:start', () => {
    setup('?id=t1', 'u1');
    detail([], { status: 'draft' });
    document.getElementById('btn-manage').click();
    document.getElementById('btn-start-tournament').click();
    expect(emitted).toContainEqual(['tournament:start', { tournamentId: 't1' }]);
  });

  test('not for a non-organizer, an active tournament, or fewer than 2 entries', () => {
    setup('?id=t1', 'u2');
    detail([], { status: 'draft' });
    expect(document.getElementById('btn-start-tournament')).toBeNull();
    setup('?id=t1', 'u1');
    detail([], { status: 'active' });
    expect(document.getElementById('btn-start-tournament')).toBeNull();
    setup('?id=t1', 'u1');
    detail([], { status: 'draft', entries: entries.slice(0, 1) });
    expect(document.getElementById('btn-start-tournament')).toBeNull();
  });
});
