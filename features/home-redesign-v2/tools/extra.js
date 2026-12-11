const fs = require('fs');
const ROOT = '/run/media/ngmint/Data/Programming/Programming/HTML/gomoku-vn';
const { chromium } = require(ROOT + '/node_modules/playwright');
const { io } = require(ROOT + '/node_modules/socket.io-client');
const B = 'http://localhost:3123';
const OUT = '/tmp/claude-1000/s/622533516040/scratchpad/shots2';
fs.mkdirSync(OUT, { recursive: true });
eval(fs.readFileSync(__dirname + '/measure.inc.js', 'utf8').replace('function measure', 'global.measure = function measure'));
const sum = (m) => JSON.stringify({ hs: m.hscroll, h1: m.h1, lines: m.h1Lines, fit: m.fit && m.fit.ok, s1: m.fit, play: m.playInFirstScreen, min: m.minContrast, fails: m.contrastFails.map((f) => f.text + ':' + f.ratio) });
async function signIn(ctx, name = 'Minh') {
  const u = 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const j = await (await ctx.request.post(B + '/api/auth/register', { data: { username: u, password: 'Passw0rd!x', displayName: name }, headers: { origin: B } })).json();
  await ctx.addInitScript((uid) => localStorage.setItem('gvn_user', JSON.stringify({ userId: uid, displayName: 'Minh', isGuest: false })), j.user.userId);
  return (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
}
(async () => {
  const b = await chromium.launch({ executablePath: '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1255/chrome-linux64/chrome' });
  const which = process.argv[2] || 'all';
  const open = async (ctx, url = '/') => { const p = await ctx.newPage(); const errs = []; p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 140)); }); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(B + url, { waitUntil: 'networkidle' }); await p.waitForTimeout(1200); return { p, errs }; };
  if (which === 'all' || which === 'mid') for (const [w, h] of [[900, 800], [1024, 768], [1100, 700]]) for (const st of ['in', 'out']) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'vi-VN' });
    if (st === 'in') await signIn(ctx);
    const { p, errs } = await open(ctx);
    const m = await p.evaluate(measure);
    await p.screenshot({ path: `${OUT}/mid-${st}-${w}.png` });
    await p.evaluate(() => scrollTo(0, document.querySelector('.c2-s3').getBoundingClientRect().top + scrollY));
    await p.waitForTimeout(2600);
    const s3 = await p.evaluate(() => ({ hs: document.documentElement.scrollWidth > innerWidth, five: [...document.querySelectorAll('.c2-five__t')].map((e) => Math.round(e.getBoundingClientRect().width)) }));
    await p.screenshot({ path: `${OUT}/mid-${st}-${w}-s3.png` });
    console.log('mid', st, w, sum(m), 's3', JSON.stringify(s3), 'err', errs);
    await ctx.close();
  }
  if (which === 'all' || which === 'mine') for (const [w, h] of [[1366, 650], [1280, 800], [1440, 900]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'vi-VN' });
    const cookie = await signIn(ctx);
    const s = io(B, { transports: ['websocket'], extraHeaders: { cookie, origin: B } });
    await new Promise((r) => s.on('connect', r));
    const joined = new Promise((r) => s.once('room:joined', r));
    s.emit('room:create', { roomName: 'Bàn của Minh', boardSize: 15, winningRule: 'freestyle', ranked: false, playerScope: 'all', ruleWall: false, rulePortal: false, ruleSwap2: false, openingRule: null, timerMode: 'per_move', timerSeconds: 60, timerIncrementSeconds: 0 });
    await joined;
    s.emit('room:sit', { slot: 1 });
    await new Promise((r) => setTimeout(r, 300));
    const { p, errs } = await open(ctx);
    const m = await p.evaluate(measure);
    const extra = await p.evaluate(() => ({ url: location.pathname + location.hash, mine: document.querySelector('.c2-mine')?.innerText.replace(/\n/g, ' | '), news: document.querySelector('.c2-news')?.innerText, copyH: Math.round(document.querySelector('.c2-copy')?.getBoundingClientRect().height || 0) }));
    await p.screenshot({ path: `${OUT}/mine-${w}.png` });
    console.log('mine', w, sum(m), JSON.stringify(extra), 'err', errs);
    s.close();
    await ctx.close();
  }
  if (which === 'all' || which === 'err') for (const mode of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
    await ctx.addInitScript((m) => localStorage.setItem('gvn_color_mode', m), mode);
    await ctx.route('**/api/auth/guest', (r) => r.fulfill({ status: 500, body: '{}' }));
    const { p } = await open(ctx);
    await p.click('#c2-play');
    await p.waitForTimeout(800);
    const m = await p.evaluate(measure);
    const err = m.contrastFails.concat([]).length;
    const txt = await p.evaluate(() => document.querySelector('.c2-err')?.textContent);
    await p.screenshot({ path: `${OUT}/err-${mode}.png` });
    console.log('err', mode, JSON.stringify(txt), sum(m));
    await ctx.close();
  }
  if (which === 'all' || which === 'focus') {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
    const { p } = await open(ctx);
    console.log('inert', await p.evaluate(() => document.querySelector('.c2-face').inert));
    await p.focus('#c2-play');
    const seq = [];
    for (let i = 0; i < 4; i++) { await p.keyboard.press('Tab'); seq.push(await p.evaluate(() => { const a = document.activeElement; return a.tagName + '.' + (a.getAttribute('class') || '') + (a.closest('.c2-stage') ? ' [IN STAGE]' : ''); })); }
    const svg = await p.evaluate(() => { const s = document.querySelector('.c2-face svg'); return { tabindex: s.getAttribute('tabindex'), cursor: getComputedStyle(s).cursor }; });
    const box = await p.locator('.c2-face').boundingBox();
    await p.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await p.waitForTimeout(300);
    const hover = await p.evaluate(() => ({ cursor: getComputedStyle(document.elementFromPoint(innerWidth * 0.6, innerHeight * 0.45)).cursor, ghost: document.querySelectorAll('.c2-face svg [class*=hover], .c2-face svg [class*=ghost], .c2-face svg [class*=preview]').length }));
    await p.screenshot({ path: `${OUT}/hover.png` });
    console.log('focus', JSON.stringify(seq), JSON.stringify(svg), JSON.stringify(hover));
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
