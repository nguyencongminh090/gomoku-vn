# F525 — Graceful drain on deploy (no dropped games on restart)
**Status:** OPEN
**Area:** server/index.js (gracefulShutdown), room state, client/js/room-socket.js, ~/update-gomoku.sh
**From:** BigTech summary 2026-12-03; design in features/graceful-drain   **Depends:** —

## Problem
Restart drops every in-memory room/game; deploys must wait for an empty evening.
## Scope
1. Resolve features/graceful-drain/planning.md open questions with the owner first.
2. Likely shape: on SIGTERM broadcast `server:restarting`, stop new rooms, persist live room snapshots, restart, rehydrate; clients show a banner and resync via moveCount.
## Don't
- Don't start before the open questions are answered; no change to move/ack semantics.
## Traps
- Clock files: `.claude/rules/diagnostic-page-sync.md`; client edits need cache-bust; timers must be re-armed from `deadline`.
## Why this way
Standard drain/snapshot pattern; rejected: external state store (Redis) as overkill for one node.
## Done when
- Restart mid-game keeps the game; backend tests + jsdom + real-browser pass.
