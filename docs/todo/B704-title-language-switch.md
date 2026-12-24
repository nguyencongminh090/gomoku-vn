# B704 — Tab title keeps the old language after a language switch
**Status:** ✅ FIXED 2026-12-24 (a switch retitles TITLES pages and pages with no title of their own; named titles are left alone)
**Area:** client-v2/src/app.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
`TitleSync` runs on route change only, so switching language (login page button) leaves the title in the previous language. v1 retitled at once.

## Scope
1. Make `TitleSync` depend on `lang` too, without overwriting the server title of the opened page (#614).
2. Turn the `test.fails` marked #704 in client-v2/tests/shell.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/page-title-server-meta.test.js`

## Done when
- The guard passes as a plain test.
