# SEO public pages (#546) — planning

Links: [user story](user_story.md) · [sequence](diagram/uml_diagram/sequence.md) · [index state](diagram/index-state.md)
Todo: [F546](../../docs/todo/F546-seo-public-pages-server-meta.md)

## Facts checked (2026-12-05)
- Server serves `client/*.html` directly (`clientPath = ../client`); routes `/replay/:id`, `/u/:username`,
  `/puzzle/:id` use `sendFile`; tournament page is static `/tournament.html?id=`.
- `/api/games/:id` is public by id (no auth). Profile API public; `hide_history` hides stats/history.
  Puzzle visible to logged-out only if `status='approved'`. Tournaments have `status` and `club_id`.
- Tournament detail has **no REST API**: `tournament-detail.js` loads it over socket `tournament:get`,
  which needs a socket token (guest OK) and has **no club/draft gating**. So a logged-out bot sees
  nothing today; server meta would expose name/status/player count to logged-out visitors (Q3).
- Tournament replays are a second source: `/replay/<id>?source=tournament` → `/api/tournament-games/:id`
  (`getTournamentGameById`, separate table). Meta, OG route and canonical must carry `source`.
- `sharp` already installed; `tools/build-og-image.js` proves SVG→PNG works (fonts: system Inter/Noto).

## Options
| | What | Cost / risk |
|---|---|---|
| A | Server meta only (title/desc/og/canonical/robots), keep static `og-default.png` | ~1 module + tests, no CPU risk; previews say who/what but no board |
| **B (rec.)** | A + per-entity OG PNG via `sharp`, disk cache keyed by id + content hash | +1 route; ~20–60 ms CPU per first render, then file hit; cache cap needed |
| C | B + dynamic sitemap + JSON-LD (Event/ProfilePage) | small extra on top of B; sitemap query must be capped |

Recommendation: **B + C in slices** (meta → OG image → sitemap/JSON-LD), each shippable alone.

## Pre-mortem
- Bot storm on `/og/replay/<random id>` → 404 before rendering (DB lookup first), rate-limit the route,
  semaphore of 2 concurrent `sharp` renders, disk cache capped (e.g. 5 000 files / 200 MB, oldest evicted).
- XSS via display name / tournament name in `<meta content>` → single `escapeAttr` helper + test with `"><script>`.
- Stale preview after a profile rename → `v` hash in image URL; FB caches per URL, so new URL = new card.
- Font missing on VPS → image text falls back to DejaVu; check one rendered PNG on prod.
- Tournament replay meta looked up in `games` → wrong/404 card, canonical drops `?source=` → split
  index entries. Fix: lookup by (source, id); canonical keeps `?source=tournament`; OG path
  `/og/replay/<id>.png?src=t&v=`. Id collision across tables assumed impossible (both random ids) —
  verify id format in slice 1.
- JSON-LD for a `hide_history` profile listing stats the page hides → only visible fields (name, rating).
- Template drift (cache-bust rewrites `?v=`) → read template at request time with mtime cache, replace
  only a marked `<!--seo:head-->…<!--/seo:head-->` block.

## Decisions (user, 2026-12-05)
- Q1 replays: `noindex, follow`, specific OG, not in sitemap.
- Q2 profiles: index registered users with ≥1 rated game and `hide_history = 0`; else `noindex`.
- Q3 tournaments: non-club, non-draft → specific meta + OG card; club/draft → generic. **Revised after the
  browser pass:** the page redirects logged-out visitors to login, so all tournaments are `noindex`, not in
  the sitemap, no JSON-LD until #547 (logged-out view).
- Q4 OG image: **text card, no board** (names, result, date). Same card style for profile/puzzle/tournament.

## Open questions (answered above)
- **Q1 Replays:** index them? Lichess disallows `/game/`. Rec.: `noindex, follow`, not in sitemap —
  value is the link preview, not search; avoids millions of thin pages hitting SQLite.
- **Q2 Profiles:** index rule? Rec.: index registered players with ≥1 rated game and `hide_history = 0`;
  others `noindex`. No new "hide from search" setting (would be scope creep; could be a later item).
- **Q3 Tournaments:** detail is socket-only today (token required, no club gating). Rec.: server meta +
  index only for non-club, non-draft tournaments (name, status, player count, dates); club-hosted →
  generic meta + noindex. Keep `/tournament.html?id=` URL (clean route = separate item).
- **Q4 Replay OG image:** final position only (rec.), or final position + highlighted winning line + names bar?

## Sequencing (after answers)
1. Add `<!--seo:head-->…<!--/seo:head-->` markers to `client/replay|profile|puzzle|tournament.html`
   (a `client/` edit → `node scripts/cache-bust.js --write`, then check prints OK).
   `server/seo/meta.js` (pure: kind,row → escaped head block) + route wiring + tests (escaping, noindex rules, `?v=` intact).
2. `server/seo/og-image.js` + `/og/:kind/:id.png` + disk cache + limiter + tests (status, content-type, cache headers, 404).
3. Dynamic sitemap (sitemap index + per-kind files, capped) + JSON-LD.
4. Real-browser / curl pass + FB Sharing Debugger + Zalo preview on prod after deploy.
