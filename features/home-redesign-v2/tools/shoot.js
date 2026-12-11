#!/usr/bin/env node
/* Shoots and measures the mockups. Start tools/serve.js first (port 3108).
 * Usage: node features/home-redesign-v2/tools/shoot.js [c1,c2,c3] [quick]
 *   full: 3 widths × signed-in/out × light, plus dark, zero-live, English and reduced-motion runs at 1440.
 * Writes shots/<concept>-<state>-<mode>-<w>[-live0|-en|-rm].png and shots/report.json. */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { chromium } = require('playwright');

const HERE = path.resolve(__dirname, '..');
const BASE = process.env.HR2_BASE || 'http://localhost:3108';
const EXE = '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1255/chrome-linux64/chrome';
const FILES = { c1: 'c1-san-khau', c2: 'c2-thu-mot-nuoc', c3: 'c3-nam-chuong' };
const concepts = (process.argv[2] || 'c1,c2,c3').split(',');
const QUICK = process.argv[3] === 'quick';
const OUT = path.join(HERE, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const WIDTHS = { 1280: 800, 1440: 900, 1920: 1080, 1366: 650, 1536: 730 }; // last two: real laptop viewports (browser chrome + taskbar)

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
    fit: (() => { const a = document.querySelector('[data-slide="1"]'), b = document.querySelector('[data-slide="2"]'); if (!a || scrollY) return null;
      return { s1Bottom: Math.round(a.getBoundingClientRect().bottom), s2Top: b && Math.round(b.getBoundingClientRect().top), vh: innerHeight, ok: Math.abs(a.getBoundingClientRect().bottom - innerHeight) <= 1 && (!b || b.getBoundingClientRect().top >= innerHeight - 1) }; })(),
  };
}

(async () => {
  const browser = await chromium.launch({ executablePath: EXE });
  const report = {};
  for (const c of concepts) {
    const file = FILES[c];
    const runs = [];
    for (const state of ['in', 'out']) {
      for (const w of QUICK ? [1440] : [1280, 1440, 1920]) runs.push({ state, mode: 'light', w, live: 3 });
      runs.push({ state, mode: 'dark', w: 1440, live: 3 });
      runs.push({ state, mode: 'light', w: 1440, live: 0, tag: 'live0' });
    }
    runs.push({ state: 'in', mode: 'light', w: 1440, live: 3, lang: 'en', tag: 'en' });
    runs.push({ state: 'out', mode: 'light', w: 1280, live: 0, lang: 'en', tag: 'en' });
    runs.push({ state: 'in', mode: 'light', w: 1440, live: 3, reduced: true, tag: 'rm' });
    if (c === 'c2') {
      for (const r of runs) r.extra = { frame: 17, ...(r.extra || {}) };
      for (const w of [1280, 1440, 1920]) runs.push({ state: 'out', mode: 'light', w, live: 3, extra: { frame: 17 }, scrollMid: true, tag: 'morph' });
      runs.push({ state: 'in', mode: 'dark', w: 1440, live: 0, extra: { frame: 17 }, scrollMid: true, tag: 'morph-live0' });
      for (const [sel, tag] of [['#c2-s2', 's2'], ['#c2-s3', 's3']]) for (const w of [1280, 1920]) runs.push({ state: 'in', mode: 'light', w, live: 3, extra: { frame: 17 }, scroll: sel, tag: tag + '' });
      runs.push({ state: 'out', mode: 'dark', w: 1440, live: 0, extra: { frame: 17 }, scroll: '#c2-s2', tag: 's2-live0' });
      for (const w of [1366, 1536]) for (const state of ['in', 'out']) runs.push({ state, mode: 'light', w, live: 3, extra: { frame: 17 }, tag: 'short' });
    }
    if (c === 'c3') for (const [sel, tag] of [['#c3-play', 'ch1'], ['#c3-learn', 'ch2'], ['#c3-rank', 'ch3'], ['#c3-end', 'end']]) runs.push({ state: 'in', mode: 'light', w: 1440, live: 3, scroll: sel, tag });
    if (c === 'c3') runs.push({ state: 'out', mode: 'dark', w: 1440, live: 0, scroll: '#c3-play', tag: 'ch1-live0' });
    if (c === 'c1') runs.push({ state: 'in', mode: 'dark', w: 1440, live: 0, tag: 'live0' });
    report[c] = [];
    for (const r of runs) {
      const ctx = await browser.newContext({ viewport: { width: r.w, height: WIDTHS[r.w] }, reducedMotion: r.reduced ? 'reduce' : 'no-preference', locale: 'vi-VN' });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 160)); });
      page.on('requestfailed', (q) => errors.push('failed: ' + q.url()));
      page.on('response', (s) => { if (s.status() >= 400) errors.push(s.status() + ' ' + s.url()); });
      const qs = new URLSearchParams({ state: r.state, mode: r.mode, live: String(r.live), lang: r.lang || 'vi', ...(r.extra || {}) });
      await page.goto(`${BASE}/hr2/${file}.html?${qs}`, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(r.reduced ? 300 : 1400);
      if (r.scroll) { await page.evaluate((sel) => { const e = document.querySelector(sel); scrollTo(0, e.getBoundingClientRect().top + scrollY - (e.dataset.slide ? 56 : 72)); }, r.scroll); await page.waitForTimeout(r.reduced ? 300 : 2600); }
      if (r.scrollMid) { await page.evaluate(() => scrollTo(0, window.C2_MORPH_MID || 400)); await page.waitForTimeout(400); }
      const m = await page.evaluate(measure);
      const name = `${c}-${r.state}-${r.mode}-${r.w}${r.tag ? '-' + r.tag : ''}`;
      await page.screenshot({ path: path.join(OUT, name + '.png') });
      if (r.w === 1440 && r.mode === 'light' && !r.tag) {
        // Load the lazy spot images first, then shoot the whole page from the top.
        await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((f) => setTimeout(f, 60)); } scrollTo(0, 0); });
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(OUT, name + '-full.png'), fullPage: true });
      }
      report[c].push({ name, ...m, errors });
      console.log(name, JSON.stringify({ hs: m.hscroll, h1: m.h1, lines: m.h1Lines, fit: m.fit && m.fit.ok, play: m.playInFirstScreen, min: m.minContrast, fails: m.contrastFails.length, run: m.running, err: errors.length }));
      await ctx.close();
    }
    // Added weight: the concept's own CSS + JS + shared kit, gzipped; spot images (lazy, below the fold) separately.
    const gz = (f) => zlib.gzipSync(fs.readFileSync(path.join(HERE, f))).length;
    const own = [`${c}.css`, `${c}.js`].filter((f) => fs.existsSync(path.join(HERE, f)));
    report[c].weight = { concept_gz: own.reduce((a, f) => a + gz(f), 0), kit_gz: gz('common.css') + gz('common.js'),
      spots_bytes: fs.readdirSync(path.join(HERE, 'assets')).filter((f) => f.endsWith('.webp')).reduce((a, f) => a + fs.statSync(path.join(HERE, 'assets', f)).size, 0) };
    console.log(c, 'weight', JSON.stringify(report[c].weight));
  }
  const prev = fs.existsSync(path.join(OUT, 'report.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'report.json'))) : {};
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ ...prev, ...report }, null, 1));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
