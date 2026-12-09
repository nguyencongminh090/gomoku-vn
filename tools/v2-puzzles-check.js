#!/usr/bin/env node
'use strict';
/**
 * Real-browser pass for F595 (v2 Puzzles: browse, play, mine, editor). Real server on a throwaway DB, no mocks.
 *   npm --prefix client-v2 run build
 *   node tools/v2-puzzles-check.js [--browser chromium] [--port 3107]
 * Prints one JSON report; exit 0 only when every check passed and the console had no errors.
 */
const { boot, launch, member, poll, arg } = require('./v2-harness');

const kind = arg('--browser', 'chromium');
const report = { browser: kind, checks: {}, console: [] };
const check = (name, ok, detail) => { report.checks[name] = ok ? 'ok' : `FAIL ${JSON.stringify(detail ?? null)}`; };

async function clickBoardCell(page, svgId, cx, cy) {
  await page.waitForFunction((id) => {
    const b = document.getElementById(id)?.__gboard;
    return !!(b && b.geo);
  }, svgId);
  const pos = await page.evaluate(([id, x, y]) => {
    const svg = document.getElementById(id);
    const g = svg.__gboard.geo;
    const r = svg.getBoundingClientRect();
    return {
      x: r.left + (g.m + (x + 0.5) * 40 - g.vx) * (r.width / g.VW),
      y: r.top + (g.m + (y + 0.5) * 40 - g.vy) * (r.height / g.VH),
    };
  }, [svgId, cx, cy]);
  await page.mouse.click(pos.x, pos.y);
}

async function main() {
  const srv = await boot({ port: Number(arg('--port', 3107)) });
  const browser = await launch(kind);
  const loadedChunks = new Set();
  const watch = (page, who) => {
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') report.console.push(`${who} ${m.type()}: ${m.text()}`); });
    page.on('response', (r) => {
      if (r.url().includes('/v2/assets/') && r.url().endsWith('.js')) loadedChunks.add(r.url().split('/').pop());
      if (r.status() >= 400) report.console.push(`${who} ${r.status()} ${r.url()}`);
    });
    page.on('pageerror', (e) => report.console.push(`${who} pageerror: ${e.message}`));
  };

  try {
    const A = await member(browser, srv.url, watch, 'author');
    const B = await member(browser, srv.url, watch, 'solver');
    const a = A.page;
    const b = B.page;

    // 1. Verify puzzle-editor chunk is NOT bundled in main shell or browse chunk.
    check('shell does not load puzzle-editor chunk', ![...loadedChunks].some((f) => f.startsWith('puzzles_editor-')), [...loadedChunks]);

    // SPA navigation to /v2/puzzles via nav link.
    await a.evaluate(() => { window.__spa = true; });
    await a.click('.pnav__links a[href="/v2/puzzles"]');
    await a.waitForSelector('#pz-h1');
    check('nav to /v2/puzzles without reload', await a.evaluate(() => window.__spa === true && location.pathname === '/v2/puzzles'));
    check('browse does not load puzzle-editor chunk', ![...loadedChunks].some((f) => f.startsWith('puzzles_editor-')), [...loadedChunks]);

    // 2. Navigate to Editor (/v2/puzzles/new) and verify lazy chunk loads now.
    await a.click('#pz-actions a[href="/v2/puzzles/new"]');
    await a.waitForSelector('#ed-view');
    await a.waitForFunction(() => !!document.getElementById('ed-canvas')?.__gboard?.geo);
    check('editor chunk lazy-loaded on demand', [...loadedChunks].some((f) => f.startsWith('puzzles_editor-')), [...loadedChunks]);

    // Place 2 alternating stones by clicking real SVG board cells.
    await clickBoardCell(a, 'ed-canvas', 7, 7);
    await clickBoardCell(a, 'ed-canvas', 8, 7);
    check('AUTO tool places alternating stones', await poll(() => a.evaluate(() => {
      const b = document.getElementById('ed-canvas')?.__gboard;
      return b?.board ? (b.board[7][7] === 1 && b.board[7][8] === 2) : false;
    }), true));

    // Unsaved edits guard: dismissing confirm blocks SPA navigation!
    let dialogSeen = false;
    a.once('dialog', async (d) => { dialogSeen = true; await d.dismiss(); });
    await a.click('.pnav__links a[href="/v2/puzzles"]');
    await a.waitForTimeout(200);
    check('unsaved guard warns and blocks SPA nav on cancel', dialogSeen && new URL(a.url()).pathname === '/v2/puzzles/new', { dialogSeen, path: new URL(a.url()).pathname });

    // Setup a clean winning position via live debounced import textarea: Black 4 in a row (H8..K8), White below (H7..K7).
    await a.fill('#ed-import', 'h8 h7 i8 i7 j8 j7 k8 k7');
    check('live debounced import updates board', await poll(() => a.evaluate(() => {
      const b = document.getElementById('ed-canvas')?.__gboard;
      return b?.board ? (b.board[7][7] === 1 && b.board[7][10] === 1 && b.board[8][7] === 2) : false;
    }), true));

    // Step 2: title, prompt, tag.
    await a.click('#ed-next');
    await a.waitForSelector('#ed-title:visible');
    await a.fill('#ed-title', 'E2E Open Four');
    await a.fill('#ed-prompt', 'Black to win immediately');
    await a.click('#ed-tags button:first-child');

    // Step 3: enter answer L8 and submit.
    await a.click('#ed-next');
    await a.waitForSelector('.pz-answer:visible');
    await a.fill('.pz-answer', 'L8');
    await a.click('#ed-submit');

    // Redirects cleanly to /v2/puzzles/mine without triggering unsaved confirm.
    check('editor submit redirects to /v2/puzzles/mine', await poll(() => new URL(a.url()).pathname, '/v2/puzzles/mine', 8000), a.url());
    await a.waitForSelector('#mn-list .pz-mine');
    check('mine page shows new pending puzzle & stat tile', (await a.textContent('#mn-list')).includes('E2E Open Four') && (await a.textContent('#mn-n-pending')) === '1');

    // 3. Inline rename on Mine page.
    await a.locator('#mn-list .pz-mine button', { hasText: /Đổi tên|Rename/ }).click();
    await a.fill('#mn-list input.pz-rename', 'E2E Renamed Four');
    await a.locator('#mn-list .pz-rename-form button').first().click();
    check('inline rename updates title', await poll(() => a.textContent('#mn-list').then((t) => t.includes('E2E Renamed Four')), true));

    // Open Edit mode from Mine and verify pre-filled title.
    await a.locator('#mn-list .pz-mine a', { hasText: /Sửa|Edit/ }).click();
    await a.waitForSelector('#ed-view');
    await a.click('#ed-tab-2');
    check('edit mode loads existing puzzle', (await a.inputValue('#ed-title')) === 'E2E Renamed Four');

    // Approve puzzle directly in the throwaway temp DB so B can browse and solve it.
    const { db } = require('../server/db/connection');
    const row = db.prepare('SELECT id FROM puzzles ORDER BY created_at DESC LIMIT 1').get();
    db.prepare("UPDATE puzzles SET status = 'approved' WHERE id = ?").run(row.id);

    // 4. Browse page as solver B.
    await b.goto(`${srv.url}/v2/puzzles`);
    await b.waitForSelector('#pz-shelves .pz-card');
    check('browse shelf lists approved puzzle', (await b.textContent('#pz-shelves')).includes('E2E Renamed Four'));
    check('hero continue CTA points to puzzle', (await b.getAttribute('#pz-continue', 'href')) === `/v2/puzzle/${row.id}`);

    // Filter by level (medium) switches to paged grid and updates URL query.
    await b.locator('#pz-levels button').nth(1).click();
    await b.waitForSelector('#pz-list .pz-card');
    check('level filter updates URL and grid', new URL(b.url()).searchParams.get('level') === 'medium' && (await b.locator('#pz-list .pz-card').count()) === 1);

    // 5. Play page: click card to open puzzle via SPA navigation.
    await b.evaluate(() => { window.__spaPlay = true; });
    await b.click('#pz-list .pz-card');
    await b.waitForSelector('#pz-view');
    await b.waitForFunction(() => !!document.getElementById('pz-canvas')?.__gboard?.geo);
    check('play page mounted via SPA with locked board', await b.evaluate(() => window.__spaPlay === true && document.getElementById('pz-canvas')?.__gboard?.interactive === false));

    // Clicking locked board does not place a stone.
    await clickBoardCell(b, 'pz-canvas', 3, 3);
    await b.waitForTimeout(100);
    check('locked board ignores clicks', await b.evaluate(() => document.getElementById('pz-canvas')?.__gboard?.board?.[3]?.[3] === 0));

    // Wrong answer A1 → wrong feedback + attempt logged (G8 would also complete 5-in-a-row!).
    await b.fill('#pz-input', 'A1');
    await b.click('#pz-submit');
    check('wrong move logs attempt and keeps board locked', await poll(() => b.evaluate(() => {
      const r = document.getElementById('pz-result');
      const h = document.querySelectorAll('#pz-history-list .pz-tag').length;
      return !!(r && !r.hidden && r.classList.contains('is-wrong') && h >= 1 && document.getElementById('pz-canvas')?.__gboard?.interactive === false);
    }), true));

    // Correct answer L8 → solved, study board unlocked, solver count updated.
    await b.fill('#pz-input', 'L8');
    await b.click('#pz-submit');
    check('correct move solves puzzle and unlocks study board', await poll(() => b.evaluate(() => {
      const r = document.getElementById('pz-result');
      const v = document.getElementById('pz-view');
      return !!(r && r.classList.contains('is-right') && v && v.classList.contains('is-open') && document.getElementById('pz-canvas')?.__gboard?.interactive === true);
    }), true));
    check('solvers list shows solver B', await poll(() => b.textContent('#pz-solvers-list').then((t) => t.includes('solver member')), true));

    // Free study click places stone; Reset clears it.
    await clickBoardCell(b, 'pz-canvas', 3, 3);
    check('unlocked board places study stone', await poll(() => b.evaluate(() => document.getElementById('pz-canvas')?.__gboard?.board?.[3]?.[3] !== 0), true));
    await b.click('#pz-reset');
    check('reset clears study stones', await poll(() => b.evaluate(() => document.getElementById('pz-canvas')?.__gboard?.board?.[3]?.[3] === 0), true));

    // Navigate away cleanly from play page.
    await b.click('.pz-back a');
    await b.waitForSelector('#pz-h1');
    check('route leave cleans up play board DOM', await b.evaluate(() => !document.getElementById('pz-canvas')));

    // 6. Deep links return 200 with COOP/COEP headers.
    for (const p of ['/v2/puzzles', '/v2/puzzles/mine', '/v2/puzzles/new', `/v2/puzzle/${row.id}`, '/en/v2/puzzles']) {
      const r = await b.goto(srv.url + p);
      const coep = r.headers()['cross-origin-embedder-policy'] || '';
      check(`deep link ${p} → 200 + COEP`, r.status() === 200 && coep.length > 0, { status: r.status(), coep });
    }

    check('console clean', report.console.length === 0, report.console);
  } finally {
    await browser.close();
    srv.stop();
  }
}

main().then(() => {
  console.log(JSON.stringify(report, null, 2));
  process.exit(Object.values(report.checks).every((v) => v === 'ok') ? 0 : 1);
}, (e) => { console.error(e); console.log(JSON.stringify(report, null, 2)); process.exit(1); });
