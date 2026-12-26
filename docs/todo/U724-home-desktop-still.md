# U724 — Desktop Home "Tĩnh vật"
**Status:** ✅ DONE 2026-12-26. Merged to `dev`; not on `main` or production.
**Area:** client-v2/src/pages/home*, client-v2/src/club-crest.tsx, client-v2/src/assets/{home,fonts}, client-v2/src/texts.ts, server/v2/shell.js (markup + SHELL_KEYS)
**From:** owner, 2026-12-26: "Choose A" · [plan](../../features/home-redesign-v10/planning.md) · [mockup](../../features/home-redesign-v10/still.html)   **Depends:** — (replaces #665)

## Problem
The desktop Home should read as a professional platform: formal, minimalist, clear order. It must show who is online, a prominent
Vào chơi, and an introduction to the features in formal words.

## Scope
1. From 861px: banner, four panels (Học, Xếp hạng, Giải đấu, Hội nhóm), About band. About shows to members too.
2. Real data only: `/api/home` plus the public `/api/games`, `/api/rankings`, `/api/clubs`, asked once per visit. No backend change.
3. Online figure: from 3 people the count leads (owner's figure, 2026-12-26); 1 to 2, finished games lead and the count is second; 0, finished games only.

## Don't
- Phone Home, routing, caching, CSP and SEO tags. `landing.*` texts stay: phones and the indexed text use them.

## Traps
- `.hs` is in the server HTML for phones too (hidden). Every rule stays inside the 861px query, or `body:has(.hs)` recolours phones.
- `shell.js` draws the same nodes as the first client render. Change both; `client-v2/tests/shell.test.tsx` checks each node.
- Signed out, `/tournaments` is this same landing (#604): that panel signs in a guest first.
- The picture's plane is the ground colour. A new ground means a new render (`features/home-redesign-v10/tools/render.cjs`).
- `/api/home` knows only draft/active, so Home never says "open for entry".

## Why this way
`docs/knowledge/v2-spa-lifecycle.md` rule 1 (kept nodes). On a quiet site "1 online" next to Vào chơi reads as empty, so finished games lead until 3 people are online.

## Done when
- Full gate and e2e homepage/ui-accessibility pass; owner accepts it in the browser.

## Verification
- Jest 5,039, client 1,814 passed. Chromium e2e: homepage, ui-accessibility, route-css-inflight, 11 passed.
- 108 page views (861 to 1920px, both modes, three skins): lowest text contrast 4.98:1, no overflow. A registered member checked by eye.
- Phone Home: pixel-identical to the previous `dev`; no desktop picture or font requested. Firefox and WebKit: load and screenshot only.
