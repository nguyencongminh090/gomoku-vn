import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const V1 = resolve(import.meta.dirname, '../client');

/** v1 keys the prototype uses. One text source: client/js/i18n.js, cut down at build time. */
const I18N_PREFIXES = ['rankings.', 'conn.', 'err.', 'start_modal.', 'game.', 'room.', 'login.err_'];
const I18N_KEYS = new Set(['lobby.rankings', 'nav.logout', 'nav.leave', 'shell.lobby', 'login.btn_login', 'login.btn_guest',
  'login.username', 'login.password', 'login.session_kicked']);

/** `virtual:i18n/vi` | `virtual:i18n/en` → the filtered v1 dictionary of one language. */
function v1I18n(): Plugin {
  const file = resolve(V1, 'js/i18n.js');
  return {
    name: 'v1-i18n',
    resolveId: (id) => (id.startsWith('virtual:i18n/') ? `\0${id}` : undefined),
    load(id) {
      if (!id.startsWith('\0virtual:i18n/')) return undefined;
      this.addWatchFile(file);
      const src = readFileSync(file, 'utf8');
      const m = /const TRANSLATIONS = (\{[\s\S]*?\n\});/.exec(src);
      if (!m) throw new Error('client/js/i18n.js: TRANSLATIONS not found');
      const all = new Function(`return ${m[1]}`)() as Record<string, Record<string, string>>;
      const dict = all[id.split('/').pop()!];
      if (!dict) throw new Error(`no dictionary for ${id}`);
      const used = Object.entries(dict).filter(([k]) => I18N_KEYS.has(k) || I18N_PREFIXES.some((p) => k.startsWith(p)));
      return `export default ${JSON.stringify(Object.fromEntries(used))}`;
    },
  };
}

/** The commit a build came from (shown on /v2/lab): the VPS would only ever receive the artifact. */
const git = (...a: string[]) => execFileSync('git', a, { cwd: import.meta.dirname, encoding: 'utf8' }).trim();
const COMMIT = git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', '--', '.', '../client') ? '-dirty' : '');

export default defineConfig({
  root: import.meta.dirname,
  base: '/v2/',
  plugins: [v1I18n()],
  define: { __COMMIT__: JSON.stringify(COMMIT) },
  resolve: { alias: { '@v1': V1 } },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
  // v1 modules live outside this folder.
  server: { fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:3000', '/socket.io': { target: 'ws://localhost:3000', ws: true } } },
  test: { environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'] },
} as Parameters<typeof defineConfig>[0]);
