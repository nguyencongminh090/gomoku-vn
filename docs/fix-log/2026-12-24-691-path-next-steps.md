# 2026-12-24 15:34 — #691 My path lost the "next round waits" and "last round" steps
## Prompt
"Work through the open TODO items" (#691)
## Root cause
The v2 port of v1's renderPath (client-v2/src/pages/tournament.tsx, #path) kept only the double elimination
next-match step; v1's "waiting for round n" step and its closing step were never ported.
## Fix
Same file, after the double elimination step, both only while active, not withdrawn, not double elimination:
"waiting for round n" (no open match, rounds left), then the end step (open round robin: every match done;
otherwise "ends after round n"). v1's conditions: the waiting step shows only with no open match, unlike the
todo's "after my open match"; the end step shows with or without one. Not ported (outside Scope): v1's end
rows for withdrawn, final rank, eliminated and grand final. Branch fix/691-path-next-steps. No ?v= bump.
## Verification
tournament-v1-guards.test.tsx: both #691 test.fails now test, plus cases for open match, last round, round
robin by rounds, double elimination, withdrawn, completed. 5 failed before the fix (the neither-step cases
pass either way); after: 130 passed, 2 other expected fails. client-v2 build OK. Not checked in a browser.
