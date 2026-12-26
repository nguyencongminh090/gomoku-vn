import { test, expect } from './helpers/fixtures';
import { authAsGuest } from './helpers/auth';

/**
 * #731: the page's first script (public/js/early-ticket.js) asks for the socket ticket while the app's script is still
 * loading. On a slow link that hides one round trip of every page load. The page itself notes who asked: holding the app's
 * script back with page.route() does not work in WebKit, which takes it from its memory cache.
 */
test('a signed-in page asks for its socket ticket once, before the app script has run', async ({ page, context }) => {
  await authAsGuest(context, page);
  await page.addInitScript(() => {
    const w = window as any;
    const real = window.fetch;
    w.__asked = [];
    window.fetch = (url: any, init?: any) => {
      if (String(url).includes('/api/socket-ticket')) w.__asked.push(w.SocketClient ? 'app' : 'head');
      return real(url, init);
    };
  });
  const connected = () => page.waitForFunction(() => (window as any).__gvnSharedClient?.socket?.connected);
  await page.goto('/');
  await connected(); // with Turnstile on, the first visit also answers the challenge
  await page.reload();
  await connected();
  expect(await page.evaluate(() => (window as any).__asked)).toEqual(['head']); // the socket opened with that answer
});

test('signed out: no ticket request and no script for it', async ({ page }) => {
  let asked = 0;
  page.on('request', (r) => { if (/\/api\/socket-ticket|early-ticket/.test(r.url())) asked += 1; });
  await page.goto('/');
  await expect(page.locator('#app')).not.toBeEmpty();
  await page.waitForLoadState('networkidle');
  expect(asked).toBe(0);
});
