/**
 * #632 — a guest sees "log in to register" instead of the Register button on tournament.html.
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament.html?id=t1"}
 */

'use strict';

const fs = require('fs');
const path = require('path');

const BODY_HTML = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8').match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
let sock;

function setup(user) {
  document.body.innerHTML = BODY_HTML;
  window.GvnSession = { requireAuth: jest.fn(), getUser: jest.fn(() => user) };
  window.t = jest.fn((key) => key);
  window.TournamentLabels = require('../js/tournament-labels.js');
  window.SchedulePicker = require('../js/schedule-picker.js');
  window.EscapeUtils = { escapeAttr: (s) => String(s).replace(/"/g, '&quot;') };
  window.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ games: [], pagination: {} }) }));
  window.SocketClient = class {
    constructor() { this._h = {}; sock = this; }
    emit() {}
    on(ev, cb) { (this._h[ev] = this._h[ev] || []).push(cb); }
    bindStatusBanner() {}
    trigger(ev, p) { (this._h[ev] || []).forEach((cb) => cb(p)); }
  };
  jest.resetModules();
  require('../js/tournament-detail.js');
  sock.trigger('tournament:detail', {
    tournament: { tournamentId: 't1', name: 'T', format: 'swiss', organizerId: 'u1', organizerName: 'P1', ruleSet: {}, status: 'draft', entries: [], currentRoundIndex: 0, totalRounds: 0 },
    pairings: [],
  });
}

describe('tournament-detail register button (#632)', () => {
  test('guest: no Register button, a log-in hint instead', () => {
    setup({ userId: 'guest_1', displayName: 'K', isGuest: true });
    expect(document.getElementById('btn-register')).toBeNull();
    expect(document.body.textContent).toContain('tournaments.guest_login_to_register');
  });

  test('member: Register button is there', () => {
    setup({ userId: 'u2', displayName: 'M', isGuest: false });
    expect(document.getElementById('btn-register')).not.toBeNull();
  });
});
