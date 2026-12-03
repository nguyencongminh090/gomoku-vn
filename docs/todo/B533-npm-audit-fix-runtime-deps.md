# B533 — npm audit: 8 runtime-dependency vulnerabilities (all auto-fixable)
**Status:** ✅ FIXED 2026-12-03 — 0 runtime vulns; see fix-log 2026-12-03-533
**Area:** `package.json`, `package-lock.json`
**From:** F529 audit `npm audit --omit=dev`, 2026-12-03   **Depends:** —

## Problem
1 critical, 5 high, 2 moderate, all with `fixAvailable: true` (non-breaking):
- proxy-addr (critical, via express): IP spoofing via IPv4-mapped IPv6 trust subnet — relevant, we use `trust proxy` behind the Cloudflare Tunnel (`getClientIp()`).
- ws / engine.io / socket.io-adapter (high): memory-exhaustion DoS via unbounded pong responses — public websocket.
- compression (high, direct): memory leak on premature response close. body-parser (high): DoS via trailing bytes after compressed body.
- qs, ip-address (moderate).
## Scope
1. `fix/*` off main: `npm audit fix` (no `--force`), lockfile-only bumps; `npm test`; real-browser smoke (login, play a move).
## Don't
- No `--force` / major bumps; don't hand-edit package-lock.json.
## Traps
- Deploy runs `npm ci --omit=dev` only when package*.json changed: it will here; better-sqlite3/sharp native builds must still succeed on the VPS.
## Done when
- `npm audit --omit=dev` = 0 high/critical; tests green; deployed per vps-deploy.
