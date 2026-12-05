# 2026-12-05 10:31 — #548 i18n.js overwrote server/static titles (lobby title on /replay, /puzzle)
## Prompt
"Do #548" (keyword titles). Found while checking which title Google renders.
## Root cause
`updatePageTitle()` (client/js/i18n.js) ran on every first load and always set `document.title` from
the dict; its `else` branch set the **lobby** title on any unmatched path. So the #546 server title of
`/replay/<id>` became "Play3CR — Sảnh" after JS ran (Google indexes the rendered title); `/puzzle/<id>`
was only rescued later by puzzle.js. Static titles were also replaced by dict copies.
## Fix
- `i18n.js`: capture served `<html lang>`, `<title>`, description at load; `keepsServerTitle()` =
  reading language equals served language → keep/restore them; else dict title per path, no lobby
  fallback for unmatched paths (new keys `clubs/puzzles/replay.title`, `seo.title_*`).
- `puzzle.js`, `profile.js`: set the title only when `!keepsServerTitle()`; `club.js` (no server meta)
  uses `seo.title_club`. Branch `feature/seo-keywords`; `?v=` bumped by cache-bust.
## Verification
- New `client/tests/page-title-server-meta.test.js` (9 cases, failed before the fix).
- `npm test` 327 suites / 5887 green. Real Chromium on an isolated server (:3101, scratch DB):
  vi and saved-en visitors on 8 public paths show the expected titles, no page errors.
