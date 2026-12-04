/**
 * #539 M4 — the detail page's three folder tabs ("Cặp đấu", "Bảng xếp hạng", "Lịch sử ván đấu") became sections
 * (mockup m4-hanh-trinh.html: "a timeline instead of tabs"), so the #464 / #516 tab-strip invariants no longer
 * have a subject here. What carries over from #464: the in-page anchor row must never wrap to two lines or widen
 * the page at 360 px; it scrolls inside itself. jsdom has no layout, so this pins the CSS rules; the pixel
 * check is the real-browser pass (no horizontal page scroll at 360/390/1440).
 */

'use strict';

const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'tournaments-m4.css'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8');
function decls(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp('(^|\\n)' + esc + '\\s*\\{([^}]*)\\}'));
  if (!m) throw new Error('rule not found: ' + sel);
  return Object.fromEntries(m[2].split(';').map((d) => d.split(':').map((x) => x.trim())).filter((d) => d.length === 2 && d[0]));
}

describe('tournament detail sections and anchors (#539, carries #464)', () => {
  it('the page has sections, not a tab strip', () => {
    expect(html).not.toMatch(/role="tablist"/);
    expect(html).not.toMatch(/sub-tab/);
    for (const id of ['path', 'bracket-more', 'pairings-more', 'games-more', 'rules-more']) expect(html).toMatch(new RegExp(`id="${id}"`));
  });
  it('the anchor row scrolls inside itself, one line', () => {
    const row = decls('.tm4-anchors');
    expect(row.display).toBe('flex');
    expect(row['overflow-x']).toBe('auto');
    expect(row['flex-wrap'] || 'nowrap').toBe('nowrap');
  });
  it('chips never shrink or wrap their label, and are 44px tall on phones', () => {
    const chip = decls('.tm4-chip');
    expect(chip.flex).toBe('none');
    expect(chip['white-space']).toBe('nowrap');
    expect(css).toMatch(/@media \(max-width: 860px\) \{ \.tm4-chip \{ min-height: 44px; \} \}/);
  });
});
