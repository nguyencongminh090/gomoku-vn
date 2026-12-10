#!/usr/bin/env node
'use strict';
/**
 * Real-browser pass for F594 (v2 Replay). Real server on a throwaway DB,
 * two members, no mocks.
 *   npm --prefix client-v2 run build
 *   node tools/v2-replay-check.js [--browser chromium] [--port 3106]
 */
const { boot, launch, member, startGame, clickCell, poll, arg } = require('./v2-harness');

const kind = arg('--browser', 'chromium');
const report = { browser: kind, checks: {}, numbers: {}, console: [] };
const check = (name, ok, detail) => { report.checks[name] = ok ? 'ok' : `FAIL ${JSON.stringify(detail ?? null)}`; };
const engineState = (p) => p.getAttribute('[data-testid=engine]', 'data-state');

async function playAndFinish(srv, A, B) {
  await startGame(A.page, B.page, srv.url);
  const game = () => srv.game(A.user.userId);
  const gameId = game().gameId;
  const turnPage = () => (game().currentTurn === A.user.userId ? A.page : B.page);
  const move = async (x, y) => {
    const n = game().moveCount;
    await clickCell(turnPage(), x, y);
    return poll(() => game().moveCount, n + 1);
  };
  await move(7, 7);
  await move(8, 8);
  await move(7, 8);
  await move(8, 7);
  await move(7, 9);
  await B.page.click('[data-testid=act-resign]');
  await B.page.click('[data-testid=act-resign]');
  await A.page.waitForSelector('[data-testid=result]');
  await A.page.click('[data-testid=leave]');
  await poll(() => new URL(A.page.url()).pathname, '/v2/');
  await B.page.click('[data-testid=leave]');
  await poll(() => new URL(B.page.url()).pathname, '/v2/');
  return gameId;
}

async function clickReplayCell(page, x, y) {
  await page.waitForFunction(() => {
    const b = document.getElementById('replay-canvas')?.__gboard;
    return b && b.geo && b.interactive;
  });
  const pos = await page.evaluate(([cx, cy]) => {
    const svg = document.getElementById('replay-canvas');
    const g = svg.__gboard.geo;
    const r = svg.getBoundingClientRect();
    return {
      x: r.left + (g.m + (cx + 0.5) * 40 - g.vx) * (r.width / g.VW),
      y: r.top + (g.m + (cy + 0.5) * 40 - g.vy) * (r.height / g.VH),
    };
  }, [x, y]);
  await page.mouse.click(pos.x, pos.y);
}

async function main() {
  const srv = await boot({ port: Number(arg('--port', 3106)), leases: true });
  const browser = await launch(kind);
  const watch = (page, who) => {
    page.on('console', (m) => {
      if ((m.type() === 'error' || m.type() === 'warning') && !/404 \(Not Found\)/.test(m.text())) {
        report.console.push(`${who} ${m.type()}: ${m.text()}`);
      }
    });
    page.on('response', (r) => {
      if (r.status() >= 400 && !/\/api\/games\/missing_/.test(r.url())) {
        report.console.push(`${who} ${r.status()} ${r.url()}`);
      }
    });
    page.on('pageerror', (e) => report.console.push(`${who} pageerror: ${e.message}`));
    page.on('dialog', (d) => d.accept());
  };
  try {
    const A = await member(browser, srv.url, watch, 'alice');
    const B = await member(browser, srv.url, watch, 'bob');
    const a = A.page;

    const g1 = await playAndFinish(srv, A, B);
    const g2 = await playAndFinish(srv, A, B);
    check('two games saved', Boolean(g1 && g2 && g1 !== g2), { g1, g2 });

    // Open g1 from A's profile (verifies SPA link from profile → replay, same document).
    await a.goto(`${srv.url}/v2/u/${A.username}`);
    await a.waitForSelector('[data-testid=pf-content]');
    await a.evaluate(() => { window.__same = true; });
    await a.locator('.pf-opp').first().click();
    await a.waitForSelector('.pf-day');
    await a.locator('.pf-day').first().click();
    await a.waitForSelector('.pf-game a');
    await a.locator(`.pf-game a[href$="/replay/${g1}"]`).click();
    await a.waitForSelector('#view-replay');
    await a.waitForSelector('#rp-moves .rp-mv');
    check('profile → replay SPA transition without reload', await a.evaluate(() => window.__same === true && globalThis.crossOriginIsolated === true));
    check('imperative SVG board mounted', await a.evaluate(() => !!document.getElementById('replay-canvas')?.__gboard));
    check('move list and counter loaded', (await a.locator('#rp-moves .rp-mv').count()) === 5 && (await a.textContent('#move-counter')).includes('/ 5'));

    // Transport + keyboard + URL sync
    await a.click('#btn-next');
    await a.click('#btn-next');
    check('next buttons step moves and sync ?move=2', (await a.textContent('#move-counter')).trim().startsWith('2') && new URL(a.url()).searchParams.get('move') === '2');
    await a.keyboard.press('ArrowRight');
    check('keyboard ArrowRight steps move', (await a.textContent('#move-counter')).trim().startsWith('3'));
    await a.keyboard.press('Home');
    check('keyboard Home resets to 0', (await a.textContent('#move-counter')).trim().startsWith('0'));
    await a.keyboard.press('End');
    check('keyboard End jumps to last move', (await a.textContent('#move-counter')).trim().startsWith('5'));

    // Analysis variation + branch tick + delete branch
    await a.click('#btn-prev');
    await a.click('#btn-prev'); // at ply 3
    await a.click('#btn-analysis');
    check('analysis switch toggled on', (await a.getAttribute('#btn-analysis', 'aria-checked')) === 'true');
    await clickReplayCell(a, 10, 10);
    check('board click in analysis mode adds variation and tick', await poll(() => a.locator('#rp-moves .rp-var').count(), 1) && (await a.locator('#rp-ticks i').count()) === 1);
    await a.click('#btn-delete-branch');
    check('delete branch removes variation', await poll(() => a.locator('#rp-moves .rp-var').count(), 0));

    // Share (v1 has no export and no engine on a replay, #604 E4)
    await a.click('#rp-share');
    check('share shows toast', await poll(async () => !(await a.locator('#rp-toast').isHidden()), true));
    // Cheat report (pick the opponent's seat so the server doesn't reject self-report with 400)
    await a.click('#rr-open');
    const blackText = await a.textContent('#rr-black');
    await a.selectOption('#rr-side', blackText.includes('alice') ? 'WHITE' : 'BLACK');
    await a.fill('#rr-reason', 'test report');
    await a.click('#rr-submit');
    check('cheat report submitted', await poll(async () => /Đã gửi|sent/i.test(await a.textContent('#rr-msg')), true), await a.textContent('#rr-msg'));

    // Deep links + English prefix + missing game error
    for (const p of [`/v2/replay/${g1}`, `/en/v2/replay/${g1}?move=2`]) {
      const t = await A.ctx.newPage();
      watch(t, p);
      const r = await t.goto(srv.url + p);
      await t.waitForSelector('#rp-moves .rp-mv');
      check(`deep link ${p} → 200 & isolated`, r.status() === 200 && await t.evaluate(() => globalThis.crossOriginIsolated === true));
      await t.close();
    }
    const errPage = await A.ctx.newPage();
    watch(errPage, 'err');
    await errPage.goto(`${srv.url}/v2/replay/missing_game_xyz`);
    await errPage.waitForSelector('#view-replay.rp--error');
    check('missing game shows error alert', !(await errPage.locator('#rp-error').isHidden()));
    await errPage.close();

    check('console clean', report.console.length === 0, report.console);
  } finally {
    await browser.close();
    srv.stop();
  }
}

main().then(() => {
  console.log(JSON.stringify(report, null, 2));
  process.exit(Object.values(report.checks).every((v) => v === 'ok') ? 0 : 1);
}, (e) => {
  console.error(e);
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
});
