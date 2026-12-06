# F562 — Auto-queue assignment reaches socket-less platform pages (HTTP poll)
**Status:** ✅ DONE 2026-12-06 (75daee4f; real-browser pass OK: rankings.html → check-in in 16 s, no re-bounce on revisit)
**Area:** client/js/platform-shell.js, server/routes (presence or notifications), client/js/socket-client.js (shared redirect logic), i18n
**From:** user 2026-12-06 chose option (b) after the #561 real-browser pass   **Depends:** F561

## Problem
`tournament:match_assigned` is a socket event; platform pages (rankings, profile, social, clubs, club,
puzzles, replay, settings, admin) open no socket. A player there misses the assignment, loses it by
walkover after AUTO_QUEUE_GRACE_MS (10 min), and it counts toward the 2-strike auto-withdraw.
## Scope
1. Server: expose `tournamentManager.pendingAssignmentsFor(userId)` (same payload as the socket event) over
   HTTP. Prefer piggybacking an existing poll over a new timer: `POST /api/presence` beats every 20 s
   (platform-shell.js `beat`), `/api/notifications` every 60 s (bell). 20 s fits a 10-min grace better.
2. platform-shell.js: on a non-empty list, run the SAME redirect rule as `SocketClient.assignedMatchUrl`
   (tournament.html?id=..&ready=.., once per pairing per tab, `gvn_aq_assigned` sessionStorage key).
   Move that rule to a module both can load (or a tiny shared classic script) — one source.
3. Members only (guests have no platform pages poll? verify); skip when the list is empty (no extra work).
4. Tests: route test (payload, auth, empty for non-auto); jsdom platform-shell redirect + dedupe.
5. Real-browser: player on rankings.html is redirected within one beat of the assignment.
## Don't
- Open a socket on platform pages (option c, rejected: presence counts + single-device eviction).
- Change #561 server behaviour (grace, streak, assignment order) or the socket path.
- Add a new interval if an existing poll can carry the field.
## Traps
- The presence beat is paused/coalesced on blur/visibilitychange: a hidden tab may beat less often — check.
- A page that DOES have a socket also runs platform-shell? Avoid double handling (dedupe key covers it, verify).
- `pendingAssignmentsFor` includes mid-series Ready pairings; the redirect rule must not bounce a player
  who already saw that pairing (dedupe) — same as the socket path.
## Why this way
User decision 2026-12-06: HTTP poll (b) over copy-only (a) and sockets everywhere (c). Knowledge: none yet.
## Done when
- jest route + jsdom shell tests green, full `npm test` green, `cache-bust` OK.
- Real-browser pass: rankings/profile page -> redirected to the check-in within ~20 s of assignment.
