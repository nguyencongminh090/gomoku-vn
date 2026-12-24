# B684 — v2 does not preload the Nunito font
**Status:** ✅ FIXED 2026-12-24 (fix/684-nunito-preload; not deployed)
**Area:** client-v2/index.html, server/v2/shell.js
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
v1 preloaded the body font (#123, #263). Neither v2 document does.
Found by test and code reading; not reproduced in a browser.

## Scope
1. Measure first, then preload the woff2 files the family style.css uses (crossorigin).
2. Turn the `test.fails` marked #684 in client-v2/tests/page-load-guards.test.ts into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/api-early.test.js`

## Done when
- The guard passes as a plain test.
