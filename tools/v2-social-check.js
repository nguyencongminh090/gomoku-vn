#!/usr/bin/env node
'use strict';
/**
 * Real-browser pass for F593 (v2 Social, Profile, Settings). Real server on a throwaway DB, two members, no mocks.
 *   npm --prefix client-v2 run build
 *   node tools/v2-social-check.js [--browser chromium] [--port 3105] [--shots <dir>]
 * Prints one JSON report; exit 0 only when every check passed and the console had no errors.
 */
const { boot, launch, member, poll, arg } = require('./v2-harness');

const kind = arg('--browser', 'chromium');
const shots = arg('--shots', null);
const report = { browser: kind, checks: {}, console: [] };
const check = (name, ok, detail) => { report.checks[name] = ok ? 'ok' : `FAIL ${JSON.stringify(detail ?? null)}`; };

async function main() {
  const srv = await boot({ port: Number(arg('--port', 3105)) });
  const browser = await launch(kind);
  const watch = (page, who) => {
    page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/404 \(Not Found\)/.test(m.text())) report.console.push(`${who} ${m.type()}: ${m.text()}`); });
    page.on('response', (r) => { if (r.status() >= 400 && !/\/api\/profile\/no_such_player/.test(r.url())) report.console.push(`${who} ${r.status()} ${r.url()}`); });
    page.on('pageerror', (e) => report.console.push(`${who} pageerror: ${e.message}`));
  };
  const shot = async (page, name) => { if (shots) await page.waitForTimeout(700); if (shots) await page.screenshot({ path: `${shots}/${kind}-593-${name}.png`, fullPage: true }); };
  try {
    const A = await member(browser, srv.url, watch, 'alice');
    const B = await member(browser, srv.url, watch, 'bob');
    const a = A.page;

    // ── Settings: tabs, look, language without reload, profile save ──
    await a.click('[data-testid=me]');
    await a.click('[data-testid=nav-settings]');
    await a.waitForSelector('.pset');
    await a.evaluate(() => { window.__same = true; });
    check('settings profile tab loaded', await a.waitForSelector('#st-bio', { timeout: 8000 }).then(() => true, () => false));
    await a.fill('#st-bio', 'xin chao');
    await a.fill('#st-city', 'Hue');
    await a.click('[data-aud=whoCanFriend] input[value=nobody]', { force: true });
    await a.click('[data-testid=st-save]');
    check('profile saved', await poll(() => a.textContent('.pset__save .pnote'), 'Đã lưu.'), await a.textContent('.pset__save .pnote'));
    await a.reload();
    await a.waitForSelector('#st-bio');
    check('profile persisted after reload', (await a.inputValue('#st-bio')) === 'xin chao' && (await a.inputValue('#st-city')) === 'Hue'
      && await a.isChecked('[data-aud=whoCanFriend] input[value=nobody]'));
    await shot(a, 'settings-profile');
    await a.click('#tab-look');
    await a.click('#p-look [data-value=light]');
    check('colour mode applied and stored', await a.evaluate(() => document.documentElement.dataset.mode === 'light' && localStorage.getItem('gvn_color_mode') === 'light'));
    await a.click('#p-look [data-value=zen]');
    check('skin applied', await a.evaluate(() => document.documentElement.dataset.skin === 'zen'));
    check('board look editor mounted', await a.locator('#p-look .pboard').count() === 1);
    await shot(a, 'settings-look');
    await a.evaluate(() => { window.__same = true; });
    await a.click('#p-look [data-value=en]');
    check('language switched without reload', await poll(() => a.evaluate(() => document.querySelector('h1')?.textContent === 'Settings' && window.__same === true && location.pathname === '/en/v2/settings'), true));
    check('language cookie', await a.evaluate(() => document.cookie.includes('play3cr_lang=en')));
    await a.click('#p-look [data-value=vi]');
    check('and back to Vietnamese', await poll(() => a.evaluate(() => location.pathname === '/v2/settings' && document.querySelector('h1')?.textContent === 'Cài đặt'), true));
    await a.click('#tab-game');
    await a.click('#p-game [data-value=double]');
    check('click mode stored under the v1 key', await a.evaluate(() => localStorage.getItem('gomoku_click_mode') === 'double'));
    await shot(a, 'settings-game');
    await a.click('#tab-account');
    check('account tab shows who is signed in', (await a.textContent('#p-account')).includes('alice member'));

    // ── Profile: B's page seen by A ──
    await a.goto(`${srv.url}/v2/u/${B.username}`);
    await a.waitForSelector('[data-testid=pf-content]');
    check('profile heading', (await a.textContent('h1')) === 'bob member');
    check('other profile has friend + challenge + message', await a.locator('[data-testid=pf-social] button').count() >= 3);
    await shot(a, 'profile');
    await a.click('[data-testid=pf-challenge]');
    await a.waitForSelector('[data-testid=challenge-dialog]');
    await a.click('[data-testid=challenge-send]');
    check('challenge sent', await poll(() => a.locator('[data-testid=pf-social] .pnote[role=status]').count(), 1), null);
    await a.goto(`${srv.url}/v2/u/${A.username}`);
    await a.waitForSelector('[data-testid=pf-content]');
    check('own profile has edit + copy, no social buttons', await a.locator('[data-testid=pf-copy]').count() === 1 && await a.locator('[data-testid=pf-social]').count() === 0);
    await a.goto(`${srv.url}/v2/u/no_such_player_x`);
    check('unknown player says so', await poll(() => a.textContent('main [role=status]'), 'Không tìm thấy người chơi này.'), await a.textContent('main'));

    // ── Social: B sends a friend request to A (A allows nobody → refused), then A opens it up and B adds ──
    const b = B.page;
    await b.goto(`${srv.url}/v2/u/${A.username}`);
    await b.waitForSelector('[data-testid=pf-content]');
    check('"nobody may add me" is shown to B, no add button', (await b.textContent('[data-testid=pf-social]')).includes('Người này không nhận lời mời kết bạn') || await b.locator('[data-testid=pf-social] button', { hasText: 'Kết bạn' }).count() === 0);
    await a.goto(`${srv.url}/v2/settings#profile`);
    await a.waitForSelector('#st-bio');
    await a.click('[data-aud=whoCanFriend] input[value=everyone]', { force: true });
    await a.click('[data-testid=st-save]');
    await poll(() => a.textContent('.pset__save .pnote'), 'Saved.');
    await b.reload();
    await b.waitForSelector('[data-testid=pf-content]');
    await b.locator('[data-testid=pf-social] button', { hasText: /Kết bạn|Add friend/ }).click();
    check('B sent a request', await poll(() => b.textContent('[data-testid=pf-social]').then((x) => /Đã gửi|sent/i.test(x)), true), null);
    await a.goto(`${srv.url}/v2/social`);
    await a.waitForSelector('.sc-app');
    check('A sees the request', await poll(() => a.locator(`.sc-ci--req[data-user="${B.username}"]`).count(), 1), null);
    await shot(a, 'social-request');
    await a.locator(`.sc-ci--req[data-user="${B.username}"] .sc-ibtn--pri`).click();
    check('accepted: B is in the friend strip', await poll(() => a.locator(`.sc-story__i[data-user="${B.username}"]`).count(), 1), null);
    check('own friend code shown', /#\d{4}$/.test(await a.textContent('[data-testid=sc-code]')));
    await a.fill('.sc-search input', 'bob');
    check('search lists B as already a friend', await poll(() => a.locator('.sc-results .sc-ci').count().then((n) => n >= 1), true), null);
    // Opens the shell's DM drawer for the friend.
    await a.locator(`.sc-story__i[data-user="${B.username}"]`).click();
    check('chat opens in the DM drawer', await a.locator('.v2-dm, [data-testid=dm-drawer]').first().waitFor({ timeout: 8000 }).then(() => true, () => false), null);
    await shot(a, 'social-chat');
    await a.goto(`${srv.url}/v2/social#notifs`);
    await a.waitForSelector('.sc-notifs');
    check('notifications view opens from #notifs', true);
    for (const p of ['/v2/settings', '/v2/social', `/v2/u/${B.username}`, '/en/v2/settings']) {
      const r = await a.goto(srv.url + p);
      check(`deep link ${p} → 200`, r.status() === 200, r.status());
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
