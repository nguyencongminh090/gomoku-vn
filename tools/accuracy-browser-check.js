'use strict';
// Run after building client-v2. Uses a new throwaway DB and a loopback-only browser session.
const assert = require('node:assert/strict');
const { arg, boot, launch, member, poll } = require('./v2-harness');

async function main() {
  process.env.LISTEN_HOST = '127.0.0.1';
  const watchdog = process.argv.includes('--watchdog');
  const wall = process.argv.includes('--wall');
  const boundary = Number(arg('--swap2', 0));
  assert.ok(!process.argv.includes('--swap2') || (!wall && !watchdog && [3, 5].includes(boundary)),
    'Use --swap2 3 or --swap2 5 on its own');
  const repeats = Number(arg('--medium-repeat', 0));
  if (process.argv.includes('--medium-repeat')) {
    assert.ok(Number.isSafeInteger(repeats) && repeats > 0 && !watchdog && !wall && !boundary &&
      !process.argv.includes('--standard') && arg('--variant') === 'multi',
    'Use --variant multi --medium-repeat N on the short replay');
  }
  const standard = !!boundary || wall || process.argv.includes('--standard');
  const srv = await boot({ port: watchdog ? 31647 : standard ? 31646 : 31645, leases: true, relaxEngineLimit: !standard });
  let browser;
  try {
    // Shorten only the test process's node watchdog. Keep the real node budget.
    if (watchdog) {
      const { AccuracyPurpose } = require('../server/engine/purposes/AccuracyPurpose');
      const search = AccuracyPurpose.prototype.search;
      AccuracyPurpose.prototype.search = function (ctx) {
        const limits = search.call(this, ctx);
        if (ctx.mode === 'nodes') limits.deadlineMs = 1000;
        return limits;
      };
    }
    const db = require('../server/db/database').db;
    const moves = [{ x: 7, y: 7, color: 'BLACK' }, { x: 8, y: 8, color: 'WHITE' }];
    db.prepare(`INSERT INTO games (id, room_id, black_player_name, white_player_name, board_size, moves,
      started_at, ended_at, winner, reason, winning_rule) VALUES ('check645','test','Black','White',15,?,
      datetime('now','-1 minute'),datetime('now'),'BLACK','resign','freestyle')`).run(JSON.stringify(moves));
    browser = await launch('chromium');
    const { page, user } = await member(browser, srv.url, p => p.on('pageerror', console.error), 'review');
    require('../server/config').ENGINE_OWNER_IDS.add(user.userId); // the next page load connects as the owner
    page.setDefaultTimeout(20000);
    const panel = page.locator('.rp-accuracy');
    const downloads = [];
    page.on('response', res => {
      if (res.url().includes('/engine/p5/')) downloads.push([res.status(), res.headers()['cache-control']]);
    });
    const jobs = [];
    const choices = [];
    if (repeats) {
      // Record timings and outcomes only, never socket payloads or download credentials.
      const started = performance.now();
      const trace = (...fields) => console.log(Math.round(performance.now() - started), ...fields);
      require('../server/socket/handlers/EngineHandler').onLeaseReady(({ service }) => {
        service.on('job:error', ({ error }) => trace('job:error', error.code));
        service.on('job:done', ({ ms }) => trace('job:done', ms));
      });
      srv.io.on('connection', socket => {
        socket.onAnyOutgoing((name, data) => {
          if (name === 'engine:job') trace(name, data.request.limits, data.request.options.threadCount);
          if (name === 'engine:stop') trace(name, data.hard);
          if (name === 'engine:end') trace(name, data.reason);
        });
        socket.on('engine:error', data => trace('engine:error', data.code));
        socket.on('engine:done', data => trace('engine:done', data.finalStats));
        socket.on('disconnect', reason => trace('disconnect', reason));
      });
    }
    if (wall) srv.io.on('connection', socket => socket.on('engine:done', data => choices.push(data.coord)));
    srv.io.on('connection', socket => socket.onAnyOutgoing((name, data) => {
      if (name === 'engine:job') jobs.push(data.request);
    }));
    // Exercise a full Standard game under the site's normal request limit.
    const line = (wall ? [[7,7], [7,8], [11,7], [8,8]] : [[7,7], [7,8], [8,7], [8,8], [9,7], [9,8], [10,7], [10,8], [11,7]])
      .map(([x, y], i) => ({ x, y, color: i % 2 ? 'WHITE' : 'BLACK' }));
    if (standard) db.prepare(`INSERT INTO games (id, room_id, black_player_name, white_player_name, board_size,
      moves, started_at, ended_at, winner, reason, winning_rule)
      SELECT 'standard645', room_id, black_player_name, white_player_name, board_size, ?, started_at, ended_at,
      'BLACK', 'win', 'standard' FROM games WHERE id='check645'`).run(JSON.stringify(line));
    if (wall) db.prepare(`UPDATE games SET rule_wall=1, walls=?, reason='resign' WHERE id='standard645'`)
      .run(JSON.stringify([{ x: 6, y: 6 }]));
    if (boundary) db.prepare("UPDATE games SET opening_record=? WHERE id='standard645'")
      .run(boundary === 3 ? 'swap2_3_white' : 'swap2_5_black');
    // The logout check runs on the last variant. Exercise both across the default and watchdog runs.
    const variants = watchdog ? [true, false] : [false, true];
    const variant = arg('--variant', 'both');
    assert.ok(['single', 'multi', 'both'].includes(variant));
    for (const multi of variants) {
      if (variant !== 'both' && multi !== (variant === 'multi')) continue;
      await page.setViewportSize({ width: multi ? 390 : 1280, height: 850 });
      // Simulate a browser without SharedArrayBuffer on single-thread visits.
      await page.addInitScript(() => {
        if (location.search.includes('single')) Object.defineProperty(window, 'SharedArrayBuffer', { value: undefined });
      });
      if (standard) {
        await page.goto(srv.url + '/en/replay/standard645' + (multi ? '' : '?single'));
        await panel.locator('summary').click();
        jobs.length = 0;
        const before = downloads.length;
        await panel.getByText('Run', { exact: true }).click();
        const result = panel.locator('.accuracy-result').filter({ hasText: multi ? '(multi)' : '(single)' });
        await result.waitFor({ timeout: 90000 });
        assert.ok(await poll(() => srv.leases().length, 0));
        assert.equal(downloads.length - before, 7);
        if (wall) {
          assert.equal(choices.length, 3);
          const { x, y } = choices[1];
          assert.ok(Math.max(Math.abs(x - line[0].x), Math.abs(y - line[0].y)) >= 4,
            'Illegal second Black stone at ' + x + ',' + y);
          console.log('Second Black stone', choices[1]);
          choices.length = 0;
        }
        const skipped = wall ? 1 : 0;
        assert.equal(jobs.length, line.length - skipped);
        for (const [index, job] of jobs.entries()) {
          const i = index + skipped;
          if (wall) assert.deepEqual(job.position.layout.blocked, [{ x: 6, y: 6 }]);
          assert.equal(job.limits.minSecondMoveDistance, wall && i <= 2 ? 4 : undefined);
          assert.equal(job.rules.board, 'standard');
          assert.equal(job.limits.turnTimeMs, 5000);
          assert.deepEqual(job.position.moves, line.slice(0, i).map(({ x, y }) => ({ x, y })));
        }
        const graph = await result.locator('svg').first().innerHTML();
        const points = await result.locator('svg').first().locator('title').allTextContents();
        assert.equal(points.length, line.length);
        const scores = await result.locator('svg').last().locator('title').allTextContents();
        assert.equal(await result.locator('svg').count(), 2);
        assert.equal(scores.length, line.length);
        assert.equal(scores[0], '#1 · —');
        assert.equal(scores.at(-1), wall ? '#4 · —' : '#9 · 100.0%');
        assert.equal(await result.locator('tbody tr').count(), line.length);
        if (boundary) {
          const actors = await result.locator('tbody tr td:nth-child(3)').allTextContents();
          for (const [i, actor] of actors.entries()) {
            const seat = i >= boundary ? line[i].color : boundary === 3 || i >= 3 ? 'WHITE' : 'BLACK';
            assert.ok(actor.toUpperCase().startsWith(seat + ' · '), 'Wrong placer at move ' + (i + 1));
            assert.equal(actor.includes('Before assignment'), i < boundary);
          }
          // Opening scores stay on the graph. Only later placements count for each seat.
          assert.ok(scores.slice(1, boundary).some(score => score.endsWith('%')));
          const totals = await result.locator('.accuracy-player span').allTextContents();
          assert.equal(totals.length, 2);
          for (const [index, color] of ['BLACK', 'WHITE'].entries()) {
            const own = scores.filter((_, i) => i >= boundary && line[i].color === color);
            const assessed = own.filter(score => score.endsWith('%')).length;
            assert.ok(totals[index].endsWith(' · ' + assessed + '/' + own.length), totals[index]);
          }
        } else assert.match(await result.innerText(), wall ? /Wall opening skipped/ : /Unknown player · 5/);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.equal(points[0], '#1 · —');
        // White cannot cover both ends of Black's four. Black wins on the next move.
        if (!wall) assert.deepEqual(points.slice(-2), ['#8 · 100.0%', '#9 · 100.0%']);
        if (process.env.ENGINE_BUILD_ID) {
          const rows = await page.evaluate(() => JSON.parse(localStorage.getItem(
            Object.keys(localStorage).find(k => k.startsWith('gvn_accuracy_v2:') && k.includes('standard645')))).readings);
          console.log(rows.map(r => r.stats));
          if (wall) {
            assert.equal(rows[0].evidence.skipped, true);
            assert.equal(rows[0].evidence.choices, 8);
            assert.ok(rows.every(r => r.evidence.actor === r.evidence.color));
            for (const r of rows.slice(1)) {
              assert.ok(Number.isFinite(r.winrateBlack));
              assert.ok(r.stats, 'Missing or inconsistent final counters');
              const valid = ['time', 'managed', 'mate', 'singular', 'trivial'].includes(r.stats.reason);
              assert.equal(points[r.ply].endsWith('%'), valid);
              if (!valid) {
                assert.ok(scores[r.ply - 1].endsWith('—'));
                assert.ok(scores[r.ply].endsWith('—'));
              }
            }
          } else {
            assert.equal(rows.at(-1).stats.reason, 'trivial');
            assert.equal(rows.at(-1).stats.totalNodes, 0);
            assert.equal(rows.at(-1).reached, false);
          }
        }
        console.log(await result.innerText(), points);
        await page.reload();
        await panel.locator('summary').click();
        assert.equal(await result.locator('svg').first().innerHTML(), graph);
        assert.equal(downloads.length - before, 7);
        await page.goto(srv.url + '/en/replay/check645');
        await panel.locator('summary').click();
        assert.equal(await panel.locator('.accuracy-result').count(), 0);
        continue;
      }
      await page.goto(srv.url + '/en/replay/check645' + (multi ? '' : '?single'));
      await panel.locator('summary').click();
      await panel.locator('select').first().selectOption('time');
      await panel.locator('select').last().selectOption('fast');
      jobs.length = 0;
      const n = downloads.length;
      await panel.getByText('Run', { exact: true }).click();
      await panel.locator('.accuracy-result').filter({ hasText: multi ? '(multi)' : '(single)' }).waitFor()
        .catch(async e => { console.error(await panel.innerText(), downloads); throw e; });
      assert.equal(downloads.length - n, 7);
      assert.deepEqual(jobs.map(j => j.position.moves.length), [0, 1]);
      assert.ok(jobs.every(j => j.limits.turnTimeMs === 5000 && j.limits.maxNodes == null));
      const stored = () => page.evaluate(() => {
        const key = Object.keys(localStorage).find(k => k.startsWith('gvn_accuracy_v2:') && k.includes('check645'));
        return JSON.parse(localStorage.getItem(key));
      });
      const report = async (mode, preset) => {
        const result = await stored();
        assert.equal(result.version, 'accuracy-v2');
        assert.equal(await panel.locator('svg').count(), 2);
        assert.match(await panel.innerText(), /Final position unsearched/);
        assert.equal(result.mode, mode, await panel.locator('[role=status]').innerText());
        assert.equal(result.preset, preset, await panel.locator('[role=status]').innerText());
        assert.deepEqual(result.readings.map(r => r.ply), [0, 1]);
        assert.ok(result.readings.every(r => r.variant === (multi ? 'multi' : 'single')));
        const { stats, reached, winrateBlack } = result.readings[1];
        assert.ok(Number.isFinite(winrateBlack));
        if (process.env.ENGINE_BUILD_ID) {
          assert.equal(result.readings[0].build, process.env.ENGINE_BUILD_ID);
          assert.equal(result.readings[0].stats.reason, 'trivial');
          assert.equal(result.readings[0].reached, false);
          assert.ok(stats.totalNodes > 0 && stats.timeMs > 0);
          if (mode === 'nodes') {
            assert.equal(stats.reason, 'nodes');
            assert.ok(stats.totalNodes >= jobs.at(-1).limits.maxNodes && reached);
          } else {
            assert.ok(['time', 'managed', 'external'].includes(stats.reason));
            assert.equal(reached, stats.reason !== 'external' && stats.timeMs >= jobs.at(-1).limits.turnTimeMs);
          }
        }
        // The empty root has no PV. An external stop can also leave the second root unavailable.
        const graph = panel.locator('svg').first();
        assert.equal(await graph.locator('title').count(), 2);
        if (stats?.reason === 'external') {
          assert.equal(await graph.locator('circle').count(), 0);
          assert.match(await panel.innerText(), /No estimate · 2\/2/);
        } else assert.ok(await graph.locator('circle').count() >= 1, JSON.stringify(stats));
        console.log({ multi, mode, preset, seconds: result.seconds, stats, reached });
      };
      await report('time', 'fast');
      if (watchdog) {
        const beforeTimeout = await stored();
        await panel.locator('select').first().selectOption('nodes');
        await panel.locator('select').last().selectOption('high');
        await panel.getByText('Run', { exact: true }).click();
        await panel.getByText('ENGINE_TIMEOUT', { exact: true }).waitFor();
        assert.ok(await poll(() => srv.leases().length, 0));
        assert.equal(jobs.at(-1).limits.maxNodes, 50000000);
        assert.equal(jobs.at(-1).limits.turnTimeMs, 1000);
        assert.deepEqual(await stored(), beforeTimeout);
        console.log('Watchdog preserved the previous result');
        continue;
      }
      let saved = await panel.locator('.accuracy-result').innerText();
      // Fail a whole download before retrying. Keep the browser cache enabled.
      const prior = await stored();
      await page.evaluate(() => {
        const original = window.fetch;
        window.fetch = function (url, init) {
          if (String(url).includes('/engine/p5/')) return Promise.reject(new TypeError('offline'));
          return original.call(window, url, init);
        };
        window.resumeDownloads = () => { window.fetch = original; };
      });
      await panel.getByText('Run', { exact: true }).click();
      await panel.getByText('ENGINE_LOAD_FAILED', { exact: true }).waitFor();
      assert.ok(await poll(() => srv.leases().length, 0));
      assert.deepEqual(await stored(), prior);
      assert.equal(await panel.locator('.accuracy-result').innerText(), saved);
      await page.evaluate(() => window.resumeDownloads());
      let runs = 1;
      const transition = [['nodes', 'high', 50000000], ['time', 'medium', 30000]];
      const sequence = repeats ? Array(repeats).fill(transition).flat() : [...transition,
        ['time', 'high', 60000], ['nodes', 'medium', 10000000], ['nodes', 'fast', 5000000]];
      for (const [mode, preset, limit] of sequence) {
        await panel.locator('select').first().selectOption(mode);
        await panel.locator('select').last().selectOption(preset);
        await panel.getByText('Run', { exact: true }).click();
        runs++;
        assert.ok(await poll(() => jobs.length, 2 * runs));
        const limits = jobs.at(-1).limits;
        assert.equal(mode === 'time' ? limits.turnTimeMs : limits.maxNodes, limit);
        assert.equal(downloads.length - n, 7 * runs);
        if (repeats || process.argv.includes('--complete-all') ||
            (process.argv.includes('--complete-fast') && preset === 'fast')) {
          await panel.getByText('Run', { exact: true }).waitFor({ timeout: 320000 });
          await report(mode, preset);
          saved = await panel.locator('.accuracy-result').innerText();
        } else {
          await panel.getByText('Cancel', { exact: true }).click();
        }
        assert.equal(await panel.locator('.accuracy-result').innerText(), saved);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.ok(await poll(() => srv.leases().length, 0));
      }
      // Start tournament play in another context while the second search is running.
      const { tournamentGameMap } = require('../server/socket/tournamentState');
      const beforeRevocation = await stored();
      await panel.locator('select').first().selectOption('time');
      await panel.locator('select').last().selectOption('high');
      await panel.getByText('Run', { exact: true }).click();
      assert.ok(await poll(() => jobs.length, 2 * (runs + 1)));
      const [{ userId }] = srv.leases();
      tournamentGameMap.set('active645', { engine: { status: 'ongoing', players: [{ userId }] } });
      try {
        assert.ok(await poll(() => srv.leases().length, 0));
        await panel.getByText('Run', { exact: true }).waitFor();
        assert.deepEqual(await stored(), beforeRevocation);
        assert.equal(await panel.locator('.accuracy-result').innerText(), saved);
        await panel.getByText('Run', { exact: true }).click();
        await panel.getByText('ENGINE_IN_LIVE_GAME', { exact: true }).waitFor();
        assert.equal(downloads.length - n, 7 * (runs + 1));
      } finally { tournamentGameMap.delete('active645'); }
      console.log(saved);
    }
    assert.ok(downloads.every(([status, cache]) => status === 200 && cache === 'private, no-store'));
    if (standard) return;
    // End the authenticated session during a real search and check for late writes.
    const priorKey = await page.evaluate(() => Object.keys(localStorage)
      .find(k => k.startsWith('gvn_accuracy_v2:') && k.includes('check645')));
    const priorValue = await page.evaluate(k => localStorage.getItem(k), priorKey);
    const jobCount = jobs.length;
    await panel.locator('select').first().selectOption('time');
    await panel.locator('select').last().selectOption('high');
    await panel.getByText('Run', { exact: true }).click();
    assert.ok(await poll(() => jobs.length, jobCount + 2));
    assert.ok(await page.evaluate(() => window.GvnSession.logout()));
    assert.ok(await poll(() => srv.leases().length, 0));
    const next = await page.context().newPage();
    await page.close();
    const guest = await next.request.post(srv.url + '/api/auth/guest', { data: {}, headers: { origin: srv.url } });
    assert.ok(guest.ok());
    await next.addInitScript(user => {
      if (!sessionStorage.getItem('guest645')) {
        localStorage.setItem('gvn_user', JSON.stringify(user));
        sessionStorage.setItem('guest645', '1');
      }
    }, (await guest.json()).user);
    await next.goto(srv.url + '/en/replay/check645');
    await next.locator('#rp-moves button').first().waitFor({ state: 'attached', timeout: 8000 })
      .catch(async e => { console.error(next.url(), (await next.locator('body').innerText()).slice(0, 200)); throw e; });
    assert.equal(await next.locator('.rp-accuracy').count(), 0);
    assert.equal(await next.evaluate(k => localStorage.getItem(k), priorKey), priorValue);
    const ctx = next.context();
    await next.close();
    const headers = { origin: srv.url };
    await ctx.request.post(srv.url + '/api/auth/logout', { headers });
    const registered = await ctx.request.post(srv.url + '/api/auth/register', { headers,
      data: { username: 'second645', password: 'testpass123', displayName: 'Second Viewer' } });
    assert.ok(registered.ok());
    const second = await ctx.newPage();
    await second.addInitScript(user => localStorage.setItem('gvn_user', JSON.stringify(user)), (await registered.json()).user);
    await second.goto(srv.url + '/en/replay/check645');
    await second.locator('.rp-accuracy summary').click();
    assert.equal(await second.locator('.accuracy-result').count(), 0);
    console.log('Guest and second account cannot see the first result.', priorValue && JSON.parse(priorValue).readings[0].variant);
  } finally {
    await browser?.close();
    srv.stop();
  }
}
main().then(() => process.exit(0), err => { console.error(err); process.exit(1); });
