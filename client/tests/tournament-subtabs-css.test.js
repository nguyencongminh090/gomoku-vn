/**
 * #464 — tournament sub-tab labels ("Cặp đấu", "Bảng xếp hạng", "Lịch sử ván đấu") wrapped to two lines
 * at 390 px: flex items shrank and the label text broke. Labels must stay on one line; when the strip is
 * wider than the screen it scrolls inside itself instead of wrapping or widening the page.
 * jsdom has no layout, so this pins the CSS rules; the 390 px pixel check is the browser.cjs team shot.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'tournament.css'), 'utf8');

// #516: the strip is now the shared folder-tab row (components.css .ui-tabs--folder); the #464 invariants live there.
const components = fs.readFileSync(path.join(__dirname, '..', 'css', 'components.css'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8');
function cdecls(sel) {
  const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = components.match(new RegExp('(^|\\n)' + esc + '\\s*\\{([^}]*)\\}'));
  if (!m) throw new Error('rule not found: ' + sel);
  return Object.fromEntries(m[2].split(';').map((d) => d.split(':').map((x) => x.trim())).filter((d) => d.length === 2 && d[0]));
}

describe('tournament sub-tabs stay on one line (#464)', () => {
  it('the strip is the shared folder-tab row', () => {
    expect(html).toMatch(/<div class="sub-tabs ui-tabs--folder" role="tablist">/);
  });
  it('buttons do not shrink and their labels do not wrap', () => {
    const btn = cdecls('.ui-tabs--folder > :where([role="tab"])');
    expect(btn['white-space']).toBe('nowrap');
    expect(btn.flex).toBe('0 0 auto');
    expect(components).toMatch(/\.ui-tabs--folder > :where\(\[role="tab"\]\) \{ flex: 1 0 auto;/);   // phone: grows, never shrinks
  });
  it('an over-wide strip scrolls horizontally inside .sub-tabs', () => {
    const strip = cdecls('.ui-tabs--folder');
    expect(strip.display).toBe('flex');
    expect(strip['overflow-x']).toBe('auto');
    expect(strip['flex-wrap'] || 'nowrap').toBe('nowrap');
    expect(css).not.toMatch(/\.sub-tabs\s*\{[^}]*flex-wrap:\s*wrap/);
  });
  it('keyboard focus ring is drawn inside the button so the scroll strip does not clip it', () => {
    // main.css sets `:focus-visible { outline-offset: 2px !important }`; only an !important rule overrides it.
    expect(cdecls('.ui-tabs--folder > [role="tab"]:focus-visible')['outline-offset']).toBe('-2px !important');
  });
});
