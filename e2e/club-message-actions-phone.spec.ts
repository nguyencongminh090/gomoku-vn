import { test, expect, type Browser, type Page, type BrowserContext } from './helpers/fixtures';
import { authAsMember } from './helpers/auth';

/**
 * #699: club chat message actions on a phone — ⋯, the 450 ms hold, the action / delete / report sheets and their focus,
 * which jsdom (no layout, no modal dialog, no touch) cannot check. SHOT_DIR=<dir> also writes screenshots.
 */
const PHONES = [{ width: 360, height: 640 }, { width: 390, height: 844 }];
const SHOTS = process.env.SHOT_DIR;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(350); // sheet transition
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function person(browser: Browser, name: string, viewport: { width: number; height: number }, phone: boolean) {
  const ctx = await browser.newContext(phone ? { viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // The first ticket request is answered 403 + sitekey by design when Turnstile is on.
    if (m.type() === 'error' && !(m.text().includes('403') && m.location().url.endsWith('/api/socket-ticket'))) errors.push(`${m.text()} ${m.location().url}`);
  });
  await authAsMember(ctx, page, name);
  return { ctx, page, errors };
}

async function post(page: Page, path: string, data: object = {}) {
  const res = await page.request.post(path, { data });
  expect(res.ok(), `POST ${path} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return res.json();
}

/** A club with an owner and a plain member, alternating messages (enough to scroll), both on the chat page. */
async function clubChat(browser: Browser, viewport: { width: number; height: number }, phone = true) {
  const owner = await person(browser, 'own', viewport, phone);
  const member = await person(browser, 'mem', viewport, phone);
  const { slug } = await post(owner.page, '/api/clubs', { name: `Nhom ${Date.now().toString(36)}` });
  await post(member.page, `/api/clubs/${slug}/join`);
  for (let i = 1; i <= 4; i++) {
    await post(owner.page, `/api/clubs/${slug}/messages`, { text: `Tin của chủ nhóm số ${i}, đủ dài để xuống dòng trên màn hình điện thoại hẹp.` });
    await post(member.page, `/api/clubs/${slug}/messages`, { text: `Tin của thành viên số ${i}, đủ dài để xuống dòng trên màn hình điện thoại hẹp.` });
  }
  for (const p of [owner.page, member.page]) {
    await p.goto(`/c/${slug}`);
    await expect(p.locator('.cb-chat__msg')).toHaveCount(8);
    expect(await p.evaluate(() => matchMedia('(hover: none), (pointer: coarse)').matches)).toBe(phone);
  }
  return { slug, owner, member };
}

const row = (page: Page, text: string) => page.locator('.cb-chat__msg', { hasText: text });
const more = (page: Page, text: string) => row(page, text).locator('.cb-tools__more');
const sheet = (page: Page) => page.locator('#cb-sheet-actions');
const item = (page: Page, act: string) => sheet(page).locator(`.cb-act[data-act="${act}"]`);

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

/** The control is wholly inside the viewport and is what a finger at its centre would hit. */
async function reachable(page: Page, selector: string) {
  const loc = page.locator(selector).first();
  await loc.evaluate((el) => el.scrollIntoView({ block: 'nearest' })); // a tall sheet scrolls; a half-visible button must too
  const hit = await loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { inside: r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, hit: el === at || el.contains(at), w: r.width, h: r.height };
  });
  expect(hit.inside, `${selector} inside the viewport`).toBe(true);
  expect(hit.hit, `${selector} not covered`).toBe(true);
  return hit;
}

/** The phone path: hold the row. On touch ⋯ is 1px-clipped until it has focus, so no finger can tap it first. */
async function openSheet(page: Page, text: string) {
  const at = await pointOn(page, text);
  const touch = await finger(page.context(), page);
  await touch.at(at.x, at.y);
  await expect(sheet(page)).toBeVisible();
  await touch.up();
  await page.waitForTimeout(100); // the click this lift produces in headless (no OS long-press there) has landed
}

type Touch = { at: (x: number, y: number) => Promise<void>; move: (x: number, y: number) => Promise<void>; up: () => Promise<void> };
async function finger(ctx: BrowserContext, page: Page): Promise<Touch> {
  const cdp = await ctx.newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Array<{ x: number; y: number }>) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return { at: (x, y) => send('touchStart', [{ x, y }]), move: (x, y) => send('touchMove', [{ x, y }]), up: () => send('touchEnd', []) };
}

/** A point on the message text of a row, scrolled so that a finger there really lands on that row. */
async function pointOn(page: Page, text: string) {
  const body = row(page, text).locator('.cb-chat__text');
  await body.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
  await page.waitForTimeout(100); // the scroll event must not cancel the hold that follows
  const b = (await body.boundingBox())!;
  const at = { x: b.x + Math.min(60, b.width / 2), y: b.y + b.height / 2 };
  const hit = await body.evaluate((el, p) => {
    const top = document.elementFromPoint(p.x, p.y);
    return el.closest('.cb-chat__msg')!.contains(top) ? 'row' : `${top?.tagName}#${top?.id}.${top?.className} at ${Math.round(p.x)},${Math.round(p.y)}`;
  }, at);
  expect(hit, `"${text}" is under the finger`).toBe('row');
  return at;
}

test.describe('club chat message actions, phone', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'CDP touch hold and clipboard permissions');
  test.use({ actionTimeout: 5000 });
  test.describe.configure({ timeout: 90_000 }); // two accounts, a club and a long walk through it

  for (const vp of PHONES) {
    test(`⋯ and the sheets at ${vp.width}x${vp.height}`, async ({ browser }) => {
      const { slug, owner, member } = await clubChat(browser, vp);
      const page = member.page;
      const size = `${vp.width}`;
      const mine = 'thành viên số 4';
      const theirs = 'chủ nhóm số 4';
      await noOverflow(page);
      await shot(page, `${size}-chat`);

      // Only ⋯ shows on touch. It is 1px-clipped until the row holds focus, so a finger reaches the sheet by holding.
      await expect(row(page, mine).locator('.cb-tools > :not(.cb-tools__more)').first()).toBeHidden();
      await more(page, mine).focus();
      const dots = await reachable(page, `.cb-chat__msg[data-id="${await row(page, mine).getAttribute('data-id')}"] .cb-tools__more`);
      console.log(`[699 ${size}] ⋯ focused ${dots.w}x${dots.h}`);
      await shot(page, `${size}-more-focused`);
      await more(page, mine).tap();
      await expect(item(page, 'edit')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(more(page, mine)).toBeFocused();

      // Esc and a backdrop tap both dismiss and give the focus back to ⋯.
      await openSheet(page, mine);
      await shot(page, `${size}-sheet-own`);
      for (const act of ['edit', 'copy', 'select', 'delete']) await reachable(page, `#cb-sheet-actions .cb-act[data-act="${act}"]`);
      await expect(item(page, 'report')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toHaveCount(0);
      await expect(more(page, mine)).toBeFocused();
      await openSheet(page, mine);
      await page.touchscreen.tap(vp.width / 2, 20);
      await expect(sheet(page)).toHaveCount(0);
      await expect(more(page, mine)).toBeFocused();

      // Copy.
      await openSheet(page, mine);
      await item(page, 'copy').tap();
      await expect(sheet(page)).toHaveCount(0);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(mine);

      // Select text: the selection survives the sheet closing.
      await openSheet(page, mine);
      await item(page, 'select').tap();
      await expect(sheet(page)).toHaveCount(0);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => String(getSelection()))).toContain(mine);
      await shot(page, `${size}-select`);
      await page.locator('.cl-day').first().tap(); // a tap elsewhere ends the selection; until then a hold is the browser's
      await expect(row(page, mine)).not.toHaveClass(/is-selecting/);

      // Edit: composer focused, filled, on screen; the save persists.
      await openSheet(page, mine);
      await item(page, 'edit').tap();
      const input = page.locator('#cb-chat-input');
      await expect(input).toBeFocused();
      await expect(input).toHaveValue(new RegExp(mine));
      await reachable(page, '#cb-chat-input');
      await shot(page, `${size}-edit`);
      await input.fill('Tin đã sửa trên điện thoại');
      await page.locator('#cb-chat-send').tap();
      await expect(row(page, 'Tin đã sửa trên điện thoại')).toHaveCount(1);
      await expect(page.locator('#cb-editbar')).toHaveCount(0);

      // Someone else's message: no edit, no delete for a plain member.
      await openSheet(page, theirs);
      await shot(page, `${size}-sheet-other`);
      await expect(sheet(page).locator('.cb-act')).toHaveCount(3);
      for (const act of ['copy', 'select', 'report']) await reachable(page, `#cb-sheet-actions .cb-act[data-act="${act}"]`);

      // Report: empty "other" shows its error, then a filled one is sent; a preset reason too.
      await item(page, 'report').tap();
      const report = page.locator('#cb-dlg-report');
      await expect(report).toBeVisible();
      await expect(report.locator('input:checked')).toBeFocused();
      await noOverflow(page);
      await shot(page, `${size}-report`);
      await report.locator('input[value="other"]').check();
      await report.locator('button[type="submit"]').tap();
      await expect(report.locator('#cb-report-error')).not.toBeEmpty();
      await reachable(page, '#cb-report-error');
      await reachable(page, '#cb-report-text');
      await reachable(page, '#cb-dlg-report button[type="submit"]');
      await shot(page, `${size}-report-other`);
      await report.locator('#cb-report-text').fill('Nội dung không phù hợp');
      await report.locator('button[type="submit"]').tap();
      await expect(report).toHaveCount(0);
      await expect(more(page, theirs)).toBeFocused();
      await openSheet(page, 'chủ nhóm số 3');
      await item(page, 'report').tap();
      await page.locator('#cb-dlg-report button[type="submit"]').tap();
      await expect(page.locator('#cb-dlg-report')).toHaveCount(0);

      // Delete: Cancel is focused and returns to ⋯; confirming focuses the composer.
      await openSheet(page, 'thành viên số 3');
      await item(page, 'delete').tap();
      await expect(page.locator('#cb-dlg-delete-cancel')).toBeFocused();
      await reachable(page, '#cb-dlg-delete-ok');
      await reachable(page, '#cb-dlg-delete-cancel');
      await shot(page, `${size}-delete`);
      await page.locator('#cb-dlg-delete-cancel').tap();
      await expect(more(page, 'thành viên số 3')).toBeFocused();
      await openSheet(page, 'thành viên số 3');
      await item(page, 'delete').tap();
      await page.locator('#cb-dlg-delete-ok').tap();
      await expect(row(page, 'thành viên số 3')).toHaveCount(0);
      await expect(input).toBeFocused();

      // The owner can delete a member's message.
      const boss = owner.page;
      await boss.goto(`/c/${slug}?r=1`);
      await openSheet(boss, 'thành viên số 2');
      await shot(boss, `${size}-sheet-staff`);
      await item(boss, 'delete').tap();
      await boss.locator('#cb-dlg-delete-ok').tap();
      await expect(row(boss, 'thành viên số 2')).toHaveCount(0);

      await noOverflow(page);
      expect([...member.errors, ...owner.errors]).toEqual([]);
    });

    test(`the hold at ${vp.width}x${vp.height}`, async ({ browser }) => {
      const { member } = await clubChat(browser, vp);
      const page = member.page;
      const touch = await finger(member.ctx, page);
      const low = 'thành viên số 4'; // the last row: the sheet opens over the finger

      // A long hold: opens once, stays open after the release, fires no item. Headless Chromium has no OS long-press, so
      // every lift here clicks; a real phone does that only up to its long-press delay.
      const p = await pointOn(page, low);
      await touch.at(p.x, p.y);
      await page.waitForTimeout(800);
      await touch.up();
      await page.waitForTimeout(300);
      await expect(sheet(page)).toBeVisible();
      await expect(page.locator('#cb-dlg-delete, #cb-dlg-report, #cb-editbar')).toHaveCount(0);
      await shot(page, `${vp.width}-hold`);
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toHaveCount(0);

      // Lifted the moment the sheet appears (still a "tap" to the browser): no item under the finger may fire.
      for (const text of [low, 'chủ nhóm số 4', 'thành viên số 3']) {
        const q = await pointOn(page, text);
        await touch.at(q.x, q.y);
        await sheet(page).waitFor();
        const under = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.cb-act')?.getAttribute('data-act') ?? 'none', [q.x, q.y]);
        await touch.up();
        await page.waitForTimeout(400);
        console.log(`[699 ${vp.width}] quick release over "${text}": item under the finger = ${under}`);
        await expect(page.locator('#cb-dlg-delete, #cb-dlg-report, #cb-editbar'), `nothing fired (${under})`).toHaveCount(0);
        await expect(sheet(page), `sheet still open (${under})`).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(sheet(page)).toHaveCount(0);
      }

      // Moving past 8 px cancels the hold.
      const m = await pointOn(page, low);
      await touch.at(m.x, m.y);
      for (let i = 1; i <= 6; i++) { await touch.move(m.x, m.y + i * 8); await page.waitForTimeout(16); }
      await page.waitForTimeout(700);
      await touch.up();
      await expect(sheet(page)).toHaveCount(0);
      expect(member.errors).toEqual([]);
    });
  }

  test('desktop: the ⋯ menu opens, and flips up on the last row', async ({ browser }) => {
    const { member } = await clubChat(browser, { width: 1280, height: 720 }, false);
    const page = member.page;
    const last = row(page, 'thành viên số 4');
    await last.hover();
    await last.locator('.cb-tools__more').click();
    const menu = page.locator('.cb-menu');
    await expect(menu).toHaveClass(/cb-menu--up/);
    await reachable(page, '.cb-menu .cb-act[data-act="delete"]');
    await reachable(page, '.cb-menu .cb-act[data-act="edit"]');
    await shot(page, 'desktop-menu-up');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(last.locator('.cb-tools__more')).toBeFocused();
    expect(member.errors).toEqual([]);
  });
});
