# 2026-12-09 12:50 — untracked e2e: WebKit never reaches a room; homepage spec stale
## Prompt
run full e2e suite → "do 1 and 2" (fix homepage.spec.ts; find why webkit cannot enter a room)
## Root cause
1. `homepage.spec.ts` asserted `/` → `login.html`; since #549 a logged-out `/` shows the public landing at the same URL.
2. Helmet's defaults send `upgrade-insecure-requests` + HSTS. WebKit applies both to `http://localhost` (Chromium/Firefox exempt loopback), so every request became `https://localhost:PORT` and failed the TLS handshake. Login never completed; 42 specs timed out in `createRoom`. Surfaced by the first all-projects run (earlier baseline was chromium only).
3. Six specs need Chromium-only mechanisms: CDP throttling (`game-optimistic-render`), `context.setOffline` not closing an open WebSocket (`reconnect-banner`, `real-player-gameplay`) on Firefox/WebKit.
## Fix
server/config/csp.js `helmetOptions(directives, plainHttp)`; config.js `PLAIN_HTTP_TEST` (off by default, production headers unchanged); index.js uses it. e2e: homepage spec rewritten for the landing; 3 specs `test.skip(browserName !== 'chromium', reason)`. Docs: e2e/README.md (recipe + known state), skill playwright-e2e-safety. Regression: server/tests/csp.test.js (default keeps HSTS + UIR; flag drops only those, CSP otherwise intact).
## Verification
Full 192-test run on all 3 projects, Playwright 1.65.2: 55 fail → 6 fail (the Chromium-only ones) with the flag. After skips: those 4 specs + homepage re-run on 3 projects = 15 pass, 6 skipped. `npm test` 358 suites / 6861 pass. Not verified: a final full 192 run after the skips; the flag against a real WebKit/Safari dev session.
