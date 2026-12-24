// @ts-nocheck -- ported from v1 jsdom JS; regex groups are not worth typing
/**
 * Page-level CSS guards ported from the v1 suite (#672); each block is named after its v1 file. jsdom has no
 * layout, so these pin the rule that fixed each bug. Later sheets that could undo a rule are checked too.
 */
import { describe, expect, test } from 'vitest';
import { ALL_SHEETS, sheet, source } from './css-sheets';

const rules = (css) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));
/** Declarations of every rule that lists `sel` (exact selector, alone or in a list). */
const body = (css, sel) => {
  const found = rules(css).filter((r) => r.sel.split(/,(?![^(]*\))/).some((s) => s.trim() === sel));
  if (!found.length) throw new Error(`rule not found: ${sel}`);
  return found.map((r) => r.body).join(';');
};
const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('card-tokens', () => {
  test('tokens defined', () => {
    for (const t of ['--card-pad:', '--card-pad-lg:', '--card-radius:', '--card-gap:']) expect(sheet('main.css')).toContain(t);
  });

  // v1 also listed .tournament-card; v2 renders no such element.
  test.each([
    ['tournament.css', '.pairing-card'], ['puzzles.css', '.pz-card'], ['platform.css', '.pcard'],
    ['platform.css', '.prows--tickets .prow'], ['shell.css', 'body.zen-lobby .hrow'],
  ])('%s %s uses --card-* for padding and radius', (f, sel) => {
    const b = body(sheet(f), sel);
    expect(b).toMatch(/padding:\s*(var\(--card-pad(-lg)?\)|var\(--space-\d\)[^;]*)/);
    expect(b).toMatch(/border-radius:\s*var\(--(card-radius|radius-xl)\)/);
  });

  test('the puzzle shelf leaves room for card shadows inside its scrollport', () => {
    const strip = body(sheet('puzzles.css'), '.pz-page .pz-strip');
    expect(strip).toMatch(/overflow-x:\s*auto;/);
    expect(strip).toMatch(/padding:\s*10px 24px 48px;/);
  });
});

describe('modal-shell (#543)', () => {
  const comp = sheet('components.css');
  const surface = rules(comp).find((r) => /dialog\.cb-sheet/.test(r.sel) && /\.modal\b/.test(r.sel));

  test('one surface for every dialog family, on the modal radius token', () => {
    for (const fam of ['.modal', '.pcrop__dlg', 'dialog.cb-sheet', '.gset-panel', '.vsheet__panel', '.start-modal__card', '.match-result-card']) {
      expect(surface.sel.split(/,\s*/)).toContain(fam);
    }
    expect(surface.body).toMatch(/border-radius:\s*var\(--ctl-r-modal\)/);
    expect(sheet('tokens.css')).toMatch(/--ctl-r-modal:\s*24px/);
  });

  test('no page CSS repaints a dialog surface (radius / shadow / background on the shell selectors)', () => {
    const SHELL = /^(body\.zen-lobby\s+)?(:is\([^)]*\)\s+)?(\.modal|\.pcrop__dlg|dialog\.cb-sheet|\.gset-panel|\.start-modal__card|\.match-result-card)$/;
    for (const f of ALL_SHEETS.filter((s) => !/\/(components|tokens)\.css$/.test(s))) {
      for (const r of rules(source(f))) {
        if (!r.sel.split(/,\s*/).some((s) => SHELL.test(s.trim()))) continue;
        expect({ f, sel: r.sel, look: /box-shadow|background(-color)?\s*:/.test(r.body) || /border-radius:(?!\s*var\(--ctl-r-modal\))/.test(r.body) })
          .toEqual({ f, sel: r.sel, look: false });
      }
    }
  });

  test('the old ID-scoped create-room skin and the shell.css radius override are gone', () => {
    expect(sheet('lobby.css')).not.toMatch(/:is\(#modal-create/);
    expect(sheet('shell.css')).not.toMatch(/\.modal__actions \.btn|\.modal__quick/);
  });

  test('footer sticks to the bottom of the scrolling body; phone = bottom sheet with a grip', () => {
    const act = rules(comp).find((r) => r.sel === '.modal__actions');
    expect(act.body).toMatch(/position:\s*sticky/);
    expect(act.body).toMatch(/bottom:\s*0/);
    const at = comp.indexOf('@media (max-width: 860px) {\n  .modal-overlay {');
    expect(at).toBeGreaterThan(-1);
    expect(comp.slice(at)).toMatch(/\.modal-overlay \{ align-items: flex-end; padding: 0; \}/);
    expect(comp.slice(at)).toMatch(/\.modal::before \{[^}]*height: 4px/);
  });

  test('#544: no Lite/Advanced/quick-create styles left in lobby.css', () => {
    expect(sheet('lobby.css')).not.toMatch(/modal--lite|modal__advanced|modal__quick|modal__summary/);
  });

  test('dialog labels: sentence case, no tracking', () => {
    const label = body(comp, '.modal .setting-label');
    expect(label).toMatch(/letter-spacing:\s*0/);
    expect(label).toMatch(/text-transform:\s*none/);
  });

  test('choices in a dialog use the shared chip recipe: tint + brand ring + decorative ✓', () => {
    expect(body(comp, '.modal .pill-group input:checked + label')).toMatch(/box-shadow:\s*inset 0 0 0 var\(--ctl-ring-w\) var\(--c-brand-text\)/);
    expect(body(comp, '.modal .pill-group input:checked + label::before')).toMatch(/content:\s*"✓"\s*\/\s*""/);
  });

  test('destructive dialog buttons are tonal, never filled', () => {
    expect(body(comp, '.modal .btn-danger')).toMatch(/background-color:\s*var\(--c-error-bg\)/);
    const modals = source('src/tournament-modals.tsx');
    expect(modals).toMatch(/<DialogButton kind=\{danger \? 'danger' : 'confirm'\}/);
    expect(modals).not.toMatch(/<DialogButton[^\n]*style=/);
  });
});

describe('page-paper (#409 solid page background)', () => {
  const platform = sheet('platform.css');
  const tokens = sheet('tokens.css');

  test('--shadow-card is still defined in all six skin x mode blocks', () => {
    expect((tokens.match(/^\s*--shadow-card:/gm) || []).length).toBe(6);
  });

  test.each(['--bg-grid', '--bg-grid-minor', '--bg-leaf-op', '--bg-leaf-filter'])('%s token is gone', (name) => {
    expect(tokens).not.toContain(name);
  });

  test('no grid/leaf pseudo-element layers on body.pl / body.zen-lobby, in any sheet', () => {
    for (const f of ALL_SHEETS) {
      const css = source(f);
      expect({ f, hit: /body\.pl::(before|after)|body\.zen-lobby(:has\([^)]*\))?::(before|after)|assets\/patterns\/leaves/.test(css) })
        .toEqual({ f, hit: false });
    }
  });

  test('body.pl paints var(--c-bg) itself and is not forced transparent', () => {
    expect(platform).toMatch(/^body\.pl \{[^}]*background: var\(--c-bg\)/m);
    expect(platform).not.toMatch(/body\.pl, body\.zen-lobby \{ background: transparent/);
    expect(sheet('main.css')).toMatch(/html, body \{[^}]*background: var\(--c-bg\)/);
  });

  test('default skin uses the chosen solid colours (light #fafaf8, dark #121212)', () => {
    expect(body(tokens, ':root')).toMatch(/--c-bg:\s*#121212/);
    expect(body(tokens, ':root[data-mode="light"]')).toMatch(/--c-bg:\s*#fafaf8/);
  });

  test.each(['.ppanel', '.ptbl-wrap', '.phead'])('outer card %s shares --shadow-card', (sel) => {
    expect(body(platform, sel)).toContain('var(--shadow-card)');
  });
});

describe('ptbl-cell-padding: row highlight never sits flush against the text', () => {
  test.each(['.ptbl th', '.ptbl td'])('%s has no zero side padding', (sel) => {
    const pads = [...body(sheet('platform.css'), sel).matchAll(/(?:^|[;\s])padding:\s*([^;]+)/g)];
    expect(pads.length).toBeGreaterThan(0);
    for (const [, pad] of pads) {
      const [t, r = t, , l = r] = pad.trim().split(/\s+/);
      expect(parseInt(r, 10)).toBeGreaterThan(0);
      expect(parseInt(l, 10)).toBeGreaterThan(0);
    }
  });
});

describe('settings-save-bar-sticky (#215)', () => {
  const platform = sheet('platform.css');

  test('body.pl does not become a scroll container (overflow-x: clip after the hidden fallback)', () => {
    expect(body(platform, 'body.pl')).toMatch(/overflow-x:\s*hidden;\s*overflow-x:\s*clip/);
  });

  test('the sticky offset uses the tab bar height token + safe-area inset, not a bare 60px', () => {
    expect(platform).not.toMatch(/\.pset__save \{ bottom: 60px; \}/);
    expect(platform).toMatch(/\.pset__save \{ bottom: calc\(var\(--ptabbar-h\) \+ env\(safe-area-inset-bottom\)\); \}/);
    expect(platform).toMatch(/--ptabbar-h:\s*\d+px/);
  });

  test('the tab bar is exactly that tall (token shared, so they cannot drift apart)', () => {
    const bar = sheet('platform-shell.css').split('\n').find((l) => /^\s*\.ptabbar \{ display: flex/.test(l));
    expect(bar).toMatch(/box-sizing:\s*border-box/);
    expect(bar).toMatch(/min-height:\s*calc\(var\(--ptabbar-h\) \+ env\(safe-area-inset-bottom\)\)/);
  });
});

describe('sticky-nav-body (#624)', () => {
  test('html, body clip overflow-x (hidden stays first as the old-Safari fallback)', () => {
    expect(sheet('main.css').match(/html, body \{[^}]*\}/)[0]).toMatch(/overflow-x:\s*hidden;\s*overflow-x:\s*clip;/);
  });

  test('the nav host sticks, at the tab bar level so .ptabbar inside it is not pushed down', () => {
    expect(sheet('platform-shell.css')).toMatch(/#pl-shell \{ position: sticky; top: 0; z-index: 20; \}/);
    expect(sheet('platform-shell.css')).toMatch(/\.ptabbar \{[^}]*z-index: 20;/);
  });
});

// v1's #home-q heading and :empty reservations have no subject in v2 (rendered by the component, never empty markup).
describe('lobby-cls-reserve (B261)', () => {
  test('#pl-shell reserves exactly the .pnav height', () => {
    const shell = sheet('platform-shell.css');
    const nav = shell.match(/\.pnav \{[^}]*\bheight: (\d+)px/);
    const host = shell.match(/#pl-shell \{ min-height: (\d+)px; \}/);
    expect(nav && host).toBeTruthy();
    expect(host[1]).toBe(nav[1]);
  });
});

describe('toggle-row-alignment (#285): a wrapping hint must not squeeze the switch', () => {
  test('toggle label shrinks, switch keeps its width', () => {
    const name = body(sheet('lobby.css'), '.toggle-name');
    expect(name).toMatch(/flex:\s*1/);
    expect(name).toMatch(/min-width:\s*0/);
    expect(body(sheet('platform.css'), '.pswitch')).toMatch(/flex:\s*none/);
  });
});

describe('home-light-menu-text: phone Home whitens .pnav, its popups must not inherit that', () => {
  const shell = sheet('platform-shell.css');
  const hero = sheet('home-hero.css');

  test.each(['.pnav__menu', '.pbell__panel'])('%s sets its own text colour', (sel) => {
    expect(body(shell, sel)).toMatch(/(^|;)\s*color:\s*var\(--c-ink\)/);
  });

  test('home-hero still whitens .pnav (the reason the popups need their own colour)', () => {
    expect(hero).toMatch(/body\.zen-lobby\.is-home \.pnav \{[^}]*color: var\(--hh-on-photo\)/);
  });

  test('news card padding-right uses the same :not([hidden]) selector as the shared card rule', () => {
    expect(body(hero, 'body.zen-lobby #screen-home > .hnews:not([hidden])')).toMatch(/padding-right:\s*16px/);
  });
});

describe('home-live-thumb-stones (#419 mini board)', () => {
  const css = sheet('home-hero.css');

  test('the SVG board takes its own viewBox ratio, not the decorative 4/3', () => {
    expect(body(css, '.hh-mini--real')).toMatch(/aspect-ratio:\s*auto/);
    expect(body(css, '.hh-mini--real')).toMatch(/height:\s*auto/);
  });

  test('no CSS-drawn grid lines or span stones remain for the real board', () => {
    expect(css).not.toMatch(/\.hh-mini--real\s*>\s*\.is-[bw]/);
    expect(body(css, '.hh-mini--real')).not.toMatch(/repeating-linear-gradient|var\(--cols\)/);
  });

  test('grid strokes stay 1 device-independent px at any size', () => {
    expect(body(css, '.hh-mini__grid')).toMatch(/vector-effect:\s*non-scaling-stroke/);
  });
});

describe('tournament-stone-dot-css (#469): the black stone dot is visible in every mode', () => {
  const tokens = sheet('tokens.css');

  test('the black dot has a ring drawn in --c-ink-3', () => {
    expect(body(sheet('tournament.css'), '.match-stone-dot--black')).toMatch(/border:\s*1px solid var\(--c-ink-3\)/);
  });

  test.each([
    ':root', ':root[data-mode="light"]',
    ':root[data-skin="zen"]', ':root[data-skin="zen"][data-mode="light"]',
    ':root[data-skin="bento"]', ':root[data-skin="bento"][data-mode="light"]',
  ])('%s: ring >= 3:1 against surface and bg', (sel) => {
    const block = body(tokens, sel);
    const token = (name) => block.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'))[1];
    expect(contrast(token('c-ink-3'), token('c-surface'))).toBeGreaterThanOrEqual(3);
    expect(contrast(token('c-ink-3'), token('c-bg'))).toBeGreaterThanOrEqual(3);
  });
});

describe('tm4-toast-undo-overflow (#557), now .v2-tourn-toast', () => {
  // #678: v2's toast button lacks both declarations. Turn into a plain test with the fix.
  test.fails('the undo button keeps its label on one line', () => {
    const b = body(source('src/pages/tournament.css'), '.v2-tourn-toast button');
    expect(b).toMatch(/flex:\s*none/);
    expect(b).toMatch(/white-space:\s*nowrap/);
  });
});
