module.exports = function (sel) {
  const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const parse = (s) => { const k = s.match(/color\(srgb ([^)]+)\)/); if (k) { const v = k[1].split(/[ /]+/).filter(Boolean).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; } const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; };
  const blend = (t, b) => [0, 1, 2].map((i) => t[i] * t[3] + b[i] * (1 - t[3]));
  const bgOf = (el) => { const chain = []; for (let e = el; e && e.nodeType === 1; e = e.parentElement) chain.push(e); let out = [0,0,0]; const rb=parse(getComputedStyle(document.body).backgroundColor); if (rb&&rb[3]>0) out=rb.slice(0,3); for (const e of chain.reverse()) { const b = parse(getComputedStyle(e).backgroundColor); if (b && b[3] > 0) out = blend(b, out); } return out; };
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden]'); };
  const root = document.querySelector(sel); if (!root) return 'noroot';
  const phone = innerWidth <= 860;
  const rr = root.getBoundingClientRect();
  const prim = [...root.querySelectorAll('.btn-confirm, .btn-danger, .btn-primary')].find(vis);
  const pr = prim && prim.getBoundingClientRect();
  const ints = [...root.querySelectorAll('button, input:not([type=radio]):not([type=checkbox]), .pill-group label, select, textarea')].filter(vis);
  const small = ints.map((el) => ({ el, r: el.getBoundingClientRect() })).filter((x) => Math.min(x.r.height, x.r.width) < (phone ? 44 : 24)).map((x) => `${(x.el.id || x.el.textContent || x.el.className).trim().slice(0, 16)} ${Math.round(x.r.width)}x${Math.round(x.r.height)}`);
  const fails = []; let min = 99; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const seen = new Set();
  while (w.nextNode()) { const t = w.currentNode; if (!t.textContent.trim()) continue; const el = t.parentElement; if (seen.has(el) || !vis(el)) continue; seen.add(el); const cs = getComputedStyle(el); const fg = parse(cs.color); if(!fg) continue; const bg = bgOf(el); const c = ratio(blend(fg, bg), bg); const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700); min = Math.min(min, c); if (c < (big ? 3 : 4.5)) fails.push(`${t.textContent.trim().slice(0, 18)} ${c.toFixed(2)}`); }
  const tracked = [...root.querySelectorAll('*')].filter((e) => vis(e) && parseFloat(getComputedStyle(e).letterSpacing) > 0.5).map(e=>e.className).slice(0,3);
  const wraps = [...root.querySelectorAll('.pill-group label')].filter((l) => vis(l) && l.getBoundingClientRect().height > 48).length;
  const tab = [...document.querySelectorAll('.ptabbar, .tabbar, .bottom-nav, nav[class*=tab]')].find(vis);
  const tabTop = tab ? tab.getBoundingClientRect().top : innerHeight;
  const topEl = pr ? document.elementFromPoint(pr.left + pr.width/2, pr.top + pr.height/2) : null;
  return { radius: getComputedStyle(root).borderRadius, w: Math.round(rr.width), bottom: Math.round(rr.bottom), primary: prim ? { inView: pr.top >= 0 && pr.bottom <= innerHeight, onTop: !!(topEl && prim.contains(topEl)), h: Math.round(pr.height) } : null, minC: +min.toFixed(2), fails, small, tracked, wraps };
};
