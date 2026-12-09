# F598 — v2 SPA: Admin page
**Status:** ✅ DONE 2026-12-10 (`ee840313` on `feature/v2-spa`)
**Area:** `client-v2/src/pages/admin.tsx`, `client-v2/src/admin/**`, `client-v2/src/router.ts`, `client-v2/src/app.tsx`, `server/v2/shell.js`, `client-v2/tests/admin.test.tsx` (branch `feature/v2-spa`)
**From:** F571 step 4 (owner sign-off 2026-12-09)   **Depends:** F592

## Problem
`admin.html` is not yet ported to `client-v2`.

## Scope
1. Port `admin.html` (user management/moderation, bans/roles, announcements, puzzle/club/tournament admin tools, diagnostics links) as an admin-gated lazy chunk.
2. Add Vitest tests for auth gating + real-browser pass as admin and non-admin.

## Don't
- Do NOT include admin code in the non-admin shell bundle.
- Do NOT bypass server-side admin auth checks (Zod-typed in F585).

## Why this way
Low traffic, isolated chunk, cleanly separated from player-facing pages.

## Done when
- Parity with `admin.html`, non-admin rejected cleanly, Vitest + real-browser pass green.

## Verification
- Vitest (`client-v2`): 14/14 files passed (`admin.test.tsx` 11/11, `clock-router.test.ts` 29/29, `shell.test.tsx` 10/10).
- Root Jest (`npm test`): 360/360 suites, 6974/6974 tests passed (incl. `v2-prototype.test.js` 76/76 + static shell non-preload assertion).
- Production build (`npm --prefix client-v2 run build`): isolated `admin-*.js` + `admin-*.css` + `virtual:i18n-admin/*`; zero admin symbols in `index-*.js` or main `vi`/`en` i18n bundles.
- Real-browser Chromium pass (scratch DB via `GOMOKU_DB_PATH`): anon & regular member rejected with zero console errors and zero requests to `admin-*` chunks; admin sees staff nav link, loads lazy chunk, exercises all 7 tabs, user/news CRUD, EN↔VI switch, and mobile 390px layout with zero console errors/5xx.
