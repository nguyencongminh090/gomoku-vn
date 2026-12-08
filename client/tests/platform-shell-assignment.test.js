/**
 * #562 — a socket-less platform page learns about an auto-queue assignment from the presence beat's
 * 200 {assignments} reply and redirects with the shared rule (GvnSession.assignedMatchUrl), once per pairing.
 *
 * @jest-environment jsdom
 */

'use strict';

const fs = require('fs');
const path = require('path');

const SESSION_SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'session.js'), 'utf8');
const A = { tournamentId: 't1', pairingId: 'p1', opponentName: 'Lan' };

let assign;
function boot(reply) {
  jest.resetModules();
  jest.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  document.body.innerHTML = '<div id="pl-shell"></div>';
  window.t = (k) => k;
  window.eval(SESSION_SRC);
  window.GvnSession.getUser = () => ({ userId: 'u', isGuest: false, displayName: 'Zed' });
  assign = jest.fn();
  global.fetch = jest.fn(() => Promise.resolve(reply()));
  jest.spyOn(document, 'hasFocus').mockImplementation(() => true);
  require('../js/platform-shell.js');
  window.PlatformShell.build('clubs');
  window.PlatformShell.notifications.go = assign;
}
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

describe('shell assignment redirect (#562)', () => {
  it('204 beat → no redirect', async () => {
    boot(() => ({ ok: true, status: 204, json: () => Promise.reject(new Error('no body')) }));
    jest.advanceTimersByTime(3000);
    await flush();
    expect(assign).not.toHaveBeenCalled();
  });

  it('200 {assignments} → check-in URL once per pairing (dedupe across beats)', async () => {
    boot(() => ({ ok: true, status: 200, json: () => Promise.resolve({ assignments: [A] }) }));
    jest.advanceTimersByTime(3000);
    await flush();
    expect(assign).toHaveBeenCalledWith('tournament.html?id=t1&ready=p1');
    jest.advanceTimersByTime(20000);
    await flush();
    expect(assign).toHaveBeenCalledTimes(1);
  });
});
