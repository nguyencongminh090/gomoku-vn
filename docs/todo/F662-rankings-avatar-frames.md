# F662 — Apply approved avatar frames to Rankings
**Status:** ✅ DONE 2026-12-21
**Area:** client-v2/src/pages/rankings.{tsx,css}, client-v2/src/rank-avatar.{tsx,css}
**From:** 2026-12-21 session handoff — “apply avatar frame -> ranking”
**Depends:** [#661](F661-achievement-avatar-frames.md) deployed at 88542d07, [#660](F660-player-achievements.md), [#630](F630-rank-frames.md)

## Problem
Rankings still shows CSS rings. The [approved SVGs and preview](../../features/player-achievements/frames/README.md)
are in the repository but outside the served app.

## Scope
1. Use the displayed leaderboard rank
   for the selected category and scope. Earned #660 badges use the best settled rank across categories.
2. For displayed rank, use the highest applicable frame only. Rank 1 → top_1, 2–10 → top_10,
   11–100 → top_100, 101–500 → top_500. Leave provisional, unranked and lower positions unframed.
3. Bundle the approved art from one source. Reuse RankAvatar and the player photo fallback
   across podium, table, nearby rivals and weekly lists. Avoid stacking rings and SVGs.

## Don't
- Change profiles, replays, eligibility, ranking calculations or privacy. No equipping or persistence.

## Traps
- Existing rings distinguish second and third place. The approved set has no top_2 or top_3.
- The avatar clips overflow. Center the frame outside the photo at 125% diameter.

## Why this way
Keep the shared avatar source and isolate the Rankings treatment. See [placement](../knowledge/ladder-placement.md).

## Done when
- Cover tier boundaries, provisional and missing ranks in jsdom. Run npm test and the production build.
- Verify desktop and mobile at 28/40/56 px with photo and default avatars, category and scope changes,
  no clipping or row shifts, and unchanged profile and replay frames.

## Verification
- Passed 4,976 Jest tests, 598 client tests and the production build.
- Chromium at 1366 and 390 px with fixture data verified photo and fallback frames at 28/40/56 px,
  equal row heights, category and scope changes, and unchanged profile and replay rings.
