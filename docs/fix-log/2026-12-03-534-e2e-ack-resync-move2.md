# 2026-12-03 16:30 — #534 e2e ack-resync spec hooks `game:move2` / `game:moved2`
## Prompt
do #534
## Root cause
#522 moved the room page to positional `game:move2` (game-ui.js:157) and the server to `game:moved2` only
(moved-emit.js). `e2e/game-move-ack-resync.spec.ts` still dropped outgoing `'game:move'` (never matched →
`__dropped` 0, line 164) and swallowed inbound `'game:moved'` (no listener left → step 4 would not lose a move).
## Fix
Spec only: `dropOutgoing(page, count)` matches `['game:move2','game:move']`; `dropIncomingMoved` wraps
`game:moved2` listeners. No client/server change.
## Verification
- Isolated server (PORT 3199, `GOMOKU_DB_PATH` temp, `NODE_ENV=development CORS_ORIGIN=http://localhost:3199`
  — repo `.env` sets CORS_ORIGIN to the public host, else socket handshake = bad origin):
  spec chromium **1 passed** (21.7 s); original spec on same server fails at line 164 (Received 0).
- Browser via `PW_CHROMIUM_PATH=.../chromium_headless_shell-1255/...` (Playwright 1.62.1 wants 1234; no install).
- Real gomoku.db md5 unchanged.
## Follow-up
Same staleness in other specs → #535.
