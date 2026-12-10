import { test, expect, Page } from './helpers/fixtures';
import { authAsGuest, authAsMember, seedSession } from './helpers/auth';
import { createRoom, joinRoom, sit, HOME_URL, LOGIN_URL } from './helpers/room';
import { UI_V2 } from './helpers/fixtures';

/**
 * TEST-MATRIX.md row 20 — single-session-per-user eviction (#68) & same-session
 * multi-tab support (F573):
 *   - Different sessionId (second device login) evicts ALL tabs of the old session
 *     (`session:kicked`, bouncing them to login.html with the alert banner).
 *   - Same sessionId (two tabs in the same BrowserContext — member or guest) stay
 *     live without kicking each other.
 *   - Opening the same live game in two tabs gives one tab control and renders the
 *     view-only "Play here" takeover banner on the other; a 3rd lobby tab is not
 *     dragged into the room; logging out closes every tab cleanly.
 */

test.describe('Session eviction & multi-tab (F573)', () => {
  test('logging in as the same user from a second connection evicts the first', async ({ browser }) => {
    test.fixme(UI_V2, '#599 e2e port: v2 loses the kicked notice and bounces a kicked member to the lobby');
    test.setTimeout(60_000);

    const ctxA = await browser.newContext();
    const pageA: Page = await ctxA.newPage();

    const { username, password } = await authAsMember(ctxA, pageA, 'qauser');

    await pageA.goto('/index.html#rooms');
    await expect(pageA.locator('#btn-create')).toBeVisible({ timeout: 15000 });
    await pageA.waitForTimeout(1500);

    const ctxB = await browser.newContext();
    const pageB: Page = await ctxB.newPage();
    const loginRes = await pageB.request.post('/api/auth/login', {
      data: { username, password },
    });
    expect(loginRes.ok(), 'login with the same credentials should succeed').toBeTruthy();
    await seedSession(ctxB, (await loginRes.json()).user);
    await pageB.goto('/index.html#rooms');
    await expect(pageB.locator('#btn-create')).toBeVisible({ timeout: 15000 });

    await pageA.waitForURL(LOGIN_URL, { timeout: 15000 });
    await expect(pageA.locator('#alert-banner')).toContainText('thiết bị khác', { timeout: 10000 });

    await pageB.waitForTimeout(1000);
    expect(pageB.url()).toContain('index.html');
    await expect(pageB.locator('#btn-create')).toBeVisible();

    await ctxA.close();
    await ctxB.close();
  });

  test('same session in two tabs stays live (member & guest); second device evicts BOTH tabs', async ({ browser }) => {
    test.fixme(UI_V2, '#599 e2e port: v2 loses the kicked notice and bounces a kicked member to the lobby');
    test.setTimeout(60_000);

    const ctxA = await browser.newContext();
    const tab1 = await ctxA.newPage();
    const { username, password } = await authAsMember(ctxA, tab1, 'mtab');

    await tab1.goto('/index.html#rooms');
    await expect(tab1.locator('#btn-create')).toBeVisible({ timeout: 15000 });

    // Second tab in the SAME browser context (same gvn_session cookie).
    const tab2 = await ctxA.newPage();
    await tab2.goto('/index.html#rooms');
    await expect(tab2.locator('#btn-create')).toBeVisible({ timeout: 15000 });
    await tab1.waitForTimeout(1500);

    // Neither tab kicked the other.
    expect(tab1.url()).toContain('index.html');
    expect(tab2.url()).toContain('index.html');

    // Second device login evicts BOTH tabs of ctxA.
    const ctxB = await browser.newContext();
    const pageB = await ctxB.newPage();
    const loginRes = await pageB.request.post('/api/auth/login', { data: { username, password } });
    expect(loginRes.ok()).toBeTruthy();
    await seedSession(ctxB, (await loginRes.json()).user);
    await pageB.goto('/index.html#rooms');
    await expect(pageB.locator('#btn-create')).toBeVisible({ timeout: 15000 });

    await Promise.all([
      tab1.waitForURL(LOGIN_URL, { timeout: 15000 }),
      tab2.waitForURL(LOGIN_URL, { timeout: 15000 }),
    ]);
    await expect(tab1.locator('#alert-banner')).toContainText('thiết bị khác', { timeout: 10000 });
    await expect(tab2.locator('#alert-banner')).toContainText('thiết bị khác', { timeout: 10000 });

    // Two guest tabs of the same browser session also stay live without kicking.
    const ctxG = await browser.newContext();
    const g1 = await ctxG.newPage();
    await authAsGuest(ctxG, g1, 'guestmt');
    await g1.goto('/index.html#rooms');
    await expect(g1.locator('#btn-create')).toBeVisible({ timeout: 15000 });
    const g2 = await ctxG.newPage();
    await g2.goto('/index.html#rooms');
    await expect(g2.locator('#btn-create')).toBeVisible({ timeout: 15000 });
    await g1.waitForTimeout(1200);
    expect(g1.url()).toContain('index.html');
    expect(g2.url()).toContain('index.html');

    await ctxA.close();
    await ctxB.close();
    await ctxG.close();
  });

  test('same game in two tabs: view-only banner + Play here takeover, 3rd lobby tab stays in lobby, logout closes sibling tab', async ({ browser }) => {
    test.setTimeout(90_000);

    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const tab1 = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    // Seed gvn_user once in localStorage (not via ctx.addInitScript) so logout's clearUser() sticks on login.html.
    const username = `ctrl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const regRes = await tab1.request.post('/api/auth/register', {
      data: { username, password: 'testpass123', displayName: `ctrl${Math.random().toString(36).slice(2, 6)}` },
    });
    expect(regRes.ok()).toBeTruthy();
    const { user: ctrlUser } = await regRes.json();
    await tab1.goto('/login.html');
    await tab1.evaluate((u) => {
      localStorage.setItem('gvn_user', JSON.stringify(u));
      localStorage.setItem('gomoku_click_mode', 'single');
    }, ctrlUser);
    await authAsGuest(ctxB, pageB, 'opp', { singleTap: true });

    const roomUrl = await createRoom(tab1, { wall: false });
    await joinRoom(pageB, roomUrl);
    await sit(tab1, 1);
    await sit(pageB, 2);

    await expect(tab1.locator('#start-modal-btn')).toBeVisible({ timeout: 15000 });
    await expect(pageB.locator('#start-modal-btn')).toBeVisible({ timeout: 15000 });
    await tab1.click('#start-modal-btn');
    await pageB.click('#start-modal-btn');
    await expect(tab1.locator('#game-canvas')).toBeVisible({ timeout: 15000 });

    // Open Tab 2 of ctxA on the SAME live room → view-only banner with "Chơi ở đây".
    const tab2 = await ctxA.newPage();
    await joinRoom(tab2, roomUrl);
    await expect(tab2.locator('#control-prompt-area .gtoast')).toBeVisible({ timeout: 15000 });
    await expect(tab2.locator('#control-prompt-area')).toContainText('Đang chơi ở tab khác');
    await expect(tab2.locator('#control-prompt-area [data-action="takeControl"]')).toHaveText('Chơi ở đây');
    await expect(tab2.locator('#game-controls')).toBeEmpty();
    expect(await tab1.locator('#control-prompt-area').innerText()).toBe('');

    // Verify EN translation on Tab 2 renders clean English (no raw dotted keys).
    await tab2.evaluate(() => (window as any).setLanguage('en'));
    await expect(tab2.locator('#control-prompt-area')).toContainText('Playing in another tab');
    await expect(tab2.locator('#control-prompt-area [data-action="takeControl"]')).toHaveText('Play here');
    await tab2.evaluate(() => (window as any).setLanguage('vi'));

    // Open Tab 3 on the lobby → must NOT be dragged into room.html while Tab 1/2 are in the room.
    const tab3 = await ctxA.newPage();
    await tab3.goto('/index.html#rooms');
    await expect(tab3.locator('#btn-create')).toBeVisible({ timeout: 15000 });
    await tab3.waitForTimeout(1500);
    expect(tab3.url()).toContain('index.html');

    // Tab 1 loses its connection: Tab 2 stands in, then Tab 1 reconnects and gets control back.
    await tab1.evaluate(() => (window as any).RoomClient.socket.io.engine.close());
    await expect(tab2.locator('#control-prompt-area')).toBeEmpty({ timeout: 10000 });
    await expect(tab2.locator('#control-prompt-area [data-action="takeControl"]')).toBeVisible({ timeout: 15000 });
    await expect(tab1.locator('#control-prompt-area')).toBeEmpty();
    await expect(tab1.locator('#game-controls')).not.toBeEmpty();

    // Click "Chơi ở đây" on Tab 2 → Tab 2 takes control, Tab 1 flips to view-only!
    await tab2.click('#control-prompt-area [data-action="takeControl"]');
    await expect(tab2.locator('#control-prompt-area')).toBeEmpty({ timeout: 10000 });
    await expect(tab2.locator('#game-controls')).not.toBeEmpty();
    await expect(tab1.locator('#control-prompt-area [data-action="takeControl"]')).toBeVisible({ timeout: 10000 });

    // Tab 2 (now controlling, Black to move) places a stone on the board centre; move lands!
    const box = await tab2.locator('#game-canvas').boundingBox();
    expect(box).not.toBeNull();
    await tab2.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect.poll(
      () => pageB.evaluate(() => (window as any).RoomState?.gameState?.moveCount ?? 0),
      { timeout: 10000 },
    ).toBe(1);

    // View-only Tab 1 clicking Leave leaves ONLY Tab 1 without forfeiting Tab 2's live game!
    await tab1.click('#btn-leave');
    await tab1.waitForURL(HOME_URL, { timeout: 15000 });
    expect(await tab2.evaluate(() => (window as any).RoomState?.gameState?.status)).toBe('ongoing');

    // Logging out in Tab 3 closes Tab 2 cleanly to login.html without the "another device" alert.
    await tab3.evaluate(async () => { await (window as any).GvnSession.logout(); });
    await tab2.waitForURL(LOGIN_URL, { timeout: 15000 });
    await expect(tab2.locator('#alert-banner')).not.toContainText('thiết bị khác');

    await ctxA.close();
    await ctxB.close();
  });
});
