# B709 — Club invite: the suggestion list reopens after a pick
**Status:** ✅ FIXED 2026-12-24 — reproduced by test; a pick no longer searches. Chromium 1280 and 375 px checked after the merge.
**Area:** client-v2/src/pages/club.tsx (`Requests`)
**From:** agent note on #706, 2026-12-24   **Depends:** —

## Problem
Picking a suggestion calls `setName(username)`, and the search effect runs on every `name` change, so about 250 ms later the
list should open again. v1 searched on the `input` event only. Found by code reading; not reproduced.

## Scope
1. Search on typing only, not when a pick fills the field.

## Done when
- A test with fake timers: pick, advance past 250 ms, no list and no second request; typing again still searches.
