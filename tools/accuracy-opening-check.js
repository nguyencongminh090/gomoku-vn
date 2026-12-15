'use strict';
// Built SPA + real replay API, synthetic readings. Never grant a lease or load an engine.
const assert = require('node:assert/strict');
const { boot, launch, member } = require('./v2-harness');

async function main() {
  process.env.LISTEN_HOST = '127.0.0.1';
  const srv = await boot({ port: 31648, leases: false, relaxEngineLimit: false });
  let browser;
  try {
    const { db } = require('../server/db/database');
    const moves = Array.from({ length: 7 }, (_, i) => ({ x: i, y: 7, color: i % 2 ? 'WHITE' : 'BLACK' }));
    db.prepare(`INSERT INTO games (id, room_id, black_player_name, white_player_name, board_size,
      moves, started_at, ended_at, winner, reason, winning_rule, opening_record)
      VALUES ('opening645','r','An','Binh',15,?,datetime('now'),datetime('now'),'BLACK','resign','standard','swap2_3_white')`)
      .run(JSON.stringify(moves));
    const replace = db.prepare("UPDATE games SET opening_record=? WHERE id='opening645'");
    browser = await launch('chromium');
    const errors = [];
    const { page, user } = await member(browser, srv.url, p => p.on('pageerror', e => errors.push(e)), 'opening');
    page.setDefaultTimeout(10000);
    const url = srv.url + '/en/replay/opening645?move=1';
    await page.goto(url);
    await page.waitForSelector('.rp-placement small');
    assert.equal(await page.locator('.rp-accuracy').count(), 0);
    // Provide a UI-only session capability for the cache walkthrough.
    async function reload() {
      await page.reload();
      await page.waitForSelector('.rp-placement small');
      const socket = [...srv.io.of('/').sockets.values()].find(s => s.user.userId === user.userId);
      assert.ok(socket);
      socket.emit('session:me', { ...user, accuracyEnabled: true });
      await page.locator('.rp-accuracy summary').click();
    }
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 850 });
      replace.run('swap2_3_white');
      const { game } = await (await page.request.get(srv.url + '/api/games/opening645')).json();
      const readings = [.5,.38,.58,.51,.55,.5,.4].map((winrateBlack, ply) => ({
        ply, winrateBlack, total: moves.length, replayId: game.replayId, build: 'fixture', variant: 'single',
        evidence: { ...game.placements[ply], color: moves[ply].color, rule: 'standard', choices: 225 - ply, terminal: null },
        stats: { reason: 'time', totalNodes: 100, timeMs: 5000 },
      }));
      await page.evaluate(({ userId, readings }) => {
        localStorage.setItem('gvn_accuracy_v2:' + JSON.stringify([userId, null, 'opening645']),
          JSON.stringify({ version: 'accuracy-v2', seconds: 35, mode: 'time', preset: 'fast', readings }));
      }, { userId: user.userId, readings });
      await reload();
      await page.waitForSelector('.accuracy-result');
      assert.match(await page.locator('.rp-placement').innerText(), /White · Binh/);
      assert.match(await page.locator('.accuracy-player').last().innerText(), /98.0% · 2\/2/);
      assert.match(await page.locator('.accuracy-player').first().innerText(), /47.5%–97.5%/);
      assert.equal(await page.getByText(/Before assignment/).count(), 3);
      assert.equal(await page.locator('.rp-accuracy').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
      replace.run('swap2_5_black');
      await reload();
      assert.match(await page.locator('.rp-placement').innerText(), /Black · An/);
      assert.equal(await page.locator('.accuracy-result').count(), 0);
      console.log('Passed', width);
    }
    assert.equal(srv.leases().length, 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    srv.stop();
  }
}
main().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
