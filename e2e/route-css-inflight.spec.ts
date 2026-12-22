import { test, expect } from '@playwright/test';

/**
 * Leaving a page while its stylesheet downloads, then coming back once it has arrived, must show the page styled
 * (client-v2/src/route-css.ts). Needs the built client; rankings and clubs are used because they need no login.
 */
test.use({ serviceWorkers: 'block', viewport: { width: 1200, height: 800 } });

test('page left before its CSS arrived is styled on return', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  const css = /\/assets\/rankings-[\w-]+\.css$/;
  await page.route(css, async (route) => { await held; await route.continue(); });
  const link = (path: string) => page.locator(`.pnav__links a[href$="${path}"]`);
  const rules = (name: string) => page.evaluate((n) => [...document.styleSheets]
    .filter((s) => (s.href || '').includes(`/assets/${n}-`) && s.media.mediaText !== 'not all')
    .reduce((sum, s) => sum + s.cssRules.length, 0), name);

  await page.goto('/clubs');
  await expect(page.locator('#cl-app')).toBeVisible();
  const requested = page.waitForRequest(css);
  await link('/rankings').click();
  await requested;
  await link('/clubs').click();
  await expect(page).toHaveURL(/\/clubs$/);

  const arrived = page.waitForResponse(css);
  release();
  await (await arrived).finished();
  // Not asserted here: /clubs itself stays blank after this quick return (#668, a separate bug).
  await page.waitForTimeout(500); // let the browser finish the link's load

  await link('/rankings').click();
  await expect(page.locator('.rk-page')).toBeVisible();
  await expect.poll(() => rules('rankings')).toBeGreaterThan(0);
  expect(await rules('club-kit')).toBe(0); // the page left behind is still switched off
});
