# F660 — Expand player badges and achievements
**Status:** ✅ DONE 2026-12-21
**Area:** server/managers/Achievements.js, client-v2/src/pages/profile.tsx, badge translations
**From:** [Player achievements](../../features/player-achievements/planning.md), 2026-12-21   **Depends:** —

## Problem
Play3CR already has five badges. Players need to understand what each achievement
recognizes and how to earn it. The profile currently shows names only.

## Scope
1. Add rated win tiers at 10, 50 and 500, Top 100 and No. 1 per the approved plan.
   Include past results and current non-provisional ranks. Show on profiles only.
2. Extend the existing server rules and use the same badge IDs in all agreed views.
3. Show earned badges with a readable name and earning criteria in Vietnamese and English.

## Don't
- No avatar changes, frames, matchmaking changes or lobby redesign.
- Keep existing eligibility and visibility rules unless explicitly revised.

## Traps
- Awards are computed on read. Previous thresholds are 1, 100 and 1,000 rated wins
  and Top 500 and Top 10 by best rank across categories.
- Hidden history suppresses win badges. Preserve the profile tier filter (#342).

## Why this way
Compute on read to include past wins and reflect changing ranks without storing awards.
Keep placement out of rank badges per docs/knowledge/ladder-placement.md.

## Done when
- Backend tests cover thresholds, unranked players, repeat reads and history privacy.
- jsdom verifies labels, criteria, tier display and the empty state.
- Desktop and mobile browser checks confirm badges match across agreed views.

## Verification
- Jest 4,976 and Vitest 597 passed. Client build and cache hashes verified.
- Chromium at 1366 and 375 px, VI and EN, temporary SQLite profiles with
  500 rated wins, No. 1, hidden history and no awards.
