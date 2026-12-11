/**
 * #624 — position:sticky died on every page without body.pl: main.css gave body overflow-x:hidden, which makes body a
 * (never-scrolling) scroll container. And .pnav is sticky only inside its 56px #pl-shell, so the shell must stick too.
 */
const fs = require('fs');
const path = require('path');
const css = (f) => fs.readFileSync(path.join(__dirname, '../css', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('#624 sticky nav', () => {
  test('html, body clip overflow-x (hidden stays first as the old-Safari fallback)', () => {
    expect(css('main.css').match(/html, body \{[^}]*\}/)[0]).toMatch(/overflow-x:\s*hidden;\s*overflow-x:\s*clip;/);
  });
  test('the nav host sticks, at the tab bar level so .ptabbar inside it is not pushed down', () => {
    expect(css('platform-shell.css')).toMatch(/#pl-shell \{ position: sticky; top: 0; z-index: 20; \}/);
    expect(css('platform-shell.css')).toMatch(/\.ptabbar \{[^}]*z-index: 20;/);
  });
});
