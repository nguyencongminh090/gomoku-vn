/**
 * TODO.md #145 — the socket used to be created at the tail of the ES-module
 * graph (`index-entry.js` → … → `lobby.js`), and `type="module"` is deferred,
 * so the handshake could not start until the whole document had parsed. A HAR
 * from the live site measured 462 ms elapsing before `io()` was even called —
 * larger than the 543 ms WebSocket entry everyone was looking at.
 *
 * The fix creates the client from a classic `<head>` script (socket-early.js)
 * so the ~321 ms TCP+TLS overlaps HTML parsing. That deliberately separates
 * *creating* the socket from *using* it, which is the exact shape of the #51
 * bug: two socket.io connections from one page trip the server's
 * single-device-per-token eviction and the page kicks its own player to login
 * with "đăng nhập ở một thiết bị khác".
 *
 * So most of what is guarded here is not the speed — it is the two ways this
 * change could quietly reintroduce a second connection:
 *   1. runtime: both callers constructing their own client;
 *   2. load-order: session.js/socket-client.js being loaded twice, once as a
 *      classic <head> script and once as an ES module specifier, which
 *      evaluates the file a second time (that IS how #51 shipped).
 * Plus the ordering constraint that makes the fix worth anything at all: a
 * classic script placed after a stylesheet link waits on that stylesheet.
 *
 * @jest-environment jsdom
 */

'use strict';

const fs = require('fs');
const path = require('path');

const CLIENT_DIR = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(CLIENT_DIR, ...p), 'utf8');

const SOCKET_CLIENT_JS = read('js', 'socket-client.js');
const SOCKET_EARLY_JS = read('js', 'socket-early.js');
const INDEX_HTML = read('index.html');
const INDEX_ENTRY_JS = read('js', 'index-entry.js');

function makeSocketStub() {
  return {
    on: jest.fn(),
    off: jest.fn(),
    emit: jest.fn(),
    disconnect: jest.fn(),
    io: { on: jest.fn() },
    auth: {},
  };
}

/**
 * Put a page in the state index.html's <head> leaves it in: `io` available,
 * GvnSession available, socket-client.js evaluated, nothing connected yet.
 *
 * @returns {{ioCalls: object[]}} live array, one entry per io() call
 */
function bootPage({ believedSession = true } = {}) {
  delete window.SocketClient;
  window.__gvnSharedClient = null;

  const ioCalls = [];
  window.io = (options) => {
    ioCalls.push(options);
    return makeSocketStub();
  };
  window.GvnSession = {
    hasBelievedSession: () => believedSession,
    legacyToken: () => null,
    applyServerIdentity: jest.fn(),
    getUser: () => null,
  };
  // eslint-disable-next-line no-eval
  window.eval(SOCKET_CLIENT_JS);
  return { ioCalls };
}

/** Run socket-early.js the way the <head> script tag does. */
function runEarlyScript() {
  // eslint-disable-next-line no-eval
  window.eval(SOCKET_EARLY_JS);
}

describe('#145 — exactly one connection per page', () => {
  test('the early <head> script opens the socket', () => {
    const { ioCalls } = bootPage();
    runEarlyScript();
    expect(ioCalls).toHaveLength(1);
  });

  test('lobby.js asking for the client afterwards reuses it, does not open a second', () => {
    const { ioCalls } = bootPage();
    runEarlyScript();
    const fromLobby = window.SocketClient.shared();
    expect(ioCalls).toHaveLength(1);
    expect(fromLobby).toBe(window.__gvnSharedClient);
  });

  test('repeated shared() calls never open another connection', () => {
    const { ioCalls } = bootPage();
    const a = window.SocketClient.shared();
    const b = window.SocketClient.shared();
    const c = window.SocketClient.shared();
    expect(ioCalls).toHaveLength(1);
    expect(a).toBe(b);
    expect(b).toBe(c);
  });

  test('shared() still works when the early script never ran (other pages)', () => {
    // tournament pages are out of scope for #145/#391 and
    // have no <head> script — the first shared() must connect there.
    const { ioCalls } = bootPage();
    window.SocketClient.shared();
    expect(ioCalls).toHaveLength(1);
  });

  test('destroy() releases the slot so the next shared() is a live client, not a dead one', () => {
    const { ioCalls } = bootPage();
    const first = window.SocketClient.shared();
    first.destroy();
    expect(window.__gvnSharedClient).toBeNull();

    const second = window.SocketClient.shared();
    expect(second).not.toBe(first);
    expect(second.socket).not.toBeNull();
    expect(ioCalls).toHaveLength(2);
  });

  test('no believed session → bounces to login without opening a socket', () => {
    const replace = jest.fn();
    delete window.location;
    window.location = { replace };

    const { ioCalls } = bootPage({ believedSession: false });
    runEarlyScript();

    expect(ioCalls).toHaveLength(0);
    expect(replace).toHaveBeenCalledWith('login.html');
  });
});

describe('#145 — index.html load order', () => {
  const SOCKET_HEAD_SCRIPTS = [
    '/vendor/socket.io/socket.io.min.js',
    'js/session.js',
    'js/socket-client.js',
    'js/socket-early.js',
  ];

  const head = INDEX_HTML.slice(0, INDEX_HTML.indexOf('</head>'));

  test.each(SOCKET_HEAD_SCRIPTS)('%s is a classic <head> script', (src) => {
    expect(head).toContain(`<script src="${src}`);
  });

  test('all four run before the first stylesheet', () => {
    // The load-bearing assertion of this whole fix. A classic script that sits
    // after a <link rel="stylesheet"> waits for that stylesheet to finish
    // before it executes (it might read the CSSOM). Let these drift below the
    // CSS and the socket opens no earlier than the last stylesheet arrives —
    // the saving is handed straight back, silently, with nothing broken to
    // notice.
    // Match the real tag (rel + href), not the bare string — the explanatory
    // comment right above those scripts quotes `<link rel="stylesheet">`.
    const firstStylesheet = INDEX_HTML.indexOf('<link rel="stylesheet" href=');
    expect(firstStylesheet).toBeGreaterThan(-1);

    for (const src of SOCKET_HEAD_SCRIPTS) {
      expect(INDEX_HTML.indexOf(`<script src="${src}`)).toBeLessThan(firstStylesheet);
    }
  });

  test.each(['js/session.js', 'js/socket-client.js'])(
    '%s is not ALSO pulled in as an ES module (that evaluates it twice — #51)',
    (src) => {
      // Match the import *statement*, not the filename — both files are named
      // in index-entry.js's header comment explaining why they are absent.
      const file = src.replace('js/', '');
      expect(INDEX_ENTRY_JS).not.toMatch(
        new RegExp(`^\\s*import\\s+['"]\\./${file.replace('.', '\\.')}`, 'm')
      );
      expect(INDEX_HTML).not.toContain(`<link rel="modulepreload" href="${src}`);
    }
  );

  test('socket.io.min.js is loaded once, not left behind at the foot of <body> too', () => {
    const occurrences = INDEX_HTML.split('<script src="/vendor/socket.io/socket.io.min.js?v=').length - 1;
    expect(occurrences).toBe(1);
  });

  test('each asset on the page has exactly one ?v= (cache-busting rule, #265 per-file hash)', () => {
    const byPath = new Map();
    for (const m of INDEX_HTML.matchAll(/([\w./-]+)\?v=([0-9a-f]+)/g)) {
      byPath.set(m[1], (byPath.get(m[1]) || new Set()).add(m[2]));
    }
    expect(byPath.size).toBeGreaterThan(0);
    expect([...byPath].filter(([, v]) => v.size > 1)).toEqual([]);
  });
});

describe('#574 — lobby holds early events until lobby.js listens', () => {
  const LOBBY_BODY = INDEX_HTML.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1].replace(/<script[\s\S]*?<\/script>/g, '');
  const LOBBY_JS = read('js', 'lobby.js')
    .replace(/^export (const|function) /gm, '$1 ')
    .replace(/^import [^\n]*\n/gm, '');

  function makeEventSocket() {
    const ls = {};
    const any = [];
    return {
      connected: false,
      auth: {},
      io: { on: jest.fn(), engine: { transport: { name: 'websocket' } } },
      on(ev, fn) { (ls[ev] = ls[ev] || []).push(fn); return this; },
      off(ev, fn) { if (ls[ev]) ls[ev] = ls[ev].filter((x) => x !== fn); return this; },
      onAny(fn) { any.push(fn); return this; },
      offAny(fn) { const i = any.indexOf(fn); if (i >= 0) any.splice(i, 1); return this; },
      listeners(ev) { return (ls[ev] || []).slice(); },
      anyCount() { return any.length; },
      emit: jest.fn(),
      disconnect: jest.fn(),
      // Matches socket.io-client emitEvent(): onAny runs BEFORE regular listeners.
      deliver(ev, ...args) {
        for (const fn of any.slice()) fn(ev, ...args);
        for (const fn of (ls[ev] || []).slice()) fn(...args);
      },
    };
  }

  let sock;
  let replace;
  let applyServerIdentity;

  function bootLobbyHead({ isPublic = false, believedSession = true, hash = '' } = {}) {
    document.body.innerHTML = LOBBY_BODY;
    delete window.SocketClient;
    delete window.GvnLanding;
    delete window.RoomsH;
    window.__gvnSharedClient = null;
    if (isPublic) window.GvnLanding = { isPublic: true };
    else window.GvnLanding = { isPublic: false };

    replace = jest.fn();
    delete window.location;
    window.location = { replace, pathname: '/', search: '', hash, href: 'http://localhost/' + hash };

    sock = makeEventSocket();
    const ioCalls = [];
    window.io = (opts) => { ioCalls.push(opts); return sock; };
    applyServerIdentity = jest.fn();
    window.GvnSession = {
      hasBelievedSession: () => believedSession,
      legacyToken: () => null,
      applyServerIdentity,
      getUser: () => ({ userId: 'u1', displayName: 'Alice', isGuest: false }),
      requireAuth: () => true,
    };
    window.t = (k) => k;
    window.EscapeUtils = require('../js/escape-utils.js');
    global.fetch = jest.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) }));

    window.eval(SOCKET_CLIENT_JS); // eslint-disable-line no-eval
    window.eval(SOCKET_EARLY_JS);  // eslint-disable-line no-eval
    return { ioCalls };
  }

  afterEach(() => {
    if (window.__gvnSharedClient) window.__gvnSharedClient.destroy();
    delete window.GvnLanding;
  });

  test('room:joined received before lobby.js loads still navigates to the room', () => {
    const { ioCalls } = bootLobbyHead();
    expect(ioCalls).toHaveLength(1);
    expect(sock.anyCount()).toBe(1);

    // Fast connect: server sends session:me and room:joined before deferred lobby.js runs.
    sock.connected = true;
    sock.deliver('session:me', { userId: 'u1', displayName: 'Alice', isGuest: false });
    sock.deliver('room:joined', { roomId: '#ROOM42' });

    expect(applyServerIdentity).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();

    // Deferred lobby.js now evaluates, registers listeners, and releases held events.
    window.eval(`(function(){${LOBBY_JS}})()`); // eslint-disable-line no-eval

    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith('room.html?id=%23ROOM42');
    // session:me already ran live on SocketClient's own listener — must not fire twice.
    expect(applyServerIdentity).toHaveBeenCalledTimes(1);
    // Hold is detached after release.
    expect(sock.anyCount()).toBe(0);
  });

  test('room:joined received after lobby.js loads (slow connect) still navigates once', () => {
    bootLobbyHead({ hash: '#rooms' });
    window.eval(`(function(){${LOBBY_JS}})()`); // eslint-disable-line no-eval
    expect(sock.anyCount()).toBe(0);
    expect(replace).not.toHaveBeenCalled();

    sock.deliver('room:joined', { roomId: '#LATE' });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith('room.html?id=%23LATE&from=rooms');
  });

  test('public landing page (#549) creates no client and holds nothing', () => {
    const { ioCalls } = bootLobbyHead({ isPublic: true, believedSession: false });
    expect(ioCalls).toHaveLength(0);
    expect(window.__gvnSharedClient).toBeNull();
    expect(sock.anyCount()).toBe(0);
    expect(replace).not.toHaveBeenCalled();
  });
});
