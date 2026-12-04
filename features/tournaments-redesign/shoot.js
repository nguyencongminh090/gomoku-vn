// Screenshots + measurements of the 5 tournament mockups (static files, no server, no DB).
// Usage: node features/tournaments-redesign/shoot.js [m1 m2 ...]
// → shots/<id>-<screen>-<mode>-<w>.png and shots/measure.json
// Measures per shot: h-scroll (also at 360), primary action inside the first screen (below the 56px nav,
// above the 64px phone tab bar), tap targets (< 44px at phone, < 24px anywhere), text contrast vs the
// alpha-blended ancestor background (4.5:1, 3:1 large), primary fill vs its background (3:1, non-text).
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const DIR = __dirname, MOCK = path.join(DIR, 'mockups'), OUT = path.join(DIR, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const all = fs.readdirSync(MOCK).filter((f) => /^m\d.*\.html$/.test(f)).map((f) => f.slice(0, -5)).sort();
const ids = process.argv.slice(2).length ? all.filter((f) => process.argv.slice(2).some((a) => f.startsWith(a))) : all;
const SCREENS = ['list', 'reg', 'live'];
const SIZES = { 375: [375, 812], 1440: [1440, 900] };

function measure() {
  const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const parse = (s) => { const k = s.match(/color\(srgb ([^)]+)\)/); if (k) { const v = k[1].split(/[ /]+/).filter(Boolean).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; } const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; };
  const blend = (top, bot) => [0, 1, 2].map((i) => top[i] * top[3] + bot[i] * (1 - top[3]));
  const bgOf = (el) => { // effective opaque background: blend ancestor background-colors bottom-up
    const chain = []; for (let e = el; e && e.nodeType === 1; e = e.parentElement) chain.push(e);
    let c = parse(getComputedStyle(document.documentElement).backgroundColor) || [0, 0, 0, 1];
    if (c[3] === 0) c = parse(getComputedStyle(document.body).backgroundColor);
    let out = c.slice(0, 3);
    for (const e of chain.reverse()) { const b = parse(getComputedStyle(e).backgroundColor); if (b && b[3] > 0) out = blend(b, out); }
    return out;
  };
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden], .mockbar, .sr'); };
  const tab = document.querySelector('.tabbar'); const tabH = tab && getComputedStyle(tab).display !== 'none' ? tab.getBoundingClientRect().height : 0;
  const navH = document.querySelector('.nav').getBoundingClientRect().height;
  // primary action
  const prim = [...document.querySelectorAll('[data-primary]')].find(vis);
  let primary = null;
  if (prim) {
    const r = prim.getBoundingClientRect();
    const fill = parse(getComputedStyle(prim).backgroundColor);
    primary = { text: prim.textContent.trim().replace(/\s+/g, ' '), top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), w: Math.round(r.width),
      inFirstScreen: r.top >= navH - 1 && r.bottom <= innerHeight - tabH,
      fillVsBg: fill && fill[3] > 0 ? +ratio(blend(fill, bgOf(prim.parentElement)), bgOf(prim.parentElement)).toFixed(2) : null,
      textVsFill: +ratio(parse(getComputedStyle(prim).color), bgOf(prim)).toFixed(2) };
  }
  // tap targets (inline links inside running text are exempt, WCAG 2.5.8)
  const ints = [...document.querySelectorAll('main a[href], main button, main input, main select, main [role=tab], main summary')].filter(vis).filter((el) => !(el.tagName === 'A' && el.closest('p')) && !el.hasAttribute('data-stretched'));  // data-stretched: link whose ::after covers the whole card
  const hs = ints.map((el) => ({ el, h: Math.round(el.getBoundingClientRect().height), w: Math.round(el.getBoundingClientRect().width) }));
  const phone = innerWidth <= 860;
  const small = hs.filter((x) => Math.min(x.h, x.w) < (phone ? 44 : 24));
  // text contrast
  const fails = []; let min = 99, n = 0;
  const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode; if (!t.textContent.trim()) continue;
    const el = t.parentElement; if (seen.has(el) || !vis(el)) continue; seen.add(el);
    const cs = getComputedStyle(el); const fg = parse(cs.color); if (!fg) continue;
    const bg = bgOf(el); const c = ratio(blend([...fg.slice(0, 3), fg[3] * +cs.opacity], bg), bg);
    const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700;
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5; n++;
    min = Math.min(min, c);
    if (c < need) fails.push(`${t.textContent.trim().slice(0, 24)} ${c.toFixed(2)}<${need}`);
  }
  const ph = [...document.querySelectorAll('main input[placeholder], .m5-side input[placeholder]')].filter(vis).map((el) => { const c = parse(getComputedStyle(el, '::placeholder').color); const bg = bgOf(el); return +ratio(blend(c, bg), bg).toFixed(2); });
  const focus = ratio(parse(getComputedStyle(document.documentElement).getPropertyValue('--c-focus').trim().replace(/^#(..)(..)(..)$/, (m, r, g, b) => `rgb(${parseInt(r, 16)},${parseInt(g, 16)},${parseInt(b, 16)})`)) || [0, 0, 0], bgOf(document.body));
  return { hscroll: document.documentElement.scrollWidth - innerWidth, primary, targets: ints.length, minTarget: Math.min(...hs.map((x) => Math.min(x.h, x.w))), smallTargets: small.length,
    smallList: small.slice(0, 4).map((x) => `${(x.el.textContent || x.el.getAttribute('aria-label') || x.el.tagName).trim().slice(0, 16)} ${x.w}x${x.h}`),
    textNodes: n, minContrast: +min.toFixed(2), contrastFails: fails.slice(0, 6), contrastFailCount: fails.length, focusRing: +focus.toFixed(2), placeholder: ph, docH: document.documentElement.scrollHeight };
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
  const prev = fs.existsSync(path.join(OUT, 'measure.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'measure.json'), 'utf8')) : {};
  for (const id of ids) {
    const rows = [];
    const shots = [];
    for (const s of SCREENS) for (const mode of ['dark', 'light']) for (const w of Object.keys(SIZES)) shots.push([s, mode, +w, '']);
    shots.push(['reg', 'dark', 375, '&done=1'], ['reg', 'dark', 1440, '&done=1']);
    for (const s of SCREENS) for (const w of [360, 768, 1024]) shots.push([s, 'dark', w, 'measure-only']);
    if (id.startsWith('m4')) shots.push(['list', 'dark', 375, '&nomatch=1'], ['list', 'dark', 1440, '&nomatch=1']);
    for (const [s, mode, w, extra] of shots) {
      const [vw, vh] = SIZES[w] || [w, w < 800 ? 780 : 768];
      const p = await b.newPage({ viewport: { width: vw, height: vh }, reducedMotion: 'reduce' });
      const errs = []; p.on('pageerror', (e) => errs.push(e.message));
      const q = `?screen=${s}&mode=${mode}&shot=1${extra === 'measure-only' ? '' : extra}`;
      await p.goto('file://' + path.join(MOCK, id + '.html') + q);
      await p.waitForTimeout(250);
      const m = await p.evaluate(measure);
      const name = `${id}-${s}${extra === '&done=1' ? '-done' : extra === '&nomatch=1' ? '-nomatch' : ''}-${mode}-${w}`;
      if (extra !== 'measure-only') {
        await p.screenshot({ path: path.join(OUT, name + '.png') });
        if (mode === 'dark') await p.screenshot({ path: path.join(OUT, name + '-full.png'), fullPage: true });
      }
      rows.push({ name, ...m, errs });
      await p.close();
    }
    prev[id] = rows;
    for (const r of rows) console.log(`${r.name.padEnd(34)} hs=${r.hscroll} prim=${r.primary ? `${r.primary.text}@${r.primary.top}-${r.primary.bottom} ${r.primary.inFirstScreen ? 'OK' : 'BELOW'} fill${r.primary.fillVsBg} txt${r.primary.textVsFill}` : 'none'} tgt<${r.name.endsWith('1440') ? 24 : 44}:${r.smallTargets} ${r.smallList.join('|')} cMin=${r.minContrast} cFail=${r.contrastFailCount} ${r.contrastFails.slice(0, 2).join('|')} ${r.errs.join('|')}`);
  }
  fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify(prev, null, 1));
  await b.close();
})();
