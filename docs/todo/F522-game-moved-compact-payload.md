# F522 — Compact `game:moved` payload (positional array, drop derivable fields)
**Status:** ✅ DONE 2026-12-03 on dev (769c13e0, pushed origin/dev). Prod has only the dual-format step (7c598ecf); object-format removal + `game:move2` await deploy
**Area:** server/socket/handlers/GameHandler.js (movePayload ~128-186), client/js/room-socket.js (`game:moved` ~337-430), client/js/diag/**
**From:** user pasted a real frame (237 B) and asked "Đã tối ưu chưa?" then "list with encode instead of JSON?"   **Depends:** —

## Problem
Frame is already delta-only (timerSync piggybacked, moveCount seq, ack+retry) but ~110 of 237 B are key names and ~100 B are derivable: `nextTurn` (36 B UUID), `activeColor`, `running`, absolute `deadline`/`serverTime` (deadline - serverTime = black*1000).
Estimates (not measured): positional array ~120 B; array + derivable fields dropped ~45-60 B; ~5 KB saved per game per receiver.
## Scope
1. Measure real frames first (wc -c on captured frames) to confirm the estimate.
2. Dual-format release: server emits the old object AND/OR a new positional `game:moved2`; client handles both; old PWA clients keep working.
3. Drop derivable fields only after confirming timer rounding (is deadline - serverTime exactly the seconds field?).
4. Later release: remove the old format once old clients are gone.
## Don't
- No binary Buffer: socket.io splits it into 2 frames, worse for ~20 B payloads.
- Don't enable perMessageDeflate (CPU per move, deliberately off).
- Don't change moveCount/ack/moveId semantics.
## Traps
- Clock files need `.claude/rules/diagnostic-page-sync.md` (`/diag`, `timer-sync-core`); client edits need `node scripts/cache-bust.js --write`.
- Installed PWAs run old client code: a positional contract breaks them if shipped single-format.
- Frames become less readable in DevTools; keep a decoder helper + test.
## Why this way
Payload is already architecturally optimal; fan-out count, not bytes, is the cost (docs/knowledge/broadcast-fanout-perf.md). Gain is small, so only worth it with other protocol work. Rejected: binary frames, compression.
## Done when
- jsdom + server tests cover both formats and gap/resync; real-browser pass; measured byte reduction recorded here.

## Implemented (dual-format)
- `client/js/moved-codec.js` (UMD encode/decode), `server/socket/moved-emit.js` (CAP_ROOM `cap:moved2`, intersect room ∩ cap at emit time, so `socketsLeave` etc. need no change).
- Client announces `auth.moved2` (room page, MovedCodec loaded in `<head>` before socket-client); `game:moved2` decodes then runs the same `onGameMoved`.
- Dropped: nextTurn, activeColor, deadline (`serverTime + active*1000`, same `now` in `getSync`, test-proven).
- Measured (JSON payload only, typical mid-game frame): 221 B → 33 B (-188 B/move/receiver). Socket.io envelope not counted.
- PWA trap corrected: sw.js caches nothing but offline.html, HTML revalidates, JS is `?v=` hashed → only pages open across a deploy run old JS; old format can go ~1 day after deploy.
- Cleanup release: remove `game:moved` object emit + CAP_ROOM split.
- Tests: server/tests/moved-codec.test.js, client/tests/game-moved2-compact.test.js.
- Removal switch: `moved-emit.js` logs `[moved2] no legacy game:moved receiver for 24h` once when safe (grep the server log); then delete the object emit + CAP_ROOM split. Resets on any legacy send or restart.
- Real frame on prod (user, real browser): `42["game:moved2",[7,13,2,25,5,5,1796258925668]]` = 47 B incl. socket.io envelope vs 237 B object frame (-80%). Play verified by the user.
- Object `game:moved` format REMOVED (feature/drop-legacy-game-moved, user's call: ~1 user). Server emits only `game:moved2`; CAP_ROOM + 24h switch gone. A stale tab sees a frozen board until its watchdog's `game:resync`.
- Upstream too (feature/game-move-compact): client sends `game:move2` [x, y, moveId, crtt?] with an 8-char base36 moveId (unique per game is enough); server accepts both `game:move2` and the old object `game:move` (stale tabs). Frame 89 B -> 38 B. Falls back to `game:move` when MovedCodec is not loaded.
- Browser pass 2026-12-03 (isolated :3101, temp DB): page sends `game:move2` only (`[8,8,"sz2j8j7x"]`, crtt from 2nd move), receives 6/6 `game:moved2`, 0 object frames; stale-tab object `game:move` from a socket client still accepted; 6 stones rendered, clocks run, 0 console/page errors.
