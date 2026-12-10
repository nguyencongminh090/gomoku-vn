# 2026-12-10 16:41 — #605 offline page retry button did nothing

## Prompt
`docs/todo/B605-offline-retry-blocked-by-csp.md` (found in the #602 browser pass).

## Root cause
`client/offline.html` used `onclick="location.reload()"`; the CSP's `script-src-attr 'none'` (`server/config/csp.js`) drops
inline handlers. The worker caches the response with that header, so it applies offline too.

## Fix
`<a class="retry" href="">`: the empty href is the URL the worker served the page for (path + query), no script, CSP unchanged.
`sw.js` cache `play3cr-offline-v1` → `v2`: the page is cached at install only, so without a changed `sw.js` installed users
would keep the dead button. A URL fragment is not kept on retry.

## Verification
`client/tests/pwa-install.test.js` (+2, failed before the fix). Browser pass, Chromium + Firefox + WebKit, real CSP and static
cache headers on a throwaway static server (no DB): old files reproduce (1 CSP violation, button dead); installed worker
upgrades to `v2`; server stopped → offline page, server back → link reloads `?id=abc`; 0 violations. "Network off" was a
stopped server; not tried on a real phone or installed PWA.
