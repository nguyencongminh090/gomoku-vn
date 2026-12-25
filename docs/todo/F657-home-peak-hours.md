# F657 — Home peak hours
**Status:** OPEN
**Area:** server/socket/state.js, server/routes/home.js, SQLite, client-v2 Home
**From:** [Approved plan](../../features/home-peak-hours/planning.md), 2026-12-21   **Depends:** —

## Problem
Players can see who is online now but cannot tell when the community is typically busiest.

## Scope
1. Sample getOnlineUsersCount() every five minutes independently of page views. Save one total per UTC slot.
2. Open a 24-hour chart from the Home online counter. Show local hourly averages over 7/30 days,
   weekday/weekend filters, current hour, typical busiest hour and today's sampled high.
3. Show coverage and a collecting state until meaningful comparisons are possible.

## Don't
- No separate statistics page, game room, lobby or shared navigation display.
- No user histories or estimates of available opponents from online totals.

## Traps
Missing slots are unknown. Preserve observed zeros. Avoid duplicate slots after restarts.
Group by viewer time before assigning weekdays. Keep the live counter usable if history fails.

## Why this way
Reuse Home visibility and deduplication rules. SQLite can hold 288 aggregate samples per day.
See docs/knowledge/presence-and-abandonment.md and docs/knowledge/data-storage-selection.md.

## Done when
- Backend tests cover visibility, duplicate tabs, empty slots, zeros, timezone boundaries and averages.
- jsdom and real-browser checks cover Home-only placement, mobile interaction, filters and sparse data.
