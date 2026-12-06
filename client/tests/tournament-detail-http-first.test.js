/**
 * #564 — Signed-in tournament detail: first render from HTTP (GvnEarly) in parallel with
 * socket `tournament:get`, plus out-of-order snapshot protection so a delayed HTTP response
 * never overwrites a newer socket `tournament:detail` or live patch.
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament.html?id=t1"}
 */

'use strict';

const fs = require('fs');
const path = require('path');

const BODY_HTML = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8')
  .match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
const flush = () => new Promise((r) => setTimeout(r, 0));

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const okJson = (body) => ({ ok: true, status: 200, json: () => Promise.resolve(body) });

function makeDetail(name, snapshotSeq, pairings = []) {
  return {
    snapshotSeq,
    tournament: {
      tournamentId: 't1',
      name,
      format: 'swiss',
      organizerId: 'u1',
      organizerName: 'Ana',
      ruleSet: { boardSize: 15 },
      status: 'active',
      totalRounds: 3,
      currentRoundIndex: 1,
      entries: [
        { entryId: 'e1', userId: 'u1', displayName: 'Ana', isGuest: false, seed: 1, finalRank: null, withdrawn: false },
        { entryId: 'e2', userId: 'u2', displayName: 'Binh', isGuest: false, seed: 2, finalRank: null, withdrawn: false },
      ],
    },
    pairings,
  };
}

function setup({ httpPromise, useGvnEarly = true } = {}) {
  history.replaceState(null, '', '/tournament.html?id=t1');
  document.body.innerHTML = BODY_HTML;
  window.GvnSession = {
    requireAuth: jest.fn(),
    hasBelievedSession: () => true,
    getUser: () => ({ userId: 'u1', displayName: 'Ana', isGuest: false }),
  };
  window.t = jest.fn((key, p) => (p ? `${key}:${Object.values(p).join(',')}` : key));
  window.TournamentLabels = require('../js/tournament-labels.js');
  window.SchedulePicker = require('../js/schedule-picker.js');
  window.EscapeUtils = { escapeAttr: (s) => String(s).replace(/"/g, '&quot;') };
  window.HTMLElement.prototype.scrollIntoView = jest.fn();

  const fetchMock = jest.fn((url) => {
    if (url === '/api/tournaments/t1') return httpPromise;
    return Promise.resolve(okJson({ games: [], pagination: {} }));
  });
  window.fetch = fetchMock;

  let earlyFetchCalls = [];
  if (useGvnEarly) {
    window.GvnEarly = {
      fetch: jest.fn((url, init) => {
        earlyFetchCalls.push({ url, init });
        return fetchMock(url, init);
      }),
    };
  } else {
    delete window.GvnEarly;
  }

  const handlers = {};
  const emitted = [];
  window.SocketClient = class {
    emit(ev, p) { emitted.push([ev, p]); }
    on(ev, fn) { (handlers[ev] ||= []).push(fn); }
    bindStatusBanner() {}
  };

  jest.resetModules();
  require('../js/tournament-detail.js');

  return {
    emitted,
    earlyFetchCalls,
    trigger: (ev, data) => { for (const fn of handlers[ev] || []) fn(data); },
  };
}

describe('#564 signed-in tournament detail — HTTP-first + out-of-order guard', () => {
  test('fetches /api/tournaments/:id via GvnEarly in parallel with tournament:get and renders before socket responds', async () => {
    const httpDef = deferred();
    const { emitted, earlyFetchCalls, trigger } = setup({ httpPromise: httpDef.promise });

    expect(earlyFetchCalls).toEqual([{ url: '/api/tournaments/t1', init: { credentials: 'same-origin' } }]);
    expect(emitted).toContainEqual(['tournament:get', { tournamentId: 't1' }]);

    // HTTP arrives first — page renders immediately while socket is still connecting.
    httpDef.resolve(okJson(makeDetail('Cup HTTP v1', 10)));
    await flush(); await flush();
    expect(document.getElementById('detail-name').textContent).toBe('Cup HTTP v1');

    // Newer socket snapshot arrives later and updates the DOM.
    trigger('tournament:detail', makeDetail('Cup Socket v2', 11));
    expect(document.getElementById('detail-name').textContent).toBe('Cup Socket v2');
  });

  test('out-of-order: older HTTP snapshot arriving AFTER a newer socket snapshot does NOT overwrite it', async () => {
    const httpDef = deferred();
    const { trigger } = setup({ httpPromise: httpDef.promise });

    // Socket wins the race with newer snapshotSeq = 20.
    trigger('tournament:detail', makeDetail('Cup Socket New', 20));
    expect(document.getElementById('detail-name').textContent).toBe('Cup Socket New');

    // Delayed HTTP response with older snapshotSeq = 10 arrives later.
    httpDef.resolve(okJson(makeDetail('Cup HTTP Stale', 10)));
    await flush(); await flush();
    expect(document.getElementById('detail-name').textContent).toBe('Cup Socket New');
  });

  test('out-of-order: delayed HTTP snapshot arriving AFTER socket live patch does NOT overwrite it (even with higher snapshotSeq)', async () => {
    const httpDef = deferred();
    const { trigger } = setup({ httpPromise: httpDef.promise });

    trigger('tournament:detail', makeDetail('Cup Live', 10, [
      { pairingId: 'p1', roundIndex: 1, player1EntryId: 'e1', player2EntryId: 'e2', state: 'Paired', readyPlayers: [], result: null },
    ]));
    trigger('tournament:updated', { tournamentId: 't1', name: 'Cup Live Renamed' });
    expect(document.getElementById('detail-name').textContent).toBe('Cup Live Renamed');

    // Delayed HTTP arrives with snapshotSeq = 99; live socket state must still win.
    httpDef.resolve(okJson(makeDetail('Cup HTTP Late', 99)));
    await flush(); await flush();
    expect(document.getElementById('detail-name').textContent).toBe('Cup Live Renamed');
  });

  test('out-of-order: older socket snapshot arriving after newer HTTP snapshot does NOT regress it', async () => {
    const httpDef = deferred();
    const { trigger } = setup({ httpPromise: httpDef.promise });

    httpDef.resolve(okJson(makeDetail('Cup HTTP Newer', 30)));
    await flush(); await flush();
    expect(document.getElementById('detail-name').textContent).toBe('Cup HTTP Newer');

    trigger('tournament:detail', makeDetail('Cup Socket Older', 20));
    expect(document.getElementById('detail-name').textContent).toBe('Cup HTTP Newer');
  });

  test('HTTP 401/404 or network failure fails silently and lets socket tournament:detail render', async () => {
    const httpDef = deferred();
    const { trigger } = setup({ httpPromise: httpDef.promise });

    httpDef.resolve({ ok: false, status: 401, json: () => Promise.resolve({ code: 'AUTH_REQUIRED' }) });
    await flush(); await flush();
    expect(document.getElementById('detail-name').textContent).toBe('—');

    trigger('tournament:detail', makeDetail('Cup Socket Fallback', 5));
    expect(document.getElementById('detail-name').textContent).toBe('Cup Socket Fallback');
  });
});
