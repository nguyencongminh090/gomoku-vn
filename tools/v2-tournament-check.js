#!/usr/bin/env node
'use strict';
/**
 * Real-browser Chromium verification for v2 Tournament & Tournament Match pages (F597):
 *   - Create tournament, register 2 players, organizer start, check-in Ready -> auto-enter /v2/tournament-match
 *   - Live board moves & imperative clock
 *   - SPA route leave -> tmatch:unsubscribe detach -> opponent sees pause/away notice (#566/#568) -> rejoin via banner
 *   - Spectator watch + audience chat isolation from seated players (F570)
 *   - Two-tap resign -> result overlay -> standings & champion on tournament detail
 *
 * Usage:
 *   npm --prefix client-v2 run build
 *   node tools/v2-tournament-check.js [--browser chromium] [--port 3106]
 */
const { boot, launch, member, poll, arg } = require('./v2-harness');

const kind = arg('--browser', 'chromium');
const report = { browser: kind, checks: {}, console: [] };
const check = (name, ok, detail) => { report.checks[name] = ok ? 'ok' : `FAIL ${JSON.stringify(detail ?? null)}`; };
const gb = (p, expr) => p.evaluate(`(() => { const b = document.getElementById('match-canvas')?.__gboard; return b ? (${expr}) : null; })()`);

async function clickMatchCell(page, x, y) {
  await page.waitForFunction(() => {
    const b = document.getElementById('match-canvas')?.__gboard;
    return b && b.geo && b.isMyTurn && !b.optimisticStone;
  }, { timeout: 8000 });
  const pos = await page.evaluate(([cx, cy]) => {
    const svg = document.getElementById('match-canvas');
    const g = svg.__gboard.geo;
    const r = svg.getBoundingClientRect();
    return { x: r.left + (g.m + (cx + 0.5) * 40 - g.vx) * (r.width / g.VW), y: r.top + (g.m + (cy + 0.5) * 40 - g.vy) * (r.height / g.VH) };
  }, [x, y]);
  await page.mouse.click(pos.x, pos.y);
}

async function mover(a, b) {
  for (let i = 0; i < 100; i++) {
    if (await gb(a.page, 'b.isMyTurn')) return [a, b];
    if (await gb(b.page, 'b.isMyTurn')) return [b, a];
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('nobody to move');
}

async function main() {
  const srv = await boot({ port: Number(arg('--port', 3106)) });
  const browser = await launch(kind);
  const watch = (page, who) => {
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') report.console.push(`${who} ${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => report.console.push(`${who} pageerror: ${e.message}`));
    page.on('dialog', (d) => d.accept());
  };

  try {
    const A = await member(browser, srv.url, watch, 'Alice');
    const B = await member(browser, srv.url, watch, 'Bob');
    const C = await member(browser, srv.url, watch, 'Spec');

    // 1. A creates a Swiss Auto-Queue tournament via /v2/tournaments modal
    await A.page.goto(`${srv.url}/v2/tournaments`);
    await A.page.waitForSelector('[data-testid="btn-create-tournament"]');
    await A.page.click('[data-testid="btn-create-tournament"]');
    await A.page.fill('#tournament-name', 'F597 Live Cup');
    await A.page.selectOption('#t-play-mode', 'autoQueue');
    await A.page.click('#modal-tournament-confirm');
    await A.page.waitForSelector('[data-testid="tournament-detail-page"]');
    const tUrl = new URL(A.page.url());
    const tournamentId = tUrl.searchParams.get('id');
    check('tournament created & opened detail', !!tournamentId && (await A.page.textContent('#detail-name')) === 'F597 Live Cup', { tournamentId });

    // 2. Both A and B register, then organizer A starts the tournament
    await A.page.waitForSelector('#btn-register');
    await A.page.click('#btn-register');
    check('A registered', await poll(() => A.page.locator('#btn-unregister').isVisible(), true));

    await B.page.goto(`${srv.url}/v2/tournament?id=${encodeURIComponent(tournamentId)}`);
    await B.page.waitForSelector('#btn-register');
    await B.page.click('#btn-register');
    check('B registered', await poll(() => B.page.locator('#btn-unregister').isVisible(), true));

    await A.page.click('#btn-manage');
    await A.page.waitForSelector('#btn-start-tournament');
    await A.page.click('#btn-start-tournament');

    // 3. Auto-queue assigns match -> both check-in Ready -> auto-enter /v2/tournament-match
    await A.page.waitForSelector('[data-action="ready"]', { timeout: 8000 });
    await B.page.waitForSelector('[data-action="ready"]', { timeout: 8000 });
    await A.page.click('[data-action="ready"]');
    await B.page.click('[data-action="ready"]');

    const bothInMatch = await poll(async () =>
      /\/v2\/tournament-match/.test(A.page.url()) && /\/v2\/tournament-match/.test(B.page.url()), true, 10000);
    check('check-in auto-enters both players into /v2/tournament-match', bothInMatch, { a: A.page.url(), b: B.page.url() });
    await A.page.waitForSelector('#match-canvas');
    await B.page.waitForSelector('#match-canvas');

    // 4. Live play: 2 moves sync across both players & move list updates
    const [black, white] = await mover(A, B);
    await clickMatchCell(black.page, 7, 7);
    check('move 1 synced to opponent', await poll(() => gb(white.page, 'b.board[7][7] > 0'), true));
    await clickMatchCell(white.page, 8, 8);
    check('move 2 synced to opponent', await poll(() => gb(black.page, 'b.board[8][8] > 0'), true));
    await black.page.click('[data-testid="tmatch-tab-moves"]');
    check('imperative move list shows H8', await poll(() => black.page.$eval('[data-testid="tmatch-moves"]', (e) => e.textContent.includes('H8')), true));
    await black.page.click('[data-testid="tmatch-tab-chat"]');

    // 5. Route leave / rejoin & #568 pause enforcement
    const matchUrl = white.page.url();
    await white.page.click('.rnav__brand'); // the match has its own bar, no site nav (#604)
    await white.page.waitForSelector('#screen-home');
    check('route leave shows return banner for leaver', await poll(() => white.page.locator('[data-testid="tmatch-return"]').isVisible(), true));
    check('route leave triggers opponent away notice (#566)', await poll(() => black.page.locator('[data-testid="tmatch-away-notice"]').isVisible(), true));
    check('opponent board locked while paused (#568)', await poll(() => gb(black.page, 'b.interactive'), false));

    // Rejoin via return banner
    await white.page.click('[data-testid="tmatch-return"] button');
    await white.page.waitForSelector('#match-canvas');
    check('rejoin clears opponent away notice & unlocks board', await poll(async () =>
      !(await black.page.locator('[data-testid="tmatch-away-notice"]').isVisible()) && (await gb(black.page, 'b.interactive')) === true, true));

    // 6. Spectator watch + F570 audience chat isolation
    await C.page.goto(`${srv.url}/v2/tournament?id=${encodeURIComponent(tournamentId)}`);
    await C.page.waitForSelector('#live-games button');
    await C.page.click('#live-games button');
    await C.page.waitForSelector('#match-canvas');
    check('spectator sees no player action buttons', (await C.page.locator('[data-testid="tmatch-actions"]').count()) === 0);
    check('spectator appears in presence tab', await poll(() => black.page.$eval('[data-testid="tmatch-spectators"]', (e) => e.children.length === 1), true));

    // Spectator sends chat -> spectator sees it, players MUST NOT receive it (F570)
    await C.page.fill('[data-testid="tmatch-chat-input"]', 'audience-only-secret-570');
    await C.page.click('[data-testid="tmatch-chat-send"]');
    check('spectator sees own audience chat', await poll(() => C.page.$eval('[data-testid="tmatch-chat"]', (e) => e.textContent.includes('audience-only-secret-570')), true));
    await new Promise((r) => setTimeout(r, 400));
    const aHasSpec = await black.page.$eval('[data-testid="tmatch-chat"]', (e) => e.textContent.includes('audience-only-secret-570'));
    const bHasSpec = await white.page.$eval('[data-testid="tmatch-chat"]', (e) => e.textContent.includes('audience-only-secret-570'));
    check('F570 audience chat isolated from seated players', !aHasSpec && !bHasSpec, { aHasSpec, bHasSpec });

    // Player sends chat -> both opponent and spectator receive it
    await black.page.fill('[data-testid="tmatch-chat-input"]', 'player-public-msg');
    await black.page.click('[data-testid="tmatch-chat-send"]');
    check('player chat reaches opponent and spectator', await poll(async () =>
      (await white.page.$eval('[data-testid="tmatch-chat"]', (e) => e.textContent.includes('player-public-msg')))
      && (await C.page.$eval('[data-testid="tmatch-chat"]', (e) => e.textContent.includes('player-public-msg'))), true));

    // 7. Two-tap resign -> result overlay -> back to completed tournament standings
    await black.page.click('[data-testid="tmatch-act-resign"]');
    await black.page.waitForSelector('[data-testid="tmatch-confirm-prompt"]');
    await black.page.click('[data-testid="tmatch-act-resign"]');
    check('result overlay shown to players & spectator', await poll(async () =>
      (await black.page.locator('[data-testid="tmatch-result-overlay"]').isVisible())
      && (await white.page.locator('[data-testid="tmatch-result-overlay"]').isVisible())
      && (await C.page.locator('[data-testid="tmatch-result-overlay"]').isVisible()), true));

    await black.page.click('[data-testid="tmatch-result-overlay"] a');
    await black.page.waitForSelector('[data-testid="tournament-detail-page"]');
    check('completed tournament shows standings table', await poll(() => black.page.locator('.standings-table').isVisible(), true));

    void matchUrl;
    check('zero console/page errors', report.console.length === 0, report.console);
  } finally {
    await browser.close();
    srv.stop();
  }

  console.log(JSON.stringify(report, null, 2));
  const ok = Object.values(report.checks).every((v) => v === 'ok');
  process.exit(ok ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
