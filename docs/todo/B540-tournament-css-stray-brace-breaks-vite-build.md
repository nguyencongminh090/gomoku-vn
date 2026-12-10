# B540 — Stray `}` in tournament.css fails `npx vite build`
**Status:** ✅ FIXED 2026-12-09 on `dev` (6c1385f3, logged as "untracked"; recorded under #540 on 2026-12-10)
**Area:** `client/css/tournament.css`
**From:** found during #539 slice 2 production-build check, 2026-12-04   **Depends:** —

## Problem
`npx vite build` stopped with `[lightningcss minify] Invalid empty selector`: one `}` too many in tournament.css.

## Result
- Fix, test (`client/tests/css-rule-structure.test.js`) and verification:
  [fix-log](../fix-log/2026-12-09-untracked-tournament-css-stray-brace.md).
- `origin/main` still has the stray brace; the next `dev` → `main` checkpoint carries the fix.
- An earlier uncommitted attempt in `../gomoku-vn-wt-540` (branch `fix/540-tournament-css-stray-brace`) is superseded.
