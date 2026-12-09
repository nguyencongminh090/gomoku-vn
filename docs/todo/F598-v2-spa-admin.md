# F598 — v2 SPA: Admin page
**Status:** OPEN
**Area:** `client-v2/src/pages/admin.tsx`, `client-v2/src/router.ts`, `client-v2/tests/**` (branch `feature/v2-spa`)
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
