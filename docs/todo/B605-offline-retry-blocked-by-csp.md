# B605 — offline page: the retry button does nothing (CSP blocks its inline onclick)
**Status:** ✅ FIXED 2026-12-10 (see fix-log 2026-12-10-b605-offline-retry-csp)
**Area:** `client/offline.html`
**From:** #602 browser pass (2026-12-10)   **Depends:** —

## Problem
`offline.html` uses `onclick="location.reload()"`; the app's CSP `script-src-attr 'none'` blocks it (violation seen
with the page served by `sw.js` from the app server). v1 bug; v2 shows the same page since #602.

## Scope
1. Make retry work without inline script (external file the worker also caches, or a plain link); keep a test.

## Don't
- Do not loosen the CSP.

## Traps
- The worker caches only `offline.html`: an external script must be cached too; changing `sw.js` re-installs it.

## Done when
- With the network off, the button reloads once the network is back; no CSP violation.
