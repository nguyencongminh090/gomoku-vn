# SEO public pages (#546) — user story

Links: [planning](planning.md) · [sequence](diagram/uml_diagram/sequence.md) · [index state](diagram/index-state.md)

## Actors
- **Link-preview bot** (Facebook, Zalo, Discord, Messenger): fetches one URL, reads `<head>` only, no JS.
- **Search crawler** (Googlebot, Bingbot): may run JS, but ranks the first HTML; follows `sitemap.xml`.
- **Player** sharing a replay / profile / puzzle / tournament link.
- **Profile owner** who hid their history (`users.hide_history = 1`).

## Stories
1. As a player, when I paste `/replay/<id>` into Zalo/FB, the preview shows the two names, the result
   and the date on a text card (decision Q4: no board), not the generic Play3CR card.
2. As a player, when I share `/u/<name>`, the preview shows display name, handle and rating.
3. As a player, a shared `/puzzle/<id>` shows the puzzle title, rule and prompt (never the answer).
4. As an organizer, a shared `/tournament.html?id=<id>` shows name, status, player count, date.
5. As a search user, I can find approved puzzles and active players' profiles (tournaments after #547).
6. As a profile owner who hid my history, search engines do not index my profile page.

## Rules
- Meta comes from the same DB reads and the same visibility rules as the public JSON APIs
  (`/api/games/:id`, `/api/profile/:username`, `/api/puzzles/:id`, tournament API). Nothing a logged-out
  visitor cannot already see is exposed.
- Entity missing / not visible → serve the page unchanged (generic meta) with `noindex`; the JS page
  shows its own 404 state. HTTP status stays 200 (current behaviour; no soft-404 change in this item).
- Every injected string is HTML-escaped (attribute-safe); JSON-LD is `JSON.stringify` with `<` escaped.
- Asset `?v=` hashes in the template stay byte-identical (inject into `<head>` only).

## Hard constraints
- No SSR framework, no headless Chromium (VPS RAM). Rendering = string replace + `sharp` SVG→PNG
  (`sharp` already a dependency, used by `tools/build-og-image.js`).
- Do not index live rooms, club pages of invite-only clubs, club-hosted tournaments, drafts, guests.
- `dev.play3cr.win` keeps its host-wide `X-Robots-Tag: noindex` (#545).
