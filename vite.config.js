import { defineConfig } from 'vite';
import { resolve, dirname } from 'path';
import { cpSync, existsSync, mkdirSync } from 'fs';
import { findClassicScripts as scanClassicScripts } from './scripts/classic-scripts.js';

// Vite's HTML transform only bundles <script type="module"> and
// <link rel="stylesheet"> — every classic (non-module) <script src="js/...">
// across client/*.html is left as a literal, unprocessed reference (Vite logs
// "can't be bundled without type=module" for each one) and never gets copied
// into dist/. Without this plugin those files 404 in a production build,
// breaking every page that uses one (theme/ui-mode preload IIFEs run
// pre-paint on purpose — converting them to modules would defer them and
// reintroduce the flash-of-unstyled-content they exist to prevent — plus
// replay.html's whole non-entry.js script chain, plus the UMD modules like
// escape-utils.js/audio-manager.js/profanity-*.js that self-attach to a
// global and would otherwise get silently lazy-wrapped by Vite's commonjs
// plugin and never run — see the comment in client/js/room-entry.js).
//
// The file list is scanned out of client/*.html rather than hand-maintained:
// a hardcoded list drifts the moment a new classic <script src="js/..."> is
// added to a page and someone forgets to also add it here (this is exactly
// how profanity-filter.js/profanity-classifier-model.js 404'd in production
// the first time this plugin was written — TODO.md #65 fix-log).
// Scanner: scripts/classic-scripts.js (CommonJS so Jest can test it; ignores HTML comments, #194).
const findClassicScripts = () => scanClassicScripts(resolve(__dirname, 'client'));

function copyClassicScripts() {
  return {
    name: 'copy-classic-scripts',
    closeBundle() {
      const destDir = resolve(__dirname, 'dist/js');
      mkdirSync(destDir, { recursive: true });
      for (const file of findClassicScripts()) {
        // `file` may contain a subdirectory (e.g. `diag/diag-entry.js`, the
        // #168 page before #636 moved it to standalone/). cpSync does NOT create missing parents, so
        // without this the copy throws for anything below js/ and the page
        // 404s in production only — the same dev/prod split as TODO.md #65.
        const dest = resolve(destDir, file);
        mkdirSync(dirname(dest), { recursive: true });
        // #638: skin-preload.js lives in public/js now.
        const src = [resolve(__dirname, 'client/js', file), resolve(__dirname, 'public/js', file)].find(existsSync);
        cpSync(src, dest);
      }
    },
  };
}

export default defineConfig({
  root: 'client',
  plugins: [copyClassicScripts()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'client/index.html'),
        login: resolve(__dirname, 'client/login.html'),
        room: resolve(__dirname, 'client/room.html'),
        replay: resolve(__dirname, 'client/replay.html'),
        rankings: resolve(__dirname, 'client/rankings.html'),
        social: resolve(__dirname, 'client/social.html'),
        profile: resolve(__dirname, 'client/profile.html'),
        settings: resolve(__dirname, 'client/settings.html'),
        clubs: resolve(__dirname, 'client/clubs.html'),
        club: resolve(__dirname, 'client/club.html'),
        tournament: resolve(__dirname, 'client/tournament.html'),
        tournamentMatch: resolve(__dirname, 'client/tournament-match.html'),
        // The unlisted diagnostic page (#168) moved to standalone/ (#636): served as-is, not built.
      }
    }
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/socket.io': {
        target: 'ws://localhost:3000',
        ws: true
      }
    }
  }
});
