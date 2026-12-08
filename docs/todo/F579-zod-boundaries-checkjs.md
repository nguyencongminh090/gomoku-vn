# F579 — Zod at REST/socket boundaries + `checkJs`/JSDoc (part 1: tooling + one slice)
**Status:** ✅ DONE 2026-12-08 (branch `feature/579-zod-boundaries`, ready to merge to `dev`)
**Area:** `package.json`, `jsconfig.json` (new), `server/contracts/**` (new), `server/routes/rankings.js`, `server/socket/handlers/RoomHandler.js`
**From:** [features/v2-architecture § Order of work step 2](../../features/v2-architecture/planning.md#order-of-work), 2026-12-08   **Depends:** —

## Problem
No schema at any boundary: 18 route files and 85 `socket.on` listeners validate by hand (≈26 ad-hoc `typeof`/`Number.isInteger` checks) or not at all. The v2 SPA needs shared contracts; the server stays JS with no build step.

## Scope
1. Add `zod` (dependency) and `typescript` (devDependency, `tsc --noEmit` only); `jsconfig.json` with `checkJs: false` globally, opted in per file via `// @ts-check`. Script `npm run typecheck`.
2. `server/contracts/` = one module per area exporting Zod schemas + JSDoc `@typedef` via `z.infer` (`/** @typedef {import('zod').infer<typeof X>} T */`).
3. Helpers: `validateBody/validateQuery(schema)` Express middleware (400 + stable error shape) and `onValidated(socket, event, schema, handler)` for sockets (bad payload → ack `{ ok:false, error:'bad_payload' }` or drop, never throw).
4. Slice 1: `rankings.js` (REST query params) and `RoomHandler` enter/detach/leave events (#572); `// @ts-check` on those files + contracts.
5. Record the pattern + remaining files as follow-up todos (one per area, small parts).

## Don't
- Do NOT add a build/transpile step to the server or change runtime module format.
- Do NOT wrap `game:move2`/`game:moved2` (#522 binary codec, #167 latency path) in Zod in this item.
- Do NOT change any wire shape or error text the current client relies on; a rejected payload that is accepted today is a behaviour change → list it, don't ship it.
- Do NOT enable `checkJs` repo-wide.

## Traps
- `ack` may be undefined (pre-#152 clients): the socket helper must guard it like `GameHandler.onMove`.
- `zod` must be a runtime dependency: `update-gomoku.sh` runs `npm ci --omit=dev`.
- Query params are strings: use `z.coerce` and keep current defaults/clamps exactly.

## Why this way
Per-file `@ts-check` + Zod-inferred JSDoc types gives typed contracts the v2 SPA can import without a server build. Rejected: TS server rewrite (owner: server stays JS), repo-wide `checkJs` (thousands of errors, no slice-by-slice progress). Knowledge: none yet (check `docs/knowledge/INDEX.md` at pickup).

## Done when
- `npm run typecheck` passes on opted-in files; `npm test` green.
- Jest tests: valid/invalid payloads for the slice (REST 400 shape, socket bad_payload ack, missing-ack safe).
- Follow-up todos created for the remaining areas.

## Result
- Installed `zod` (`dependencies`), `typescript` + `@types/express@^4` (`devDependencies`); added `jsconfig.json` (`checkJs: false`, `strict: false`, `strictNullChecks: true` for accurate `z.infer`) and `npm run typecheck` (`tsc -p jsconfig.json --noEmit`).
- Added `server/contracts/http.js` (`validateBody`/`validateQuery`, 400 `{ error, code: 'BODY_INVALID', issues }`), `server/contracts/socket.js` (`onValidated`, `{ ok: false, error: 'bad_payload' }` ack or silent drop when ack missing), and pure SPA-importable contract modules `server/contracts/rankings.js` and `server/contracts/room.js` with `z.infer` JSDoc `@typedef`s.
- Wired slice 1 + `// @ts-check` into `server/routes/rankings.js` (`GET /api/rankings` query) and `server/socket/handlers/RoomHandler.js` (`room:leave`, `room:detach`, `room:take_control`). F572 "enter" (`room:join`) lives in `LobbyHandler.js` (outside F579 Area, carries `MISSING_ROOM_ID` error contract) → tracked in F581.
- Compatibility notes: unknown `category`/`scope` strings on `/api/rankings` keep fallback (`freestyle`/`all`) per existing tests; non-numeric `page`/`limit` and duplicate-key arrays now return 400 (`BODY_INVALID`, unused by any client/test). Comment-only JSDoc fixes in `server/db/users.js` (`avatar_v`) and `server/managers/RoomManager.js` (`code`/`changes`) for clean `@ts-check`.
- Follow-ups: F581 (lobby/room/match sockets), F582 (game/chat/engine/tournament sockets), F583 (REST auth/profile/core), F584 (REST social), F585 (REST clubs/puzzles/admin).
- Verification: `npm run typecheck` 0 errors; `contracts-validation.test.js` + `rankings-route.test.js` + `room-attachment.test.js` 94/94; full `npm test` 350/351 parallel + `multi-tab.test.js` 79/79 isolated (351/351).
