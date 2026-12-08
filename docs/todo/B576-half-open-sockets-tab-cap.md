# B576 — Half-open sockets count toward the 5-tab cap and the refused tab never retries
**Status:** OPEN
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
Approach open. Knowledge: `docs/knowledge/realtime-reliability-resync.md`.

## Done when
- Server test: 5 sockets, some half-open → a new tab gets in without a reload; 5 live ones → still refused. jsdom test if the client retries.
