# F580 Prototype Review — Sequential Fix Notes

- **Reviewed:** `feature/v2-spa` at `fbbd52e8` (code commit `f386e65c`), Round-2 at `1f74d1df`, and Round-3 at `1cf7c32c`, 2026-12-09
- **Status:** ✅ DONE — items 1–7, post-review hardening (`ffa6e3b2`..`1f74d1df`), Round-2 fixes (`0c9b0788`..`1cf7c32c`), and Round-3 fixes (`2ffcefe0`..`22954406`) landed on `feature/v2-spa` (`22954406`, not merged). Verified on `22954406`: `client-v2` Vitest 76/76, `tsc + vite build` (shell 50.11 KB gzip), `server/tests/v2-prototype.test.js` 53/53, `tools/v2-browser-check.js --browser chromium` 41/41 ok (0 console errors). `F580` marked ✅ DONE on `dev`.
- **Rules for the fix session:**
  - Work on branch `feature/v2-spa` (or a fresh worktree of it). Do **NOT** merge into `dev`/`main`, do **NOT** touch v1 `client/`, and do **NOT** deploy to prod.
  - Fix Steps 1 → 7 in order (one commit per step, each with a regression test).
  - Verify after each step: `npm --prefix client-v2 run test`, `npm --prefix client-v2 run build`, `npx jest server/tests/v2-prototype.test.js`. At the end, run `node tools/v2-browser-check.js` (read `playwright-e2e-safety` first).

---

## Sequential fixes (High → Medium)

### [x] 1. [High] Reset `room-store` on logout and prevent socket identity split-brain on re-login
- **Files:** `client-v2/src/socket.ts:22-55`, `client-v2/src/room-store.ts:227-247`, `client-v2/src/pages/login.tsx:36-38`, `client-v2/src/app.tsx:37`
- **Problem:**
  1. Clicking Logout while in `/v2/room?id=#ABC` destroys `client` (`client = null`) *before* `navigate('/login')` triggers `follow(null)`. Because `follow()` exits early at `if (!c) return;` (`room-store.ts:230`), `current`, `room`, `game`, `gs`, `clock` (`setInterval`), `turnTimer`, and `elsewhere` are never cleared. The "back to game" banner stays visible on `/v2/login`, and if Account B logs in on the same tab and opens `#ABC`, `if (id === current) return;` skips `room:join` and displays Account A's stale state.
  2. Signing in on `/v2/login` while already logged in replaces the HttpOnly session cookie + `me.value` with Account B, then calls `connect()` which hits `if (client) return client;` (`socket.ts:23`) and keeps Account A's live WebSocket open (server never kicks a *different* account). REST runs as B while Socket.io runs as A.
  3. Each `connect()` after `logout()` registers a new top-level `effect()` (`socket.ts:32`) that is never disposed.
- **Fix:**
  - Add a shared `disconnect()` / reset hook (e.g. `onDisconnect` or direct cleanup call from `socket.ts`) that disposes the `route → socket.auth.page` effect, destroys `client`, resets `room-store` (`current = null`, `elsewhere.value = null`, `creating = false`, `reset()`), and disposes `engine`.
  - In `room-store.ts` `follow(id)`: if `!c`, still clear `current = null` and call `reset()` when `current !== null`.
  - In `login.tsx`: before `connect()` on successful auth, call `disconnect()` if a previous socket exists (so the fresh socket authenticates under the new cookie).
- **Tests (`client-v2/tests/room-store.test.tsx`):**
  - Logout while in an active room clears `room`, `game`, `elsewhere`, stops `clock` timers, and re-entering the same roomId after re-login emits `room:join`.
  - Re-login as a different user destroys the old client and opens a new socket.

### [x] 2. [High] Dispose engine on rematch for spectators, prevent wrong-game analysis, and scope results to `gameId`
- **Files:** `client-v2/src/room-store.ts:296-327, 341-360`, `client-v2/src/engine.ts:31-35, 50-56`, `client-v2/src/engine-manager.ts:47-113`, `client-v2/src/engine-panel.tsx:10-33`, `client-v2/src/pages/room.tsx:122`
- **Problem:**
  1. `onInit` (`room-store.ts:346`) only calls `stopForGame()` when `mine()` is truthy. If a **spectator** analyses finished Game 1 (`g1`) and players start Game 2 (`game:init`), `<EnginePanel>` unmounts (`g.status === 'ongoing'`) while the 7-thread worker, Web Lock, and server lease leak invisibly through Game 2. When Game 2 (`g2`) finishes, clicking Analyse calls `runEngine(g2)` (`engine.ts:33`) which sees `engine.active === true`, skips `start(g2)`, and analyses **Game 1** again.
  2. `EngineManager.dispose()` never clears `result`, `error`, or `stopReason`, and `EnginePanel` does not match them against its `gameId`. Analysing `/v2/lab` (15×15) and opening a finished 17×17 room game immediately shows `/v2/lab`'s best move formatted with `boardSize=17` (shifted coordinates).
  3. On reconnect to `/v2/room`, `session:me` fires before `room:joined` so `engine.ts:52-55` auto-restarts `runEngine(target)` even if a live game started while offline; `onJoined` never calls `stopForGame()`.
- **Fix:**
  - Call `stopForGame()` unconditionally in `onInit` (or also dispose on `EnginePanel` unmount when `gameId` changes), and in `onJoined` when `playing()`.
  - In `runEngine(gameId, takeover)`: if `engine.active` and `engine.targetGameId !== gameId`, call `engine.dispose('route')` before `engine.start(gameId, takeover)`.
  - Track `gameId` on `EngineManager` (and on `AnalysisResult` / `error` / `stopReason`), or clear `result`/`error`/`stopReason` on route change / target switch so `EnginePanel` only renders state for its own `gameId`.
- **Tests (`client-v2/tests/engine-manager.test.ts`, `room-store.test.tsx`):**
  - Spectator analysing `g1` → `game:init` (`g2`) disposes engine; finishing `g2` and running `runEngine('g2')` starts a lease for `g2`, not `g1`.
  - `EnginePanel` for `g2` does not render a stale result from `'lab'` or `g1`.

### [x] 3. [Medium] Harden `server/v2/engine-access.js`: reject unsupported rules up front, guard `BUSY`, re-check `inLiveGame` after `await`
- **Files:** `server/v2/engine-access.js:48-62, 76-94, 111-114`
- **Problem:**
  1. `savedState()` does not validate `RULE_IDS` (`freestyle`, `standard`, `caro` only; `renju` is unsupported by Rapfi). A finished Renju game passes `authorize()`, downloads/spawns WASM, then throws `EngineError(ERR.RULE_UNSUPPORTED)` in `JobFactory.create()`, which line 113 masks as `ERR.ENGINE_ERROR` while leaving the lease & worker alive.
  2. `analyze()` has no `inFlight` check. Bursting 20 identical `v2:analyze` payloads produces identical `job.key` values, so `EngineService._execute`'s stale-drop (`_slotKey.get(slot) !== job.key`) does **not** collapse them — all 20 queue sequentially (up to 160 s) and each runs a sync SQLite read + `JSON.parse`.
  3. No `inLiveGame(userId)` check after `await service.submit(...)`: if a live game starts during a search and finishes before the 1 s `sweep()`, `analyze()` still resolves `{ ok: true }`.
- **Fix:**
  - Import `RULE_IDS` from `../engine/constants`; in `authorize()` return `ERR.RULE_UNSUPPORTED` when a saved game's `winningRule || 'freestyle'` is not in `RULE_IDS`. Preserve `e.code` when `String(e.code).startsWith('ENGINE_')` in `v2:analyze`'s `.catch`.
  - In `analyze()`: if `service.transport.inFlight`, return `{ ok: false, code: ERR.BUSY }` before reading DB or submitting.
  - After `await service.submit(...)`, re-check `if (inLiveGame(userId)) { EngineHandler.revokeLease(lease.id); return { ok: false, code: IN_LIVE_GAME }; }`.
- **Tests (`server/tests/v2-prototype.test.js`):**
  - `authorize()` returns `ENGINE_RULE_UNSUPPORTED` for a saved `renju` game.
  - `analyze()` returns `ENGINE_BUSY` when `service.transport.inFlight` is truthy without calling `submit`.
  - `analyze()` returns `ENGINE_IN_LIVE_GAME` and revokes lease if `inLiveGame` flips true while `submit` is pending.

### [x] 4. [Medium] Fix v1 visual parity & AGENTS.md Rule 9: `Avatar` scaling in `.pav` and missing `id="rk-wrap"` on Rankings
- **Files:** `client-v2/src/ui.tsx:22-27`, `client-v2/src/app.css`, `client-v2/src/pages/rankings.tsx:143`
- **Problem:**
  1. `Avatar` renders `<span class="pav"><img src={url} ... /></span>`, whereas v1 sets `backgroundImage` on `.pav`. Neither v1 CSS (`platform-shell.css:61`, `platform.css`, `rankings.css`) nor `client-v2` CSS defines `.pav img` sizing — so real 256×256 `.webp` avatars render unscaled inside 28/34/72/96 px circles (zoomed center crop), violating AGENTS.md Rule 9.
  2. `rankings.tsx:143` omits `id="rk-wrap"` on `<div class="ptbl-wrap">`, dropping all 15 LED-board rules in `client/css/rankings.css:88-99,154-156` and all 12 medal/mobile rules in `client/css/platform.css:88-106` (including hiding `.ptbl__delta, .ptbl__club, .ptbl__games` on phones ≤ 860 px).
- **Fix:**
  - Add `.pav img { width: 100%; height: 100%; object-fit: cover; display: block; }` in `client-v2/src/app.css` (or use `backgroundImage` like v1 `PlatformShell.avatar`).
  - Change `<div class="ptbl-wrap">` to `<div class="ptbl-wrap" id="rk-wrap">` in `rankings.tsx:143`.
- **Verify:** Visual check on desktop + 390 px phone viewport with real avatars (or test avatar URLs).

### [x] 5. [Medium] Fix `rankings.tsx` search debounce, `Intl.DisplayNames` allocation, and signed-out `scope`
- **Files:** `client-v2/src/pages/rankings.tsx:38-45, 75, 101, 120`
- **Problem:**
  1. `onInput` calls `go({ q })` immediately on every keystroke → 1 HTTP request + 1 `history.replaceState` per character (v1 debounces 250 ms; risks WebKit's 100-calls/30 s `replaceState` `SecurityError` + IME glitching).
  2. `Flag` constructs `new Intl.DisplayNames([lang.value], { type: 'region' })` on every row of every render (up to 50× per render).
  3. Opening `/v2/rankings?scope=friends` or `?scope=club` while signed out (or clubless) fetches the restricted scope while rendering only `all` with `aria-selected="false"`.
- **Fix:**
  - Keep local input state `qInput` synced from `query.q` and debounce `go({ q })` by 250 ms (matching `client/js/rankings.js:328-332`).
  - Cache one `Intl.DisplayNames` instance per language outside `Flag` (with `try/catch` fallback to `cc`).
  - Clamp effective `scope` to `'all'` when not present in `scopes` (after `mine`/`hasClub` settle or when `!userId`).
- **Tests:** Add a Vitest test for `rankings.tsx` covering 250 ms search debounce and signed-out `scope=friends` fallback.

### [x] 6. [Medium] Fix `room-store.ts` edge cases: `elsewhere` wiped on `ALREADY_IN_ANOTHER_ROOM`, stale offers on resync, missing `clock.stop()`
- **Files:** `client-v2/src/room-store.ts:181, 256-263, 315, 386-389`
- **Problem:**
  1. Navigating to `/v2/room?id=#BBB` while already in live room `#AAA` receives `room:error { code: 'ALREADY_IN_ANOTHER_ROOM' }`, enters `lost()`, and sets `elsewhere.value = null` (`room-store.ts:257`) — destroying the only button back to `#AAA`.
  2. `onJoined` (`room-store.ts:315`) merges `{ ...offers.value, undo: ... }`, preserving stale `draw`/`time` offers across reconnect/resync even after a game ends or restarts.
  3. `onMoved` (`room-store.ts:181`) marks `gs.status = 'finished'` on `d.gameOver` without calling `clock.stop()`.
- **Fix:**
  - Add `{ keepElsewhere?: boolean }` to `lost()` (or only clear `elsewhere.value` on `room:left` / `room:kicked` / `room:destroyed`, not on `ALREADY_IN_ANOTHER_ROOM`).
  - Set `offers.value = { undo: gs?.undoOffer ?? undefined }` in `onJoined`.
  - Call `clock.stop()` when `d.gameOver` in `onMoved`.
- **Tests (`client-v2/tests/room-store.test.tsx`):** Cover all three cases.

### [x] 7. [Medium] Guard blocked browser storage and signed-out `/v2/lab` actions
- **Files:** `client-v2/src/pages/login.tsx:13-16`, `client-v2/src/socket.ts:28`, `client-v2/src/engine.ts:12`, `client-v2/src/pages/lab.tsx:44-60`
- **Problem:**
  1. `login.tsx:14-15` calls `sessionStorage.getItem/removeItem` without `try/catch` (throws `SecurityError` when storage is blocked).
  2. `socket.ts:28` ignores the `session:me` payload and does `me.value = GvnSession.getUser()` — when `localStorage` is blocked, `getUser()` returns `null` and kicks a newly logged-in user back to `<Login />`.
  3. `/v2/lab` is reachable signed-out, where clicking Analyse throws `TypeError` on `getClient()!.socket` (`engine.ts:12`), and clicking `Ping ×20` repeatedly runs overlapping loops and calls `setPings` after unmount.
- **Fix:**
  - Wrap `kickedNotice()` in `try/catch`.
  - Use `s.on('session:me', (u) => { me.value = GvnSession.getUser() ?? u; online.value = true; })`.
  - Guard `createHost` when `!getClient()?.socket`; on `/v2/lab`, disable/hide EnginePanel & Ping when `!me.value` (or prompt login), disable `Ping ×20` while running, and abort on unmount.
- **Tests:** Unit tests for blocked `sessionStorage` in `login.tsx` and `session:me` payload fallback when `GvnSession.getUser()` returns `null`.

---

## Round-2 review fixes (`0c9b0788`..`1cf7c32c` on `feature/v2-spa`)

- [x] **8. [Medium] Guard `<Offers />` on Room page (`0c9b0788`):** Render `<Offers />` only for seated players during `status === 'ongoing'`, and hide Accept/Decline buttons on view-only tabs (`!store.controlling.value`), matching v1 `game-ui.js:803,809`.
- [x] **9. [Medium] Clear stale `EngineManager` state on `route`/`game`/`socket` dispose (`81ab89d0`):** Clear `result`, `error`, `gameId` (and reset `stopReason = null`, `state = 'idle'` when already inactive) so stale `hidden`/`stolen`/`user` states never leak across route return or logout/account switch.
- [x] **10. [Medium] Fix `Login` auth race & `Lab` same-tick double-click (`e1b015c2`):** Clear `GvnSession` + `me.value` before `await refreshDirectRoute()`, check both `mounted` and unchanged route before `navigate()`, and add ref guards for same-tick clicks in `login.tsx` and `lab.tsx`.
- [x] **11. [Low] Room/engine edge cases (`1cf7c32c`):** Clear `elsewhere` on `room:kicked` even when away (`current === null`), clear `offers.undo` on `game:swap2_state` with `undoCancelled`, and skip already-disconnected sockets in `server/v2/engine-access.js:wire()`.

---

## Round-3 review fixes (`2ffcefe0`..`22954406` on `feature/v2-spa`)

- [x] **12. [High] Preserve `ENGINE_LOAD_FAILED` during `EngineHost.start()` (`2ffcefe0`):** Ignore `onState('ended')` → `dispose('server')` while `EngineManager.state === 'loading'` (and catch unexpected `host.start()` throws) so real `EngineHost.dispose()` on WASM/worker load failure surfaces `ENGINE_LOAD_FAILED` instead of silently disposing with `error = null`.
- [x] **13. [Medium] Stop/reset `RoomClock` on sync-less resync/init/interrupted (`413f8fde`):** Reset `clock` in `onJoined` when `gameState` is absent, and call `clock.stop()` in `onJoined`/`onInit`/`setStatus` whenever `timerSync` is omitted or `status !== 'ongoing'` so a 1 s interval never ticks a finished or paused game.
- [x] **14. [Medium] Follow `/room` route when socket connects after in-flight login (`7ce59f88`):** In `room-store.ts` `onClient`, call `follow(routeRoomId())` once `startRoomStore()` has run so navigating from `/login` to `/room?id=...` while login is in flight enters the room instead of hanging on "Entering room…".
- [x] **15. [Medium] Harden `createRoom()` `creating` lifecycle (`22954406`):** Guard `createRoom()` against duplicate in-flight clicks and clear `creating = false` on route changes, socket `'disconnect'`, and `session:tab_limit` so a stale flag cannot hijack navigation into an older room on reconnect.

---

## Defer until Step 4 (pre-freeze / pre-prod traps — do NOT expand F580 scope)

- **Unversioned `vite-ignore` v1 assets pinned `immutable` 1 year:** `client-v2/index.html:9-11` (`/js/skin-preload.js`, `/assets/brand/favicon.svg`) and `client-v2/src/ui.tsx:5` (`/assets/icons/phosphor-sprite.svg`) lack `?v=`, while `server/config/staticCache.js:102` serves all non-HTML files in `client/` with `Cache-Control: public, max-age=31536000, immutable`. Bundle/hash via Vite or attach `?v=` before serving real users.
- **Trailing-slash routes (`/v2/rankings/`, `/v2/room/`):** `serve.js` returns 200 for trailing-slash SPA routes while `router.ts:30` only normalizes `/v2` → `/v2/`. On `/v2/rankings/`, v1 `SocketClient`'s relative `login.html` redirect resolves to `/v2/rankings/login.html` (404); on `/v2/room/`, `SocketClient.isRoomPage('/v2/room/')` returns `false`, causing `roomPage: false` in handshake and duplicate `presence:set`. Strip trailing slashes for non-root paths in `serve.js` (301) and `startRouter()`.
- **Cold-cache `dispose()` during `engine:request`:** `onState('loading')` releases the lease right before `EngineHost._fetchFiles()` sends 3 requests → 3× HTTP 403 console errors. Already tracked in `docs/todo/F587-enginehost-cancel-and-release.md`.
- **Minor polish:** `/v2/room` without `?id=` stays on "Entering room…" forever; outbound v1 links (`/room.html?id=`, `/u/`, `/c/`) drop `/en` prefix; `serve.js` serves static `<html lang="vi">` on `/en/v2/`; `vite.config.ts:32` `execFileSync('git', ...)` needs a fallback if built outside `.git`; extend `server/tests/timer-sync-conformance.test.js` to also guard `client-v2/src/clock.ts` once v2 becomes primary; avoid redundant `room:detach` & call `_reportPresence(true)` in `room-store.ts:lost()`; distinguish voided/aborted games (`result.winner === null`) from `"Draw"` in `room.tsx` and skip `<EnginePanel>` when unpersisted; guard `i18n.ts:setLang()` async ordering + `batch()` + `popstate` lang sync; surface error + busy guard on `<Nav>` Logout failure; remove v1 `SocketClient` DOM listener leak across SPA logout/re-login once `SocketClient` is ported.
- **Measurement note:** In emulated Rankings (`planning.md:162`, v1 2043 ms vs v2 1476 ms), part of the gap is v1's `rankings.js:333-345` serializing `GET /api/rankings` behind `GET /api/rankings/me` (+1 RTT = +150 ms even for guests), which v2 avoids.

---

## Round-4 review (Claude Sonnet 5.5, 2026-12-09) — on `22954406`, notes only, no code changed

**Verdict:** no finding blocks F580 ✅ DONE. Verified on `22954406` (dist built 08:16 after the commit): `client-v2` Vitest 76/76, `server/tests/v2-prototype.test.js` 53/53, `tools/v2-browser-check.js --browser chromium` 41/41 ok, 0 console errors (engine multi, 7 threads, 2757 kn/s, depth 21). Both tools boot on a temp `GOMOKU_DB_PATH`; real DB untouched.
**Process:** the F580 ✅ DONE status, verdict in `planning.md`, `DONE.md` line, this file and F589 exist only uncommitted in the shared `dev` checkout (on the branch, planning.md still reads "no verdict yet"). Commit them (docs-only).

### Open findings (fix before merge / porting; not built)
- [ ] **16. [Medium, #407 trap → #590] Single global authorizer + purpose-blind sweep.** `server/v2/engine-access.js:128` `setAuthorizer(authorize)` owns the only slot in `EngineHandler` (returns `FORBIDDEN` for every purpose but `analysis`), and `sweep()` (`:122-125`) revokes **every** lease whose owner is in a live game. Harmless now (no other authorizer); with #407 bot seat (runs *during* a live game) + `V2_ENABLED`, the bot lease dies each second or one authorizer overwrites the other. Fix: filter `l.purpose === 'analysis'` in `sweep()`; compose authorizers per purpose.
- [ ] **17. [Low] Analyse offered for games never saved.** `room.tsx:120` shows `EnginePanel` for every finished game, but a server-interruption cancel (`GameHandler.js:770`, `noScore`) skips `database.saveGame` (`:1149`), so `authorize()` fails and the user sees raw `ENGINE_FORBIDDEN`. Fix: hide the panel when the result reason is not saved, or map the code to a readable message.
- [ ] **18. [Low] `game:swap2_state` overwrites `gs.players` with trimmed objects.** `room-store.ts` swap2 handler assigns `d.players` from `buildSwap2State` (`GameHandler.js:874`: userId, displayName, color only). No visible effect today (room reads only those fields); breaks avatars/ratings once Swap2 or the score table is ported. Fix: merge by `userId`.

### Still open from earlier residuals (re-checked, unchanged)
- Trailing slash: `serve.js:68` still serves 200, no 301; `startRouter` normalizes only bare `/v2`.
- Unversioned `vite-ignore` assets; also `/vendor/fonts/nunito/style.css` in `client-v2/index.html` (new in this list).
- `/v2/room` without `?id=` stays on "Entering room…" (`room.tsx:102`).

### Clock parity (`.claude/rules/diagnostic-page-sync.md`)
`client-v2/src/clock.ts` vs `client/js/room-socket.js` `applyTimerSync`/`tickLocal` + `game-ui.js` `recordMoveRtt`: offset, shave + hysteresis, #169 clamp and its resets, 2000 ms time-granted margin, non-active side, RTT sample (per attempt, acks only) all match. Only difference: v1 subtracts `replayAgeMs()` from held packets; v2 attaches listeners in the socket's creation tick and never holds, so the age is always 0. No action.

### v1 vs v2 re-measure (`tools/v2-measure.js --db exports/vncaro-sim.db --runs 9`, p50, emulated phone)
| | v1 cold | v2 cold | v1 warm | v2 warm |
|---|---|---|---|---|
| Rankings rows in DOM | 2014 ms | 1455 | 848 | 595 |
| Rankings LCP | **860** | 1209 | **316** | 380 |
| Room: running game on board | 2559 | 1234 | 587 | 522 |
| Room LCP | 2676 | 1053 | 440 | 376 |
| Room TBT | 145 | 1 | 14 | 0 |
Moves (n=20, p50/p95): own stone v1 2.7/5.8, v2 1.7/3.6; confirmed v1 13.7/19.4, v2 9.4/16.2; opponent v1 8.6/12.6, v2 4.4/7.5. SPA nav → rankings 187 ms. Within ≤70 ms of planning.md's numbers: conclusions hold, rankings LCP still worse → F589 stays the freeze condition. New: room cold CLS 0.2 in **both** v1 and v2 (pre-existing v1 trait; fix while porting the room).

**Not verified:** Firefox/WebKit browser-check, full `npm test`, real phone.

---

## Round-5 review (Gemini, 2026-12-09) — on `22954406`, notes only, no code changed

**Verdict:** no Critical/High security issue found; F580 ✅ DONE verdict still holds. Six new client-side findings below (not covered by Rounds 1–4 or `#586`–`#590`) should be fixed when Step 4 porting begins.

### Open findings (fix before merge / porting; not built)
- [ ] **19. [Medium — regression from `8555a8a8`] Live `draw`/`time` offers wiped on every mid-game `game:resync`.** `client-v2/src/room-store.ts:327` (`onJoined`) unconditionally sets `offers.value = { undo: gs?.undoOffer ?? undefined }`, while `onReturn()` (`:292-297`) and `armTurnWatchdog()` (`:205-218`) emit `game:resync` on every window focus / tab return / opponent wait, and server `buildRoomStatePayload` (`server/socket/state.js:1538-1551`) carries only `undoOffer` (never `draw`/`time`). Any pending draw or extra-time offer disappears from the UI on focus/resync while remaining open on the server (v1 `room-socket.js:163-179` preserves both; `room-store.test.tsx:398-411` currently asserts the wiping behavior on the same ongoing `gameId`). Fix: preserve `draw`/`time` when `prevGs && gs && gs.gameId === prevGs.gameId && gs.status === 'ongoing' && prevGs.status === 'ongoing'`; clear them on game change, finish, or absence.
- [ ] **20. [Medium] `onInit` ignores `g.roomId !== current` and drops `game:init` when `current === null`.** Because `server/socket/attachments.js:36` sets `unsettled: auth.roomPage === true` even with empty or different `auth.roomId`, opening `/v2/room` (no `?id=`) or `/v2/room?id=#BBB` in a fresh tab while in disconnect grace for `#AAA` triggers `DisconnectHandler.cancelDisconnectGrace` (resuming `#AAA` and emitting `game:init` + `room:updated`, no `room:joined`). On `/v2/room`, `onInit` (`room-store.ts:359`) drops `game:init` and leaves the tab stuck on "Entering room…" while `#AAA`'s clock ticks. On `/v2/room?id=#BBB`, `onInit` mounts `#AAA` into `#BBB` until `room:join` returns `ALREADY_IN_ANOTHER_ROOM`, then `lost(..., { keepElsewhere: true })` detaches `#AAA` and lands home with `elsewhere.value === null`. Fix: mirror `onJoined`'s `roomId !== current` guard in `onInit` (set `elsewhere.value = g.roomId` + `stopForGame()`, or navigate to `roomPath(g.roomId)` if on `/v2/room` without `?id=`). Also consider narrowing `attachments.js:36` to `auth.roomPage === true && !str(auth.roomId)` on `dev`.
- [ ] **21. [Medium] Stuck `optimisticStone` across `game:interrupted` → `game:resumed`, and stale `clock.deadline` on sync-less `game:init`.** (a) If a move ack times out while `gs.status === 'interrupted'`, `sendMove` (`room-store.ts:151`) returns early without clearing `board.optimisticStone`, and neither `game:interrupted` (`:442-446`, which also skips clearing `confirmTimer`) nor `game:resumed` (`:450-454`) clears it — permanently blocking `play()` (`:135`) until reload/resync. (b) On double-disconnect `otherStillAway` (`DisconnectHandler.js:786-791`), `game:init` arrives with `status: 'ongoing'`, `timer: null`, and no `timerSync`; `room-store.ts:375` calls `clock.stop()` without clearing `clock.deadline`, so `armTurnWatchdog()` (`:207`) fires repeated `game:resync` calls against the stale deadline. Fix: call `clearPending()` on `game:interrupted` (or clear/resync on `game:resumed` if pending), and clear `clock.deadline = null` whenever `onInit`/`onJoined`/`setStatus` stops the clock without `timerSync`.
- [ ] **22. [Medium] SPA `logout()` races server `session:logout` WebSocket push.** `client-v2/src/socket.ts:95-100` awaits `GvnSession.logout()` (`POST /api/auth/logout`) while the socket is still open. `server/routes/auth.js:446-448` emits `session:logout` to every session socket (including the caller tab) before `204`, so v1 `SocketClient` (`client/js/socket-client.js:340-344`) runs `window.location.replace('login.html')` first — causing a hard reload to `/v2/login.html` instead of SPA `disconnect()` + `navigate('/login')`, and a 404 on trailing-slash routes (`/v2/rankings/`). Fix: route `session:logout` / `session:kicked` / `AUTH_INVALID` through SPA navigation once `SocketClient` is wrapped/ported (and 301-strip trailing slashes in `serve.js`).
- [ ] **23. [Low] Global `notice` banner never clears on navigation or entering a new room.** `room-store.ts:270,405` sets `notice.value`, rendered globally in `app.tsx:83` without a dismiss control, and only `createRoom()` (`:261`) or `onDisconnect()` (`:482`) clears it. Fix: clear `notice.value` in `onJoined` and on subsequent user navigation, or add a dismiss button.
- [ ] **24. [Low] `Login` misreports HTTP 429 plain-text rate-limit responses as network errors.** `client-v2/src/pages/login.tsx:48` calls `await res.json()` unconditionally before checking `res.status`; `server/routes/auth.js:53-58` (`authLimiter`) returns plain text on `429`, throwing `SyntaxError` and displaying `login.err_network`. Fix: `const data = await res.json().catch(() => ({}))` and map `res.status === 429` to `t('err.rate_limited')`.

**Not verified (Round-5):** read-only static audit from `dev` (did not checkout `feature/v2-spa` or execute `vitest`/`jest`/`vite build`/`v2-browser-check`/`v2-measure`); `client-v2/package-lock.json` skipped per `AGENTS.md`; real phone / Safari iOS not tested.
