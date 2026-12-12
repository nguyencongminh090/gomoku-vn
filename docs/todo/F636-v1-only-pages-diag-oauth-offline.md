# F636 — Port or drop v1-only pages: diagnostic, oauth-complete, offline (retire-v1 stage 3)
**Status:** OPEN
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
