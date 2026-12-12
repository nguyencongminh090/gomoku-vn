# 2026-12-12 15:49 — #631 Turnstile socket admission
## Prompt
do #631
## Root cause
A live session, direct nonce or direct cookie admitted a raw client to the main namespace and its board broadcasts. A legacy JWT could also establish identity without a session.
## Fix
On feature/631-socket-ticket, require a server-verified challenge for guests and members. Limit POST /api/socket-ticket by IP and session. A ten-minute HttpOnly grant permits fresh 30-second single-use tickets. Both stores expire on restart.
Consume against the session and route in verifySocketToken or direct engineMiddleware. Gate before room restore and spectator subscriptions so broadcasts stay shared. Guard moves, opening placements and resync too.
SocketClient awaits issuance before each attempt on one Manager. Remove JWT handshakes and tmatch:move. Retain game:move behind the guard because game-ui.js still emits it without MovedCodec.
Reasoning from features/anti-bot/research.md §6–8 and docs/knowledge/be-realtime.md. A CF-only filter misses direct traffic. Reusing a ticket would permit replay. A grant avoids a challenge on every brief drop.
## Verification
npm test passed 6,973 tests across 360 suites. Raw cookie-only, direct nonce and direct cookie rejected. Cache hashes regenerated and verified.
Nine Chromium checks passed on a temporary DB, including play, reconnect, spectating and tournament entry. Mobile direct guest reconnected with a new ticket. Widget and Siteverify used local fixtures.
Live Cloudflare and production untested. Configure TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY and TURNSTILE_HOSTNAME before rollout. Browser automation that completes the challenge can still see and play the board.
