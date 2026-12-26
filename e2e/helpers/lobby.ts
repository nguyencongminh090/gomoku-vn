import { Browser } from '@playwright/test';
import { authAsGuest } from './auth';

/**
 * Wait until the server has no rooms left (TODO.md #183).
 *
 * For specs that need the per-IP room quota (MAX_ROOMS_PER_IP = 3) completely
 * free: a room left "interrupted" by an earlier spec (one that failed before its
 * cleanup, or that drops a connection and does not come back) lingers for the
 * server's DISCONNECT_GRACE_MS (60 s) and would otherwise eat one of the slots.
 * Reads the lobby as a throwaway guest, so it needs no server access beyond
 * what a browser has.
 */
export async function waitForEmptyLobby(browser: Browser, timeoutMs = 90_000) {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await authAsGuest(ctx, page, 'lobby-probe');
    await page.goto('/index.html#rooms');
    // Before the first lobby snapshot, an unpopulated grid also has zero rows.
    if (process.env.E2E_UI === 'v2') {
      await page.locator('#room-list .vempty').waitFor({ state: 'attached', timeout: timeoutMs });
      return;
    }
    await page.locator('#room-list').waitFor({ state: 'attached' });
    await page.waitForFunction(
      () => document.querySelectorAll('#room-list .room-row').length === 0,
      null,
      { timeout: timeoutMs, polling: 1000 },
    );
  } finally {
    await ctx.close();
  }
}
