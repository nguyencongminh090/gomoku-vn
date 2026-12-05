/**
 * #547 — tournament.html for a logged-out visitor: no login redirect, no socket; the page renders
 * read-only from GET /api/tournaments/:id/public (entries carry userId null there).
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament.html?id=t1"}
 */

'use strict';

const fs = require('fs');
const path = require('path');

const BODY_HTML = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8').match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
const flush = () => new Promise((r) => setTimeout(r, 0));

let socketsMade;
let emitted;
function setup({ believed, user = null, publicRes }) {
  history.replaceState(null, '', '/tournament.html?id=t1');
  document.body.innerHTML = BODY_HTML;
  window.GvnSession = { requireAuth: jest.fn(), hasBelievedSession: () => believed, getUser: () => user };
  window.t = jest.fn((key, p) => (p ? `${key}:${Object.values(p).join(',')}` : key));
  window.TournamentLabels = require('../js/tournament-labels.js');
  window.SchedulePicker = require('../js/schedule-picker.js');
  window.EscapeUtils = { escapeAttr: (s) => String(s).replace(/"/g, '&quot;') };
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  window.fetch = jest.fn((url) => {
    if (/\/public$/.test(url)) return Promise.resolve(publicRes);
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ games: [], pagination: {} }) });
  });
  socketsMade = 0;
  emitted = [];
  window.SocketClient = class {
    constructor() { socketsMade += 1; }
    emit(ev, p) { emitted.push([ev, p]); }
    on() {}
    bindStatusBanner() {}
  };
  jest.resetModules();
  require('../js/tournament-detail.js');
}

// Public payload: no ids. A pairing InProgress between e1/e2 would auto-enter the match for its player.
const entries = [1, 2].map((n) => ({ entryId: `e${n}`, userId: null, displayName: `P${n}`, isGuest: false, seed: n, finalRank: null, withdrawn: false }));
const payload = {
  tournament: { tournamentId: 't1', name: 'Cúp Công Khai', format: 'swiss', organizerId: null, organizerName: 'P1', ruleSet: {}, status: 'active', totalRounds: 3, currentRoundIndex: 1, entries },
  pairings: [{ pairingId: 'p1', roundIndex: 1, player1EntryId: 'e1', player2EntryId: 'e2', state: 'InProgress', readyPlayers: ['e1', 'e2'], result: null, pairedAt: '2026-12-01T00:00:00Z' }],
};
const ok = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

describe('#547 logged-out tournament detail', () => {
  test('renders from the public API: no redirect, no socket, no viewer-specific state', async () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    setup({ believed: false, publicRes: ok(payload) });
    await flush(); await flush();
    const navigated = err.mock.calls.some((c) => /navigation/i.test(String(c[0] && (c[0].message || c[0]))));
    err.mockRestore();
    expect(navigated).toBe(false); // neither login.html nor an auto-enter into tournament-match.html
    expect(window.GvnSession.requireAuth).not.toHaveBeenCalled();
    expect(socketsMade).toBe(0);
    expect(window.fetch).toHaveBeenCalledWith('/api/tournaments/t1/public', expect.anything());
    expect(document.getElementById('detail-name').textContent).toContain('Cúp Công Khai');
    expect(document.body.textContent).toContain('P2');
    // userId null on every entry must not make the visitor "player e1" (null === null).
    expect(document.querySelector('[data-action="ready"], [data-action="report"], #btn-register, #btn-unregister')).toBeNull();
  });

  test('404 (club-hosted / draft) still goes to login, nothing rendered', async () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    setup({ believed: false, publicRes: { ok: false, status: 404, json: () => Promise.resolve({}) } });
    await flush(); await flush();
    expect(document.getElementById('detail-name').textContent).not.toContain('Cúp');
    // jsdom can't navigate; it reports the attempted location.replace('login.html').
    expect(err.mock.calls.some((c) => /navigation/i.test(String(c[0] && (c[0].message || c[0]))))).toBe(true);
    err.mockRestore();
  });

  test('believed session keeps the live socket path', () => {
    setup({ believed: true, user: { userId: 'u9', displayName: 'Z', isGuest: false }, publicRes: ok(payload) });
    expect(socketsMade).toBe(1);
    expect(emitted).toContainEqual(['tournament:get', { tournamentId: 't1' }]);
    expect(window.fetch).not.toHaveBeenCalledWith('/api/tournaments/t1/public', expect.anything());
  });
});
