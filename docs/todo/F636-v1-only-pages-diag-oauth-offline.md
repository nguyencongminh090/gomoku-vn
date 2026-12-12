# F636 — Port or drop v1-only pages: diagnostic, oauth-complete, offline (retire-v1 stage 3)
**Status:** OPEN — code done 2026-12-12 on `feature/v1-pages-standalone` (uncommitted); left: real Google login on dev.play3cr.win
**Area:** client/diagnostic.html, client/oauth-complete.html, client/offline.html, client/js/diag/**, server/v2/serve.js:12, service worker
**From:** #634 stage 3, 2026-12-12   **Depends:** #634 (independent of #635)

## Problem
These 3 pages are served only by v1 and never reach the SPA (`serve.js:12`), so `client/` cannot be removed while they live.

## Scope
1. `oauth-complete`: find who redirects to it (server OAuth callback); port to a v2 route or a tiny static file outside `client/`.
2. `offline`: find the service-worker fallback reference (`pwa.ts`, sw); move to a static file the sw precaches.
3. `diagnostic` (/diag): read `.claude/rules/diagnostic-page-sync.md` first. Decide: port to v2, or keep as a standalone static
   page outside `client/`. `client/js/diag/**` is coupled to `TimerManager`/`room-socket`/`timer-sync-core`.
4. Update tests that assert these URLs; add a regression test that each URL still returns 200.

## Don't
- Don't change clock behaviour; the diag page must still show the same numbers.
- Don't break installed PWAs: offline URL stays reachable at the old path.

## Traps
- Cloudflare / sw caches keep old HTML: bump sw version, check `no-store` on oauth-complete.
- OAuth flow is login-critical: test a real Google login on `dev.play3cr.win` before prod.

## Done when
- The 3 URLs work with `client/` absent (verified by serving without it); `npm test` green; OAuth login and offline fallback checked in a real browser.

## Result (2026-12-12)
- Decision: all three → `standalone/` (git mv, same URLs), mounted by `server/standalone.js` before client/'s static. /diag NOT
  ported to v2: kept as-is, but it now loads v2's `client-v2/src/shared` copies (`/shared/js`, `/shared/css`) — the
  timer-sync-core the live v2 room runs, no third copy. oauth-complete gets `no-store`; sw.js/offline.html bytes unchanged (no CACHE bump).
- `scripts/cache-bust.js` hashes standalone/ as a 2nd root; v1 vite input `diagnostic` dropped; rule `diagnostic-page-sync.md` paths moved.
- Test: `server/tests/standalone-pages.test.js` (app with ONLY mountStandalone: 4 URLs 200, headers, every ref resolves); 9 suites repointed. `npm test` 6986 green.
- Real browser (repo copy, client/ reduced to: the 11 js modules the server `require`s at boot, index.html, login.html, assets/, vendor/): /diag ran a measurement → report;
  /oauth-complete.html#<guest user> → signed-in v2 home; SW precached /offline.html, offline nav showed it.
- client/ the 3 pages no longer need, but the SITE still does (stage 4 scope): server boot `require`s 11 client/js modules;
  index.html (earlyHints at boot); `server/v2/seo-head.js` reads client/<page>.html for every v2 root page — without
  login.html, `/login?error=oauth_failed` (oauth-complete's failure target) is a 500; /assets/**, /vendor/fonts, /js/skin-preload.js.
- Follow-up recorded: #637 (v2 clock.ts conformance test).
