import { guestSocketOptions } from './helpers/socket-ticket';
import { test, expect, Page } from './helpers/fixtures';
import { io as ioClient } from 'socket.io-client';
import { authAsGuest } from './helpers/auth';
import { ROOM_URL_WITH_ID } from './helpers/room';

/**
 * TEST-MATRIX.md rows 19, 21 — authorization boundary (a user with no
 * membership in a room cannot kick/change settings in it) and a chat-escaping
 * regression guard (fix-log TODO #2/#13/#15: server escapes `<`/`>`, client
 * decodes only the entity back to text via `textContent`, never re-parses
 * markup).
 *
 * The authorization check lives in RoomManager.kickUser/updateSettings
 * (server/managers/RoomManager.js ~line 323-420): both resolve the room via
 * `_getUserRoom(callerId)` — the CALLER's own room membership, never the
 * target room — so an outsider with no room at all gets rejected before the
 * target room is even touched. This test drives that path for real over a
 * live socket connection (not just the Jest unit around kickUser).
 */

async function makeGuest(browser: any, actor: string) {
  const ctx = await browser.newContext();
  const page: Page = await ctx.newPage();
  const { displayName } = await authAsGuest(ctx, page);
  return { ctx, page, actor, displayName };
}

test.describe('Security boundary', () => {
  // Each test creates its own room from this same local IP; serial avoids
  // tripping MAX_ROOMS_PER_IP (=3, server/config.js) under parallel workers.
  test.describe.configure({ mode: 'serial' });

  test('a user with no room membership cannot kick or change settings in someone else\'s room', async ({ browser }) => {
    test.setTimeout(60_000);

    const A = await makeGuest(browser, 'PlayerA');
    await A.page.goto('/index.html#rooms');
    await A.page.click('#btn-create');
    await A.page.click('#modal-confirm');
    await A.page.waitForURL(ROOM_URL_WITH_ID, { timeout: 15000 });
    const roomId = new URL(A.page.url()).searchParams.get('id');

    const B = await makeGuest(browser, 'PlayerB');
    await B.page.goto(`/room.html?id=${encodeURIComponent(roomId!)}`);
    await expect(B.page.locator('#room-id-nav')).not.toHaveText('', { timeout: 15000 });
    const bUserId = await B.page.evaluate(() => (window as any).RoomState.myUser.userId);

    // A separate authenticated guest with a ticket and no room membership.
    const origin = new URL(A.page.url()).origin;
    const outsiderSocket = ioClient(origin, await guestSocketOptions(origin));
    await new Promise<void>((resolve, reject) => {
      outsiderSocket.on('connect', () => resolve());
      outsiderSocket.on('connect_error', reject);
    });

    function emitAndWait(event: string, payload: any) {
      return new Promise((resolve) => {
        const onError = (d: any) => { cleanup(); resolve({ error: d.message }); };
        const onUpdated = () => { cleanup(); resolve({ unexpected: 'room:updated received' }); };
        function cleanup() {
          outsiderSocket.off('room:error', onError);
          outsiderSocket.off('room:updated', onUpdated);
        }
        outsiderSocket.on('room:error', onError);
        outsiderSocket.on('room:updated', onUpdated);
        outsiderSocket.emit(event, payload);
        setTimeout(() => { cleanup(); resolve({ timedOut: true }); }, 5000);
      });
    }

    const kickResult = await emitAndWait('room:kick', { userId: bUserId });
    expect((kickResult as any).error, 'kick from a non-member must be rejected with an error, not silently applied').toBeTruthy();

    const settingsResult = await emitAndWait('room:settings', { settings: { boardSize: 15 } });
    expect((settingsResult as any).error, 'settings change from a non-member must be rejected').toBeTruthy();

    // Confirm B is still actually in the room, untouched by the attack.
    await expect(B.page.locator('#room-id-nav')).not.toHaveText('', { timeout: 5000 });

    outsiderSocket.disconnect();
    await A.ctx.close();
    await B.ctx.close();
  });

  test('a chat message containing markup is escaped and never renders as a live tag', async ({ browser }) => {
    test.setTimeout(60_000);

    const A = await makeGuest(browser, 'PlayerA');
    await A.page.goto('/index.html#rooms');
    await A.page.click('#btn-create');
    await A.page.click('#modal-confirm');
    await A.page.waitForURL(ROOM_URL_WITH_ID, { timeout: 15000 });
    const roomId = new URL(A.page.url()).searchParams.get('id');

    const B = await makeGuest(browser, 'PlayerB');
    await B.page.goto(`/room.html?id=${encodeURIComponent(roomId!)}`);
    await expect(B.page.locator('#room-id-nav')).not.toHaveText('', { timeout: 15000 });

    const payload = '<img src=x onerror="window.__xss_fired = true">';
    await A.page.fill('#chat-input', payload);
    await A.page.click('#btn-send');

    await expect(B.page.locator('#chat-messages')).toContainText('<img', { timeout: 10000 });

    // The literal text must be visible (round-tripped through the escape
    // pipeline), and critically the script must never have executed — no
    // live <img> element in the DOM, and the onerror handler never fired.
    // Player photos (#659: PlayerPhoto, also the silhouette fallback) are the only images allowed here.
    const liveImgCount = await B.page.locator('#chat-messages img:not([data-player-photo])').count();
    expect(liveImgCount, 'chat markup must render as text, never as a live element').toBe(0);
    const xssFired = await B.page.evaluate(() => (window as any).__xss_fired === true);
    expect(xssFired, 'onerror handler must never execute').toBe(false);

    await A.ctx.close();
    await B.ctx.close();
  });
});
