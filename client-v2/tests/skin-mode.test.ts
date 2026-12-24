// @ts-nocheck -- ported from v1 jsdom JS (client/tests/color-mode + skin-select, #672)
/** Colour mode and skin: public/js/skin-preload.js before first paint, shared/js/ui-mode.js to switch and persist. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import UI_MODE from '../src/shared/js/ui-mode.js?raw';
import { raw } from './css-sheets';

const PRELOAD = raw('../public/js/skin-preload.js');
const root = () => document.documentElement;
function clearCookies() {
  document.cookie.split(';').forEach((c) => {
    const n = c.split('=')[0].trim();
    if (n) document.cookie = n + '=; Path=/; Max-Age=0';
  });
}

function boot({ member = false } = {}) {
  root().removeAttribute('data-skin');
  root().removeAttribute('data-mode');
  (0, eval)(PRELOAD);
  window.GvnSession = { getUser: () => (member ? { userId: 'u1', isGuest: false } : null) };
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ uiSkin: 'bento' }) })));
  (0, eval)(UI_MODE);
}

beforeEach(() => { localStorage.clear(); clearCookies(); });
afterEach(() => vi.unstubAllGlobals());

describe('skin-preload.js: colour mode', () => {
  test('defaults to arena + dark when nothing is stored', () => {
    boot();
    expect(document.documentElement.getAttribute('data-skin')).toBe('arena');
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark');
  });

  test('cookie wins over localStorage', () => {
    document.cookie = 'gvn_mode=light; Path=/';
    localStorage.setItem('gvn_color_mode', 'dark');
    boot();
    expect(document.documentElement.getAttribute('data-mode')).toBe('light');
  });

  test('falls back to localStorage when there is no cookie', () => {
    localStorage.setItem('gvn_color_mode', 'light');
    boot();
    expect(document.documentElement.getAttribute('data-mode')).toBe('light');
  });

  test.each(['', 'sepia', 'LIGHT'])('invalid stored value %p → dark', (v) => {
    localStorage.setItem('gvn_color_mode', v);
    boot();
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark');
  });
});

describe('setColorMode()', () => {
  beforeEach(() => {
    boot();
  });

  test('getColorMode reflects the attribute', () => {
    expect(window.getColorMode()).toBe('dark');
  });

  test('switching to light sets attribute, cookie, localStorage and fires colormodechange once', () => {
    const seen = [];
    window.addEventListener('colormodechange', (e) => seen.push(e.detail.mode));
    window.setColorMode('light');
    expect(document.documentElement.getAttribute('data-mode')).toBe('light');
    expect(document.cookie).toContain('gvn_mode=light');
    expect(localStorage.getItem('gvn_color_mode')).toBe('light');
    expect(seen).toEqual(['light']);
  });

  test('same mode and invalid values are no-ops (no event, nothing written)', () => {
    const seen = [];
    window.addEventListener('colormodechange', (e) => seen.push(e.detail.mode));
    window.setColorMode('dark');
    window.setColorMode('sepia');
    window.setColorMode(undefined);
    expect(seen).toEqual([]);
    expect(localStorage.getItem('gvn_color_mode')).toBeNull();
    expect(document.documentElement.getAttribute('data-mode')).toBe('dark');
  });
});

describe('skin-preload.js: skin', () => {
  test.each(['zen', 'bento'])('cookie %s is applied', (s) => {
    document.cookie = `gvn_skin=${s}; Path=/`;
    boot();
    expect(root().getAttribute('data-skin')).toBe(s);
  });

  test('localStorage fallback; unknown value → arena', () => {
    localStorage.setItem('gvn_skin', 'zen');
    boot();
    expect(root().getAttribute('data-skin')).toBe('zen');
    localStorage.setItem('gvn_skin', 'neon');
    boot();
    expect(root().getAttribute('data-skin')).toBe('arena');
  });

  test('skin and mode are independent axes', () => {
    document.cookie = 'gvn_skin=bento; Path=/';
    document.cookie = 'gvn_mode=light; Path=/';
    boot();
    expect([root().getAttribute('data-skin'), root().getAttribute('data-mode')]).toEqual(['bento', 'light']);
  });
});

describe('setSkin()', () => {
  test('applies, persists to cookie + localStorage, fires skinchange; guests do not hit the server', () => {
    boot();
    const seen = vi.fn();
    window.addEventListener('skinchange', seen);
    window.setSkin('zen');
    expect(root().getAttribute('data-skin')).toBe('zen');
    expect(document.cookie).toContain('gvn_skin=zen');
    expect(localStorage.getItem('gvn_skin')).toBe('zen');
    expect(seen).toHaveBeenCalledTimes(1);
    expect(window.fetch).not.toHaveBeenCalled();
  });

  test('ignores unknown skins and no-op repeats', () => {
    boot();
    const seen = vi.fn();
    window.addEventListener('skinchange', seen);
    window.setSkin('neon');
    window.setSkin('arena');
    expect(seen).not.toHaveBeenCalled();
    expect(root().getAttribute('data-skin')).toBe('arena');
  });

  test('a signed-in member also saves it to the profile', () => {
    boot({ member: true });
    window.setSkin('bento');
    expect(window.fetch).toHaveBeenCalledWith('/api/profile', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ uiSkin: 'bento' }) }));
  });
});

describe('applySavedSkin()', () => {
  test('fresh device + member → adopts the saved skin without writing it back', async () => {
    boot({ member: true });
    await window.applySavedSkin();
    expect(root().getAttribute('data-skin')).toBe('bento');
    expect(window.fetch).toHaveBeenCalledTimes(1); // only GET /prefs, no PUT echo
    expect(window.fetch.mock.calls[0][0]).toBe('/api/profile/prefs');
  });

  test('a device that already chose a skin keeps it and does not fetch', async () => {
    localStorage.setItem('gvn_skin', 'zen');
    boot({ member: true });
    await window.applySavedSkin();
    expect(root().getAttribute('data-skin')).toBe('zen');
    expect(window.fetch).not.toHaveBeenCalled();
  });

  test('guests / logged-out never call the server', async () => {
    boot();
    await window.applySavedSkin();
    expect(window.fetch).not.toHaveBeenCalled();
  });
});

