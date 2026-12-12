/**
 * PWA wiring that outlives v1 (#638 4c): manifest + icons in public/, service worker + offline page in standalone/.
 * @jest-environment jsdom
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PUBLIC = path.join(ROOT, 'public');
const readSa = (f) => fs.readFileSync(path.join(ROOT, 'standalone', f), 'utf8');

describe('pwa wiring', () => {
  test('manifest icons exist', () => {
    const man = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'manifest.webmanifest'), 'utf8'));
    expect(man.display).toBe('standalone');
    for (const i of man.icons) expect(fs.existsSync(path.join(PUBLIC, i.src.split('?')[0]))).toBe(true);
    expect(fs.existsSync(path.join(PUBLIC, 'assets/pwa/apple-touch-icon.png'))).toBe(true);
  });
  test('service worker offline page exists and is the one precached', () => {
    expect(readSa('sw.js')).toMatch(/OFFLINE_URL = 'offline\.html'/);
    expect(fs.existsSync(path.join(ROOT, 'standalone', 'offline.html'))).toBe(true);
  });
  // #605: the app's CSP (script-src-attr 'none') drops inline handlers, so the retry works with no script at all.
  test('offline page retry needs no script: a link back to the URL that failed', () => {
    const doc = new DOMParser().parseFromString(readSa('offline.html'), 'text/html');
    const inline = [...doc.querySelectorAll('*')].flatMap((el) => el.getAttributeNames().filter((n) => n.startsWith('on')));
    expect(inline).toEqual([]);
    expect(doc.querySelector('script')).toBeNull();
    // Empty href = the document's own URL (path + query), which the worker served this page for.
    expect(doc.querySelector('main a').getAttribute('href')).toBe('');
  });
  test('#605: the cache name moved on, so installed workers fetch the fixed page', () => {
    // offline.html is cached at install only; without a changed sw.js, installed users keep the old copy.
    expect(readSa('sw.js')).not.toMatch(/'play3cr-offline-v1'/);
  });
});
