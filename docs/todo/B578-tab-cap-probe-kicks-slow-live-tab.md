# B578 — Tab-cap probe kicks a live tab whose pong takes longer than 2.5 s
**Status:** ✅ FIXED 2026-12-08 (dev; [fix-log](../fix-log/2026-12-08-b578-tab-cap-probe-slow-live-tab.md); 350/350 suites, 6350/6350 tests; no `client/` change)
**Area:** `server/socket/SocketHandler.js` (`probeSibling`, `probeSiblingsAtCap`, `disconnectDeadSibling`, admission), `server/socket/attachments.js` (`isBoardPage`), `server/config.js` (`TAB_LIMIT_PROBE_MS`, `TAB_LIMIT_RECLAIM_MS`, `TAB_LIMIT_RECLAIM_SHIELD_MS`)
**From:** verification of B576 (commit 1c44082a), 2026-12-08   **Depends:** B576; do B577 first (same block)

## Problem
`probeSibling` treats "no packet within `TAB_LIMIT_PROBE_MS`" as dead, so a live sibling on a stalled link is disconnected when a new tab opens at the cap. B576 lists this under Don't ("Kick a live sibling tab to make room"). The new tab takes the slot, so the kicked tab's reconnect gets `session:tab_limit` and only the bounded retries remain. If it was the board tab, its player becomes absent from the game.
Reproduced at scaled timing: 400 ms server→client delay, 250 ms probe window → slow tab gets `io server disconnect`, its reconnect (same clientId) is refused. Frequency in production not measured.

## Scope
1. Add the slow-but-live test (delay proxy) next to the B576 blackhole tests.
2. Choose how to avoid or undo a wrong verdict. Candidates: use recent inbound traffic as extra evidence; reap only as many siblings as the new tab needs, board tabs last; let a wrongly reaped tab reclaim its slot on reconnect.
3. Record the choice and what it costs the half-open case.

## Don't
- Raise or drop the cap. Bring back the ~45 s wait for a tab that is really half-open.

## Traps
- A longer probe window only moves the threshold, and the new tab waits for all of it.
- Reaping fewer siblings still kicks a live one when the slow tab is the only suspect.
- `probeSiblingsAtCap` also reaps late: a sibling that times out after the decision is disconnected even though its slot was not needed.

## Why this way
Undo wrong verdicts on reconnect (`docs/knowledge/realtime-reliability-resync.md`): `disconnectDeadSibling` closes the Engine.IO transport directly (`conn.close(true)`, no Socket.IO `41`) so a live sibling gets `transport close` and auto-reconnects; each probe-reap records a 60 s reclaim lease (`TAB_LIMIT_RECLAIM_MS`) keyed by `(sessionId, clientId)` with tab seniority (`_tabSeq`) and displacing tab; on reconnect (`auth.reconnect + clientId`) the slow tab skips probing, reclaims its slot (evicting the displacer or a newer tab, least important first, with `session:tab_limit` — never a senior live sibling, never a tab that matters more), and gets a 70 s probe shield (`TAB_LIMIT_RECLAIM_SHIELD_MS`) against new tabs; the tab it evicted never probes it again. Also fixed Trap 3: `probeSiblingsAtCap` distinguishes confirmed `'closed'` from `'timeout'` and stops late-reaping once a decision settled (`alive >= maxTabs` or a closed sibling already freed a slot), and `connection` spares `deadSet` when already under cap.
Rejected: recent inbound traffic (breaks B576 reloads right after traffic and misses idle/hidden slow tabs); reaping only 1 sibling / board-last alone (still kicks the slow tab when it is the only suspect, and breaks 5-ghost cleanup / leaves ghost board tabs holding `gameControl`).
Cost to half-open case: none for normal half-open tabs (dead `clientId` never reconnects). Only if a tab is falsely reaped, reclaims, and *then* goes half-open within its 70 s shield is the next tab refused at once with `session:tab_limit`; it gets in on a client retry after Engine.IO's ~45 s heartbeat has closed the dead one. During a false reap, the 6th tab connects briefly before receiving `session:tab_limit` and a slow board tab briefly enters disconnect grace before resuming.

Review follow-up ([fix-log](../fix-log/2026-12-08-b578-reclaim-live-board.md)): rank 2 = controls a live game, 1 = other board page, 0 = rest. A slow lobby tab displaced by a board tab therefore stays refused (bounded retries): losing a lobby tab is cheaper than losing a game.

## Done when
- Server test: 4 live + 1 slow-but-live sibling, new tab opens → the slow tab ends up connected, without a page reload.
- The B576 tests (1 or 5 half-open → admitted, 5 live → refused, concurrent 6th/7th) still pass.
