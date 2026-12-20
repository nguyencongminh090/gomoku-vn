import { test, expect } from './helpers/fixtures';
import { authAsGuest } from './helpers/auth';

/**
 * #656 review — the phone header of Phòng: the counts ran under "Mở bàn" once they had three digits at 320px.
 * CSS layout, so jsdom cannot see it. Counts are written into the page: 12345 users cannot be seeded.
 */
const COUNTS = [[5, 2], [50, 20], [125, 32], [1234, 100], [12345, 1234]];

for (const lang of ['vi', 'en']) {
  test(`rooms header: counts never meet the new-table button (${lang})`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await authAsGuest(ctx, page);
    await ctx.addInitScript((l) => localStorage.setItem('play3cr_lang', l), lang);
    await page.goto('/#rooms');
    await expect(page.locator('.rooms-bar__new')).toHaveText(lang === 'vi' ? 'Mở bàn' : 'New table');
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    for (const width of [320, 360, 375, 390, 430, 463]) {
      await page.setViewportSize({ width, height: 800 });
      for (const [online, playing] of COUNTS) {
        const m = await page.evaluate(([o, p]) => {
          document.querySelector('#rooms-n-online')!.textContent = String(o);
          document.querySelector('#rooms-n-playing')!.textContent = String(p);
          const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
          const btn = box('.rooms-bar__new');
          const rights = [...document.querySelectorAll('.rooms-bar .vstat > *')].map((e) => e.getBoundingClientRect().right);
          return {
            gap: btn.left - Math.max(...rights, box('.rooms-bar__h').left), btnH: btn.height, peopleH: box('#rooms-people').height,
            btnInside: btn.right <= innerWidth, overflow: document.documentElement.scrollWidth > innerWidth,
          };
        }, [online, playing]);
        const at = `${width}px ${online}/${playing}`;
        expect(m.gap, at).toBeGreaterThanOrEqual(8);
        expect(m.btnH, at).toBeGreaterThanOrEqual(44);
        expect(m.peopleH, at).toBeGreaterThanOrEqual(44);
        expect(m.btnInside && !m.overflow, at).toBe(true);
      }
    }
    await ctx.close();
  });
}
