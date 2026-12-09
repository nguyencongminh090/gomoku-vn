# 2026-12-10 01:45 — #597 review: v2 tournament-match leave lock + resign/draw during grace pause
## Prompt
"Review and fix task #597"
## Root cause
1. `pages/tournament-match.tsx` locked the back control only by CSS (`.v2-tm-back--locked` = opacity +
   `pointer-events:none`, plus `aria-disabled`); the `Link` itself ignores `aria-disabled`, so keyboard Enter
   (or any synthetic click) navigated a seated player off a live pairing. v1 `preventDefault`ed the click (TODO #62/#88).
2. `MatchActions`, `DrawPrompt` and the store's `resign/offerDraw/answerDraw` required `status === 'ongoing'`. During a
   #566 grace pause the client sets `'interrupted'`, but the server keeps the engine `ongoing` and blocks only
   moves/opening (#568, `_graceEntriesOf`); v1 kept the action bar. So a player could not resign/offer a draw
   while the opponent was away.
## Fix
- Locked → render a `disabled` `<button>`; unlocked → the `Link`.
- `undecided(gs)` (`ongoing | interrupted`) gates resign/draw/answer; board clicks, moves and opening stay `ongoing`-only.
- Branch `feature/v2-spa` (worktree `gomoku-vn-wt-580`), on top of 9938bc76.
## Verification
- New tests in `client-v2/tests/tournament-match.test.tsx` (leave lock mouse+keyboard; resign/draw while interrupted):
  failed before, pass after. Vitest 192/192; root `npm test` 6971/6971; `npm --prefix client-v2 run build` OK;
  `node tools/v2-tournament-check.js` 19/19, 0 console errors.
- Seen, not fixed: rare load-only flakes in full parallel Vitest (`home.test.tsx:200` profile card, once
  `tournament.test.tsx` list test), present at HEAD too.
