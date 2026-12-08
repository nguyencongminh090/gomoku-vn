# F583 — Zod boundaries + `checkJs`: REST auth, profile, games & core routes
**Status:** OPEN
**Area:** `server/contracts/{auth,profile,games}.js`, `server/routes/{auth,profile,games,tournamentGames,presence,home,shell,health,engine-files}.js`
**From:** [F579](F579-zod-boundaries-checkjs.md), 2026-12-08   **Depends:** F579

## Problem
Core REST routes (`auth`, `profile`, `games`, `tournamentGames`, `presence`, `home`, `shell`, `health`, `engine-files` — 32 endpoints across 9 files) validate query/body inputs by hand and have no shared contracts for the v2 SPA.

## Scope
1. Add pure Zod contract modules `server/contracts/{auth,profile,games}.js` exporting request + response schemas and `z.infer` JSDoc `@typedef`s.
2. Wire `validateBody` / `validateQuery` (from `server/contracts/http.js`) on JSON body and query boundaries across those 9 route files where `BODY_INVALID` matches or preserves existing behaviour; keep route-specific error codes (`BIO_INVALID`, `SKIN_INVALID`, `INVALID_CREDENTIALS`, etc.) intact where tested.
3. Opt the touched route files and contracts into `// @ts-check`.

## Don't
- Do NOT reject a payload/query accepted today (F579 lesson: first cut 400'd `page=abc`/`2abc`/duplicate keys, reverted in 37f5a100). The schema reproduces current coercion/fallback (`parseInt || default`, enum-or-default, string-or-''); a new rejection is listed in Result, not shipped.
- Do NOT change existing 400 error codes asserted by `auth-error-codes.test.js` or `profile-route.test.js` (if Zod would collapse a specific code into `BODY_INVALID`, either map per-field codes or list the behaviour change first).
- Do NOT parse raw binary avatar upload bodies (`profile.js`) through JSON Zod schemas.

## Traps
- Zod 4: an absent key fails a bare `z.unknown()`/`z.any()` field with `nonoptional` → use `.optional().transform(…)` (see `server/contracts/rankings.js`).
- Query params are strings: use `z.coerce` and preserve current defaults/clamps (see `server/contracts/rankings.js` `clampedIntQueryParam`).
- `auth.js` must not leak unknown-user vs wrong-password differences (`INVALID_CREDENTIALS` only).

## Why this way
Follows F579 (`validateBody`/`validateQuery`, per-file `// @ts-check`, pure contracts importable by F580 SPA). Knowledge: `docs/knowledge/auth-session-oauth.md`, `docs/knowledge/i18n-and-server-message-codes.md`.

## Done when
- For each event/route, a regression case asserting a malformed-but-accepted-today input still gets today's result (not 400 / `bad_payload`).
- `npm run typecheck` and `npm test` green.
- Jest tests cover valid/invalid query and body payloads (400 `BODY_INVALID` shape) without regressing existing route error codes.
