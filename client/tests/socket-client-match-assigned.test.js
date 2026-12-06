/**
 * #561 — auto-queue: `tournament:match_assigned` opens the tournament page's check-in (?ready=) from any page (the listener
 * lives in the shared SocketClient), once per pairing per tab.
 *
 * @jest-environment jsdom
 */

'use strict';

const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'socket-client.js'), 'utf8');
const SESSION_SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'session.js'), 'utf8');

function setup() {
  const handlers = {};
  const sock = {
    connected: false,
    auth: {},
    on: jest.fn((e, cb) => { handlers[e] = cb; }),
    off: jest.fn(),
    emit: jest.fn(),
    connect: jest.fn(),
    disconnect: jest.fn(),
    io: { on: jest.fn() },
  };
  delete window.SocketClient;
  window.__gvnSharedClient = null;
  window.io = () => sock;
  window.eval(SESSION_SRC); // #562: the redirect rule lives in GvnSession (shared with platform-shell)
  Object.assign(window.GvnSession, { hasBelievedSession: () => true, legacyToken: () => null });
  window.eval(SRC);
  new window.SocketClient(); // eslint-disable-line no-new
  return { handlers };
}

const A = { tournamentId: 't 1', pairingId: 'p1', opponentName: 'Lan', tournamentName: 'Cup', noShowAt: 0 };
const loc = (pathname, search = '') => ({ pathname, search });

describe('#561 assignedMatchUrl', () => {
  beforeEach(() => { sessionStorage.clear(); window.eval(SESSION_SRC); });

  test('builds the match-room URL (ids encoded)', () => {
    window.eval(SRC);
    expect(window.SocketClient.assignedMatchUrl(A, loc('/index.html'), sessionStorage))
      .toBe('tournament.html?id=t%201&ready=p1');
  });

  test('once per pairing per tab: a re-send on reconnect does not redirect again', () => {
    window.eval(SRC);
    const S = window.SocketClient;
    expect(S.assignedMatchUrl(A, loc('/index.html'), sessionStorage)).not.toBeNull();
    expect(S.assignedMatchUrl(A, loc('/tournament.html'), sessionStorage)).toBeNull();
    expect(S.assignedMatchUrl({ ...A, pairingId: 'p2' }, loc('/tournament.html'), sessionStorage)).not.toBeNull();
  });

  test('already on that match page: no redirect, and leaving later does not bounce back', () => {
    window.eval(SRC);
    const S = window.SocketClient;
    expect(S.assignedMatchUrl(A, loc('/tournament-match.html', '?tournamentId=t1&pairingId=p1'), sessionStorage)).toBeNull();
    expect(S.assignedMatchUrl(A, loc('/index.html'), sessionStorage)).toBeNull();
  });

  test('on another match page: redirect', () => {
    window.eval(SRC);
    expect(window.SocketClient.assignedMatchUrl(A, loc('/tournament-match.html', '?pairingId=other'), sessionStorage)).not.toBeNull();
  });

  test('already on that tournament\'s page (it shows the check-in): no redirect', () => {
    window.eval(SRC);
    expect(window.SocketClient.assignedMatchUrl(A, loc('/tournament.html', '?id=t%201'), sessionStorage)).toBeNull();
    sessionStorage.clear();
    expect(window.SocketClient.assignedMatchUrl(A, loc('/tournament.html', '?id=other'), sessionStorage)).not.toBeNull();
  });

  test.each([null, {}, { tournamentId: 't' }, { tournamentId: 1, pairingId: 'p' }])('malformed payload %p -> null', (bad) => {
    window.eval(SRC);
    expect(window.SocketClient.assignedMatchUrl(bad, loc('/index.html'), sessionStorage)).toBeNull();
  });

  test('blocked/corrupt storage still redirects', () => {
    window.eval(SRC);
    const store = { getItem: () => '{bad', setItem: () => { throw new Error('quota'); } };
    expect(window.SocketClient.assignedMatchUrl(A, loc('/index.html'), store)).not.toBeNull();
  });
});

describe('#561 listener on the shared socket', () => {
  beforeEach(() => { sessionStorage.clear(); window.eval(SESSION_SRC); });

  test('every page with a SocketClient listens; the event navigates with a toast', () => {
    const { handlers } = setup();
    expect(typeof handlers['tournament:match_assigned']).toBe('function');
    const assign = jest.fn();
    const toast = jest.fn();
    window.t = (k, v) => `${k}:${v && v.name}`;
    window.PlatformShell = { toast };
    const orig = window.SocketClient.assignedMatchUrl;
    window.SocketClient.assignedMatchUrl = (a) => orig(a, loc('/index.html'), sessionStorage);
    const spy = jest.spyOn(window.SocketClient, 'goToAssignedMatch');
    // jsdom's location.assign is not configurable: route through a stub.
    const realLocation = window.location;
    delete window.location;
    window.location = { ...realLocation, pathname: '/index.html', search: '', assign };
    try {
      handlers['tournament:match_assigned'](A);
      expect(spy).toHaveBeenCalledWith(A);
      expect(toast).toHaveBeenCalledWith('tournaments.match_assigned_toast:Lan');
      expect(assign).toHaveBeenCalledWith('tournament.html?id=t%201&ready=p1');
      handlers['tournament:match_assigned'](A);
      expect(assign).toHaveBeenCalledTimes(1);
    } finally {
      window.location = realLocation;
      delete window.PlatformShell;
    }
  });
});

describe('#561 page hook', () => {
  test('a page handler that takes over stops the redirect', () => {
    window.eval(SRC);
    const S = window.SocketClient;
    const spy = jest.spyOn(S, 'assignedMatchUrl');
    S.assignmentHandler = () => true;
    S.goToAssignedMatch(A);
    expect(spy).not.toHaveBeenCalled();
    S.assignmentHandler = () => false;
    S.goToAssignedMatch({ ...A, pairingId: null }); // declined -> normal path (malformed: no navigation)
    expect(spy).toHaveBeenCalled();
    delete S.assignmentHandler;
  });
});
