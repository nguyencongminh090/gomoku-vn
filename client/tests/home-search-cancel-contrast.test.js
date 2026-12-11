/**
 * Phone Home quick-match pill: "Huỷ tìm" was invisible in dark mode (1.06:1). The pill is cream in both colour
 * modes (--hh-chip-bg), but the cancel link kept shell.css's theme tokens (--c-ink = light ink in dark mode).
 */

'use strict';

const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'home-hero.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const phone = css.slice(css.indexOf('@media (max-width: 860px)'));
const light = css.match(/(?:^|\n):root\s*\{([^}]*)\}/)[1];
const dark = css.match(/:root\[data-mode="dark"\]\s*\{([^}]*)\}/)[1];

const token = (mode, name) => {
  const find = (block) => block.match(new RegExp(name + ':\\s*([^;]+);'));
  return ((mode === 'dark' && find(dark)) || find(light))[1].trim();
};
const parse = (mode, value) => {
  const v = value.replace(/var\((--[\w-]+)\)/g, (_, n) => token(mode, n));
  if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)).concat(1);
  const p = v.match(/rgba?\(([^)]+)\)/)[1].split(',').map(Number);
  return p.length === 4 ? p : p.concat(1);
};
const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
const lum = (c) => [0.2126, 0.7152, 0.0722].reduce((sum, k, i) => {
  const v = c[i] / 255;
  return sum + k * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
}, 0);
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

const decl = (selector, prop) => {
  const body = phone.split('}').map((r) => r.split('{')).find((r) => r[0].trim() === selector);
  expect(body).toBeDefined();
  return body[1].match(new RegExp('(?:^|;)\\s*' + prop + ':\\s*([^;]+)'))[1].trim();
};

const CANCEL = 'body.zen-lobby #screen-home #qm-actions .hq-cancel'; // two ids: beats shell.css's one-id theme rules

describe.each(['light', 'dark'])('phone quick-match cancel link, %s mode', (mode) => {
  test.each([['rest', CANCEL], ['hover', CANCEL + ':hover']])('%s state reads on the cream pill', (_, selector) => {
    const pill = over(parse(mode, token(mode, '--hh-chip-bg')), parse(mode, token(mode, '--hh-night')));
    const bg = over(parse(mode, decl(selector, 'background')), pill);
    const ink = over(parse(mode, decl(selector, 'color')), bg);
    expect(contrast(ink, bg)).toBeGreaterThanOrEqual(4.5);
  });
});
