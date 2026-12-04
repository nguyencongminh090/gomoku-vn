// #543 modal mockup screenshots + checks (static file, no server, no DB).
// Usage: node features/modal-redesign/shoot.js  → shots/<d>-<m>-<mode>[-zen]-<w>.png + shots/measure.json
// Checks: primary/confirm button inside the viewport (sticky footer), tap targets (< 44 phone, < 24 desktop),
// text contrast vs blended background (4.5:1, 3:1 large), labels with letter-spacing, h-scroll.
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const OUT = path.join(__dirname, 'shots'); fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.join(__dirname, 'mockups', 'modals.html');
const EXE = '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1243/chrome-linux64/chrome';
const SIZES = { 375: [375, 812], 1440: [1440, 900] };

function measure() {
  const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const parse = (s) => { const k = s.match(/color\(srgb ([^)]+)\)/); if (k) { const v = k[1].split(/[ /]+/).filter(Boolean).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; } const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; };
  const blend = (t, b) => [0, 1, 2].map((i) => t[i] * t[3] + b[i] * (1 - t[3]));
  const bgOf = (el) => { const chain = []; for (let e = el; e && e.nodeType === 1; e = e.parentElement) chain.push(e); let out = parse(getComputedStyle(document.body).backgroundColor).slice(0, 3); for (const e of chain.reverse()) { const b = parse(getComputedStyle(e).backgroundColor); if (b && b[3] > 0) out = blend(b, out); } return out; };
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('.mockbar'); };
  const root = document.querySelector('.modal, .start-modal__card');
  const phone = innerWidth <= 860;
  const prim = [...root.querySelectorAll('.btn-confirm, .btn-danger')].find(vis);
  const pr = prim && prim.getBoundingClientRect();
  const ints = [...root.querySelectorAll('button, input:not([type=radio]), .chip label, textarea, .switch')].filter(vis);
  const small = ints.map((el) => ({ el, r: el.getBoundingClientRect() })).filter((x) => Math.min(x.r.height, x.r.width) < (phone ? 44 : 24) && !x.el.classList.contains('switch'))
    .map((x) => `${(x.el.textContent || x.el.placeholder || x.el.className).trim().slice(0, 18)} ${Math.round(x.r.width)}x${Math.round(x.r.height)}`);
  const fails = []; let min = 99;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const seen = new Set();
  while (w.nextNode()) { const t = w.currentNode; if (!t.textContent.trim()) continue; const el = t.parentElement; if (seen.has(el) || !vis(el)) continue; seen.add(el);
    const cs = getComputedStyle(el); const fg = parse(cs.color); const bg = bgOf(el); const c = ratio(blend(fg, bg), bg); const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700);
    min = Math.min(min, c); if (c < (big ? 3 : 4.5)) fails.push(`${t.textContent.trim().slice(0, 20)} ${c.toFixed(2)}`); }
  const tracked = [...root.querySelectorAll('*')].filter((e) => vis(e) && parseFloat(getComputedStyle(e).letterSpacing) > 0.5).length;
  const chipWraps = [...root.querySelectorAll('.chip label')].filter((l) => vis(l) && l.getBoundingClientRect().height > 48).length;
  return { primary: prim ? { text: prim.textContent.trim(), inView: pr.top >= 0 && pr.bottom <= innerHeight, h: Math.round(pr.height) } : null,
    hScroll: document.documentElement.scrollWidth > innerWidth, minContrast: +min.toFixed(2), contrastFails: fails, smallTargets: small, tracked, chipWraps };
}

(async () => {
  const br = await chromium.launch({ executablePath: EXE });
  const out = {};
  const runs = [];
  for (const d of ['a', 'b']) for (const m of ['tournament', 'cancel', 'online', 'start']) for (const mode of ['dark', 'light']) runs.push({ d, m, mode });
  for (const m of ['tournament', 'cancel']) runs.push({ d: 'a', m, mode: 'dark', skin: 'zen' }, { d: 'b', m, mode: 'light', skin: 'zen' });
  for (const r of runs) {
    if (r.m !== 'tournament' && r.d === 'b' && !r.skin) continue; // shared shell: B differs only on the long form
    for (const [wid, [w, h]] of Object.entries(SIZES)) {
      const page = await br.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      const qs = new URLSearchParams({ d: r.d, m: r.m, mode: r.mode, shot: '1', ...(r.skin ? { skin: r.skin } : {}) });
      await page.goto(`${URL}?${qs}`); await page.waitForTimeout(300);
      const name = `${r.d}-${r.m}-${r.mode}${r.skin ? '-' + r.skin : ''}-${wid}`;
      await page.screenshot({ path: path.join(OUT, name + '.png') });
      out[name] = await page.evaluate(measure);
      await page.close();
    }
  }
  await br.close();
  fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify(out, null, 1));
  for (const [k, v] of Object.entries(out)) {
    const bad = [!v.primary || v.primary.inView ? '' : 'PRIMARY-OFFSCREEN', v.hScroll ? 'HSCROLL' : '', v.contrastFails.length ? 'contrast:' + v.contrastFails.join('|') : '', v.smallTargets.length ? 'small:' + v.smallTargets.join('|') : '', v.tracked ? 'tracked:' + v.tracked : '', v.chipWraps ? 'chipwrap:' + v.chipWraps : ''].filter(Boolean);
    console.log(k.padEnd(30), 'minC', v.minContrast, bad.join(' ') || 'OK');
  }
})();
