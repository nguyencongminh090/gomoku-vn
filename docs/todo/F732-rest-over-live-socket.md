# F732 — In-app requests over the fast direct route (owner decision)
**Status:** OPEN, waiting for the owner's choice
**Area:** `server/socket/direct-route.js`, the `fetch('/api/…')` calls of `client-v2/src` (no shared helper today), CloudFront
**From:** `features/slow-link-backend`, 2026-12-26   **Depends:** #415

## Problem
Vietnamese players have their socket on the direct route, but every in-app request (profile, rankings, clubs, replay, puzzles) still crosses the
lossy Cloudflare leg. Lab, 15% loss: request p50 105 ms, p90 about 600 ms, max 1.4-2.8 s; the live socket answers in 11/12/23 ms.

## Options
| | Gain | Cost |
|---|---|---|
| A. GETs over the live socket (`api:get`, allowlist, loopback request with the session), fetch as the fallback after ~300 ms | all in-app reads on the fast route, nothing new to pay | the direct port no longer carries "socket.io only"; needs a security review |
| B. `/api` through CloudFront as well | plain HTTP, no client protocol | a second public HTTP origin to protect; CloudFront requests are billed |
| C. The whole site for Vietnam through CloudFront | page loads too | gives up Cloudflare's protection for that traffic; largest change |
| D. Nothing | - | slow links keep the numbers above |

Recommended: A. WeChat's open-source network library does the same: a request that may use either link takes the live long connection when it is up
(`mars/stn/src/net_core.cc`, `Task::kChannelBoth`).

## Don't
- No writes over it in a first version: a lost answer needs an idempotency key first.

## Done when
- The owner picked an option; then the scope is written here.
