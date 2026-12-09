#!/usr/bin/env node
'use strict';
/**
 * Real-browser pass for the v2 room parity (F591, dev only): the real server on a throwaway DB, two guests.
 * Swap2 opening, chat, undo / draw / resign requests, score table, Renju forbidden cells, a Taraguchi-10 first step,
 * sounds from the controlling tab only. Build first:
 *
 *   npm --prefix client-v2 run build
 *   node tools/v2-room-check.js [--browser chromium] [--port 3105] [--shots <dir>]
 *
 * Prints one JSON report; exit 0 only when every check passed.
 */
const { boot, launch, guest, clickCell, poll, arg } = require('./v2-harness');

const kind = arg('--browser', 'chromium');
const shots = arg('--shots', null);
const report = { browser: kind, checks: {}, console: [] };
const check = (name, ok, detail) => { report.checks[name] = ok ? 'ok' : `FAIL ${JSON.stringify(detail ?? null)}`; };
const gb = (p, expr) => p.evaluate(`(() => { const b = document.getElementById('game-canvas').__gboard; return ${expr}; })()`);
const status = (p) => p.getAttribute('.v2-room', 'data-status');

/** Count v1 AudioManager calls without playing anything. */
const spySounds = (p) => p.evaluate(() => {
  const a = window.audioManager; a.__n = { move: 0, win: 0, lose: 0, tick: 0 };
  a.playMoveSound = () => { a.__n.move++; }; a.playWinSound = () => { a.__n.win++; };
  a.playLoseSound = () => { a.__n.lose++; }; a.playTimerTickSound = () => { a.__n.tick++; };
});
const sounds = (p) => p.evaluate(() => ({ ...window.audioManager.__n }));

async function setSetting(p, testid, value) {
  await p.click('[data-testid=tab-settings]');
  await p.selectOption(`[data-testid=${testid}]`, value);
  await poll(() => p.$eval(`[data-testid=${testid}]`, (e) => e.value), value);
}

/** Whichever page may click the board now. */
async function mover(a, b) {
  for (let i = 0; i < 100; i++) {
    if (await gb(a.page, 'b.isMyTurn')) return [a, b];
    if (await gb(b.page, 'b.isMyTurn')) return [b, a];
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('nobody to move');
}

async function rematch(a, b) {
  for (const p of [a.page, b.page]) { await p.waitForSelector('[data-testid=ready]'); await p.click('[data-testid=ready]'); }
  for (const p of [a.page, b.page]) await p.waitForSelector('.v2-room[data-status=ongoing]');
}

async function main() {
  const srv = await boot({ port: Number(arg('--port', 3105)) });
  const browser = await launch(kind);
  const watch = (page, who) => {
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') report.console.push(`${who} ${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => report.console.push(`${who} pageerror: ${e.message}`));
    page.on('dialog', (d) => d.accept());
  };
  const shot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${kind}-${name}.png` }); };
  try {
    const A = await guest(browser, srv.url, watch, 'A');
    const B = await guest(browser, srv.url, watch, 'B');

    // ── Swap2: host turns it on before anyone sits, then a real opening ──
    await A.page.click('[data-testid=create]');
    await A.page.waitForSelector('[data-testid=sit-1]');
    await setSetting(A.page, 'set-opening', 'swap2');
    check('host settings reach the server', await poll(() => srv.io && A.page.$eval('[data-testid=set-opening]', (e) => e.value), 'swap2'));
    await A.page.click('[data-testid=tab-chat]');
    const u = new URL(A.page.url());
    const roomPath = u.pathname + u.search;
    await A.page.click('[data-testid=sit-1]');
    await B.page.goto(srv.url + roomPath);
    await B.page.click('[data-testid=sit-2]');
    await A.page.click('[data-testid=ready]');
    await B.page.click('[data-testid=ready]');
    for (const p of [A.page, B.page]) await p.waitForSelector('.v2-room[data-status=ongoing]');
    await spySounds(A.page); await spySounds(B.page);
    check('swap2 opening shown', await poll(async () => !!(await A.page.$('[data-testid=opening]')) && !!(await B.page.$('[data-testid=opening]')), true));
    const [first, second] = await mover(A, B);
    for (const [x, y] of [[7, 7], [8, 8], [7, 8]]) await clickCell(first.page, x, y);
    check('three opening stones placed', await poll(() => gb(second.page, 'b.board.flat().filter(Boolean).length'), 3));
    await second.page.waitForSelector('[data-testid=choice-white]');
    check('clocks run in the opening', !!(await first.page.$('[data-testid=clock-black]')) && !!(await first.page.$('[data-testid=clock-white]')));
    await shot(second.page, 'swap2-choice');
    await second.page.click('[data-testid=choice-white]');
    check('opening resolved to play', await poll(async () => !(await A.page.$('[data-testid=opening]')) && !!(await A.page.$('[data-testid=act-resign]')), true));
    check('pieces on seat cards', await poll(() => A.page.$$eval('.v2-seat__piece', (e) => e.length), 2));
    // swap2 choice "white": the second player is White, so the first player (Black) moves next.
    // Swap2 "go white": the second player takes White, and White (2 black + 1 white on the board) moves next.
    // `black` / `white` below = the side to move first / second from here on (names kept short).
    const [black, white] = await mover(A, B);
    check('chooser plays white and moves next', black === second, { next: black === A ? 'A' : 'B' });

    // ── Chat: text stays text, both sides see it ──
    await white.page.fill('[data-testid=chat-input]', 'xin chào <b>x</b>');
    await white.page.click('[data-testid=chat-send]');
    check('chat delivered as text', await poll(() => black.page.$eval('[data-testid=chat]', (e) => e.textContent.includes('xin chào <b>x</b>') && !e.querySelector('li b b')), true));
    // The profanity filter (lazy chunk, v1 CJS file) is fetched on focus and masks the next message.
    await white.page.focus('[data-testid=chat-input]');
    await white.page.waitForResponse((r) => /profanity-filter/.test(r.url())).catch(() => null);
    await new Promise((r) => setTimeout(r, 300));
    await white.page.evaluate(() => {
      const c = window.__gvnSharedClient; const orig = c.emitAck.bind(c);
      c.emitAck = (ev, d, ...rest) => { if (ev === 'chat:message') (window.__chatSent ||= []).push(d.text); return orig(ev, d, ...rest); };
    });
    await white.page.fill('[data-testid=chat-input]', 'đồ ngu');
    await white.page.click('[data-testid=chat-send]');
    await poll(() => black.page.$eval('[data-testid=chat]', (e) => e.textContent.includes('đồ *')), true);
    // Masked before it leaves the browser (the server may mask too, so look at the sent frame).
    const sentChat = await white.page.evaluate(() => window.__chatSent || []);
    check('profanity filter masks a message client-side', sentChat.length === 1 && sentChat[0] === 'đồ ***', sentChat);

    // ── Sounds: own move once at the click, the opponent's on arrival ──
    const s0 = [await sounds(black.page), await sounds(white.page)];
    await clickCell(black.page, 3, 3);
    await poll(() => gb(white.page, 'b.board[3][3] > 0'), true);
    const s1 = [await sounds(black.page), await sounds(white.page)];
    check('move sound: one each side', s1[0].move - s0[0].move === 1 && s1[1].move - s0[1].move === 1, { s0, s1 });

    // ── Undo request: white asks after its own move, black accepts ──
    await clickCell(white.page, 12, 12);
    await poll(() => gb(black.page, 'b.board[12][12] > 0'), true);
    await white.page.click('[data-testid=act-undo]');
    await black.page.waitForSelector('[data-testid=offer-undo]');
    check('own undo request shows waiting', await poll(async () => !!(await white.page.$('[data-testid=waiting-undo]')), true));
    await black.page.click('[data-testid=offer-undo] .pbtn--primary');
    check('undo applied on both boards', await poll(async () => (await gb(black.page, 'b.board[12][12]')) === 0 && (await gb(white.page, 'b.board[12][12]')) === 0, true));

    // ── Draw: two taps, declined ──
    await clickCell(white.page, 12, 11);
    await white.page.click('[data-testid=act-draw]');
    check('draw needs a second tap', !!(await white.page.$('[data-testid=confirm-prompt]')) && !(await black.page.$('[data-testid=offer-draw]')));
    await white.page.click('[data-testid=act-draw]');
    await black.page.waitForSelector('[data-testid=offer-draw]');
    await black.page.click('[data-testid=offer-draw] .pbtn:not(.pbtn--primary)');
    check('draw declined clears both', await poll(async () => !(await black.page.$('[data-testid=offer-draw]')) && !(await white.page.$('[data-testid=waiting-draw]')), true));

    // ── View-only sibling tab: no actions, silent ──
    const view = await black.ctx.newPage();
    watch(view, 'black-tab2');
    await view.goto(srv.url + roomPath);
    await view.waitForSelector('.v2-room[data-status=ongoing]');
    await spySounds(view);
    const viewOnly = await poll(async () => (await view.getAttribute('.v2-room', 'data-controlling')) === 'false' || (await black.page.getAttribute('.v2-room', 'data-controlling')) === 'false', true);
    const [ctl, ro] = (await view.getAttribute('.v2-room', 'data-controlling')) === 'false' ? [black.page, view] : [view, black.page];
    check('one tab controls, the other is view-only', viewOnly);
    check('view-only tab shows no action tiles', !(await ro.$('[data-testid=act-resign]')) && !!(await ro.$('[data-testid=take-control]')));
    await spySounds(ro); await spySounds(ctl);
    await clickCell(ctl, 2, 2).catch(() => {});
    if (await poll(() => gb(ctl, 'b.board[2][2]'), 0, 300)) await ctl.waitForFunction(() => document.getElementById('game-canvas').__gboard.isMyTurn);
    await poll(() => gb(white.page, 'b.board[2][2] > 0'), true);
    await clickCell(white.page, 13, 13);
    await poll(() => gb(ro, 'b.board[13][13] > 0'), true);
    const [sc, sr] = [await sounds(ctl), await sounds(ro)];
    check('only the controlling tab plays sounds', sc.move >= 1 && sr.move === 0, { sc, sr });
    await view.close();
    await poll(() => black.page.getAttribute('.v2-room', 'data-controlling'), 'true', 4000);
    if ((await black.page.getAttribute('.v2-room', 'data-controlling')) !== 'true') { await black.page.click('[data-testid=take-control]'); await poll(() => black.page.getAttribute('.v2-room', 'data-controlling'), 'true'); }

    // ── Resign: two taps; result, win/lose sound, score table ──
    await spySounds(black.page); await spySounds(white.page);
    await white.page.click('[data-testid=act-resign]');
    await white.page.click('[data-testid=act-resign]');
    check('resign ends the game', await poll(() => status(black.page), 'finished') && await poll(() => status(white.page), 'finished'));
    check('win / lose sounds', (await sounds(black.page)).win === 1 && (await sounds(white.page)).lose === 1, [await sounds(black.page), await sounds(white.page)]);
    await A.page.click('[data-testid=tab-people]');
    check('score table after a result', await poll(() => A.page.$$eval('[data-testid=score] tr', (r) => r.length), 2));
    await shot(A.page, 'score');

    // ── Renju 15×15: Black sees the double-three it may not play ──
    await setSetting(A.page, 'set-board', '15');
    await setSetting(A.page, 'set-rule', 'renju');
    await setSetting(A.page, 'set-opening', 'none');
    await B.page.click('[data-testid=tab-settings]');
    check('guest reads the settings summary', await poll(async () => !!(await B.page.$('[data-testid=settings-summary]')), true));
    await rematch(A, B);
    const [rb, rw] = await mover(A, B);
    const blackMoves = [[5, 7], [6, 7], [7, 5], [7, 6]]; const whiteMoves = [[0, 0], [2, 0], [4, 0], [6, 0]];
    for (let i = 0; i < 4; i++) {
      await clickCell(rb.page, ...blackMoves[i]);
      await poll(() => gb(rw.page, `b.board[${blackMoves[i][1]}][${blackMoves[i][0]}]`), 1);
      await clickCell(rw.page, ...whiteMoves[i]);
      await poll(() => gb(rb.page, `b.board[${whiteMoves[i][1]}][${whiteMoves[i][0]}]`), 2);
    }
    check('renju forbidden cell shown to black', await poll(() => gb(rb.page, 'b.forbidden.some((c) => c.x === 7 && c.y === 7)'), true));
    check('white sees no forbidden cells', (await gb(rw.page, 'b.forbidden.length')) === 0);
    await shot(rb.page, 'renju-forbidden');
    await rb.page.click('[data-testid=act-resign]'); await rb.page.click('[data-testid=act-resign]');
    await poll(() => status(A.page), 'finished');

    // ── Taraguchi-10: first step = the centre stone ──
    await setSetting(A.page, 'set-opening', 'taraguchi10');
    await rematch(A, B);
    check('renju opening controls', await poll(async () => !!(await A.page.$('.v2-opening .swap2-hint')) && !!(await B.page.$('.v2-opening .swap2-hint')), true));
    const [tp, to] = await mover(A, B);
    await clickCell(tp.page, 7, 7);
    check('taraguchi centre stone placed', await poll(() => gb(to.page, 'b.board[7][7]'), 1));
    await shot(tp.page, 'taraguchi');
  } catch (e) {
    report.error = e.stack || String(e);
  } finally {
    await browser.close();
    srv.stop();
  }
  const ok = !report.error && Object.values(report.checks).every((v) => v === 'ok');
  console.log(JSON.stringify(report, null, 1));
  process.exit(ok ? 0 : 1);
}

main();
