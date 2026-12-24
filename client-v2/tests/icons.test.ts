// @ts-nocheck -- ported from v1 jsdom JS; regex groups are not worth typing
/**
 * Icon guards ported from v1's icon-label-review (#212) and icon-site-wide (#214), #672. A missing <symbol>
 * renders as nothing, silently. Per-page v1 markup checks now read the component that renders the control.
 */
import { describe, expect, test } from 'vitest';
import { OWN } from '../src/texts';
import { ALL_SHEETS, raw, source } from './css-sheets';

const fs = await import(/* @vite-ignore */ `${'node:fs'}`);

const symbols = new Set([...raw('../public/assets/icons/phosphor-sprite.svg').matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));
const code = (fs.readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.(tsx?|js)$/.test(f)).map((f) => `src/${f}`);
const i18n = source('src/shared/js/i18n.js');
// #677: the /lab kit gallery (dev page) names icons the sprite lacks. Remove with the fix.
const KNOWN_MISSING = ['gear', 'tag', 'users', 'pencil', 'squares-four'].map((n) => `src/pages/kit-gallery.tsx ph-regular-${n}`);

/** Icon names a file spells out: literal ids, and the short forms v2 prefixes with ph-regular- itself. */
function names(text: string): string[] {
  const full = [...text.matchAll(/ph-(?:regular|bold|fill)-[a-z0-9]+(?:-[a-z0-9]+)*/g)].map((m) => m[0]);
  const short = [...text.matchAll(/(?:\b(?:ic|ph)\(|\bicon=|\bicon:\s*|\btabBtn\('\w+',\s*(?:phone \? )?)['"]([a-z0-9-]+)['"]/g)].map((m) => m[1]);
  const maps = [...text.matchAll(/\b(?:TAB_ICON|STATUS_ICON)\b[^=\n]*=\s*\{([^}]*)\}/g)]
    .flatMap((m) => [...m[1].matchAll(/:\s*'([a-z0-9-]+)'/g)].map((x) => x[1]));
  // Names picked by a ternary / fallback inside the template, or passed positionally to a local helper.
  const picked = [...text.matchAll(/ph-regular-\$\{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/(?:\?|:|\|\|)\s*'([a-z0-9-]+)'/g)].map((x) => x[1]));
  const positional = [...text.matchAll(/(?:\banswer\('gtoast[^']*',|\btile\('\w+',|\bitem\('[\w-]+', '[\w-]+',|\['[^'\n]*',)\s*'([a-z0-9-]+)'(?=, (?:'[a-z0-9_]+\.[a-z0-9_.]+'|t\())/g)].map((m) => m[1]);
  short.push(...picked, ...positional);
  return [...full, ...[...short, ...maps].filter((n) => !n.startsWith('ph-')).map((n) => `ph-regular-${n}`)];
}
const has = (file: string, re: RegExp) => expect({ file, found: re.test(source(file)) }).toEqual({ file, found: true });

describe('icon + label review (#212)', () => {
  test('every referenced icon exists in the sprite', () => {
    const all = code.flatMap((f) => names(source(f)).map((n) => ({ f, n })));
    expect(all.length).toBeGreaterThan(100);
    expect([...new Set(all.filter((x) => !symbols.has(x.n)).map((x) => `${x.f} ${x.n}`))].sort()).toEqual([...KNOWN_MISSING].sort());
  });

  test('no text glyphs used as search / waiting icons', () => {
    expect(code.filter((f) => /[⌕⏳]/.test(source(f)))).toEqual([]);
  });

  test('search fields use the sprite magnifier', () => {
    has('src/pages/rankings.tsx', /class="psearch"><Icon[^>]*ph-regular-magnifying-glass/);
    has('src/pages/clubs.tsx', /class="psearch"><Icon[^>]*ph-regular-magnifying-glass/);
  });

  test('one icon per concept: join-by-code is a door, not the challenge sword', () => {
    has('src/pages/home-screen.tsx', /class="hq-enter"><Ic name="ph-regular-door-open"/);
  });

  test('settings: Account is not the admin shield; who-can-DM is a chat bubble, not the bio icon', () => {
    has('src/pages/settings.tsx', /account: 'user-gear'/);
    has('src/pages/settings.tsx', /\['whoCanDm', 'chat-circle'/);
    has('src/pages/settings.tsx', /<label for="st-bio">\{ic\('quotes'\)\}/);
  });

  test('settings: tab labels stay visible on mobile', () => {
    for (const f of ALL_SHEETS) expect({ f, hidden: /\.pset__tabs \.ptab[^{]*span \{[^}]*(display: none|clip-path)/.test(source(f)) }).toEqual({ f, hidden: false });
  });

  test('#214: no icon below 16px on platform pages', () => {
    const small: string[] = [];
    for (const file of ['src/shared/css/platform.css', 'src/shared/css/platform-shell.css']) {
      for (const [, sel, body] of source(file).matchAll(/([^{}]*(?:\.icon|svg)[^{}]*)\{([^}]*)\}/g)) {
        for (const [, px] of body.matchAll(/(?:^|[\s;])(?:width|height):\s*(\d+)px/g)) if (Number(px) < 16) small.push(`${file}: ${sel.trim()} ${px}px`);
      }
    }
    expect(small).toEqual([]);
  });

  test('shortened labels stay short (vi and en)', () => {
    for (const key of ['profile.bio_label', 'clubs.desc', 'settings.who_dm', 'settings.who_challenge', 'settings.who_friend', 'tdetail.back', 'tmatch.back']) {
      const values = [
        ...[...i18n.matchAll(new RegExp(`'${key.replace('.', '\\.')}': '([^']*)'`, 'g'))].map((m) => m[1]),
        ...[OWN.vi[key], OWN.en?.[key]].filter(Boolean),
      ];
      expect({ key, defined: values.length > 0, long: values.filter((v) => v.length > 20) }).toEqual({ key, defined: true, long: [] });
    }
  });

  test('the 280-character limit sits in the placeholder', () => {
    for (const [file, id] of [['src/pages/settings.tsx', 'st-bio'], ['src/pages/clubs.tsx', 'cl-desc'], ['src/pages/club.tsx', 'cb-desc-input']]) {
      has(file, new RegExp(`<textarea id="${id}"[^\\n]*placeholder=\\{t\\('common\\.max_280'\\)\\}`));
    }
  });
});

describe('site-wide icons (#214)', () => {
  test('the modal close button is the sprite x with a name', () => {
    has('src/kit.tsx', /class="modal__close" aria-label=\{closeLabel\}[^\n]*<Icon name="ph-bold-x" \/><\/button>/);
  });

  test('no ✕ / rotate / solved glyphs as controls (✕ in replay and room-extras is the X piece)', () => {
    const PIECES = ['src/pages/replay.tsx', 'src/room-extras.tsx'];
    const hits = code.filter((f) => !f.endsWith('i18n.js') && !PIECES.includes(f) && f !== 'src/shared/js/board.js')
      .filter((f) => /[✕↺↻]|'✓ '/.test(source(f)));
    expect(hits).toEqual([]);
  });

  test('back links lead with arrow-left; their strings carry no ← glyph', () => {
    has('src/pages/puzzles_play.tsx', /ph-regular-arrow-left[\s\S]{0,80}t\('puzzles\.back'\)/);
    has('src/pages/puzzles_editor.tsx', /ph-regular-arrow-left[\s\S]{0,80}t\('puzzles\.mine_back'\)/);
    for (const key of ['puzzles.back', 'puzzles.mine_back']) expect(i18n).not.toMatch(new RegExp(`'${key.replace('.', '\\.')}': '←`));
  });

  test('no emoji icons inside i18n strings', () => {
    expect(i18n + source('src/texts.ts')).not.toMatch(/[🔊🔇🎉]/u);
  });

  test('legacy screens: no icon below 16px and no off-scale 18px', () => {
    const bad: string[] = [];
    for (const f of ['src/shared/css/lobby.css', 'src/shared/css/lobby-zen.css', 'src/shared/css/tournament.css', '../standalone/css/diag.css']) {
      for (const line of source(f).split('\n')) {
        if (/\.icon\b[^{]*\{/.test(line) && /(font-size|width|height):\s*(1[2-58])px/.test(line)) bad.push(`${f}: ${line.trim()}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('main actions lead with a registry icon', () => {
    has('src/pages/clubs.tsx', /id="cl-create-toggle"[^\n]*<Icon name="ph-regular-plus-circle"/);
    for (const f of ['src/pages/puzzles.tsx', 'src/pages/puzzles_mine.tsx']) has(f, /<Button to="\/puzzles\/new"[^>]*>\s*<Icon name="ph-regular-plus-circle" \/>/);
    has('src/pages/puzzles_editor.tsx', /id="ed-add-answer"[\s\S]{0,600}ph-regular-plus-circle/);
    has('src/pages/puzzles_editor.tsx', /id="ed-submit"[^\n]*>\s*<Icon name="ph-regular-paper-plane-tilt" \/>\s*<span>\{t\('puzzles\.submit'\)\}/);
    // #506: single-colour stone tools dropped; auto (shuffle), eraser, target remain.
    has('src/pages/puzzles_editor.tsx', /ph-regular-shuffle[\s\S]*ph-regular-eraser[\s\S]*ph-regular-target/);
    expect(source('src/pages/puzzles_editor.tsx')).not.toMatch(/ph-fill-circle|pz-stone--/);
    expect(i18n).not.toMatch(/'puzzles\.add_answer': '\+/);
  });
});
