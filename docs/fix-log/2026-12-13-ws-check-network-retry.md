# 2026-12-13 21:15 — untracked vps-deploy ws-check: ticket-socket "websocket error" after #642 deploy
## Prompt
"fix issue ticket-socket" (ws-check after the #642 deploy printed `ticket-socket: FAIL CONNECT_ERROR websocket error`).
## Root cause
Not the server or the #631 ticket gate. The PC's link to the Cloudflare edge drops TCP connects now and then (curl connect
0.05–1.5 s = SYN retransmits; undici `fetch failed ETIMEDOUT` to 172.67.162.39/104.21.15.100). The failing request never
reached the VPS (no pm2 log line), and a real user's socket connected on the new build at 13:59:03. 6 runs: 3 failed, at a
random step (fetch, raw socket, ticketed socket). ws-check made one attempt per step, so a dropped connect read as a broken gate.
## Fix
`.claude/skills/vps-deploy/ws-check.js`: `retry()` re-runs a step (fresh guest + fresh one-time ticket) up to 3x only on
network failures (fetch failed / websocket error / timeout / E*); server verdicts (AUTH_*, connect, ticket status) are final.
After 3 network failures the FAIL line says to check the PC connection. Script now exports `run` for tests; CLI unchanged.
Branch fix/ws-check-network-retry off dev (the ticket gate and this script version exist only on dev).
## Verification
New kept test server/tests/ws-check.test.js (9: retry on fetch/websocket error with a new ticket, 3x exhaustion message,
no retry on AUTH_TICKET / raw connect, Turnstile-on, foreign origin). Prod: 6/6 runs PASS (3 recovered by retry, logged),
evil.example -> AUTH_ORIGIN PASS. Not verified: running ws-check from the VPS (no socket.io-client there: --omit=dev).
