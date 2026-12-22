import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { OWN } from './src/texts';

/** Copies of the v1 modules v2 shares (F635); client/ keeps its own until v1 is deleted (F634 stage 4). */
const SHARED = resolve(import.meta.dirname, 'src/shared');

/** v1 keys the prototype uses. One text source: src/shared/js/i18n.js (copy of v1's), cut down at build time. */
const I18N_PREFIXES = [
  'rankings.', 'conn.', 'err.', 'start_modal.', 'game.', 'room.', 'sys.', 'series.', 'rule.',
  'home.', 'qm.', 'rooms.', 'lobby.', 'landing.', 'login.', 'modal.', 'notif.', 'private_chat.',
  'dm.', 'card.', 'friends.', 'challenge.', 'presence.', 'privacy.', 'shell.',
  'settings.', 'gset.', 'profile.', 'social.', 'badge.', 'clubs.', 'puzzles.', 'board.', 'avatar.', 'replay.', 'history.',
  'tournaments.', 'guide.', 'tdetail.', 'rules.', 'tmatch.', 'sched.', 'confirm.', 'pwa.',
];
const I18N_KEYS = new Set(['nav.logout', 'tabs.tournaments', 'seo.title_profile', 'seo.title_puzzle', 'seo.title_club', 'common.max_280', 'nav.settings', 'nav.social', 'nav.leave', 'nav.guest_badge', 'common.close_x', 'social.none_friends',
  // Admin auth-gate only (4 strings). Full admin.* / puzzles.* review dictionary loads in virtual:i18n-admin/* inside the lazy admin chunk.
  'admin.h1', 'admin.login', 'admin.forbidden', 'admin.error',
  // Room settings tab (F591): only these of v1's settings.* group.
  ...['group_room', 'group_room_hint_host', 'group_room_hint_guest', 'group_personal', 'group_personal_hint', 'vol_move', 'vol_tick',
    'vol_message', 'summary', 'timer_move_low', 'timer_game_low', 'timer_blitz_low'].map((k) => `settings.${k}`)]);

const ADMIN_I18N_PREFIXES = ['admin.', 'puzzles.'];

const I18N_FILE = resolve(SHARED, 'js/i18n.js');

/** The whole v1 dictionary of one language. */
function v1Dict(lang: string): Record<string, string> {
  const m = /const TRANSLATIONS = (\{[\s\S]*?\n\});/.exec(readFileSync(I18N_FILE, 'utf8'));
  if (!m) throw new Error('src/shared/js/i18n.js: TRANSLATIONS not found');
  const dict = (new Function(`return ${m[1]}`)() as Record<string, Record<string, string>>)[lang];
  if (!dict) throw new Error(`no dictionary for ${lang}`);
  return dict;
}

/** `virtual:i18n/vi` | `virtual:i18n/en` → the filtered v1 dictionary of one language; `virtual:i18n-admin/*` → admin-only keys. */
function v1I18n(): Plugin {
  return {
    name: 'v1-i18n',
    resolveId: (id) => (id.startsWith('virtual:i18n/') || id.startsWith('virtual:i18n-admin/') ? `\0${id}` : undefined),
    load(id) {
      if (id.startsWith('\0virtual:i18n/')) {
        this.addWatchFile(I18N_FILE);
        const dict = v1Dict(id.split('/').pop()!);
        const used = Object.entries(dict).filter(([k]) => I18N_KEYS.has(k) || I18N_PREFIXES.some((p) => k.startsWith(p)));
        return `export default ${JSON.stringify(Object.fromEntries(used))}`;
      }
      if (id.startsWith('\0virtual:i18n-admin/')) {
        this.addWatchFile(I18N_FILE);
        const dict = v1Dict(id.split('/').pop()!);
        const used = Object.entries(dict).filter(([k]) => ADMIN_I18N_PREFIXES.some((p) => k.startsWith(p)));
        return `export default ${JSON.stringify(Object.fromEntries(used))}`;
      }
      return undefined;
    },
  };
}

/**
 * dist/shell.json for server/v2/shell.js (#589): per lazy page its chunk, the chunks it imports and its CSS; the
 * dictionary chunk per language; the shell's texts per language; the landing hero's URLs. Hashed names are only known here.
 */
function staticShell(): Plugin {
  const { SHELL_KEYS } = createRequire(import.meta.url)('../server/v2/shell.js') as { SHELL_KEYS: string[] };
  return {
    name: 'v2-static-shell',
    apply: 'build',
    generateBundle(_, bundle) {
      const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
      const byFile = new Map(chunks.map((c) => [c.fileName, c]));
      const routes: Record<string, { js: string[]; css: string[] }> = {};
      for (const c of chunks) {
        const m = /\/src\/pages\/([\w-]+)\.tsx$/.exec(c.facadeModuleId ?? '');
        if (!m || !c.isDynamicEntry) continue;
        const js = new Set<string>(); const css = new Set<string>();
        const walk = (f: string) => {
          const ch = byFile.get(f);
          if (!ch || ch.isEntry || js.has(f) || js.has(`\0${f}`)) return;
          // A CSS-only chunk (a stylesheet shared by two pages) has no JS left: Vite drops the file after this hook, and
          // a modulepreload for it would 404. Its CSS still counts.
          if (ch.code.replace(/\/\*[\s\S]*?\*\/|export\s*\{\s*\};?|\s+/g, '') !== '') js.add(f);
          else js.add(`\0${f}`); // visited, not listed
          for (const x of (ch as any).viteMetadata?.importedCss ?? []) css.add(x);
          ch.imports.forEach(walk);
        };
        walk(c.fileName);
        routes[m[1]] = { js: [...js].filter((f) => !f.startsWith('\0')), css: [...css] };
      }
      const i18n: Record<string, string> = {}; const text: Record<string, Record<string, string>> = {};
      for (const lang of ['vi', 'en'] as const) {
        const c = chunks.find((x) => x.facadeModuleId === `\0virtual:i18n/${lang}`);
        if (!c) this.error(`no chunk for virtual:i18n/${lang}`);
        i18n[lang] = c.fileName;
        const all = { ...v1Dict(lang), ...OWN[lang] };
        text[lang] = Object.fromEntries(SHELL_KEYS.map((k) => {
          if (all[k] === undefined) this.error(`shell text ${k} missing in ${lang}`);
          return [k, all[k]];
        }));
      }
      if (!routes.rankings) this.error('no chunk for src/pages/rankings.tsx');
      // #606: the shell preloads the landing photo, so it needs the URLs exactly as the home sheet requests them.
      const homeCss = (routes.home?.css ?? []).map((f) => String((bundle[f] as { source?: unknown } | undefined)?.source ?? '')).join('');
      const heroUrl = (width: number, ext: string) => {
        const urls = new Set([...homeCss.matchAll(new RegExp(`url\\(["']?([^"')]*home-hero-${width}-[^"')]*\\.${ext}(?:\\?[^"')]*)?)["']?\\)`, 'g'))].map((m) => m[1]));
        if (urls.size !== 1) this.error(`home CSS: expected one .${ext} URL for home-hero-${width}, found ${urls.size}`);
        return [...urls][0];
      };
      // Assert the WebP fallback stayed in the built CSS too; preload targets the smaller AVIF candidate.
      heroUrl(720, 'webp');
      heroUrl(1280, 'webp');
      const hero = { x1: heroUrl(720, 'avif'), x2: heroUrl(1280, 'avif'), type: 'image/avif' };
      this.emitFile({ type: 'asset', fileName: 'shell.json', source: JSON.stringify({ routes, i18n, text, hero }, null, 1) });
    },
  };
}

/** Compress the final hashed bytes once on the build host. Variants live outside the public assets mount. */
function precompress(): Plugin {
  return {
    name: 'v2-precompress',
    apply: 'build',
    async writeBundle({ dir }, bundle) {
      if (!dir) return;
      const variants = resolve(dir, 'encoded');
      for (const enc of ['br', 'gzip']) await mkdir(resolve(variants, enc), { recursive: true });
      for (const file of Object.keys(bundle)) {
        if (!/^assets\/[\w.-]+\.(js|css)$/.test(file)) continue;
        const bytes = await readFile(resolve(dir, file));
        if (bytes.length < 1024) continue;
        const name = file.slice('assets/'.length);
        const br = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
        const gz = gzipSync(bytes, { level: 9 });
        if (br.length < bytes.length) await writeFile(resolve(variants, 'br', name), br);
        if (gz.length < bytes.length) await writeFile(resolve(variants, 'gzip', name), gz);
      }
    },
  };
}

/** The commit a build came from (shown on /v2/lab): the VPS would only ever receive the artifact. */
const git = (...a: string[]) => execFileSync('git', a, { cwd: import.meta.dirname, encoding: 'utf8' }).trim();
const COMMIT = git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', '--', '.') ? '-dirty' : '');

export default defineConfig({
  root: import.meta.dirname,
  base: '/v2/',
  plugins: [v1I18n(), staticShell(), precompress()],
  define: { __COMMIT__: JSON.stringify(COMMIT) },
  resolve: { alias: { '@shared': SHARED } },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
  server: { proxy: { '/api': 'http://localhost:3000', '/socket.io': { target: 'ws://localhost:3000', ws: true } } },
  test: { environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'], setupFiles: ['tests/setup.ts'] },
} as Parameters<typeof defineConfig>[0]);
