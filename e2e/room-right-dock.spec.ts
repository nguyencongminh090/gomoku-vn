import { test, expect, Browser, Page } from './helpers/fixtures';
import { authAsGuest } from './helpers/auth';
import { createRoom, joinRoom, sitBoth } from './helpers/room';
import { cellPosition } from './helpers/board';
import { act, confirmAct } from './helpers/actions';

/** #658: desktop Room = board + right dock (mock B), and Focus Mode. */
const SIZES = [[1024, 768], [1366, 768], [1440, 900], [1873, 1003], [1920, 1080]] as const;

async function guest(browser: Browser, actor: string, reducedMotion: 'reduce' | 'no-preference' = 'reduce') {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion });
  const page = await ctx.newPage();
  const { user } = await authAsGuest(ctx, page, actor, { singleTap: true });
  return { ctx, page, id: user.userId };
}
const toggle = (p: Page) => p.getByTestId('dock-toggle');
const moves = (p: Page) => p.evaluate(() => (window as any).RoomState.gameState.moveHistory.map((m: any) => [m.x, m.y]));
async function start(a: Page, b: Page) {
  for (const p of [a, b]) await p.click('#start-modal-btn');
  for (const p of [a, b]) await p.waitForFunction(() => (window as any).RoomState?.gameState?.status === 'ongoing');
}
/** Whoever is to move clicks (x, y); both pages must end up with a stone on exactly that cell. */
async function play(ps: Array<{ page: Page; id: string }>, x: number, y: number) {
  const turn = await ps[0]!.page.evaluate(() => (window as any).RoomState.gameState.currentTurn);
  const me = ps.find((p) => p.id === turn)!;
  await me.page.locator('#game-canvas').click({ position: await cellPosition(me.page, x, y) });
  for (const p of ps) await expect.poll(async () => (await moves(p.page)).at(-1)).toEqual([x, y]);
}

test('dock layout, Focus Mode, clicks after recentring, requests, reconnect, rematch', async ({ browser }) => {
  test.setTimeout(120_000);
  const A = await guest(browser, 'A'); const B = await guest(browser, 'B'); const C = await guest(browser, 'C');
  const url = await createRoom(A.page, { wall: false });
  await joinRoom(B.page, url); await joinRoom(C.page, url);
  await toggle(A.page).click();
  await expect(A.page.locator('#rail')).toBeHidden();
  await expect(A.page.locator('#board-area-shell')).toHaveCSS('width', '1366px');
  await A.page.keyboard.press('Escape');
  await expect(A.page.locator('#rail')).toBeVisible();
  await sitBoth(A.page, B.page);
  await start(A.page, B.page);
  await play([A, B], 7, 7);

  for (const [width, height] of SIZES) {
    await A.page.setViewportSize({ width, height });
    const box = () => A.page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const [b, d, area] = [r('#game-canvas'), r('#rail'), r('#board-area-shell')];
      return { board: b.height, dock: d.width, dockRight: d.right, off: Math.abs(b.left + b.width / 2 - (area.left + area.width / 2)), overlap: b.right > d.left + 1, areaH: area.height, page: document.documentElement.scrollWidth };
    });
    // The board snaps to whole pixels per cell, so it may stop up to one cell row short of the full height.
    await expect.poll(async () => { const m = await box(); return m.areaH - m.board; }).toBeLessThan(22);
    let m = await box();
    expect(m).toMatchObject({ areaH: height - 56, dockRight: width, overlap: false, page: width });
    expect(m.dock).toBeLessThanOrEqual(Math.min(Math.max(320, 0.3 * width), 460) + 1);
    expect(m.off).toBeLessThan(2);
    const clocks = A.page.locator('#rail .seatcard__clock');
    const positions = await clocks.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
    expect(Math.abs(positions[0]! - positions[1]!) > 100, `${width} side by side`).toBe(width !== 1024);
    if (width === 1024) {
      await expect(clocks.first()).toHaveCSS('font-size', '30px');
    } else {
      const font = await clocks.first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(font).toBeCloseTo(width * 0.0285, 1);
    }
    const size = m.board;
    await toggle(A.page).click({ position: { x: 16, y: 5 } }); // near its top edge: the pressed state must not move it away
    await expect.poll(async () => (await box()).off).toBeLessThan(2);
    m = await box();
    expect(m).toMatchObject({ dock: 112, dockRight: width, overlap: false, board: size });
    await expect(A.page.locator('#rail .seatcard__clock:visible')).toHaveCount(2);
    await expect(A.page.locator('#rail button:visible, #rail input:visible, #rail .seatcard__name:visible')).toHaveCount(0);
    const gap = await clocks.evaluateAll(([a, b]) => b!.getBoundingClientRect().top - a!.getBoundingClientRect().bottom);
    expect(Math.abs(gap - 45)).toBeLessThan(2);
    await A.page.keyboard.press('Escape');
    await expect(A.page.locator('#chat-input')).toBeVisible();
  }

  // Off the Chat tab a player's line shows as a bubble, under both cards: never over a clock, in the stacked layout too.
  await A.page.getByTestId('tab-moves').click();
  for (const [width, height] of [[1366, 768], [1100, 900]] as const) {
    await A.page.setViewportSize({ width, height });
    await expect.poll(() => A.page.evaluate(() => Math.round(document.querySelector('#rail')!.getBoundingClientRect().right))).toBe(width);
    await B.page.fill('#chat-input', `bubble at ${width}`); await B.page.press('#chat-input', 'Enter');
    const bubble = A.page.getByTestId('bubble').filter({ hasText: `bubble at ${width}` });
    await expect(bubble).toBeInViewport({ ratio: 1 });
    expect(await bubble.evaluate((e) => Math.max(...[...document.querySelectorAll('.seatcard')].map((c) => c.getBoundingClientRect().bottom)) <= e.getBoundingClientRect().top), `${width}`).toBe(true);
  }

  // Clicks land on their cell in Focus Mode, for the players and not for the spectator.
  await A.page.setViewportSize({ width: 1366, height: 768 });
  await A.page.getByTestId('tab-moves').click();
  await toggle(A.page).click();
  await toggle(C.page).click();
  await play([A, B], 8, 7); await play([A, B], 0, 18); await play([A, B], 18, 0);
  await C.page.locator('#game-canvas').click({ position: await cellPosition(C.page, 3, 3) });
  await B.page.fill('#chat-input', 'while you focus'); await B.page.press('#chat-input', 'Enter');

  // A request is answerable without leaving Focus Mode.
  await confirmAct(B.page, 'doDrawOffer');
  const decline = A.page.locator('[data-action="doDrawDecline"]');
  for (const [width, height] of SIZES) {
    await A.page.setViewportSize({ width, height });
    await expect(decline).toBeInViewport({ ratio: 1 });
    const covers = await A.page.evaluate(() => {
      const [t, b, d] = ['[data-testid=offer-draw]', '#board-area-shell', '#rail'].map((s) => document.querySelector(s)!.getBoundingClientRect());
      const clocks = [...document.querySelectorAll('.seatcard__clock')].map((e) => e.getBoundingClientRect().bottom);
      return { board: t!.left < b!.right, dock: t!.right > d!.right, clocks: t!.top < Math.max(...clocks) };
    });
    expect(covers, `${width}x${height}`).toEqual({ board: false, dock: false, clocks: false });
  }
  await A.page.setViewportSize({ width: 1366, height: 768 });
  await decline.click();
  await expect(act(B.page, 'doDrawOffer')).toBeEnabled();

  // A dropped connection keeps the layout and the clocks; the moves are still there on reopening.
  await A.page.evaluate(() => (window as any).__gvnSharedClient.socket.io.engine.close());
  await A.page.waitForFunction(() => (window as any).__gvnSharedClient.socket.connected === false);
  await A.page.waitForFunction(() => (window as any).__gvnSharedClient.socket.connected === true, null, { timeout: 20_000 });
  await play([A, B], 9, 9);
  await toggle(A.page).click();
  await expect(A.page.getByTestId('tab-moves')).toHaveAttribute('aria-selected', 'true');
  await expect(A.page.locator('#moves-grid li')).toHaveCount(5);
  await A.page.getByTestId('tab-chat').click();
  await expect(A.page.locator('#chat-messages')).toContainText('while you focus');

  // The end of the game reopens the dock; the rematch starts with it open.
  await toggle(A.page).click();
  await confirmAct(B.page, 'doResign');
  await expect(A.page.getByTestId('result')).toBeVisible();
  await expect(toggle(A.page)).toHaveCount(0);
  await start(A.page, B.page);
  await expect(toggle(A.page)).toHaveAttribute('aria-expanded', 'true');
  await expect(A.page.getByTestId('dock-head')).toContainText('2');
  await play([A, B], 4, 4);
});

test('Renju opening keeps the dock open for the players; low time stays marked in Focus Mode; the column animates', async ({ browser }) => {
  test.setTimeout(90_000);
  const A = await guest(browser, 'A', 'no-preference'); const B = await guest(browser, 'B');
  const url = await createRoom(A.page, { wall: false });
  await joinRoom(B.page, url);
  await A.page.getByTestId('tab-settings').click();
  await A.page.getByTestId('set-board').selectOption('15');
  await A.page.getByTestId('set-rule').selectOption('renju');
  await A.page.getByTestId('set-opening').selectOption('taraguchi10');
  await B.page.getByTestId('tab-settings').click();
  await expect(B.page.getByTestId('settings-summary')).toContainText('Taraguchi');
  await sitBoth(A.page, B.page);
  await start(A.page, B.page);
  await expect(A.page.getByTestId('opening')).toBeVisible();
  for (const p of [A, B]) await expect(toggle(p.page)).toHaveCount(0);
  await A.page.evaluate(() => (window as any).__gvnSharedClient.emit('room:leave'));
  await A.page.waitForURL((u) => !u.pathname.startsWith('/room'));

  const url2 = await createRoom(A.page, { wall: false });
  await B.page.evaluate(() => (window as any).__gvnSharedClient.emit('room:leave'));
  await B.page.waitForURL((u) => !u.pathname.startsWith('/room'));
  await joinRoom(B.page, url2);
  await A.page.getByTestId('tab-settings').click();
  await A.page.getByTestId('set-timer').fill('15');
  await A.page.getByTestId('set-timer').press('Tab');
  await B.page.getByTestId('tab-settings').click();
  await expect(B.page.getByTestId('settings-summary')).toContainText('15 ');
  await sitBoth(A.page, B.page);
  await start(A.page, B.page);
  const widths = await A.page.evaluate(async () => {
    const main = document.querySelector('main.room')!; const seen = new Set<number>();
    (document.querySelector('#dock-toggle') as HTMLElement).click();
    const t0 = performance.now();
    while (performance.now() - t0 < 500) { seen.add(Math.round(parseFloat(getComputedStyle(main).gridTemplateColumns.split(' ')[1]!))); await new Promise(requestAnimationFrame); }
    return [...seen];
  });
  expect(widths.at(-1)).toBe(112);
  expect(widths.filter((w) => w > 112 && w < 460).length).toBeGreaterThan(2);
  const low = A.page.locator('.seatcard--low .seatcard__clock');
  await expect(low).toBeVisible({ timeout: 15_000 });
  expect(await low.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
});

test('concurrent requests stay below both Focus Mode clocks on short desktops', async ({ browser }) => {
  const A = await guest(browser, 'A'); const B = await guest(browser, 'B');
  await joinRoom(B.page, await createRoom(A.page, { wall: false }));
  await sitBoth(A.page, B.page);
  await start(A.page, B.page);
  await play([A, B], 7, 7);
  await play([A, B], 8, 7);
  await A.page.setViewportSize({ width: 1366, height: 650 });
  await toggle(A.page).click();
  await confirmAct(B.page, 'doDrawOffer');
  await act(B.page, 'doUndoRequest').click();
  const offers = A.page.locator('#game-toasts .gtoast:visible');
  await expect(offers).toHaveCount(2);
  const clock = A.page.locator('.seatcard--bottom .seatcard__clock');
  const bottom = await clock.evaluate((el) => el.getBoundingClientRect().bottom);
  expect(await offers.first().evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(bottom);
  await expect(offers.last()).toBeInViewport({ ratio: 1 });
  for (const kind of ['Undo', 'Draw']) {
    await A.page.locator(`[data-action="do${kind}Decline"]`).click();
  }
  await expect(offers).toHaveCount(0);
  await expect(toggle(A.page)).toHaveAttribute('aria-expanded', 'false');
});
