'use strict';
// #645 request flow in a real browser with the real engine: a member asks, the owner runs, the member is told and reads it.
// Build client-v2 first. Set ENGINE_FILES_DIR and ENGINE_BUILD_ID (tools/accuracy-source.md). Throwaway DB, loopback only.
const assert = require('node:assert/strict');
const path = require('node:path');
const { arg, boot, launch, member, guest, poll } = require('./v2-harness');

async function main() {
  process.env.LISTEN_HOST = '127.0.0.1';
  const shots = arg('--shots', null);
  const srv = await boot({ port: 31649, leases: true });
  const { ENGINE_OWNER_IDS } = require('../server/config');
  const db = require('../server/db/database').db;
  const browser = await launch('chromium');
  const problems = [];
  const watch = (page, who) => {
    page.on('pageerror', (e) => problems.push(`${who}: ${e}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`${who}: ${m.text()}`); });
  };
  const shot = (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
  try {
    const moves = [[7, 7], [7, 8], [8, 7], [8, 8]].map(([x, y], i) => ({ x, y, color: i % 2 ? 'WHITE' : 'BLACK' }));
    db.prepare(`INSERT INTO games (id, room_id, black_player_name, white_player_name, board_size, moves, started_at, ended_at,
      winner, reason, winning_rule) VALUES ('ask645', 'test', 'An', 'Binh', 15, ?, datetime('now','-1 minute'), datetime('now'),
      'BLACK', 'resign', 'freestyle')`).run(JSON.stringify(moves));
    const owner = await member(browser, srv.url, watch, 'owner');
    const other = await member(browser, srv.url, watch, 'other');
    const asker = await member(browser, srv.url, watch, 'asker', { viewport: { width: 390, height: 850 } });
    db.prepare("UPDATE users SET role = 'admin' WHERE id IN (?, ?)").run(owner.user.userId, other.user.userId);
    ENGINE_OWNER_IDS.add(owner.user.userId);
    const engineFiles = { asker: 0, other: 0, owner: 0 };
    for (const [who, { page }] of Object.entries({ asker, other, owner })) {
      page.on('response', (r) => { if (r.url().includes('/engine/p5/')) engineFiles[who]++; });
    }
    const replay = srv.url + '/en/replay/ask645';

    const visitor = await guest(browser, srv.url, watch, 'visitor');
    await visitor.page.goto(replay);
    await visitor.page.locator('#game-canvas, .rp-board, svg').first().waitFor();
    assert.equal(await visitor.page.locator('.rp-accuracy').count(), 0, 'A guest sees the panel');

    const panel = (p) => p.locator('.rp-accuracy');
    await asker.page.goto(replay);
    await panel(asker.page).locator('summary').click();
    assert.equal(await panel(asker.page).locator('select').count(), 0);
    await shot(asker.page, '1-ask');
    await panel(asker.page).getByTestId('accuracy-ask').click();
    await panel(asker.page).getByText('Request sent').waitFor();
    await shot(asker.page, '2-pending');
    assert.ok(await asker.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    // Another admin: no queue tab, and the server refuses the lease and the queue.
    await other.page.goto(srv.url + '/en/admin');
    await other.page.getByTestId('admin-console').waitFor();
    assert.equal(await other.page.locator('[data-tab=accuracy]').count(), 0);
    assert.equal((await other.ctx.request.get(srv.url + '/api/accuracy/queue')).status(), 403);
    await other.page.goto(replay);
    await panel(other.page).locator('summary').click();
    assert.equal(await panel(other.page).locator('select').count(), 0, 'Another admin can run the engine');

    await owner.page.goto(srv.url + '/en/admin#accuracy');
    const row = owner.page.locator('#adm-accuracy tbody tr');
    await row.waitFor();
    assert.match(await row.innerText(), /An vs Binh[\s\S]*4[\s\S]*asker member/);
    await shot(owner.page, '3-queue');
    const [run] = await Promise.all([owner.ctx.waitForEvent('page'), row.getByText('Open to run').click()]);
    watch(run, 'owner-run');
    run.on('response', (r) => { if (r.url().includes('/engine/p5/')) engineFiles.owner++; });
    const go = panel(run).getByText('Run', { exact: true });
    await go.waitFor(); // #accuracy opens the panel
    await go.click();
    await panel(run).locator('.accuracy-result').waitFor({ timeout: 90000 });
    await shot(run, '4-owner-result');
    assert.ok(await poll(() => srv.leases().length, 0));

    assert.ok(await poll(() => asker.page.evaluate(async () => (await (await fetch('/api/notifications')).json()).items[0]?.type), 'accuracy_done'));
    // Still on the replay page: the result replaces the waiting text without a reload.
    await panel(asker.page).locator('.accuracy-result').waitFor();
    // The way a member gets there later: open the bell, press the notice.
    await asker.page.goto(srv.url + '/en/rankings');
    await asker.page.getByTestId('notif-bell').click();
    const note = asker.page.getByText('Accuracy result ready: An vs Binh').first();
    await note.waitFor();
    await shot(asker.page, '5-notice');
    await note.click();
    await asker.page.waitForURL('**/replay/ask645#accuracy');
    const result = panel(asker.page).locator('.accuracy-result');
    await result.waitFor();
    assert.equal(await result.locator('svg').count(), 2);
    assert.equal(await result.innerText(), await panel(run).locator('.accuracy-result').innerText());
    assert.ok(await poll(() => panel(asker.page).evaluate((el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), true), 'The notice does not lead to the panel');
    await shot(asker.page, '6-asker-result');
    await owner.page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await owner.page.getByText('No pending requests').waitFor();

    assert.equal(engineFiles.asker + engineFiles.other, 0, 'Engine files reached someone else');
    assert.equal(engineFiles.owner, 7);
    assert.deepEqual(problems, []);
    console.log('OK', await result.innerText());
  } finally {
    await browser.close();
    srv.stop();
  }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
