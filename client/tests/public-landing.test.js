/**
 * #549 (docs/todo/F549-public-landing-logged-out.md, features/public-landing): a visitor with no
 * believed session gets a static landing on index.html (`/`, `/en/`) instead of a bounce to
 * login.html, so Google indexes the home page itself. Signed-in visitors get the lobby, unchanged.
 *
 * @jest-environment jsdom
 */

'use strict';

const fs = require('fs');
const path = require('path');

const CLIENT_DIR = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(CLIENT_DIR, ...p), 'utf8');

const SESSION_JS = read('js', 'session.js');
const GATE_JS = read('js', 'landing-gate.js');
const SOCKET_CLIENT_JS = read('js', 'socket-client.js');
const SOCKET_EARLY_JS = read('js', 'socket-early.js');
const API_EARLY_JS = read('js', 'api-early.js');
const LANDING_JS = read('js', 'public-landing.js');
const INDEX_ENTRY_JS = read('js', 'index-entry.js');
const LOBBY_ENTRY_JS = read('js', 'lobby-entry.js');
const INDEX_HTML = read('index.html');
const I18N_JS = read('js', 'i18n.js');
const HERO_CSS = read('css', 'home-hero.css');

/** Run index.html's <head> scripts in order with the given storage state. */
function bootHead({ user = null, legacyToken = null } = {}) {
  localStorage.clear();
  if (user) localStorage.setItem('gvn_user', JSON.stringify(user));
  if (legacyToken) localStorage.setItem('gvn_token', legacyToken);
  document.documentElement.className = '';
  delete window.GvnLanding;
  delete window.SocketClient;
  window.__gvnSharedClient = null;
  delete window.location;
  window.location = { replace: jest.fn(), pathname: '/', search: '', hash: '', href: 'http://localhost/' };
  window.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
  const ioCalls = [];
  window.io = (opts) => {
    ioCalls.push(opts);
    return { on: jest.fn(), off: jest.fn(), emit: jest.fn(), disconnect: jest.fn(), io: { on: jest.fn() }, auth: {} };
  };
  /* eslint-disable no-eval */
  window.eval(SESSION_JS);
  window.eval(GATE_JS);
  window.eval(API_EARLY_JS);
  window.eval(SOCKET_CLIENT_JS);
  window.eval(SOCKET_EARLY_JS);
  /* eslint-enable no-eval */
  return { ioCalls };
}

describe('#549 head gate: no session → landing, no socket, no fetch, no redirect', () => {
  test('no session: public, no class, nothing started', () => {
    const { ioCalls } = bootHead();
    expect(window.GvnLanding).toEqual({ isPublic: true });
    expect(document.documentElement.classList.contains('gvn-session')).toBe(false);
    expect(ioCalls).toHaveLength(0);
    expect(window.fetch).not.toHaveBeenCalled();
    expect(window.location.replace).not.toHaveBeenCalled();
  });

  test.each([
    ['member', { user: { userId: 'u1', displayName: 'A', isGuest: false } }],
    ['guest', { user: { userId: 'g1', displayName: 'guest1234', isGuest: true } }],
    ['legacy pre-#68 token only', { legacyToken: 'jwt' }],
  ])('%s: lobby (html.gvn-session), socket opens as before', (_name, state) => {
    const { ioCalls } = bootHead(state);
    expect(window.GvnLanding).toEqual({ isPublic: false });
    expect(document.documentElement.classList.contains('gvn-session')).toBe(true);
    expect(ioCalls).toHaveLength(1);
    expect(window.location.replace).not.toHaveBeenCalled();
  });

  test('a page without the gate (room.html) still bounces a signed-out visitor to login', () => {
    bootHead();
    delete window.GvnLanding;
    delete window.SocketClient;
    window.__gvnSharedClient = null;
    window.eval(SOCKET_CLIENT_JS); // eslint-disable-line no-eval
    window.eval(SOCKET_EARLY_JS); // eslint-disable-line no-eval
    expect(window.location.replace).toHaveBeenCalledWith('login.html');
  });

  test('index.html runs the gate after session.js and before socket-early.js and every stylesheet', () => {
    const at = (s) => INDEX_HTML.indexOf(s);
    expect(at('<script src="js/landing-gate.js')).toBeGreaterThan(at('<script src="js/session.js'));
    expect(at('<script src="js/landing-gate.js')).toBeLessThan(at('<script src="js/socket-early.js'));
    expect(at('<script src="js/landing-gate.js')).toBeLessThan(at('<link rel="stylesheet" href='));
  });
});

describe('#549 module split: the lobby graph is never evaluated for a signed-out visitor', () => {
  const statics = (src) => [...src.matchAll(/^import\s+['"]\.\/([\w-]+\.js)/gm)].map((m) => m[1]);

  test('index-entry.js statically imports only page-agnostic modules', () => {
    expect(statics(INDEX_ENTRY_JS)).toEqual(['i18n.js', 'ui-mode.js', 'settings-panel.js', 'platform-shell.js', 'pwa-install.js']);
  });

  test('public → public-landing.js, otherwise lobby-entry.js (missing gate = old lobby behaviour)', () => {
    expect(INDEX_ENTRY_JS).toMatch(/if \(window\.GvnLanding && window\.GvnLanding\.isPublic\) import\('\.\/public-landing\.js\?v=[0-9a-f]+'\);\s*else import\('\.\/lobby-entry\.js\?v=[0-9a-f]+'\);/);
  });

  test('lobby-entry.js keeps the old lobby import order', () => {
    expect(statics(LOBBY_ENTRY_JS)).toEqual(['lobby.js', 'private-chat.js', 'tournaments.js', 'room-rules-guide.js', 'lobby-home.js', 'home-lamp.js']);
  });

  test('public-landing.js imports nothing that opens a socket or asks requireAuth', () => {
    expect(LANDING_JS).not.toMatch(/^import\s/m);
    expect(LANDING_JS).not.toMatch(/SocketClient|requireAuth/);
  });
});

describe('#549 landing markup and style', () => {
  test('served HTML carries the landing: h1, pitch, guest button, sign-in link (relative, keeps /en)', () => {
    document.documentElement.innerHTML = INDEX_HTML.replace(/^<!DOCTYPE html>/i, '');
    const landing = document.getElementById('public-landing');
    expect(landing).not.toBeNull();
    expect(landing.querySelector('h1').textContent).toMatch(/caro/i);
    expect(landing.querySelector('.pland__pitch').textContent.length).toBeGreaterThan(80);
    expect(landing.querySelector('button#pland-guest')).not.toBeNull();
    expect(landing.querySelector('a.pland__signin').getAttribute('href')).toBe('login.html');
    expect(landing.querySelectorAll('.pland__features li')).toHaveLength(4);
  });

  test('CSS: html.gvn-session hides the landing; without it the lobby chrome is hidden', () => {
    expect(HERO_CSS).toContain('html.gvn-session #public-landing { display: none; }');
    expect(HERO_CSS).toMatch(/html:not\(\.gvn-session\) body\.zen-lobby > :is\(\.lobby-layout, [^)]*\) \{ display: none !important; \}/);
  });

  test('every landing.* key in index.html exists in vi and en', () => {
    const keys = [...new Set([...INDEX_HTML.matchAll(/data-i18n="(landing\.[\w]+)"/g)].map((m) => m[1]))];
    expect(keys.length).toBeGreaterThanOrEqual(13);
    const en = I18N_JS.indexOf('\n  en: {');
    for (const k of keys) {
      const vi = I18N_JS.indexOf(`'${k}':`);
      expect(vi).toBeGreaterThan(-1);
      expect(vi).toBeLessThan(en);
      expect(I18N_JS.indexOf(`'${k}':`, en)).toBeGreaterThan(en);
    }
  });
});

describe('#549 "Play now as guest"', () => {
  function bootLanding(fetchImpl) {
    document.body.innerHTML = `
      <div id="pl-shell"></div>
      <main id="public-landing"><button id="pland-guest" type="button"></button>
      <p id="pland-err" hidden></p></main>`;
    window.PlatformShell = { build: jest.fn() };
    window.GvnSession = { completeLogin: jest.fn() };
    window.t = (k) => `T:${k}`;
    window.fetch = jest.fn(fetchImpl);
    const src = LANDING_JS.replace(/^export /m, '').replace("'use strict';", '');
    window.eval(`(function(){${src}})()`); // eslint-disable-line no-eval
    return document.getElementById('pland-guest');
  }

  test('builds the shared nav (signed-out shell) and floats it over the photo hero', () => {
    bootLanding(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
    expect(window.PlatformShell.build).toHaveBeenCalledWith('lobby');
    expect(document.body.classList.contains('is-home')).toBe(true);
  });

  test('success: POST /api/auth/guest, then completeLogin with the server user', async () => {
    const user = { userId: 'g1', displayName: 'guest0001', isGuest: true };
    const btn = bootLanding(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ user }) }));
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(window.fetch).toHaveBeenCalledWith('/api/auth/guest', expect.objectContaining({ method: 'POST', credentials: 'same-origin', body: '{}' }));
    expect(window.GvnSession.completeLogin).toHaveBeenCalledWith(user);
  });

  test('double click sends one request', async () => {
    let resolve;
    const btn = bootLanding(() => new Promise((r) => { resolve = r; }));
    btn.click();
    btn.click();
    expect(window.fetch).toHaveBeenCalledTimes(1);
    resolve({ ok: true, json: () => Promise.resolve({ user: null }) });
    await new Promise((r) => setTimeout(r, 0));
  });

  test.each([
    ['server refuses', () => Promise.resolve({ ok: false, json: () => Promise.resolve({ code: 'RATE_LIMITED' }) }), 'T:login.err_guest_fail'],
    ['network down', () => Promise.reject(new TypeError('offline')), 'T:login.err_network'],
  ])('%s: error shown, button usable again, no login', async (_n, impl, msg) => {
    const btn = bootLanding(impl);
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    const err = document.getElementById('pland-err');
    expect(err.hidden).toBe(false);
    expect(err.textContent).toBe(msg);
    expect(btn.disabled).toBe(false);
    expect(window.GvnSession.completeLogin).not.toHaveBeenCalled();
  });
});
