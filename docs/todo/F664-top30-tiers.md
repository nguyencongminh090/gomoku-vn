# #664 — Standing tiers 1 / 3 / 10 / 30 for avatar frames and badges

`[Model: Sonnet]` · size S · requested 2026-12-21

**Status:** ✅ DONE 2026-12-21. Jest and Vitest passed. Chrome loaded all four SVG tiers on Rankings at 390 and 1366 px. Cache hashes verified.

## Scope
- Replace 1/10/100/500 with 1/3/10/30: `rank-cache.js`, `Achievements.js`, `frameClass`, `rank-avatar.css`, `badge.top_*` (vi/en).
- Frame SVGs renamed to the new badge IDs; art and colours unchanged (old 10→3, 100→10, 500→30).
- Badges and frames are derived on read: no data migration.

## Don't
- No new art, no change to wins badges or to the best-settled-global-rank rule.
