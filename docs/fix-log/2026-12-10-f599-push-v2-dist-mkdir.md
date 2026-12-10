# 2026-12-10 17:34 — #599 push-v2-dist.sh failed when the VPS checkout predates client-v2/
## Prompt
"Do #599: fix các lỗi ở mục \"Review 2026-12-10\"" (`docs/todo/F599-v2-spa-build-deploy-cutover.md`). Branch `fix/599-deploy-review` off `dev`. Review point 2.
## Root cause
rsync creates only the last level of the destination: `client-v2/` comes from git, and on the first v2 deploy the build is pushed
before `update-gomoku.sh` pulls the code that adds it, so `client-v2/dist.incoming` had no parent (rsync exit 11).
## Fix
`ops/vps/push-v2-dist.sh`: `$SSH host mkdir -p $APP/client-v2` before the upload (not rsync `--mkpath`: VPS rsync version unknown).
The VPS commit was not checked: the fix makes it irrelevant.
## Verification
`server/tests/vps-v2-deploy-scripts.test.js`: PC + VPS repos in a temp dir, fake ssh runs locally, HOME is a temp dir (never the real
gomoku-vps.env); the VPS clone has no client-v2/. Failed with rsync exit 11 before. Not run against the VPS.
