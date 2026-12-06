# B563 — Tournament page lags on load
**Status:** ✅ CLOSED 2026-12-06 — no app root cause: the wait is socket round trips over the PC dev server's Cloudflare tunnel (lossy home ISP); no code change. Reopen if seen on play3cr.win (prod, VPS).
**Area:** client/js/tournament-detail.js, client/js/tournament-match.js, server/managers/tournament/TournamentManager.js (detail payload)
**From:** user report 2026-12-06 after a hand-played Swiss auto-queue (4 random bots + human): "Giải đấu ổn, nhưng có lag khi load trang."   **Depends:** F561

## Problem
Tournament flow works, but every tournament page (list, detail, check-in, match) takes several seconds to finish loading (user 2026-12-06). Page-general, so suspect shared load path (JS/CSS bundle, cache-bust, socket connect, first API call) over one page's render. Not yet measured: exact seconds, device.
## Scope
1. Reproduce: `node scripts/bot-swiss-auto.js` on the PC dev server, open the tournament page, record load time (Performance panel / `tournament:detail` payload size and handler time).
2. Find the root cause (render cost, payload size, repeated `tournament:get`, patch storms from 4 bots) before changing anything.
3. Fix + kept regression test + fix-log entry.
## Don't
- Fix before measuring; touch room clock code.
## Traps
- Bots emit `tournament:ready` every 5 s and the script polls `tournament:get` every 5 s: part of the lag may be test-harness load, not the app.
## Done when
- Measured before/after numbers recorded here.
## Measurements (2026-12-06, dev.play3cr.win, headless Chromium, warm cache)
- HTML+JS ready (DCL) 0.13–0.77 s. Server `tournament:get` handler on localhost: 0–2 ms (10 KB payload).
- Detail page, data (`tournament:detail`) at: 0.57 / 0.99 / 1.17 / 2.19 / 2.37 / 3.41 s (finished tournament);
  1.31 / 2.23 / 2.61 / 4.02 s during a live 5-player Swiss auto-queue run (4 bots). Socket CONNECT alone: 1.06–3.87 s.
- Match page (spectator, live game) `tmatch:init` at 0.76 / 2.60 / 2.78 s; lobby `/` CONNECT 1.03–2.59 s.
- Live run: no long tasks on detail/lobby (one 54 ms on match page); 10 s window = 1 `tournament:detail`, no patch storm.
- Same spread without any browser/client code: Node socket.io via dev.play3cr.win connect+data 0.42–3.51 s;
  12 tiny uncached HTTP requests 0.24–3.03 s. Matches the #131/#415 ISP↔Cloudflare loss ladder.
- Follow-up idea (not built): #564 render detail from HTTP in parallel with the socket.
