#!/usr/bin/env node
'use strict';
/**
 * v2-layout-shots.js — v1 and v2 side by side for #604: screenshots (desktop + phone, signed out + signed in) and
 * the class names one version has and the other lacks. Temp DB only. Build client-v2 first.
 *   node tools/v2-layout-shots.js --out <dir> [--only index,room] [--port 3109]
 * Writes <dir>/<state>-<page>-<viewport>-<v1|v2|v2nav>.png, report.json and index.html. v2nav = in-app navigation.
 */
const fs = require('fs');
const path = require('path');
const { arg, boot, launch, member, startGame, clickCell, poll } = require('./v2-harness');

const OUT = path.resolve(arg('--out', 'layout-shots'));
const ONLY = arg('--only', null)?.split(',');
const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const report = { pages: [], errors: [] };

/** Visible element classes and ids of the page: what the same-DOM rule of #604 is checked against. */
const outline = (page) => page.evaluate(() => {
  const classes = new Set(); const ids = new Set(); const tree = [];
  const walk = (el, depth) => {
    for (const c of el.children) {
      if (['SCRIPT', 'STYLE', 'TEMPLATE', 'LINK', 'NOSCRIPT'].includes(c.tagName)) continue;
      const s = getComputedStyle(c);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      const cls = [...c.classList];
      cls.forEach((x) => classes.add(x));
      if (c.id) ids.add(c.id);
      if (depth < 4) {
        const line = '  '.repeat(depth) + c.tagName.toLowerCase() + (c.id ? `#${c.id}` : '') + cls.map((x) => `.${x}`).join('');
        if (tree[tree.length - 1] !== line) tree.push(line);
      }
      if (c.tagName !== 'svg') walk(c, depth + 1);
    }
  };
  walk(document.body, 0);
  return { classes: [...classes], ids: [...ids], tree };
});

async function settle(page) {
  await page.waitForLoadState('load');
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => document.querySelector('.rk-skip')?.click()); // ends the rankings intro animation
  await page.waitForTimeout(1500);
}

/** One page in v1, v2 (fresh load) and v2 (in-app navigation), at both viewports. */
async function shoot(page, url, state, name, v1Path, v2Path) {
  if (ONLY && !ONLY.includes(name)) return;
  for (const [vp, size] of Object.entries(VIEWPORTS)) {
    const entry = { page: name, state, viewport: vp, shots: {}, final: {} };
    const dom = {};
    await page.setViewportSize(size);
    for (const ver of ['v1', 'v2', 'v2nav']) {
      try {
        if (ver === 'v2nav') {
          await page.goto(`${url}/v2/`); await settle(page);
          await page.evaluate((to) => { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); }, v2Path);
        } else {
          await page.goto(url + (ver === 'v1' ? v1Path : v2Path));
        }
        await settle(page);
        const file = `${state}-${name}-${vp}-${ver}.png`;
        await page.screenshot({ path: path.join(OUT, file), fullPage: true });
        entry.shots[ver] = file;
        entry.final[ver] = page.url().slice(url.length);
        dom[ver] = await outline(page);
      } catch (e) {
        report.errors.push(`${state} ${name} ${vp} ${ver}: ${e.message.split('\n')[0]}`);
      }
    }
    if (dom.v1 && dom.v2) {
      const diff = (a, b) => a.filter((x) => !b.includes(x)).sort();
      entry.v1OnlyClasses = diff(dom.v1.classes, dom.v2.classes);
      entry.v2OnlyClasses = diff(dom.v2.classes, dom.v1.classes);
      entry.v1OnlyIds = diff(dom.v1.ids, dom.v2.ids);
      entry.v2OnlyIds = diff(dom.v2.ids, dom.v1.ids);
      entry.v1Tree = dom.v1.tree; entry.v2Tree = dom.v2.tree;
    }
    report.pages.push(entry);
  }
  console.log(`shot ${state} ${name}`);
}

function gallery() {
  const rows = report.pages.map((p) => `<h2>${p.state} — ${p.page} — ${p.viewport}</h2><div class="r">${Object.entries(p.shots)
    .map(([v, f]) => `<figure><figcaption>${v} ${p.final[v]}</figcaption><a href="${f}"><img loading="lazy" src="${f}"></a></figure>`).join('')}</div>`);
  fs.writeFileSync(path.join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>v1 vs v2</title><style>
body{font:14px system-ui;background:#222;color:#eee;margin:16px}.r{display:flex;gap:12px;align-items:flex-start}
figure{margin:0;flex:1}img{width:100%;border:1px solid #666}</style>${rows.join('')}`);
}

/** Every page whose URL needs no live game; `q` holds the seeded ids. */
const pages = (q) => [
  ['index', '/index.html', '/v2/'],
  ['index-rooms', '/index.html#rooms', '/v2/'], // v1's room list view, the other half of v2's home
  ['login', '/login.html', '/v2/login'],
  ['rankings', '/rankings.html', '/v2/rankings'],
  ['social', '/social.html', '/v2/social'],
  ['settings', '/settings.html', '/v2/settings'],
  ['profile', `/u/${q.me}`, '/v2/profile'],
  ['profile-public', `/u/${q.other}`, `/v2/u/${q.other}`],
  ['replay', `/replay/${q.game}`, `/v2/replay?id=${q.game}`],
  ['clubs', '/clubs.html', '/v2/clubs'],
  ['club', `/c/${q.club}`, `/v2/c/${q.club}`],
  ['tournament-list', '/index.html?tab=tournaments', '/v2/tournaments'],
  ['tournament', `/tournament.html?id=${q.tournament}`, `/v2/tournament?id=${q.tournament}`],
  ['admin', '/admin.html', '/v2/admin'],
  ['puzzles', '/puzzles.html', '/v2/puzzles'],
  ['puzzle', `/puzzle/${q.puzzle}`, `/v2/puzzle?id=${q.puzzle}`],
  ['puzzles-mine', '/puzzles-mine.html', '/v2/puzzles/mine'],
  ['puzzle-editor', '/puzzle-editor.html', '/v2/puzzles/new'],
];

/** Fresh players: the two above are still in the auto-queue tournament. */
async function roomShots(browser, srv, watch) {
  const A = await member(browser, srv.url, watch, 'Carol');
  const B = await member(browser, srv.url, watch, 'Dave');
  const a = A.page; const b = B.page;
  await a.click('[data-testid=create]');
  await a.waitForSelector('[data-testid=sit-1]');
  const room = new URL(a.url()).search;
  await a.click('[data-testid=sit-1]');
  await shoot(a, srv.url, 'in', 'room-waiting', `/room.html${room}`, `/v2/room${room}`);
  await a.setViewportSize(VIEWPORTS.desktop);
  await a.goto(`${srv.url}/v2/room${room}`);
  await b.goto(`${srv.url}/v2/room${room}`);
  await b.click('[data-testid=sit-2]');
  await a.click('[data-testid=ready]');
  await b.click('[data-testid=ready]');
  await a.waitForSelector('.v2-room[data-status=ongoing]');
  await shoot(a, srv.url, 'in', 'room-playing', `/room.html${room}`, `/v2/room${room}`);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = await boot({ port: Number(arg('--port', 3109)) });
  const db = require('../server/db/database').db;
  const browser = await launch('chromium');
  const watch = (page, who) => {
    page.on('pageerror', (e) => report.errors.push(`${who} pageerror ${page.url().slice(srv.url.length)}: ${e.message}`));
    page.on('dialog', (d) => d.accept());
  };
  try {
    const A = await member(browser, srv.url, watch, 'Alice');
    const B = await member(browser, srv.url, watch, 'Bob');
    const a = A.page; const b = B.page;
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(A.user.id ?? A.user.userId);
    const userId = A.user.id ?? A.user.userId;

    // A finished game (replay, history, rating).
    await startGame(a, b, srv.url, { rated: true });
    await a.setViewportSize(VIEWPORTS.desktop);
    await clickCell(a, 7, 7).catch(() => clickCell(b, 7, 7));
    await b.click('[data-testid=act-resign]'); await b.click('[data-testid=act-resign]');
    await poll(() => db.prepare('SELECT COUNT(*) AS n FROM games').get().n > 0, true);
    const game = db.prepare('SELECT id FROM games ORDER BY rowid DESC LIMIT 1').get()?.id;
    // Out of the room again: v1 pages send a player who still holds a seat back to it.
    for (const p of [a, b]) { await p.click('[data-testid=leave]'); await p.waitForSelector('[data-testid=create]'); }

    const club = require('../server/managers/ClubService').createClub(userId, { name: 'Layout Club', description: 'Seed' });
    const puzzles = require('../server/managers/PuzzleService');
    const puzzle = puzzles.createPuzzle(userId, {
      title: 'Layout puzzle', prompt: 'Seed', rule: require('../server/managers/rules').PUZZLE_RULES[0], toMove: 'BLACK', mode: 'final_move',
      level: 'easy', tags: ['attack'], answers: [[{ x: 11, y: 7 }]],
      stones: [7, 8, 9, 10].flatMap((x) => [{ x, y: 7, color: 'BLACK' }, { x, y: 9, color: 'WHITE' }]),
    });
    const puzzleId = puzzle.id ?? puzzle.puzzle?.id;
    db.prepare("UPDATE puzzles SET status = 'approved' WHERE id = ?").run(puzzleId);

    await a.goto(`${srv.url}/v2/tournaments`);
    await a.click('[data-testid="btn-create-tournament"]');
    await a.fill('#tournament-name', 'Layout Cup');
    await a.selectOption('#t-play-mode', 'autoQueue');
    await a.click('#modal-tournament-confirm');
    await a.waitForSelector('[data-testid="tournament-detail-page"]');
    const tournament = new URL(a.url()).searchParams.get('id');

    const q = { game, club: club.slug ?? club.club?.slug, puzzle: puzzleId, tournament, other: B.username, me: A.username };
    report.seed = q;

    const anon = await browser.newContext();
    const out = await anon.newPage();
    watch(out, 'anon');
    for (const [name, v1, v2] of pages(q)) {
      await shoot(a, srv.url, 'in', name, v1, v2);
      await shoot(out, srv.url, 'out', name, v1, v2);
    }
    await anon.close();

    // Match first (it needs both players), then a waiting and a running room.
    await a.setViewportSize(VIEWPORTS.desktop);
    await b.setViewportSize(VIEWPORTS.desktop);
    for (const p of [a, b]) {
      await p.goto(`${srv.url}/v2/tournament?id=${tournament}`);
      await p.click('#btn-register');
      await poll(() => p.locator('#btn-unregister').isVisible(), true);
    }
    await a.click('#btn-manage');
    await a.click('#btn-start-tournament');
    for (const p of [a, b]) await p.click('[data-action="ready"]');
    await a.waitForURL(/tournament-match/, { timeout: 10000 });
    const match = new URL(a.url()).search;
    await shoot(a, srv.url, 'in', 'tournament-match', `/tournament-match.html${match}`, `/v2/tournament-match${match}`);
    await a.setViewportSize(VIEWPORTS.desktop);
    await a.goto(`${srv.url}/v2/tournament-match${match}`);
    await a.click('[data-testid="tmatch-act-resign"]'); await a.click('[data-testid="tmatch-act-resign"]');
    await a.waitForTimeout(1000);

    await roomShots(browser, srv, watch);
  } finally {
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
    gallery();
    await browser.close();
    srv.stop();
    console.log(`errors: ${report.errors.length}`, report.errors.slice(0, 15));
  }
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
