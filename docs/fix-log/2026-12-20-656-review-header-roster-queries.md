# 2026-12-20 22:50 — #656 review: header overlap, stale roster, redundant online queries
## Prompt
Codex review of #656: (1) counts collide with "Mở bàn" at 320px, (2) roster stale after paging/search, (3) duplicate initial online_query.
## Root cause
1. `.rooms-bar` grid `auto auto minmax(0,1fr)`: the counts owned the auto tracks, the button the shrinkable one. Wide counts shrank it below the button's width.
2. `refreshRoster()` skipped a paged/searched roster without marking it stale; `openSheet()` saw users and no flag, so it asked nothing.
3. Every `lobby:subscribe` sends `lobby:update` + `lobby:online_users` (+ total patch over 50 users). The snapshot asked at once and the
   echo armed the 1.5 s refresh. home-rooms also subscribes twice on load (attach + connect): a second snapshot, RATE_LIMITED, retried.
## Fix
- CSS/markup: button in its own `auto` column; counts in `.rooms-bar__stats`, which wraps (`display: contents` on desktop).
- rooms-h: `peopleVer` (+1 per presence event, snapshot, rule switch) replaces `rosterStale`. Socket order makes an answer at least as new as every
  event received before it, so list and faces each keep the version they were answered at. Behind = ask; failed or dropped answers stay behind.
- Requests carry the socket id: a pending one covers a repeated snapshot, never a reconnect.
- Phones only. Desktop has the same duplicates (pre-existing) and was left unchanged per the #656 constraint.
## Verification
- `home.test.tsx`: 9 new cases, 7 fail on the old code (the other two guard paging kept and reconnect). The `presence()` helper now uses the real patch shape.
- `e2e/rooms-mobile-header.spec.ts` (320–463px, vi/en, up to 12345/1234): fails on the old build, passes now.
- Chromium, isolated DB, online_query frames on a phone: load 4 → 2 (the second answers the server's late `joined` patch for the viewer, already listed: redundant, server-driven, left), rule switch 2 → 1,
  reconnect 2 → 1, three fast switches 5 → 4, one join or leave 1 → 1. Desktop counts equal; 861/1280px light/dark screenshots byte-identical.
- Jest 4930, vitest 560, 10 related e2e, cache-bust OK.
