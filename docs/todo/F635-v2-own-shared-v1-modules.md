# F635 — Move the v1 modules v2 imports into client-v2 (retire-v1 stage 2)
**Status:** OPEN
**Area:** client-v2/vite.config.ts (`@v1` alias, i18n plugin), client-v2/src/v1.ts, client/js/*, client/css/*, client/tests
**From:** #634 stage 2, 2026-12-12   **Depends:** #634

## Problem
v2 imports 25 js modules + ~12 css files + `client/js/i18n.js` from `client/` through the `@v1` alias. `client/` cannot be
deleted while this holds. v1 pages load the same files, so they must stay working until stage 4.

## Scope
1. List exact set: `grep -rhoE "@v1/[A-Za-z0-9_./-]+" client-v2/src | sort -u` (+ `client/` paths in vite.config.ts).
2. Decide per file: (a) move to `client-v2/src/shared/` and make v1 pages load it from there, or (b) copy and let v1 keep its
   own until stage 4. Prefer (b) for UMD files v1 pages load by `<script>` (session, socket-client, board, moved-codec,
   timer-sync-core): one source of truth matters only until v1 is deleted, but a copy drifts in the meantime. Pick with the
   owner; record the choice here.
3. Repoint imports, drop the `@v1` alias, make the i18n plugin read the moved dictionary.
4. `npm test` (server + client jsdom + v2) green; `vite build` still emits the same routes manifest.

## Don't
- Don't delete anything from `client/` here; no behaviour change.
- No `vite build` on the 2 GB VPS (F599).
- Hand-editing `?v=` is forbidden; after any `client/` edit run `node scripts/cache-bust.js --write`.

## Traps
- UMD files need a binding import or a production build leaves them unevaluated (see header of `client-v2/src/v1.ts`).
- Import order matters: `io` and `GvnSession` before `SocketClient`.
- jsdom tests in `client/tests` import these files by path; moving breaks them.
- Rule `consistency.md`: one entity = one source; a copy must have an owner and a removal date (stage 4).

## Why this way
Smallest step that unblocks deleting `client/`; no user-visible change, so it can ship and soak independently.

## Done when
- No `@v1` or `../client/` reference in `client-v2/`; v2 builds and tests pass; real browser pass of room, replay, puzzles.
