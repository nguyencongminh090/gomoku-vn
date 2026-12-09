# F584 — Zod boundaries + `checkJs`: REST social routes (friends, dm, challenges, invites, notifications)
**Status:** ✅ DONE 2026-12-09 (uncommitted on `feature/584-zod-rest-social`)
**Area:** `server/contracts/{social,dm,challenges}.js`, `server/routes/{friends,dm,challenges,room-invites,notifications}.js`
**From:** [F579](F579-zod-boundaries-checkjs.md), 2026-12-08   **Depends:** F579

## Problem
The 5 social REST route files (`friends`, `dm`, `challenges`, `room-invites`, `notifications` — 24 endpoints) validate query/body parameters ad-hoc (`Number.isInteger`, `typeof`, manual trim/length checks) with no shared contracts for the v2 SPA.

## Scope
1. Add pure Zod contract modules `server/contracts/{social,dm,challenges}.js` with request/response schemas and `z.infer` JSDoc `@typedef`s.
2. Wire `validateBody` / `validateQuery` (from `server/contracts/http.js`) onto the 5 route files, preserving existing query defaults/clamps (`before`, `limit`, etc.) and wire error codes.
3. Opt all 5 route files and new contract modules into `// @ts-check`.

## Don't
- Do NOT reject a payload/query accepted today (F579 lesson: first cut 400'd `page=abc`/`2abc`/duplicate keys, reverted in 37f5a100). The schema reproduces current coercion/fallback (`parseInt || default`, enum-or-default, string-or-''); a new rejection is listed in Result, not shipped.
- Do NOT change any error code or wire shape relied on by existing v1 clients or `friends-route.test.js`, `dm-route.test.js`, `challenges-route.test.js`, `room-invites-route.test.js`, `notifications-route.test.js`.

## Traps
- Zod 4: an absent key fails a bare `z.unknown()`/`z.any()` field with `nonoptional` → use `.optional().transform(…)` (see `server/contracts/rankings.js`).
- `dm.js` cursor `before` arrives as a query string and must keep `undefined` when omitted/blank (avoid `Number('') === 0`).
- Guest-guard responses (`403 GUEST_FORBIDDEN`) run before body validation on member-only routes; keep middleware order intact.

## Why this way
Follows F579 pattern; grouped into one social slice for focused review. Knowledge: `docs/knowledge/i18n-and-server-message-codes.md`.

## Done when
- For each event/route, a regression case asserting a malformed-but-accepted-today input still gets today's result (not 400 / `bad_payload`).
- `npm run typecheck` and `npm test` green.
- Jest tests verify valid/invalid payloads and 400 `BODY_INVALID` shape across all 5 route files.

## Result
- Contracts: `server/contracts/{social,dm,challenges}.js` (friend search `q`, notification read `id`, room-invite body, dm `before`/`text`, challenge body passthrough). All non-rejecting: no 400 added; service error codes untouched.
- Wired + `// @ts-check`: friends, dm, challenges, room-invites, notifications (`rateLimit` import cast; `notifications.body` export via `Object.assign`). Guest guards still run before body validation.
- Verification: tsc 0 errors; `contracts-rest-social.test.js` + 5 route test files; full `npm test` 357 suites / 6849 tests pass.
