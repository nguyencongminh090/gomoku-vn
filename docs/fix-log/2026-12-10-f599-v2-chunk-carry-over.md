# 2026-12-10 17:34 — #599 update-gomoku.sh dropped every chunk of a v2 build older than 7 days at the swap
## Prompt
"Do #599: fix các lỗi ở mục \"Review 2026-12-10\"" (`docs/todo/F599-v2-spa-build-deploy-cutover.md`). Branch `fix/599-deploy-review` off `dev`. Review point 3.
## Root cause
The carry-over kept `find -mtime -7` files of the live build, but rsync keeps build-time mtimes: a build live for over 7 days carried
nothing, so tabs opened on it failed to lazy-load pages after the swap.
## Fix
`ops/vps/update-gomoku.sh` swap_v2: each build gets `OWN_ASSETS` (its own chunk list, dist root, not served). At a swap every own
chunk of the live build is carried with mtime = now (its retirement); chunks carried earlier keep that mtime and go after 7 days.
A live build without the list counts all its chunks as own.
## Verification
`server/tests/vps-v2-deploy-scripts.test.js`: 30-day-old live build keeps all chunks; three swaps show retired chunks kept at 2 days,
dropped at 8, newly retired ones kept. Failed before. Not run on the VPS.
