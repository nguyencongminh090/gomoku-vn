#!/usr/bin/env node
'use strict';
/**
 * Real-browser pass for the v2 SPA prototype (F580, dev only). Boots the real server in-process on its own port with
 * a throwaway DB, then checks the pass criteria of features/v2-architecture/planning.md. Build first:
 *
 *   npm --prefix client-v2 run build
 *   node tools/v2-browser-check.js [--browser chromium|firefox|webkit] [--port 3104] [--shots <dir>]
 *
 * Needs the #406 engine build (server/engine-files/<id>/ or ENGINE_FILES_DIR). Installed browsers only.
 * Prints one JSON report; exit 0 only when every check passed. Headless desktop engines: not a phone, and WebKit here
 * is not Safari on iOS.
 */
const { boot, launch, guest, member, startGame, clickCell, poll, arg } = require('./v2-harness');

const kind = arg('--browser', 'chromium');
const shots = arg('--shots', null);
const report = { browser: kind, checks: {}, numbers: {}, console: [] };
const check = (name, ok, detail) => { report.checks[name] = ok ? 'ok' : `FAIL ${JSON.stringify(detail ?? null)}`; };
const iso = (p) => p.evaluate(() => globalThis.crossOriginIsolated === true);
const status = (p) => p.getAttribute('.v2-room', 'data-status');
// The lab has no nav link (v1 has no such page, #604): an in-app navigation, as the router does it.
const toLab = (p) => p.evaluate(() => { history.pushState(null, '', '/v2/lab'); dispatchEvent(new PopStateEvent('popstate')); });
const seatPresence = (p, n) => p.getAttribute(`[data-testid=seat-${n}]`, 'data-presence');
const engineState = (p) => p.getAttribute('[data-testid=engine]', 'data-state');

async function main() {
  const srv = await boot({ port: Number(arg('--port', 3104)), leases: true });
  const browser = await launch(kind);
  const watch = (page, who) => {
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') report.console.push(`${who} ${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => report.console.push(`${who} pageerror: ${e.message}`));
    page.on('dialog', (d) => d.accept());
  };
  const shot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${kind}-${name}.png` }); };
  try {
    // ── Isolation: first load, client-side navigation, deep links, English prefix ──
    const A = await guest(browser, srv.url, watch, 'A');
    check('isolated on first load', await iso(A.page));
    await A.page.evaluate(() => { window.__sameDocument = true; });
    await A.page.click('a[href$="/v2/rankings"]');
    await A.page.waitForSelector('#rk-h1');
    check('isolated after SPA navigation, same document', await iso(A.page) && await A.page.evaluate(() => window.__sameDocument === true));
    for (const p of ['/v2', '/v2/rankings?category=caro', '/v2/lab', '/en/v2/rankings', '/v2/nope']) {
      const t = await A.ctx.newPage();
      await t.goto(srv.url + p);
      await t.waitForSelector('.pnav');
      check(`isolated on deep link ${p}`, await iso(t));
      await t.close();
    }

    // ── Engine on the lab page ──
    await toLab(A.page);
    await A.page.click('[data-testid=engine-run]');
    await A.page.waitForSelector('[data-testid=engine-result]', { timeout: 60000 });
    const run = await A.page.$eval('[data-testid=engine-result]', (e) => ({ variant: e.dataset.variant, threads: Number(e.dataset.threads), text: e.innerText }));
    report.numbers.engine = run;
    check('multi-thread build really runs', run.variant === 'multi' && run.threads > 1, run);
    check('one lease on the server', srv.leases().length === 1, srv.leases().length);
    const workers = () => A.page.workers().length;
    report.numbers.workersWhileReady = workers();
    await shot(A.page, 'lab');

    // Second tab: refused, then takes over; the first tab lets go.
    const A2 = await A.ctx.newPage(); watch(A2, 'A2');
    await A2.goto(`${srv.url}/v2/lab`);
    await A2.click('[data-testid=engine-run]');
    await A2.waitForSelector('[data-testid=engine-take]');
    check('second tab refused while the first holds the engine', await engineState(A.page) === 'ready' && await engineState(A2) === 'idle');
    await A2.click('[data-testid=engine-take]');
    await A2.waitForSelector('[data-testid=engine-result]', { timeout: 60000 });
    check('takeover moves the engine', await poll(() => engineState(A.page), 'disposed') && srv.leases().length === 1, srv.leases().length);
    await A2.click('a[href$="/v2/rankings"]');
    check('leaving the route releases the lease', await poll(() => srv.leases().length, 0), srv.leases().length);
    if (kind !== 'webkit') check('leaving the route ends every worker', await poll(() => A2.workers().length, 0), A2.workers().length);
    check('first tab can start it again', await (async () => {
      await A.page.click('[data-testid=engine-run]');
      return poll(() => engineState(A.page), 'ready', 60000);
    })());
    // Leave while it is still loading: nothing may survive.
    await A.page.click('[data-testid=engine-off]');
    await A.page.click('[data-testid=engine-run]');
    await A.page.click('a[href$="/v2/rankings"]');
    await A.page.waitForTimeout(1500); // Chromium lists terminated pthread workers for up to ~2 s, hence the poll
    check('leaving during load leaves no lease and no worker', srv.leases().length === 0 && (kind === 'webkit' || await poll(workers, 0)), { l: srv.leases().length, w: workers() });
    // The socket drops: the lease dies with it, a new one is asked for after the reconnect.
    await toLab(A.page);
    await A.page.click('[data-testid=engine-run]');
    await poll(() => engineState(A.page), 'ready', 60000);
    const lease1 = srv.leases()[0].id;
    await A.page.evaluate(() => window.__gvnSharedClient.socket.io.engine.close());
    check('new lease after a reconnect', await poll(() => srv.leases().length === 1 && srv.leases()[0].id !== lease1, true, 20000));
    await poll(() => engineState(A.page), 'ready', 60000);
    await A.page.click('[data-testid=engine-off]');

    // ── Two tabs do not kick each other ──
    check('two tabs stay connected', srv.sockets(A.user.userId) === 2 && await A2.evaluate(() => window.__gvnSharedClient.socket.connected), srv.sockets(A.user.userId));
    await A2.close();

    // ── Casual game: moves, absence by route, reconnect, control, engine refusal ──
    const B = await guest(browser, srv.url, watch, 'B');
    const { roomPath } = await startGame(A.page, B.page, srv.url);
    check('game starts in both tabs', await status(A.page) === 'ongoing' && await status(B.page) === 'ongoing');
    const game = () => srv.game(A.user.userId);
    const turnPage = () => (game().currentTurn === A.user.userId ? A.page : B.page);
    const move = async (x, y) => { const n = game().moveCount; await clickCell(turnPage(), x, y, game().boardSize); return poll(() => game().moveCount, n + 1); };
    const firstMoves = [await move(7, 7), await move(8, 8), await move(7, 8)];
    check('moves from both sides', firstMoves.every(Boolean), { firstMoves, moves: game().moveHistory });
    await shot(A.page, 'room');

    const enginePerm = () => A.page.evaluate(() => new Promise((r) => window.__gvnSharedClient.socket.emit('engine:request', { purpose: 'analysis', gameId: 'lab', variant: 'multi' }, r)));
    const perm = await enginePerm();
    check('no lease during a live game', perm.code === 'ENGINE_IN_LIVE_GAME', perm);
    const A3 = await A.ctx.newPage(); watch(A3, 'A3');
    await A3.goto(`${srv.url}/v2/lab`);
    await A3.click('[data-testid=engine-run]');
    check('no lease during a live game from another tab', await poll(async () => (await A3.innerText('[data-testid=engine]')).includes('ENGINE_IN_LIVE_GAME'), true));

    // Another tab alive (A3), the game tab changes route → absent.
    const sid = await A.page.evaluate(() => window.__gvnSharedClient.socket.id);
    await A.page.click('.rnav__brand'); // the room's own bar, no site nav (#604)
    check('leaving the game route pauses the casual game', await poll(() => status(B.page), 'interrupted'));
    check('the opponent sees an absence', await poll(() => seatPresence(B.page, 1), 'disconnected'), await seatPresence(B.page, 1));
    check('the leaver is offered the way back', await A.page.isVisible('.v2-return'));
    await shot(A.page, 'rankings-return');
    await A.page.click('.v2-return button');
    check('coming back resumes on the same socket', await poll(() => status(B.page), 'ongoing') && await poll(() => status(A.page), 'ongoing')
      && sid === await A.page.evaluate(() => window.__gvnSharedClient.socket.id));
    check('moves still work after coming back', await move(9, 9) && await move(7, 9));

    // Transport drop on the game page.
    await A.page.evaluate(() => window.__gvnSharedClient.socket.io.engine.close());
    await poll(() => status(B.page), 'interrupted');
    check('a reconnect resumes the game', await poll(() => status(B.page), 'ongoing', 20000) && await poll(() => status(A.page), 'ongoing'));
    check('moves still work after the reconnect', await move(10, 10) && await move(3, 3));

    // Same game in a second tab: view-only, then takeover.
    await A3.goto(srv.url + roomPath);
    await A3.waitForSelector('[data-testid=take-control]');
    check('second game tab is view-only', await A3.getAttribute('.v2-room', 'data-controlling') === 'false');
    await A3.click('[data-testid=take-control]');
    check('"play here" moves control', await poll(() => A.page.getAttribute('.v2-room', 'data-controlling'), 'false') && await poll(() => A3.getAttribute('.v2-room', 'data-controlling'), 'true'));
    await A3.close();
    check('closing it gives control back', await poll(() => A.page.getAttribute('.v2-room', 'data-controlling'), 'true'));

    // Game tab closed, lobby tab open → absent.
    const A4 = await A.ctx.newPage(); watch(A4, 'A4');
    await A4.goto(`${srv.url}/v2/rankings`);
    await A4.waitForSelector('.pnav');
    await A.page.close();
    check('closing the game tab = absent although another tab is open', await poll(() => status(B.page), 'interrupted') && await poll(() => seatPresence(B.page, 1), 'disconnected'));
    await A4.goto(srv.url + roomPath);
    check('reload into the room resumes', await poll(() => status(B.page), 'ongoing', 15000) && await poll(() => status(A4), 'ongoing'));

    // Finish → analyse the finished game → rematch ends the engine.
    await B.page.click('[data-testid=act-resign]'); await B.page.click('[data-testid=act-resign]'); // two taps (#216)
    await A4.waitForSelector('[data-testid=result]');
    await A4.click('[data-testid=engine-run]');
    await A4.waitForSelector('[data-testid=engine-result]', { timeout: 60000 });
    check('the finished game can be analysed', srv.leases().length === 1);
    await shot(A4, 'room-analysis');
    await A4.click('[data-testid=ready]');
    await B.page.click('[data-testid=ready]');
    check('a new game ends the engine', await poll(() => srv.leases().length, 0) && await poll(() => status(A4), 'ongoing'));
    await A4.click('[data-testid=leave]');
    check('leave returns home', await poll(() => new URL(A4.url()).pathname, '/v2/'), A4.url());
    await B.page.click('[data-testid=leave]');

    // ── Rated game: the clock runs on, the opponent sees the drop ──
    const C = await member(browser, srv.url, watch, 'C');
    const D = await member(browser, srv.url, watch, 'D');
    await startGame(C.page, D.page, srv.url, { rated: true });
    await C.page.click('.rnav__brand');
    check('rated: route leave shows an absence, game stays ongoing', await poll(() => seatPresence(D.page, 1), 'disconnected') && await status(D.page) === 'ongoing');
    await C.page.click('.v2-return button');
    check('rated: back at the board', await poll(async () => (await seatPresence(D.page, 1)) !== 'disconnected', true));

    // ── Sign-in elsewhere still kicks ──
    const D2 = await browser.newContext();
    const d2 = await D2.newPage(); watch(d2, 'D2');
    await d2.goto(`${srv.url}/v2/login`);
    await d2.fill('[name=username]', D.username); await d2.fill('[name=password]', D.password);
    await d2.click('form button[type=submit]');
    check('another device takes the account, the old one lands on login', await poll(() => new URL(D.page.url()).pathname, '/v2/login.html', 15000), D.page.url());
    await D.page.waitForSelector('[name=username]');
    check('login page keeps isolation', await iso(D.page));

    const noise = /401 \(Unauthorized\)|404 \(Not Found\)/; // signed-out probe; the /v2/nope deep link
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
