/** #604 Trap: v1's page sheets are global; after in-app navigation the sheets of other routes must be off. */
import { expect, test } from 'vitest';

test('scopeRouteCss turns off route sheets the current route does not use, leaves the entry sheet alone', async () => {
  document.head.innerHTML = '<script type="application/json" id="v2-route-css">'
    + JSON.stringify({ home: ['assets/home-1.css', 'assets/modal-1.css'], profile: ['assets/profile-1.css', 'assets/modal-1.css'], login: [] })
    + '</script>'
    + '<link rel="stylesheet" href="/v2/assets/index-1.css">'
    + '<link rel="stylesheet" href="/v2/assets/home-1.css">'
    + '<link rel="stylesheet" href="/v2/assets/modal-1.css">';
  const { scopeRouteCss } = await import('../src/route-css');
  const on = () => [...document.querySelectorAll<HTMLLinkElement>('link')].filter((l) => l.media !== 'not all').map((l) => l.getAttribute('href'));

  scopeRouteCss('home');
  expect(on()).toEqual(['/v2/assets/index-1.css', '/v2/assets/home-1.css', '/v2/assets/modal-1.css']);

  scopeRouteCss('profile');
  // Vite's preload helper adds the next page's sheet with an absolute URL; it is enabled, home's is off.
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'http://localhost/v2/assets/profile-1.css';
  document.head.appendChild(l);
  await new Promise((r) => setTimeout(r, 0)); // MutationObserver
  expect(on()).toEqual(['/v2/assets/index-1.css', '/v2/assets/modal-1.css', 'http://localhost/v2/assets/profile-1.css']);

  scopeRouteCss('login'); // Login carries its own inline sheet
  expect(on()).toEqual(['/v2/assets/index-1.css']);

  scopeRouteCss('home');
  expect(on()).toEqual(['/v2/assets/index-1.css', '/v2/assets/home-1.css', '/v2/assets/modal-1.css']);
});

test('admin keeps the sheet it shares with the puzzle pages; its own sheet is in no list and stays on', async () => {
  document.head.innerHTML = '<script type="application/json" id="v2-route-css">'
    + JSON.stringify({ puzzles: ['assets/puzzle-board-1.css'], admin: ['assets/puzzle-board-1.css'], home: ['assets/home-1.css'] })
    + '</script>'
    + '<link rel="stylesheet" href="/v2/assets/home-1.css">'
    + '<link rel="stylesheet" href="/v2/assets/puzzle-board-1.css">'
    + '<link rel="stylesheet" href="/v2/assets/admin-1.css">';
  const { scopeRouteCss, _resetRouteCssForTest } = await import('../src/route-css');
  _resetRouteCssForTest();
  scopeRouteCss('admin');
  const on = [...document.querySelectorAll<HTMLLinkElement>('link')].filter((l) => l.media !== 'not all').map((l) => l.getAttribute('href'));
  expect(on).toEqual(['/v2/assets/puzzle-board-1.css', '/v2/assets/admin-1.css']);
});

test('a sheet still downloading when its page is left is never disabled, and is on again on return', async () => {
  document.head.innerHTML = '<script type="application/json" id="v2-route-css">'
    + JSON.stringify({ home: ['assets/home-1.css'], room: ['assets/room-1.css'] })
    + '</script><link rel="stylesheet" href="/v2/assets/home-1.css">';
  const { scopeRouteCss, _resetRouteCssForTest } = await import('../src/route-css');
  _resetRouteCssForTest();
  scopeRouteCss('home');
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/v2/assets/room-1.css';
  document.head.appendChild(l);
  await new Promise((r) => setTimeout(r, 0)); // MutationObserver
  // Browsers drop a sheet disabled mid-download for good (real-browser check: e2e/route-css-inflight.spec.ts).
  expect([l.media, !!l.disabled]).toEqual(['not all', false]);
  scopeRouteCss('room');
  expect([l.media, !!l.disabled]).toEqual(['', false]);
  expect(document.querySelector<HTMLLinkElement>('link[href*="home-1"]')!.media).toBe('not all');
});
