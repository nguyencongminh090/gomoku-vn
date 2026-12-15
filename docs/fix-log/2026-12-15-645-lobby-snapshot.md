# 2026-12-15 00:01 — #645 Wait for the empty lobby snapshot before testing the room quota
## Prompt
Run regression checks before release.
## Root cause
Zero rows before the initial snapshot let a prior interrupted game consume a slot until its disconnect grace expired.
## Fix
On feature/645-accuracy, e2e/helpers/lobby.ts waits for the v2 empty state. The three-room limit stays unchanged.
## Verification
Ran kick-blocked-interrupted, leave-then-create-room and lobby-patch-incremental-render in sequence on all three browsers. The fourth creation was refused.
