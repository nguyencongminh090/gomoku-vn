# F661 — Create avatar frame images for earned badges
**Status:** ✅ DONE 2026-12-21 — [Ten SVGs and badge mapping](../../features/player-achievements/frames/README.md) ready for review. Chromium rendered 140 combinations across seven sizes. No app integration.
**Area:** Achievement artwork
**From:** 2026-12-21 session handoff — “Tạo ảnh avatar frame cho các huy hiệu đạt được.”
**Depends:** [#660](F660-player-achievements.md) (deployed at ff1b4c44)

## Problem
Players want avatar frame artwork corresponding to earned achievements.

## Scope
1. Review the [approved catalog](../../features/player-achievements/planning.md) and existing
   [rank frames](F630-rank-frames.md). Confirm the visual direction, asset format and
   whether each badge gets distinct art or tiers share a design.
2. Create frame images and map them to the badge IDs in server/managers/Achievements.js.
3. Preview at actual avatar sizes over both a photo and the default avatar.

## Don't
- This handoff covers artwork only. Equipping, persistence and app integration are separate decisions.
- Preserve the original avatar, rank frames and badge eligibility rules.

## Traps
- All ten IDs can be earned. The profile shows first_win plus only the highest wins_* and top_* tiers.
- Current rank can change. Hidden history suppresses win badges for visitors.

## Why this way
Keep artwork keyed to #660 so it can be reused without duplicating award rules.

## Done when
- The agreed frame images, badge mapping and previews are ready for review.

## Reasoning
Use stones for wins and laurels for standings. Shape and color vary by tier
([visual principles](../knowledge/ui-ux/vbase-visual-principles.md)).
At replay sizes, rely on the badge label for the exact tier.
