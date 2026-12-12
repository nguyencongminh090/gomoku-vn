# F630 — Reuse ranking avatar frames on profiles and replays
**Status:** OPEN
**Area:** client-v2 profile and replay pages
**From:** Rankings redesign, 2026-12-12

## Problem
Tier frames currently appear only on the rankings page.
## Scope
1. Reuse RankAvatar with the relevant rule's rank and placement status.
## Don't
- Duplicate Avatar or change rating calculations.
## Traps
Avoid implying a current rank was held at replay time.
## Why this way
One avatar source and one tier policy. See docs/knowledge/ladder-placement.md.
## Done when
- jsdom and phone/desktop checks cover settled, placement and unranked users.
