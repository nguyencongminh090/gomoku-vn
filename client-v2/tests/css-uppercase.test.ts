// @ts-nocheck -- ported from v1 jsdom JS; regex groups are not worth typing
/**
 * #519 letter-case policy (docs/knowledge/ui-ux/letter-case.md): sentence case everywhere; `text-transform: uppercase`
 * only on data that is itself upper-case (codes, VS, CP, VI/EN). Restored by #670.
 */
import { describe, expect, test } from 'vitest';
import { ALL_SHEETS, source } from './css-sheets';

const ALLOWED = [
  '.join-code__input', // room code typed by the user
  '.hq-code__box', // room code cells
  '.pprov::first-letter', // sentence-case helper, capitalises one letter
  '.lang-switch', // VI / EN
  '.players-vs', // VS
  '.slot-card__role', // CP
];

function uppercaseRules() {
  const out = [];
  for (const f of ALL_SHEETS) {
    const css = source(f);
    for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/text-transform\s*:\s*uppercase/.test(body)) out.push({ file: f, sel: sel.trim().replace(/\s+/g, ' ') });
    }
  }
  return out;
}

describe('letter-case policy (#519)', () => {
  test('reads every sheet, pages included', () => {
    expect(ALL_SHEETS.length).toBeGreaterThanOrEqual(34);
    for (const f of ['src/app.css', 'src/pages/home.css', 'src/shared/css/platform.css']) expect(ALL_SHEETS).toContain(f);
  });

  test('text-transform: uppercase only on allowlisted selectors', () => {
    const bad = uppercaseRules()
      .filter((r) => !r.sel.split(',').every((s) => ALLOWED.some((a) => s.includes(a))))
      .map((r) => `${r.file}: ${r.sel.slice(0, 80)}`);
    expect(bad).toEqual([]);
  });

  test('every allowlisted selector is still used (keeps the list honest)', () => {
    const rules = uppercaseRules();
    for (const a of ALLOWED) expect(rules.some((r) => r.sel.includes(a))).toBe(true);
  });
});
