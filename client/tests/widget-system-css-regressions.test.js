/**
 * ui/widget-system review (2026-12-01) — static guards for the shared widget layer.
 * Each test pins one regression the move to components.css introduced.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'css', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = (css) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));
const rulesFor = (css, re) => rules(css).filter((r) => r.sel.split(',').some((s) => re.test(s.trim())));

const components = read('components.css');
const platform = read('platform.css');

describe('widget-system CSS regressions', () => {
  test('.mseg is not forced to align-items:center (options must stretch to the track height)', () => {
    for (const r of rulesFor(platform, /^\.mseg$/)) expect(r.body).not.toMatch(/align-items\s*:\s*center/);
  });

  test('chevron selects are never given the background shorthand in page CSS', () => {
    const chevron = /(\.filter-select|\.setting-select|\.vselect|\.rx-declare-n|\.pform select|select\.cb-in|\.ui-select)$/;
    for (const f of ['lobby.css', 'lobby-zen.css', 'puzzles.css', 'platform.css', 'rooms-h.css', 'club.css']) {
      for (const r of rulesFor(read(f), chevron)) {
        expect({ file: f, sel: r.sel, shorthand: /(^|[;\s])background\s*:/.test(r.body) })
          .toEqual({ file: f, sel: r.sel, shorthand: false });
      }
    }
  });

  test('--shadow-pop tokens are real shadows, never var(--shadow) (which is `none` in Zen)', () => {
    const m = /--shadow-pop\s*:\s*([^;]+);[\s\S]*?--shadow-pop-soft\s*:\s*([^;]+);/.exec(platform);
    expect(m).not.toBeNull();
    for (const v of [m[1], m[2]]) {
      expect(v).not.toMatch(/var\(--shadow\)|none/);
      expect(v).toMatch(/rgba\(/);
    }
  });

  test('shared .pform input selector stays low-specificity so page/phone overrides win', () => {
    expect(components).not.toMatch(/\.pform input:not\(/);
    expect(components).toMatch(/\.pform input:where\(:not\(/);
  });

  test('diagnostic page maps the --c-* control tokens to its paper palette', () => {
    const body = rulesFor(read('diag.css'), /^body\.diag$/).map((r) => r.body).join('\n');
    for (const t of ['--c-field', '--c-surface-2', '--c-ink', '--c-border-strong', '--c-focus', '--c-brand']) {
      expect(body).toMatch(new RegExp(`${t}\\s*:`));
    }
  });

  test('phone touch targets: small platform controls get a 44px floor', () => {
    const phone = [...platform.matchAll(/@media \(max-width: 860px\)\s*\{([\s\S]*?)\}\s*\}/g)].map((m) => m[1]).join('\n');
    for (const cls of ['.pchip', '.padd input', '.mtbtn--sm', '.mseg__opt']) expect(phone).toContain(cls);
    const rooms = read('rooms-h.css');
    const at = rooms.search(/@media \(max-width: 860px\)\s*\{\s*\.vselect\s*\{\s*min-height:\s*44px/);
    expect(at).toBeGreaterThan(-1);
    // must sit at top level, not inside the .vselect declaration block (that silently voids it)
    const before = rooms.slice(0, at);
    expect((before.match(/\{/g) || []).length).toBe((before.match(/\}/g) || []).length);
  });

  test('.sub-tabs__btn does not get the ::after underline (tournament.css draws border-bottom)', () => {
    expect(components).not.toMatch(/\.sub-tabs__btn\.is-active::after/);
  });

  test('global :focus-visible in main.css paints --c-focus', () => {
    const r = rulesFor(read('main.css'), /^:focus-visible$/);
    expect(r.length).toBeGreaterThan(0);
    expect(r[0].body).toMatch(/outline:[^;]*var\(--c-focus/);
  });

  test('reduced motion covers .mback', () => {
    const rm = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(components);
    expect(rm).not.toBeNull();
    expect(rm[1]).toMatch(/\.mback,/);
    expect(rm[1]).toMatch(/\.mback:active/);
  });

  test('B512: .pl form-control reset has zero specificity so component colours (.mbtn--primary …) win', () => {
    const r = rules(platform).filter((x) => /:where\(button, input, textarea, select\)$/.test(x.sel));
    expect(r.length).toBe(1);
    expect(r[0].body).toMatch(/color\s*:\s*inherit/);
    // '.pl :where(…)' keeps (0,1,0) and ties with variants in the earlier components.css (B192 trap)
    expect(r[0].sel).toMatch(/^:where\(\.pl\) :where\(/);
  });

  describe('#511 soft filter-chip language (BRIEF-511 option B)', () => {
    const tokens = read('tokens.css');
    const PAGE_CSS = fs.readdirSync(path.join(__dirname, '..', 'css')).filter((f) => f.endsWith('.css') && !['components.css', 'tokens.css'].includes(f));

    test('one control radius scale in every skin; --ctl-r stays a soft rectangle, never a pill', () => {
      for (const [tok, val] of [['--ctl-r', '12px'], ['--ctl-r-sm', '8px'], ['--ctl-r-pill', '999px'], ['--ctl-r-card', '18px']]) {
        const vals = [...tokens.matchAll(new RegExp(`${tok}:\\s*([^;]+);`, 'g'))].map((m) => m[1].trim());
        expect(vals.length).toBeGreaterThanOrEqual(5);   // arena + zen×2 + bento×2
        expect(new Set(vals)).toEqual(new Set([val]));
      }
    });

    test('selected chip / segment option = tint + brand ring + decorative ✓', () => {
      for (const re of [/^\.pchip\[aria-pressed="true"\]$/, /^\.mseg__opt\[aria-pressed="true"\]$/, /^\.pseg__opt\.is-active$/, /^\.filter-pill\.is-active$/]) {
        const sel = rulesFor(components, re);
        expect(sel.some((r) => /box-shadow:\s*inset 0 0 0 var\(--ctl-ring-w\) var\(--c-brand-text\)/.test(r.body))).toBe(true);
        const before = rulesFor(components, new RegExp(re.source.replace(/\$$/, '::before$')));
        expect(before.some((r) => /content:\s*"✓"\s*\/\s*""/.test(r.body))).toBe(true);
      }
    });

    test('selected tabs carry the brand ring too (tint alone is ~1.15:1 vs the page)', () => {
      for (const re of [/^\.ptab\[aria-selected="true"\]$/, /^\.ui-tab\.is-active$/, /^\.vtab\[aria-selected="true"\]$/]) {
        expect(rulesFor(components, re).some((r) => /box-shadow:\s*inset 0 0 0 var\(--ctl-ring-w\) var\(--c-brand-text\)/.test(r.body))).toBe(true);
      }
      expect(rulesFor(read('rooms-h.css'), /^\.vtab\[aria-selected="true"\]$/)[0].body).toMatch(/inset 0 0 0 var\(--ctl-ring-w\) var\(--c-brand-text\)/);
    });

    test('hover is declared before the selected rule, so hovering a selected chip keeps its tint', () => {
      const i = (re) => rules(components).findIndex((r) => r.sel.split(',').some((x) => re.test(x.trim())));
      expect(i(/^\.mseg__opt:hover$/)).toBeLessThan(i(/^\.mseg__opt\[aria-pressed="true"\]$/));
      expect(i(/^\.pchip:hover$/)).toBeLessThan(i(/^\.pchip\[aria-pressed="true"\]$/));
    });

    test('base button is a borderless pill; tonal fills are opaque (mixed into --c-surface)', () => {
      const base = rulesFor(components, /^\.ui-btn$/)[0].body;
      expect(base).toMatch(/border:\s*var\(--ctl-bw\) solid transparent/);
      expect(base).toMatch(/border-radius:\s*var\(--ctl-r-pill\)/);
      expect(components + platform).not.toMatch(/var\(--ctl-(fill|tint)(-hover)?-pct\), transparent\)/);
    });

    test('no page CSS repaints a selected segment/chip with a brand fill (one widget language)', () => {
      for (const f of PAGE_CSS) {
        const css = read(f);
        for (const r of rules(css)) {
          if (!/(mseg__opt|pseg__opt|gset-segment__opt|pchip|filter-pill)[^,]*(\[aria-(pressed|selected|current)|\.is-active)/.test(r.sel)) continue;
          expect({ f, sel: r.sel, brandFill: /background(-color)?:\s*var\(--c-(brand|ink)\)/.test(r.body) }).toEqual({ f, sel: r.sel, brandFill: false });
        }
      }
    });

    test('phone puzzle filter rows that scroll keep room for the focus ring', () => {
      const pz = read('puzzles.css');
      expect(pz).toMatch(/\.pz-page \.pz-filter \.mseg \{[^}]*overflow-x: auto;[^}]*padding: 4px/);
    });
  });
});
