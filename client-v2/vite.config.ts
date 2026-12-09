import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { OWN } from './src/texts';

const V1 = resolve(import.meta.dirname, '../client');

/** v1 keys the prototype uses. One text source: client/js/i18n.js, cut down at build time. */
const I18N_PREFIXES = ['rankings.', 'conn.', 'err.', 'start_modal.', 'game.', 'room.', 'login.err_', 'sys.', 'series.', 'rule.'];
const I18N_KEYS = new Set(['lobby.rankings', 'nav.logout', 'nav.leave', 'shell.lobby', 'login.btn_login', 'login.btn_guest',
  'login.username', 'login.password', 'login.session_kicked', 'common.close_x',
  // Room settings tab (F591): only these of v1's settings.* / modal.* groups.
  ...['group_room', 'group_room_hint_host', 'group_room_hint_guest', 'group_personal', 'group_personal_hint', 'vol_move', 'vol_tick',
    'vol_message', 'summary', 'timer_move_low', 'timer_game_low', 'timer_blitz_low'].map((k) => `settings.${k}`),
  ...['board_size', 'win_rule', 'rule_wall', 'rule_portal', 'opening', 'opening_renju_hint', 'timer_mode', 'per_move', 'per_game', 'blitz',
    'time_label', 'time_plus', 'time_unit'].map((k) => `modal.${k}`)]);

const I18N_FILE = resolve(V1, 'js/i18n.js');

/** The whole v1 dictionary of one language. */
function v1Dict(lang: string): Record<string, string> {
  const m = /const TRANSLATIONS = (\{[\s\S]*?\n\});/.exec(readFileSync(I18N_FILE, 'utf8'));
  if (!m) throw new Error('client/js/i18n.js: TRANSLATIONS not found');
  const dict = (new Function(`return ${m[1]}`)() as Record<string, Record<string, string>>)[lang];
  if (!dict) throw new Error(`no dictionary for ${lang}`);
  return dict;
}

/** `virtual:i18n/vi` | `virtual:i18n/en` → the filtered v1 dictionary of one language. */
function v1I18n(): Plugin {
  return {
    name: 'v1-i18n',
    resolveId: (id) => (id.startsWith('virtual:i18n/') ? `\0${id}` : undefined),
    load(id) {
      if (!id.startsWith('\0virtual:i18n/')) return undefined;
      this.addWatchFile(I18N_FILE);
      const dict = v1Dict(id.split('/').pop()!);
      const used = Object.entries(dict).filter(([k]) => I18N_KEYS.has(k) || I18N_PREFIXES.some((p) => k.startsWith(p)));
      return `export default ${JSON.stringify(Object.fromEntries(used))}`;
    },
  };
}

/**
 * dist/shell.json for server/v2/shell.js (#589): per lazy page its chunk, the chunks it imports and its CSS; the
 * dictionary chunk per language; the shell's texts per language. Hashed names are only known here.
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
        const m = /\/src\/pages\/(\w+)\.tsx$/.exec(c.facadeModuleId ?? '');
        if (!m || !c.isDynamicEntry) continue;
        const js = new Set<string>(); const css = new Set<string>();
        const walk = (f: string) => {
          const ch = byFile.get(f);
          if (!ch || ch.isEntry || js.has(f)) return;
          js.add(f);
          for (const x of (ch as any).viteMetadata?.importedCss ?? []) css.add(x);
          ch.imports.forEach(walk);
        };
        walk(c.fileName);
        routes[m[1]] = { js: [...js], css: [...css] };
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
      this.emitFile({ type: 'asset', fileName: 'shell.json', source: JSON.stringify({ routes, i18n, text }, null, 1) });
    },
  };
}

/** The commit a build came from (shown on /v2/lab): the VPS would only ever receive the artifact. */
const git = (...a: string[]) => execFileSync('git', a, { cwd: import.meta.dirname, encoding: 'utf8' }).trim();
const COMMIT = git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', '--', '.', '../client') ? '-dirty' : '');

export default defineConfig({
  root: import.meta.dirname,
  base: '/v2/',
  plugins: [v1I18n(), staticShell()],
  define: { __COMMIT__: JSON.stringify(COMMIT) },
  resolve: { alias: { '@v1': V1 } },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
  // v1 modules live outside this folder.
  server: { fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:3000', '/socket.io': { target: 'ws://localhost:3000', ws: true } } },
  test: { environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'] },
} as Parameters<typeof defineConfig>[0]);
