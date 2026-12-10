# 2026-12-10 18:06 — #599 update-gomoku.sh stopped silently after the fast-forward on prod (git log | head under pipefail)
## Prompt
"deploy lên VPS dry run #599" (owner chose the full run: deploy + V2_ROOT on/off rehearsal).
## Root cause
`ops/vps/update-gomoku.sh` step 3 printed `git log --oneline OLD..NEW | head -20`. With `set -euo pipefail`, once head quit git
died of SIGPIPE (141) and errexit ended the script with no message: the prod checkout was at 0ea23707, npm ci (new dep zod),
v2 swap and restart never ran, while the old process kept serving. Predates #599 (same line on main); hit by 150 new commits.
## Fix
`git --no-pager log --oneline -20 OLD..NEW` (git limits, no pipe). Prod recovered first with `git reset --hard 0ac5d245` (no
restart), the fixed script copied to `~/update-gomoku.sh`, then the deploy rerun. Other pipes into head/grep in the 3 scripts
write once (echo of a short string) and cannot hit this.
## Verification
`server/tests/vps-v2-deploy-scripts.test.js`: 3000 commits via fast-import (~270 KB log) deploy to the end; exit 141 before.
Prod: rerun OK 0ac5d245 → 0ea23707 (npm ci, v2 build swapped, GET / 200).
