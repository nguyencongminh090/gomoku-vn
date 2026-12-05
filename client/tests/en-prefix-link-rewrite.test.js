/**
 * #548 follow-up — i18n.js keepEnPrefix() rewrites same-origin page links to the current URL's
 * language. Stripping '/en' from '/en//evil.example/x' left '//evil.example/x', which the browser
 * reads as protocol-relative → off-site navigation (open redirect via a link that passes the
 * lobby news SAFE_LINK check). The rewrite must never leave the origin.
 *
 * @jest-environment jsdom
 */

'use strict';

function loadAt(url) {
  jest.resetModules();
  localStorage.clear();
  window.history.replaceState(null, '', url);
  require('../js/i18n.js');
}

/** Click an anchor with `href`; returns the href the browser would follow. */
function clickHref(href) {
  document.body.innerHTML = `<a href="${href}">x</a>`;
  const a = document.querySelector('a');
  const stop = (e) => e.preventDefault(); // jsdom: no real navigation
  document.addEventListener('click', stop);
  a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  document.removeEventListener('click', stop);
  return new URL(a.href, window.location.href);
}

describe('#548 keepEnPrefix stays same-origin', () => {
  it.each([
    ['/', '/en//evil.example/x'],
    ['/', '/en/\\evil.example/x'],
    ['/en/', 'http://localhost//evil.example/x'],
    ['/en/', '/en//evil.example/x'],
  ])('on %s a click on %s never leaves the origin', (page, href) => {
    loadAt(page);
    const u = clickHref(href);
    expect(u.origin).toBe(window.location.origin);
  });

  it.each([
    ['/en/', '/rankings.html', '/en/rankings.html'],
    ['/', '/en/rankings.html?x=1#h', '/rankings.html?x=1#h'],
    ['/en/', '/api/me', '/api/me'],
  ])('on %s %s → %s (normal rewrite kept)', (page, href, want) => {
    loadAt(page);
    const u = clickHref(href);
    expect(u.pathname + u.search + u.hash).toBe(want);
  });
});
