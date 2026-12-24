# B676 — home.test "Create room modal…" fails under load
**Status:** ✅ FIXED 2026-12-24 — effect scheduling in client-v2/tests/setup.ts, see fix-log
**Area:** client-v2/tests/home.test.tsx
**From:** #672 gate runs, 2026-12-22   **Depends:** —

## Problem
"Create room modal enforces Renju/opening/blitz interlocks and submits room:create" fails in the full vitest run
(focus assertion: got `<body>`, expected the modal `<form>`). Passes alone (38/38). Seen 1/6 full runs without
the #672 files, 3/6 with them.

## Scope
1. Find the race (test.md: passes alone, fails under load → `waitFor`/fixed flush), fix test or product.
## Don't
- Don't just raise a timeout.
## Traps
- CI runs on 2 CPUs: likely to fail there too.
## Done when
- 10 full vitest runs green.
