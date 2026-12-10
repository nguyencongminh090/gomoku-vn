# 2026-12-10 18:15 — correction to 2026-12-10-f599-update-script-sigpipe: the bug was never on main
## Prompt
"sửa luôn dòng đó trên main qua PR" → checked origin/main first.
## Root cause
That entry says "Predates #599 (same line on main)". Wrong: `ops/vps/update-gomoku.sh` was added by a6aaed31 (#530,
2026-12-03) on dev, which is not on main (origin/main db19e568; main's fix-log ends 2026-11-26). The claim came from reading
the pre-#599 dev version (0e700ce3^), not main.
## Fix
None needed on main: the fixed script reaches it with the next dev → main checkpoint. No PR opened.
## Verification
`git show origin/main:ops/vps/update-gomoku.sh` → path not in origin/main; `git merge-base --is-ancestor a6aaed31 origin/main` → no.
