# F585 — Zod boundaries + `checkJs`: REST clubs, puzzles & admin routes
**Status:** ✅ DONE 2026-12-09 (uncommitted on `feature/585-zod-rest-clubs-puzzles-admin`)
**Area:** `server/contracts/{clubs,puzzles,admin}.js`, `server/routes/{clubs,puzzles,admin}.js`
**From:** [F579](F579-zod-boundaries-checkjs.md), 2026-12-08   **Depends:** F579

## Problem
The 3 largest REST route files (`clubs.js`: 32 endpoints, `puzzles.js`: 15 endpoints, `admin.js`: 17 endpoints — 64 endpoints total) validate inputs inline and lack typed contracts.

## Scope
1. Add pure Zod contract modules `server/contracts/{clubs,puzzles,admin}.js` with request/response schemas and `z.infer` JSDoc `@typedef`s.
2. Wire `validateBody` / `validateQuery` (from `server/contracts/http.js`) on JSON body and query endpoints across `clubs.js`, `puzzles.js`, and `admin.js` (can land as 3 small sub-commits, one per file).
3. Opt `clubs.js`, `puzzles.js`, `admin.js`, and the new contract modules into `// @ts-check`.

## Don't
- Do NOT reject a payload/query accepted today (F579 lesson: first cut 400'd `page=abc`/`2abc`/duplicate keys, reverted in 37f5a100). The schema reproduces current coercion/fallback (`parseInt || default`, enum-or-default, string-or-''); a new rejection is listed in Result, not shipped.
- Do NOT wrap raw binary image upload endpoints in `clubs.js` (`CLUB_IMAGE_EMPTY` etc.) with JSON Zod schemas.
- Do NOT alter existing `CLUB_*`, `PUZZLE_*`, or `ADMIN_*` error codes asserted by tests or clients.

## Traps
- Zod 4: an absent key fails a bare `z.unknown()`/`z.any()` field with `nonoptional` → use `.optional().transform(…)` (see `server/contracts/rankings.js`).
- `admin.js` routes sit behind `verifyAdmin`; keep auth/admin guards before body/query validation so unauthenticated callers still receive 401/403 instead of 400.
- `puzzles.js` move arrays and `clubs.js` pagination/search params must preserve existing bounds/defaults exactly.

## Why this way
Follows F579 pattern; these 3 files hold >60 endpoints so isolating them keeps diffs reviewable. Knowledge: `docs/knowledge/club-community.md`, `docs/knowledge/i18n-and-server-message-codes.md`.

## Done when
- For each event/route, a regression case asserting a malformed-but-accepted-today input still gets today's result (not 400 / `bad_payload`).
- `npm run typecheck` and `npm test` green.
- Jest tests verify valid/invalid payloads and 400 `BODY_INVALID` shape for `clubs`, `puzzles`, and `admin` routes.

## Result
- Contracts: `server/contracts/{clubs,puzzles,admin}.js` + `passthroughBodySchema`/`rawField` in `common.js`. Non-rejecting: no 400 added; `CLUB_*`/`PUZZLE_*`/`ADMIN_*` codes untouched.
- Wired: all JSON body endpoints + clubs list query (`page/limit/q`). Services still own business validation; other query strings stay raw (services parse them). Raw image upload routes untouched. Auth/guest guards run before validation.
- `// @ts-check` on the 3 routes + contracts; `PuzzleError.attemptsLeft` cast.
- Verification: tsc 0 errors; `contracts-rest-clubs-puzzles-admin.test.js`; full `npm test` 358 suites / 6857 tests pass.
