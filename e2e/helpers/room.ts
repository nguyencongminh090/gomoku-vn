import { Page, expect } from '@playwright/test';

/**
 * Matches room.html once `?id=` (or `&id=` after `?from=rooms`, #365) has landed.
 * Use this instead of `/room\.html\?id=/` in every spec.
 */
export const ROOM_URL_WITH_ID = /\/room(?:\.html)?\?(?:[^#]*&)?id=[^&#]+/; // v2: /room?id=

/** The lobby and login pages under either UI: v1 `index.html` / `login.html`, v2 `/` / `/login`. */
export const HOME_URL = /(\/index\.html|:\d+\/(en\/)?)(\?[^#]*)?(#.*)?$/;
export const LOGIN_URL = /\/login(\.html)?([?#]|$)/;

/**
 * Create a room through the lobby UI ("Tạo phòng" → confirm "Tạo phòng" in the modal) and wait for
 * room.html?id=… — `?id=` lands a tick after the navigation, and a second
 * player needs the full URL or bounces back to the lobby (TODO.md #141).
 * `page` must already be signed in on a fresh load (authAsGuest/authAsMember),
 * so `#rooms` is the first thing the lobby shows.
 */
export async function createRoom(page: Page, opts: { wall?: boolean } = {}): Promise<string> {
  await page.goto('/index.html#rooms');
  await page.click('#btn-create');
  if (opts.wall === false) {
    await page.locator('#rule-wall').evaluate((el: HTMLInputElement) => {
      if (el.checked) { el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); }
    });
  }
  await page.click('#modal-confirm');
  await page.waitForURL(ROOM_URL_WITH_ID, { timeout: 20000 });
  // v2 changes the URL before the lazy room page has rendered.
  await expect(page.locator('#room-id-nav')).not.toHaveText('', { timeout: 20000 });
  return page.url();
}

/** Open `roomUrl` as a second player and wait until the room has loaded. */
export async function joinRoom(page: Page, roomUrl: string) {
  await page.goto(roomUrl);
  await expect(page.locator('#room-id-nav')).not.toHaveText('', { timeout: 20000 });
}

export const sit = (page: Page, slot: 1 | 2) => page.locator(`[data-slot="${slot}"] .seatcard__sit`).click();

/**
 * `a` takes seat 1, then `b` takes seat 2 — only once `b` shows seat 1 as taken. A's `room:updated` redraws
 * b's seat cards, and Firefox fires no click when the pressed button is replaced mid-press (#599).
 */
export async function sitBoth(a: Page, b: Page) {
  await sit(a, 1);
  await expect(b.locator('[data-slot="1"] .seatcard__sit')).toHaveCount(0);
  await sit(b, 2);
}
