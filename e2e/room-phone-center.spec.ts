import { test, expect } from './helpers/fixtures';
import { authAsGuest } from './helpers/auth';
import { createRoom } from './helpers/room';

test.use({ reducedMotion: 'reduce' });

test('phone Room shares spare height above and below the board and follows board colours', async ({ page }) => {
  await authAsGuest(page.context(), page, 'A');
  await createRoom(page);
  await page.locator('#game-canvas').waitFor();
  for (const [width, height] of [[504, 1007], [390, 844], [320, 568]] as const) {
    await page.setViewportSize({ width, height });
    for (const theme of ['stone', 'paper']) {
      await page.evaluate(theme => (window as any).BoardPrefs.set({ theme, coords: 'edge' }), theme);
      await expect.poll(() => page.evaluate(() => {
        const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        const board = box('#game-canvas');
        return Math.abs(board.top - box('.seatcard--top').bottom - (box('#rdock').top - board.bottom));
      })).toBeLessThanOrEqual(2);
      const bg = await page.evaluate(() => {
        const p = (window as any).BoardPrefs.get();
        const color = document.createElement('span').style;
        color.color = p[p.theme].bg;
        return color.color;
      });
      await expect(page.locator('.room')).toHaveCSS('background-color', bg);
      await expect(page.locator('#board-area-shell')).toHaveCSS('background-color', bg);
    }
  }
  await page.getByTestId('sheet-open').click();
  await expect(page.getByTestId('sheet')).toBeVisible();
});
