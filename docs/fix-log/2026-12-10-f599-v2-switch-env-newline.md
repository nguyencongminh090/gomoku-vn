# 2026-12-10 17:34 — #599 v2-switch.sh glued V2_ROOT onto the last .env line; a rerun overwrote the good backup
## Prompt
"Do #599: fix các lỗi ở mục \"Review 2026-12-10\"" (`docs/todo/F599-v2-spa-build-deploy-cutover.md`). Branch `fix/599-deploy-review` off `dev`. Review point 1.
## Root cause
`ops/vps/v2-switch.sh` appended with `echo >> .env`: a .env without a final newline became `GRACEFUL_DRAIN=1V2_ROOT=true`
(both settings lost). The backup `cp` ran on every call, so rerunning after the failed check copied the broken .env over the good backup.
## Fix
Add a newline first when the last byte is not one; skip backup + edit when `.env` already has `V2_ROOT=<value>` (restart + check still run).
## Verification
`server/tests/vps-v2-deploy-scripts.test.js` (new; pm2/curl stubbed, temp git repo): no-newline .env run twice, and on→off. Failed before.
Not run on the VPS.
