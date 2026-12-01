/**
 * #519 — letter-case policy (docs/knowledge/ui-ux/letter-case.md): sentence case everywhere;
 * `text-transform: uppercase` only on data that is itself upper-case (codes, VS, CP, VI/EN).
 * Emphasis tags are authored upper-case in i18n instead of being CSS-transformed.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const CSS_DIR = path.join(__dirname, '..', 'css');
const ALLOWED = [
  '.join-code__input', // room code typed by the user
  '.hq-code__box', // room code cells
  '.pprov::first-letter', // sentence-case helper, capitalises one letter
  '.lang-switch', // VI / EN
  '.players-vs', // VS
  '.slot-card__role', // CP
];

// Rules still to be fixed by #519 (file: first 80 chars of selector). Each commit removes its group; empty at the end.
const PENDING = new Set([
  "platform.css: .pstats dt",
  "platform.css: .ptbl th",
  "platform.css: .pcard span",
  "platform.css: .ptable th",
  "profile.css: .pf-facts dt",
  "profile.css: .pf-nums dt",
  "profile.css: .pf-tbl th",
  "puzzles.css: .adm #us-detail h3",
  "puzzles.css: .adm .ri-sec__h",
  "room.css: .score-table th",
  "tournament.css: .standings-table th",
  "tournament.css: .cross-table thead th",
  "tournament.css: .bracket-round__label",
  "tournament.css: .bracket__col-title",
  "tournament.css: .podium__label",
  "tournament.css: .team-builder__field label",
]);

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

function uppercaseRules() {
  const out = [];
  for (const f of fs.readdirSync(CSS_DIR).filter((n) => n.endsWith('.css'))) {
    const css = strip(fs.readFileSync(path.join(CSS_DIR, f), 'utf8'));
    for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/text-transform\s*:\s*uppercase/.test(body)) out.push({ file: f, sel: sel.trim().replace(/\s+/g, ' ') });
    }
  }
  return out;
}

describe('letter-case policy (#519)', () => {
  test('text-transform: uppercase only on allowlisted selectors', () => {
    const bad = uppercaseRules()
      .filter((r) => !r.sel.split(',').every((s) => ALLOWED.some((a) => s.includes(a))))
      .map((r) => `${r.file}: ${r.sel.slice(0, 80)}`)
      .filter((k) => !PENDING.has(k));
    expect(bad).toEqual([]);
  });

  test('every allowlisted selector is still used (keeps the list honest)', () => {
    const rules = uppercaseRules();
    for (const a of ALLOWED) expect(rules.some((r) => r.sel.includes(a))).toBe(true);
  });

  test('PENDING has no stale entries (remove a key when its rule is fixed)', () => {
    const live = new Set(uppercaseRules().map((r) => `${r.file}: ${r.sel.slice(0, 80)}`));
    expect([...PENDING].filter((k) => !live.has(k))).toEqual([]);
  });

  test('user display names are never case-transformed in JS', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'rankings.js'), 'utf8');
    expect(src).not.toMatch(/displayName\)\.toUpperCase\(\)/);
  });
});
