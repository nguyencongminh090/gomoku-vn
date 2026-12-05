# F549 — Public landing for logged-out visitors on `/` and `/en/`
**Status:** ✅ DONE 2026-12-05 — merged to dev (75804560), on prod; real-browser logged-out pass on prod vi+en desktop+phone; GSC live test `/` + `/en/` canonical = own URL, indexing requested both
**Area:** `client/js/lobby.js` (auth guard), `client/js/session.js` (`requireAuth`), `client/js/api-early.js`, `client/index.html`, `client/css/home-hero.css`, `client/js/i18n.js`; `server/seo/*` read only
**From:** GSC URL Inspection 2026-12-05; `features/public-landing/` (decisions in planning.md)   **Depends:** F546, F548

## Problem
Logged-out `/` and `/en/` bounce to `login.html` (`lobby.js:31` → `requireAuth()`), so Google renders the
login page: live test of `/en/` shows canonical `https://play3cr.win/en/login.html`. The #548 home
title/description never reach the index.

## Scope
1. `/` and `/en/` with no believed session: render a static landing in `index.html`, URL unchanged, no redirect.
2. Content (static, vi + en via i18n): h1 + short pitch (what caro/gomoku is, free, online/ranked/puzzles/clubs), feature list.
3. Two CTAs: "Play now as guest" (`POST /api/auth/guest` → `GvnSession.completeLogin` → lobby) and "Sign in" (`login.html`, keeps `/en`).
4. Style: reuse lobby hero (`zen-hero`, `home-hero.css`), desktop + phone; no new design round.
5. Landing markup present in the served HTML (crawler sees it even before JS); hidden when a session exists.
6. Signed-in path unchanged; other pages' `requireAuth` unchanged.

## Don't
- No user-agent / crawler sniffing (cloaking).
- No live data (counts, rankings, replays) — Q2 = static.
- Don't change meta/canonical/hreflang (served by #546/#548) or room / tournament-match guards.

## Traps
- `requireAuth` uses relative `'login.html'` → on `/en/` it lands on `/en/login.html`.
- `api-early.js` starts lobby fetches only when `requireAuth()` would pass: the landing path must start no socket/fetch.
- Signed-in first paint must not flash the landing (hide by default when a believed session exists).
- Cache-bust every `client/` edit.

## Why this way
Landing on `/` keeps indexed URL = ranking URL (B `/welcome` moves canonical; C keeps the mismatch).
Notes: `docs/knowledge/seo-public-pages.md`.

## Done when
- jsdom: no session → landing shown, no redirect, no socket; session → lobby, landing hidden; guest CTA calls `/api/auth/guest`.
- Real-browser logged-out pass vi + en, desktop + phone; screenshots.
- Prod GSC live test `/` and `/en/` → canonical = own URL; Request indexing both.

## Implementation (2026-12-05) — deviates from Area: lobby.js/session.js untouched
`landing-gate.js` (head) sets `html.gvn-session`; `index-entry.js` keeps DCL/load modules static and `import()`s `lobby-entry.js` (session) or `public-landing.js`; `socket-early.js` skips when public. No-JS shows landing. Test `client/tests/public-landing.test.js`; screens `features/public-landing/screens/`.
