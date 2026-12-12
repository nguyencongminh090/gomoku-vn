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

module.exports = { measure };
