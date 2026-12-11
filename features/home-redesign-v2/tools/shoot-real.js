const fs = require('fs');
const path = require('path');
const { chromium } = require('/run/media/ngmint/Data/Programming/Programming/HTML/gomoku-vn/node_modules/playwright');
const B = 'http://localhost:3123';
const EXE = '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1255/chrome-linux64/chrome';
const OUT = process.env.OUT || '/tmp/claude-1000/s/622533516040/scratchpad/shots';
fs.mkdirSync(OUT, { recursive: true });
const H = { 1280: 800, 1440: 900, 1920: 1080, 1366: 650, 1536: 730 };
const LIVE = process.argv[2] || '3';
/* Contrast of every visible text run against the colour actually painted behind it. Walks up the ancestors for the
 * first opaque background; text over an image or gradient is reported separately (not measured). */
function measure() {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const mix = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const bgOf = (el) => {
    const stack = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage !== 'none' && !/gradient/.test(cs.backgroundImage) && e !== document.body) return { img: true };
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = stack.length - 1; i >= 0; i--) base = mix(stack[i], base);
    return base;
  };
  const rows = [];
  const walker = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement;
    if (el.closest('svg,[aria-hidden="true"],.hr-sr')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.top > innerHeight * 3) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    const fg = parse(cs.color); const bg = bgOf(el);
    if (bg.img) { rows.push({ text: n.textContent.trim().slice(0, 30), img: true }); continue; }
    const f = mix(fg, bg);
    const L1 = lum(f), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700;
    const large = size >= 24 || (size >= 18.66 && bold);
    rows.push({ text: n.textContent.trim().slice(0, 30), ratio: +ratio.toFixed(2), need: large ? 3 : 4.5 });
  }
  const measured = rows.filter((r) => !r.img);
  const fails = measured.filter((r) => r.ratio < r.need);
  const min = measured.reduce((m, r) => Math.min(m, r.ratio), 99);
  const play = document.querySelector('.hr-play');
  const pr = play && play.getBoundingClientRect();
  return {
    hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    h1: document.querySelectorAll('h1').length,
    playInFirstScreen: !!pr && pr.bottom <= innerHeight && pr.top >= 0,
    minContrast: +min.toFixed(2), contrastFails: fails.slice(0, 8), measured: measured.length, overImage: rows.length - measured.length,
    running: document.getAnimations().filter((a) => a.playState === 'running').length,
    h1Lines: (() => { const h = document.querySelector('h1'); if (!h) return 0; return Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)); })(),
    // Slide fit (C2 round 2): slide 1 must end at the fold and nothing of slide 2 may show in the first screen.
    fit: (() => { const a = document.querySelector('.c2-s1'), b = document.querySelector('.c2-s2'); if (!a || scrollY) return null;
      return { s1Bottom: Math.round(a.getBoundingClientRect().bottom), s2Top: b && Math.round(b.getBoundingClientRect().top), vh: innerHeight, ok: Math.abs(a.getBoundingClientRect().bottom - innerHeight) <= 1 && (!b || b.getBoundingClientRect().top >= innerHeight - 1) }; })(),
  };
}


(async () => {
  const browser = await chromium.launch({ executablePath: EXE });
  const runs = [];
  for (const state of ['in', 'out']) {
    for (const w of [1280, 1366, 1440, 1536, 1920]) runs.push({ state, mode: 'light', w });
    runs.push({ state, mode: 'dark', w: 1440 });
    runs.push({ state, mode: 'light', w: 1440, lang: 'en', tag: 'en' });
    runs.push({ state, mode: 'light', w: 1440, reduced: true, tag: 'rm' });
    runs.push({ state, mode: 'light', w: 1440, scrollMid: true, tag: 'morph' });
    runs.push({ state, mode: 'light', w: 1440, scroll: '.c2-s2', tag: 's2' });
    runs.push({ state, mode: 'dark', w: 1440, scroll: '.c2-s3', tag: 's3' });
  }
  if (LIVE === '0') runs.splice(0, runs.length, ...runs.filter((r) => ['1440', '1366'].includes(String(r.w)) && !r.tag || r.tag === 's2' || r.tag === 'morph'));
  const ONLY = process.argv[3];
  if (ONLY) runs.splice(0, runs.length, ...runs.filter((r) => r.state === ONLY));
  const report = [];
  let n = 0;
  for (const r of runs) {
    const ctx = await browser.newContext({ viewport: { width: r.w, height: H[r.w] }, reducedMotion: r.reduced ? 'reduce' : 'no-preference', locale: r.lang === 'en' ? 'en-US' : 'vi-VN' });
    if (r.state === 'in') {
      const u = 'shot' + Date.now().toString(36) + (n++);
      const res = await ctx.request.post(B + '/api/auth/register', { data: { username: u, password: 'Passw0rd!x', displayName: 'Minh' }, headers: { origin: B } });
      const j = await res.json();
      await ctx.addInitScript((uid) => localStorage.setItem('gvn_user', JSON.stringify({ userId: uid, displayName: 'Minh', isGuest: false })), j.user.userId);
    }
    await ctx.addInitScript(([m, l]) => { localStorage.setItem('gvn_color_mode', m); localStorage.setItem('play3cr_lang', l); }, [r.mode, r.lang || 'vi']);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 160)); });
    page.on('requestfailed', (q) => { if (!/socket\.io/.test(q.url())) errors.push('failed: ' + q.url()); });
    page.on('response', (s) => { if (s.status() >= 400) errors.push(s.status() + ' ' + s.url()); });
    await page.goto(B + (r.lang === 'en' ? '/en/' : '/'), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(r.reduced ? 400 : 1500);
    if (r.scroll) { await page.evaluate((sel) => { const e = document.querySelector(sel); scrollTo(0, e.getBoundingClientRect().top + scrollY - 56); }, r.scroll); await page.waitForTimeout(2800); }
    if (r.scrollMid) { await page.evaluate(() => { const s2 = document.querySelector('.c2-s2'); scrollTo(0, (s2.getBoundingClientRect().top + scrollY - 56) / 2); }); await page.waitForTimeout(500); }
    const m = await page.evaluate(measure);
    const extra = await page.evaluate(() => ({ mode: document.documentElement.getAttribute('data-mode'), nav: document.querySelector('.pnav')?.getBoundingClientRect().height, navPos: getComputedStyle(document.querySelector('#pl-shell') || document.body).position, lamp: !!document.querySelector('#screen-home'), board: !!document.querySelector('.c2-face svg'), cards: document.querySelectorAll('.c2-g').length, slot: !!document.querySelector('.c2-slot'), scroller: document.scrollingElement.scrollHeight }));
    const name = `${LIVE === '0' ? 'live0-' : ''}${r.state}-${r.mode}-${r.w}${r.tag ? '-' + r.tag : ''}`;
    await page.screenshot({ path: path.join(OUT, name + '.png') });
    if (r.w === 1440 && r.mode === 'light' && !r.tag) {
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((f) => setTimeout(f, 80)); } scrollTo(0, 0); });
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(OUT, name + '-full.png'), fullPage: true });
    }
    report.push({ name, ...m, ...extra, errors });
    console.log(name, JSON.stringify({ hs: m.hscroll, h1: m.h1, lines: m.h1Lines, fit: m.fit, play: m.playInFirstScreen, min: m.minContrast, fails: m.contrastFails.map((f) => f.text + ':' + f.ratio), run: m.running, ...extra, err: errors }));
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, `report${LIVE === '0' ? '-live0' : ''}${ONLY ? '-' + ONLY : ''}.json`), JSON.stringify(report, null, 1));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
