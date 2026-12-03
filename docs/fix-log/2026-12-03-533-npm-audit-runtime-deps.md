# 2026-12-03 16:23 — #533 npm audit: 8 runtime-dependency vulnerabilities
## Prompt
"Do #533"
## Root cause
Transitive runtime deps pinned in package-lock.json at vulnerable versions (found by the F529 `npm audit --omit=dev` preflight): proxy-addr 2.0.7 (critical, trust-proxy IP spoofing), ws via engine.io/socket.io-adapter (high, pong DoS), compression 1.8.1, body-parser 1.20.6 (high), qs 6.15.2 + ip-address 10.3.1 (moderate).
## Fix
- Branch `fix/533-npm-audit-runtime` off `dev` (#533 entry and current package*.json exist only on dev).
- `npm audit fix --omit=dev` (no `--force`), then `npm update express` 4.22.2 -> 4.22.3: `npm audit fix` left express pinning qs ~6.15, and 4.22.3 takes qs ~6.16.0.
- Lockfile only; package.json unchanged; all bumps patch/minor; better-sqlite3/sharp untouched.
- Dev-only vulns (need `--force`, major bumps) left alone: out of scope.
## Verification
- `npm audit --omit=dev`: found 0 vulnerabilities (was 1 critical, 5 high, 2 moderate).
- New `server/tests/runtime-deps-audit-floor.test.js`: every non-dev lockfile copy >= patched floor (old lockfile is below on 4 packages). `npm test` 316 suites green.
- Real browser: isolated server :3101 + temp `GOMOKU_DB_PATH`, `e2e/concurrent-move-race.spec.ts` passed (guest login, room, seats, moves over websocket). `game-move-ack-resync` dropped-packet case fails since #522 (spec hooks `game:move`, client sends `game:move2`): unrelated, filed #534.
- Not verified: `npm ci --omit=dev` native build on the VPS (happens at deploy).
