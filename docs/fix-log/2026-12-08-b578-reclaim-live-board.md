# 2026-12-08 22:37 — #578 review follow-up: a reclaiming tab must not evict a live game, loop, or evict a senior tab
## Prompt
"okay, fix all" (findings of the #578 review)
## Root cause
1. `pickReclaimVictims` took the displacer first whatever it showed; "non-board first" ordered only the fallback list. A slow lobby tab coming back evicted the 6th tab in a live game (`game:interrupted`, absence), and its retries met the 70 s shield. Regression: before #578 that tab stayed.
2. The loop guard was a time window (70 s) sized against the client retry schedule (66 s + handshakes). A hidden tab retries whenever it is shown, and each brief admission (`session:me`) resets the client's retry count, so a still-slow tab could be reaped again and again.
3. `_tabSeq` survived only a reconnect that found the old socket. After a drop the server saw first, a senior tab got the newest number and was evicted as the newest tab.
## Fix
- `server/socket/SocketHandler.js`: `tabRank` (2 controls a live game, 1 other board page, 0 rest), stored in the lease at reap; a reclaim evicts only equal or lower rank. The lease is consumed on admission, not on refusal.
- `_reclaimedFrom`: the reclaiming tab remembers the `clientId`s it evicted; those never probe it again. The 70 s shield stays for other new tabs.
- `droppedTabs`: seniority, shield and `_reclaimedFrom` kept 60 s over an ordinary drop; bounded and cleared like the leases.
- `docs/todo/B578…`: half-open cost reworded (the next tab is refused at once, then admitted on a retry). No `client/` change. Branch `fix/578-reclaim-live-board` off `dev`.
## Verification
- `server/tests/multi-tab.test.js` +6 tests (room and tmatch live game, spectator board, lease kept after refusal, retry after shield, senior drop).
- All 6 fail on the previous code (f952810f). Full `npm test`: 350/350 suites, 6358/6358 tests passed.
- NOT verified: real browser, Cloudflare path.
