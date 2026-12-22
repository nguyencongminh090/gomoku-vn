# 2026-12-22 08:37 — #667 Accept either end of an open four in puzzle answers
## Prompt
“Do #667”
## Root cause
PuzzleVerifier stops at the open four (`verified`, step n-1). `solve` required the verified step to be the last move,
so a line played on to five was refused unless it was stored letter for letter.
## Fix
On fix/puzzle-open-four-other-end (off dev), `PuzzleVerifier.isForcedWin` also accepts one move after an open four when
that move is an empty cell completing five under the puzzle's rule. `solve` uses it. `verifyAnswers` output is unchanged,
so review-queue verdicts are the same. Moves after a five, quiet moves and occupied cells stay refused.
Past wrong attempts are not regraded.
## Verification
New route and verifier tests failed before the fix. Two older assertions changed: one expected a completing move after an
open four to be wrong (flipped), one used such a move as its wrong example (now a quiet move). Full `npm test` passed.
