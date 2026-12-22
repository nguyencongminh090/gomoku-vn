---
name: multi-tab-sessions
description: Rules for one user with several tabs - which tab controls the board, which one gets a sound or redirect, presence over tabs, the 5-tab cap and its liveness probe
domain: gomoku-vn
tags: multi-tab,session,presence,rate-limit,socket-io,eviction
apply_when: "Before changing SocketHandler.js admission, game-control.js, attachments.js, room-presence.js, assignedMatchUrl, session:tab_limit, or anything stored per user, per session or per socket"
sources: "fix-log 2026-12-08-573-* (8 files), b575, b576, b577, b578 (3 files); docs/todo F572 F573; code read 2026-12-22 for names, behaviour details from the fix-log"
last_reviewed: 2026-12-22
confidence: medium
---
# One user, several tabs

## Why this note exists
Allowing several tabs per session (#573) produced 14 follow-up fixes in one day. Nearly all asked one question too late: is this state per socket, per
tab, per session or per user?

## Facts and rules
1. **Pick the scope first.**

   | Scope | Key | Use for |
   |---|---|---|
   | socket | `socket.id` | nothing that must survive a reconnect |
   | tab | `clientId` (in memory: Duplicate Tab clones `sessionStorage`) | board control, seniority |
   | session | session id | tab cap, flood bucket |
   | user | user id | presence, DM delivery, engine limits |

2. **One tab controls a board** (`game-control.js`). The others watch; an action from them gets `NOT_CONTROLLING_TAB`. A controller that drops gets control back on
   reconnect; "Play here" voids older claims. Control lasts the whole tournament series, not one game.
3. **Attach before you act.** A tab counts as present on a board only through `attachments.attachRoom`. Every path that puts a user on a board (join, resume,
   challenge seated, reconnect) must attach **and** call `ensureController`.
4. **Choose the target tab by what its page can do**, then by visibility: `showsDm`, `opensRooms`, `isRoomPage`. A visible tab that ignores the event is
   the wrong tab.
5. **Presence is the aggregate of all tabs.** Use `syncRoomPresence` for every change, tab close and detach included. The last tab leaving goes through the absence
   path only, or it is counted twice (#575).
6. **A shared bucket needs a per-socket culprit.** Cut the tab that flooded, then reset the bucket, or its siblings are cut on their next event.
7. **A module-level `Map` keyed by user or session needs an expiry**, and the expiry must not hand a reconnecting user a fresh limit.
8. **The cap counts live tabs.** `MAX_SOCKETS_PER_SESSION` (5) probes siblings first (`TAB_LIMIT_PROBE_MS`), because a dead TCP connection looks open for ~45 s. A slow tab
   can be mistaken for a dead one, so it may reclaim its slot (`TAB_LIMIT_RECLAIM_MS`), evicting only a tab of equal or lower
   `tabRank` (controls a live game > other board page > the rest).
9. **After any `await` in the handshake, check again**: is the connection still open, is the session still valid (#577)? A refused socket still
   needs `next(err)`, or Socket.IO keeps it.
10. **Evicting first hides the change from the disconnect snapshot.** Broadcast the online list after closing a user's sockets.
11. The client answers `session:tab_limit` with a few spaced retries, then stops. No endless reconnect, no immediate `destroy()`.

## Verify before calling it fixed
- `server/tests/multi-tab.test.js` (real sockets), `server/tests/room-attachment.test.js`, `e2e/session-eviction.spec.ts`.
- Cases: the controlling tab drops; all tabs drop and return in another order; the visible tab closes while a hidden one stays; a sixth tab
  arrives with one dead and one slow sibling.
- Not covered by tests: the real path through Cloudflare. Say so.

## Do not use when
Two different users, or one user on two devices (session kick: `auth-session-oauth.md`).

## Related
`realtime-reliability-resync.md`, `presence-and-abandonment.md`, `proxy-client-ip-rate-limit.md`.
