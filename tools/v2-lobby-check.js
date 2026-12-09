#!/usr/bin/env node
'use strict';
/**
 * Real-browser pass for v2 Lobby/Home, Login, Rankings, and persistent DM/Notifications shell (F592, dev only).
 * Boots the real server in-process on a throwaway DB, drives two real members + multi-tab checks in Chromium.
 *
 *   npm --prefix client-v2 run build
 *   node tools/v2-lobby-check.js [--browser chromium] [--port 3107]
 */
const { boot, launch, poll, arg } = require('./v2-harness');

const kind = arg('--browser', 'chromium');
const report = { browser: kind, checks: {}, console: [] };
const check = (name, ok, detail) => { report.checks[name] = ok ? 'ok' : `FAIL ${JSON.stringify(detail ?? null)}`; };

async function registerViaUi(browser, url, watch, username, displayName) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  watch(page, username);
  await page.goto(`${url}/v2/login`);
  await page.waitForSelector('[data-testid=google-login]');
  await page.click('[data-testid=tab-register]');
  await page.fill('[data-testid=form-register] [name=username]', username);
  await page.fill('[data-testid=form-register] [name=displayName]', displayName);
  await page.fill('[data-testid=form-register] [name=password]', 'testpass123');
  await page.fill('[data-testid=form-register] [name=confirmPassword]', 'testpass123');
  await page.click('[data-testid=btn-register]');
  await page.waitForSelector('[data-testid=rooms-section]');
  const gvnUser = await page.evaluate(() => JSON.parse(localStorage.getItem('gvn_user') || 'null'));
  return { ctx, page, user: gvnUser };
}

async function main() {
  const srv = await boot({ port: Number(arg('--port', 3107)) });
  const browser = await launch(kind);
  const watch = (page, who) => {
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') report.console.push(`${who} ${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => report.console.push(`${who} pageerror: ${e.message}`));
    page.on('dialog', (d) => d.accept());
  };
  try {
    // 1. Signed-out public landing + Google OAuth link
    const anonCtx = await browser.newContext();
    const anon = await anonCtx.newPage(); watch(anon, 'anon');
    await anon.goto(`${srv.url}/v2/`);
    await anon.waitForSelector('[data-testid=public-landing]');
    check('signed-out public landing shown', await anon.isVisible('[data-testid=landing-guest]'));
    await anon.goto(`${srv.url}/v2/login`);
    await anon.waitForSelector('[data-testid=google-login]');
    check('google oauth link points to /api/auth/google', (await anon.getAttribute('[data-testid=google-login]', 'href')) === '/api/auth/google');
    await anonCtx.close();

    // 2. Register two real members via UI + check gvn_user parity
    const suffix = Date.now().toString(36);
    const A = await registerViaUi(browser, srv.url, watch, `alice_${suffix}`, 'Alice V2');
    const B = await registerViaUi(browser, srv.url, watch, `bob_${suffix}`, 'Bob V2');
    check('register UI creates session with gvn_user parity', !!(A.user?.userId && !A.user.isGuest && B.user?.userId));

    // 3. Create-room modal + live room list across tabs + search/filter
    await A.page.click('[data-testid=open-create-modal]');
    await A.page.waitForSelector('[data-testid=modal-create-room]');
    await A.page.selectOption('[data-testid=modal-create-room] select[name=winRule]', 'caro');
    await A.page.selectOption('[data-testid=modal-create-room] select[name=timerMode]', 'blitz');
    await A.page.click('[data-testid=modal-create-submit]');
    await A.page.waitForSelector('[data-testid=sit-1]');
    const createdRoomId = new URL(A.page.url()).searchParams.get('id');
    check('create-room modal creates room and enters it', !!createdRoomId, createdRoomId);

    // Alice sits, then navigates back to Home to verify active game banner
    await A.page.click('[data-testid=sit-1]');
    await B.page.click('[data-testid=rule-tab-caro]');
    check('live room list shows new caro room', await poll(async () => !!(await B.page.$(`[data-room-id="${createdRoomId}"]`)), true));
    await B.page.fill('[data-testid=rooms-search]', createdRoomId);
    check('room search filters to matching room', await poll(async () => (await B.page.$$('[data-room-id]')).length, 1));
    await B.page.fill('[data-testid=rooms-search]', '');

    await A.page.click('a.pnav__brand');
    await A.page.waitForSelector('[data-testid=active-game-banner]');
    check('active game banner shows seated room on Home', await A.page.isVisible('[data-testid=resume-my-game]'));
    await A.page.click('[data-testid=resume-my-game]');
    await A.page.waitForSelector('[data-testid=leave]');
    await A.page.click('[data-testid=leave]');
    await A.page.waitForSelector('[data-testid=rooms-section]');

    // 4. Online users mirror + persistent shell DM drawer across 2 tabs (F573)
    const A2 = await A.ctx.newPage(); watch(A2, 'A2');
    await A2.goto(`${srv.url}/v2/rankings`);
    await A2.waitForSelector('#rk-h1');

    // Bob clicks Alice in online roster → opens User Card → clicks DM → sends message
    await B.page.click('[data-testid=rule-tab-freestyle]');
    check('online roster lists Alice', await poll(async () => !!(await B.page.$(`[data-user-id="${A.user.userId}"]`)), true));
    await B.page.click(`[data-user-id="${A.user.userId}"]`);
    await B.page.waitForSelector('[data-testid=ucard-dm]');
    await B.page.click('[data-testid=ucard-dm]');
    await B.page.waitForSelector('[data-testid=dm-drawer]');
    await B.page.fill('.v2-dm__form input', 'xin chào <b>Alice</b>');
    await B.page.click('.v2-dm__form button[type=submit]');

    // Both Alice tabs receive the DM badge; A2 on /v2/rankings opens drawer and replies!
    check('DM reaches tab A on Home', await poll(async () => Number(await A.page.textContent('[data-testid=dm-badge]').catch(() => '0')) >= 1, true));
    check('DM reaches tab A2 on Rankings', await poll(async () => Number(await A2.textContent('[data-testid=dm-badge]').catch(() => '0')) >= 1, true));
    await A2.click('[data-testid=dm-toggle]');
    await A2.waitForSelector(`[data-testid="dm-thread-${B.user.userId}"]`);
    await A2.click(`[data-testid="dm-thread-${B.user.userId}"]`);
    check('DM renders safely decoded text on Rankings route', await poll(async () => (await A2.textContent('[data-testid=dm-log]') || '').includes('xin chào <b>Alice</b>'), true));
    await A2.fill('.v2-dm__form input', 'reply from rankings');
    await A2.click('.v2-dm__form button[type=submit]');
    check('DM reply arrives live at Bob', await poll(async () => (await B.page.textContent('[data-testid=dm-log]') || '').includes('reply from rankings'), true));
    await B.page.click('.v2-dm__close');
    await A2.click('.v2-dm__close');

    // 5. Challenge picker → toast on ALL tabs → Accept redirects only active tab + challenger
    await B.page.click('[data-testid=qm-challenge]');
    await B.page.waitForSelector('[data-testid=modal-challenge]');
    check('challenge picker lists online Alice', await poll(async () => (await B.page.textContent('[data-testid=modal-challenge]') || '').includes('Alice V2'), true));
    await B.page.click('[data-testid=modal-challenge] .v2-modal__pick');
    await B.page.click('[data-testid=modal-challenge] .v2-modal__acts .pbtn--primary');

    check('challenge toast reaches tab A', await poll(async () => !!(await A.page.$('[data-testid=toast-challenge]')), true));
    check('challenge toast reaches tab A2', await poll(async () => !!(await A2.$('[data-testid=toast-challenge]')), true));
    await A.page.click('[data-testid=toast-challenge] .pbtn--primary');
    check('accepting challenge navigates tab A to room', await poll(() => new URL(A.page.url()).pathname, '/v2/room'));
    check('challenger B auto-redirects into room', await poll(() => new URL(B.page.url()).pathname, '/v2/room'));
    check('sibling tab A2 stays on Rankings (no double redirect)', new URL(A2.url()).pathname === '/v2/rankings');

    // Leave challenge room cleanly
    await A.page.waitForSelector('[data-testid=leave]');
    await A.page.click('[data-testid=leave]');
    await B.page.waitForSelector('[data-testid=leave]');
    await B.page.click('[data-testid=leave]');
    await A.page.waitForSelector('[data-testid=qm-play]');
    await B.page.waitForSelector('[data-testid=qm-play]');

    // 6. Quick match pairs two players and redirects both into matched room
    await A.page.click('[data-testid=qm-play]');
    await B.page.click('[data-testid=qm-play]');
    check('quick match pairs and navigates both players to room',
      await poll(() => new URL(A.page.url()).pathname, '/v2/room', 10000)
      && await poll(() => new URL(B.page.url()).pathname, '/v2/room', 10000));

    // Close contexts
    await A.ctx.close();
    await B.ctx.close();

    const noise = /401 \(Unauthorized\)|404 \(Not Found\)/;
    report.console = report.console.filter((l) => !noise.test(l));
    check('no console errors', report.console.length === 0, report.console.slice(0, 5));
  } finally {
    await browser.close();
    srv.stop();
  }
}

main().catch((e) => check('harness', false, e && e.stack)).finally(() => {
  console.log(JSON.stringify(report, null, 2));
  process.exit(Object.values(report.checks).every((v) => v === 'ok') ? 0 : 1);
});
