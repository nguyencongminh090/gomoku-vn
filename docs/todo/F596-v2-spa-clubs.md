# F596 — v2 SPA: Clubs pages (directory & club detail)
**Status:** ✅ DONE 2026-12-10 (code 1e34400f on feature/v2-spa, not pushed); remainder in #601
**Area:** `client-v2/src/pages/clubs.tsx`, `client-v2/src/pages/club.tsx`, `client-v2/src/router.ts`, `server/v2/shell.js`, `client-v2/tests/**` (branch `feature/v2-spa`)
**From:** F571 step 4 (owner sign-off 2026-12-09)   **Depends:** F592

## Problem
`clubs.html` and `club.html` have not yet been ported to `client-v2`.

## Scope
1. Port `clubs.html` (club directory, search, create club, user's clubs).
2. Port `club.html` (club overview, member roster & roles, join/leave/invite/manage, club rankings/tournaments/chat).
3. Add lazy routes, static shell headings, Vitest tests, and real-browser pass.

## Don't
- Do NOT change club REST/socket payload contracts (already Zod-typed in F585).

## Traps
- Club avatar/badge rendering must match v1 consistency rules (`.claude/rules/consistency.md`).

## Why this way
Clean self-contained domain with two pages sharing the same club API surface.

## Done when
- Parity with `clubs.html` and `club.html`; Vitest + `npm test` + real-browser pass green.
