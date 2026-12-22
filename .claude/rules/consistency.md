---
paths:
  - "client-v2/src/**"
  - "server/routes/**"
  - "server/managers/**"
  - "server/socket/**"
  - "server/utils/*-store.js"
---

# Consistency — one entity, one source, same everywhere

The same entity (user avatar, club avatar/banner, display name, rating, badge…) must look and read
identically on every page and match the database + file store. Never a per-page variant.

## Display sync (avatar & co.)
- Render avatars ONLY via `<Avatar>` (`client-v2/src/ui-base.tsx`; `club` for club tiles) or `<RankAvatar>`; HTML-string renderers use
  `avatarHtml()` from `player-avatar.tsx`. Players fall back to one silhouette (#659), clubs to initials. No hand-built `<img>` in a page file.
- One look = one class: a notice, pill, dialog or button copies the shared component, never its CSS. After restyling one, `rg` its siblings
  (the status pill look reached the other notices only after two more reports, 2026-12-19 → 21).
- A new page or widget showing a user/club must reuse the same fields (`avatarUrl`, `displayName`) — add it
  to the shared payload builder, not a page-local query.
- Avatar URL = `/api/profile/avatar/<id>.webp?v=<avatar_v>`; club = `<clubId>-<kind>.webp` + `avatar_v`/`banner_v`.
  The `?v=` is the cache-buster: any change MUST bump it so every page refetches.
- Live pages (lobby, room, chat, friends) must update on avatar change, not only after reload.

## Room ↔ tournament match are twins
`room-store.ts` / `pages/room.tsx` and `tmatch-store.ts` / `pages/tournament-match.tsx` (server: `GameHandler` and `TournamentMatchHandler`) implement
the same behaviour separately. A fix or feature on one side: check the other in the same task and say which way it went. One-sided
fixes that had to be redone for matches: #609 → #610 (Back lock), #620 (click mode), #472 (resubscribe after restart), #473 (avatars).

## Read / unread state (bell, DM badge, notification list)
- The server owns it. Whatever marks something read (opening a thread, a list on screen, a row click) POSTs, then every surface showing that
  count is refreshed; zeroing the local number only makes the badge come back on the next poll (#371, 2026-11-13, 2026-12-20).
- "Already loaded" is not "already read": the read POST runs even when no fetch is needed. A read POST before a navigation needs `keepalive`.
- A push that arrives during a fetch is merged into the response, not dropped (#653). One place decides: `client-v2/src/shell-store.ts`
  (`markSeenIfViewing`, `readActiveDm`, `applyBell`).

## Data sync (DB ↔ files)
- Upload / replace / remove / staff-removal / account delete: DB column (`avatar_v`, `banner_v`) and the
  file (`avatar-store.js`, `club-image-store.js`) change in the same operation. No orphan file, no
  `_v` pointing at a missing file.
- Only the `*-store.js` helpers touch image paths. No `fs` image access elsewhere.

## Before finishing a change touching a shared entity
1. `grep -rn` the entity's field/URL across `client-v2/src` and `server/` — list every place that shows or builds it.
2. Every place agrees (same field, same fallback, same size class intent).
3. Test: one assertion that the DB value and the served/displayed value match.

## Known duplication (don't fix unasked — record in `docs/todo/` if relevant)
Server builds the avatar URL string in several places (`SocketHandler.js`, `FriendService.js`,
`DmService.js`, `ClubService.js` imageUrl, `RoomManager` avatarLookup). Prefer extracting one helper
when you next touch any of them.
