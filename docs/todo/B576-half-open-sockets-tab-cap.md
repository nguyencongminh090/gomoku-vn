# B576 — Half-open sockets count toward the 5-tab cap and the refused tab never retries
**Status:** ✅ FIXED 2026-12-08 (dev; [fix-log](../fix-log/2026-12-08-b576-half-open-sockets-tab-cap.md); 350/350 suites, 6334/6334 tests; `?v=` bumped)
**Area:** `server/socket/SocketHandler.js` (session admission), `client/js/socket-client.js` (`session:tab_limit`)
**From:** review of F573, 2026-12-08   **Depends:** F573

## Problem
A tab closed or reloaded on a dead network stays in the index until engine.io times it out (~45 s). It counts toward `MAX_SOCKETS_PER_SESSION` (5), so a new tab can get `TOO_MANY_TABS` with fewer than 5 tabs open. The client then destroys its socket and never tries again: the page stays dead until a reload.

## Scope
1. Reproduce with half-open sockets, then choose: check the existing sockets before refusing, or let the refused client retry after the timeout (bounded), or both.

## Don't
- Raise or drop the cap. Kick a live sibling tab to make room.

## Traps
- A same-tab reconnect (same clientId) already replaces its own stale socket; a reload has a new clientId, so it does not.
- A retry loop must not turn a real sixth tab into a reconnect storm.

## Why this way
Both layers (`docs/knowledge/realtime-reliability-resync.md`): server pre-flood `io.use` probes same-session siblings via Engine.IO v4 `ping` (2.5 s timeout < 4 s `DIRECT_TIMEOUT_MS`, deduped, early exit when 5 confirm live) so half-open zombies are reaped before admission without kicking live tabs or losing early client emits; client retries `session:tab_limit` on bounded `[10s, 20s, 30s]` backoff (+2 s jitter, hidden-tab deferred) and destroys once exhausted. Rejected: raising cap or kicking live tabs (violates Don't); client-retry-only (45 s false error banner).

## Done when
- Server test: 5 sockets, some half-open → a new tab gets in without a reload; 5 live ones → still refused. jsdom test if the client retries.
