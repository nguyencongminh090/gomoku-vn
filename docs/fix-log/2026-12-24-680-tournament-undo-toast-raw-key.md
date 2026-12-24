# 2026-12-24 12:07 — #680 Tournament undo toast button shows the raw key
## Prompt
"ok" (to: fix #680, found while doing #678)
## Root cause
pages/tournament.tsx asked for `tournaments.toast_undo`, which no dictionary has, so t() returned the key (since 787c700a, #597).
## Fix
client-v2/src/pages/tournament.tsx: use `tournaments.undo`. Branch fix/678-680-tournament-undo-toast (off dev).
## Verification
tests/tournament.test.tsx: new assertion on the button label, red before and green after; tsc run. No real-browser pass.
