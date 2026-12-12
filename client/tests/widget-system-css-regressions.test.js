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
    const body = rulesFor(fs.readFileSync(path.join(__dirname, '..', '..', 'standalone', 'css', 'diag.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), /^body\.diag$/).map((r) => r.body).join('\n');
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

  // #513: `.pl a { color: inherit }` (0,1,1) beats `.mbtn--primary` (0,1,0), so
  // <a class="mbtn mbtn--primary"> (puzzles-mine "Đăng puzzle mới") drew page ink on brand fill.
  test.each(['pbtn', 'mbtn'])('.pl a.%s--primary keeps --c-on-brand text (normal + hover)', (b) => {
    const all = [...rulesFor(components, new RegExp(`^\\.pl a\\.${b}--primary$`)),
      ...rulesFor(platform, new RegExp(`^\\.pl a\\.${b}--primary$`))];
    expect(all.some((r) => /(^|[;\s])color\s*:\s*var\(--c-on-brand\)/.test(r.body))).toBe(true);
    const hover = rulesFor(components, new RegExp(`^\\.pl a\\.${b}--primary:hover$`));
    expect(hover.length).toBeGreaterThan(0);
  });

  // #514: "Xoá ảnh" sits on the avatar tile's --tint (brand 16% into surface). Raw --c-error was
  // tuned for --c-surface: Zen dark 3.6, Zen light 4.1, Bento light 4.4 on the tint (< 4.5:1).
  test('avatar "Xoá ảnh" error text reaches 4.5:1 on the tile tint in all 6 themes', () => {
    const tokens = read('tokens.css');
    const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
    const mix = (a, b, p) => a.map((v, i) => v * p + b[i] * (1 - p));
    const lum = (c) => c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    const rule = rulesFor(platform, /#st-avatar-remove$/).map((r) => r.body).join(';');
    const m = rule.match(/color\s*:\s*color-mix\(in srgb,\s*var\(--c-error\)\s*(\d+)%,\s*var\(--c-ink\)\)/);
    expect(m).not.toBeNull();
    const pct = Number(m[1]) / 100;
    const blocks = [':root {', ':root[data-mode="light"] {', ':root[data-skin="zen"] {', ':root[data-skin="zen"][data-mode="light"] {',
      ':root[data-skin="bento"] {', ':root[data-skin="bento"][data-mode="light"] {'];
    for (const head of blocks) {
      const body = tokens.slice(tokens.indexOf(head)).split('}')[0];
      const v = (n) => hex(body.match(new RegExp(`--c-${n}:\\s*(#[0-9a-fA-F]{6})`))[1]);
      const tint = mix(v('brand'), v('surface'), 0.16);
      const text = mix(v('error'), v('ink'), pct);
      expect({ head, ok: ratio(text, tint) >= 4.5 }).toEqual({ head, ok: true });
    }
  });

  // #515: Settings tabs kept the underline-tab layout (padding 8px 0 10px, spacing in a 22px gap); since #511
  // the selected .ptab is a ringed pill, so the ring hugged the icon and clipped "Hồ sơ".
  test('Settings tabs pad inside the pill, not with zero side padding, at every breakpoint', () => {
    const tabs = rulesFor(platform, /^\.pset__tabs \.ptab$/);
    expect(tabs.length).toBeGreaterThan(0);
    for (const r of tabs) {
      const pad = r.body.match(/padding\s*:\s*([^;]+)/);
      if (pad) expect(pad[1].trim().split(/\s+/)[1]).not.toBe('0');
    }
    for (const r of rulesFor(platform, /^(\.pset )?\.pset__tabs$/)) {
      const gap = r.body.match(/(?:^|[;\s])gap\s*:\s*([^;]+)/);
      if (gap) expect(gap[1].trim()).toBe('var(--space-1)');
    }
  });

  // #517: Settings › Bàn cờ — 5 palette swatches filled the whole controls column (~120px tiles) while the live
  // preview sat in a 280px column; the preview box had no height, so resize() fell back to a viewport-height cap.
  test('Board settings: compact swatches, a wide square preview that refits its column', () => {
    const one = (re) => { const r = rulesFor(platform, re); expect(r.length).toBeGreaterThan(0); return r[0].body; };
    expect(one(/^\.pboard__swatches$/)).not.toMatch(/repeat\(5,\s*minmax\(0,\s*1fr\)\)/);
    expect(one(/^\.pboard__swatches$/)).toMatch(/minmax\(\d+px,\s*\d+px\)/);
    expect(one(/^\.pboard__board$/)).toMatch(/aspect-ratio\s*:\s*1\b/);
    const cols = one(/^\.pboard__grid$/).match(/minmax\(0,\s*(\d+)px\)/);
    expect(Number(cols[1])).toBeGreaterThanOrEqual(360);
    const js = fs.readFileSync(path.join(__dirname, '..', 'js', 'settings-board.js'), 'utf8');
    expect(js).toMatch(/new ResizeObserver\([\s\S]*preview\.resize\(\)[\s\S]*\.observe\(wrap\)/);
  });

  // #516: page-section rows use the shared folder tabs; filter rows keep the #511 chip look.
  describe('#516 folder tabs', () => {
    const html = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    const rowClass = (f, re) => { const m = html(f).match(re); expect(m).not.toBeNull(); return m[1]; };
    test.each([
      ['settings.html', /class="([^"]*pset__tabs[^"]*)"/],
      ['admin.html', /id="adm-tabs" class="([^"]*)"/],
      // tournament.html left this list with #539 (M4: sections + anchors instead of tabs; tournament-detail-anchors-css.test.js).
      ['login.html', /<nav class="([^"]*)" role="tablist"/],
      ['room.html', /<div class="([^"]*sidebar-tabs[^"]*)" role="tablist"/],
      ['tournament-match.html', /<div class="([^"]*sidebar-tabs[^"]*)" role="tablist"/],
    ])('%s section tabs opt into .ui-tabs--folder', (f, re) => {
      expect(rowClass(f, re).split(/\s+/)).toContain('ui-tabs--folder');
    });
    test.each([
      ['rankings.html', 'rk-scope'], ['rankings.html', 'rk-tabs'], ['profile.html', 'pf-chart-tabs'],
      ['clubs.html', 'cl-tabs'], ['club.html', 'cb-tabs'], ['index.html', 'rooms-tabs'], ['puzzle-editor.html', 'ed-steps'],
    ])('%s #%s (a filter, not a page section) stays a chip row', (f, id) => {
      const tag = html(f).match(new RegExp(`<[^>]*id="${id}"[^>]*>`))[0];
      expect(tag).not.toMatch(/ui-tabs--folder/);
    });
    test('selected folder tab = panel colour + brand top edge, for every state class the rows use', () => {
      const want = '.ui-tabs--folder > :is([aria-selected="true"], .is-active, .active, .tab-btn--active)';
      const sel = rules(components).filter((r) => r.sel.split(/,\s*(?![^()]*\))/).map((x) => x.trim()).includes(want));
      expect(sel.length).toBe(1);
      expect(sel[0].body).toMatch(/background:\s*var\(--ftab-panel\)/);
      expect(sel[0].body).toMatch(/box-shadow:\s*inset 0 3px 0 var\(--c-brand-text\)/);
    });
    test('old per-page tab looks are gone (one source: components.css)', () => {
      expect(rulesFor(read('room-arena.css'), /\.tab-btn--active$/)).toEqual([]);
      expect(rulesFor(read('room.css'), /\.tab-btn--active$/)).toEqual([]);
      expect(rulesFor(read('login.css'), /\.tab-btn\.active$/)).toEqual([]);
      expect(rulesFor(read('tournament.css'), /\.sub-tabs__btn\.is-active$/)).toEqual([]);
      for (const [f, re] of [['room-arena.css', /tab-btn/], ['tournament.css', /sub-tabs/], ['login.css', /tab-btn|\.tabs/]]) {
        for (const r of rulesFor(read(f), re).filter((x) => !/::before/.test(x.sel))) expect({ f, sel: r.sel, look: /border-bottom|border-radius|background\s*:/.test(r.body) }).toEqual({ f, sel: r.sel, look: false });
      }
    });
    test('no margin between a folder row and its panel', () => {
      expect(rulesFor(read('puzzles.css'), /^#adm-tabs$/).filter((r) => /margin-bottom/.test(r.body))).toEqual([]);
      for (const r of rulesFor(read('tournament.css'), /^\.sub-tabs$/)) {
        const m = r.body.match(/margin-bottom\s*:\s*([^;]+)/); if (m) expect(m[1].trim()).toBe('0');
      }
    });
  });
  test('B518: tournament format select is a tonal pill like the filter chips beside it, in every theme', () => {
    const lobby = rulesFor(read('lobby.css'), /^\.filter-select$/).map((r) => r.body).join('\n');
    expect(lobby).toMatch(/border-radius\s*:\s*var\(--ctl-r-pill\)/);
    expect(lobby).toMatch(/min-height\s*:\s*var\(--ctl-h-md\)/);
    expect(lobby).toMatch(/background-color\s*:\s*color-mix\(in srgb, var\(--c-ink\) var\(--ctl-fill-pct\)/);
    // the Zen lobby used to flatten it into a square grey box with the label touching the left edge
    expect(rulesFor(read('lobby-zen.css'), /\.filter-select$/)).toEqual([]);
  });
});
