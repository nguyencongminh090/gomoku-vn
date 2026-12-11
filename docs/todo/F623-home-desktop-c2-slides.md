# F623 — Desktop home: C2 slides (3D replay board, morph, five-in-a-row)
**Status:** ✅ DONE 2026-12-11, merged to dev (not pushed/prod); owner approved deviations, see planning.md § Implementation
**Area:** client-v2/src/pages/{home-screen.tsx,home.tsx,home.css}, client-v2 i18n strings, client-v2 public assets (4 spot WebP), server/v2/shell.js landingHtml, tests (lobby-home, public-landing, v2-root)
**From:** features/home-redesign-v2 (owner approved C2 round 2 + fixes, 2026-12-11)   **Depends:** — (#622 retires quick match; do #623 first or together, see Traps)

## Problem
Desktop home (≥861px, signed in and signed-out landing, one component) is the dark lamp hero with quick match. Owner approved the light slide design in `features/home-redesign-v2/` (`c2-thu-mot-nuoc.html`, `c2.js`, `c2.css`, `common.*`, `index.html`, `planning.md` § Round 2).

## Scope
1. Branch `ui/home-c2-slides` off `dev` (git-workflow skill; design-workflow implementation stage).
2. Port the mockup to Preact in the desktop branch of home-screen.tsx (phone layout unchanged): slide 1 copy + Vào chơi + stats (hide "0 ván đang chơi"); CSS-3D wood slab with the real BoardRenderer replaying the sample game (wood look pinned); pointer tilt; scroll cue.
3. Slide 2 live strip from `/api/home` `live` + `home:live`; FLIP morph of the slab into the first live thumb (zero live → empty "Mở bàn" slot); ghost thumb opacity .2 → 1.
4. Slide 3 "Còn một nước nữa": stones 1-4 = Học, Xếp hạng, Giải đấu, Hội nhóm with teasers (learn from /api/home; top/your Elo via GET /api/rankings; clubs via GET /api/clubs; tournaments open count), stone 5 = second Vào chơi; slide 4 about + rule links (signed out).
5. Copy (Codex-picked): h1 in "{name} ơi, làm một ván nhé?"; lead in "Ghé Phòng xem hôm nay có ai muốn đánh cùng bạn."; lead out "Có vài phút rảnh? Ghé vào làm một ván, miễn phí và chẳng cần cài gì." + EN from c2.js.
6. Vào chơi → `/#rooms`; signed out → `asGuest({ path: '/#rooms' })`.
7. `server/v2/shell.js landingHtml`: SSR mirror of slide 1 (one h1, eyebrow, lead, crawlable about text).
8. Drop home-lamp.js/css from the desktop home.

## Don't
- Don't change board.js / stone rendering, the phone home, or the nav. No WebGL/three.js.

## Traps
- 3D grid lines vanish under tilt/morph (crispEdges 1px resampled): keep `.c2-face svg [shape-rendering="crispEdges"] { shape-rendering: geometricPrecision }` and no `will-change` on the flying element.
- BoardRenderer sizes from parent clientWidth: give the face a fixed CSS size, put 3D transforms on outer wrappers.
- Slide 1 height = `100svh - 56px` (sticky .pnav); measure FLIP on the untransformed box; recompute on resize; land when slide 2 sits under the nav.
- Reduced motion: replay stops (static move 17), no tilt, no morph, stones shown; rAF/setTimeout motion is not counted by getAnimations.
- Text naming sides must match the board look (wood → Đen/Trắng).
- #622 also edits home-screen.tsx/home.tsx (quick-match removal): coordinate to avoid conflicts.

## Why this way
Owner choice over C1/C3 after two mockup rounds; CSS 3D on the real SVG = 0 KB vs three.js. Notes: docs/knowledge/ui-ux/INDEX.md (motion, reduced motion).

## Done when
- Shots at 1280×800, 1366×650, 1440×900, 1536×730, 1920×1080, signed in/out, light/dark, live0, EN, reduced motion: slide-1 fit (bottom = viewport, slide 2 hidden), h1 = 1 and ≤ 2 lines, overflow 0, console errors 0, contrast ≥ 4.5 (tool: features/home-redesign-v2/tools/shoot.js pattern).
- jsdom tests for the home desktop render + guest Vào chơi path; `npm test` green; real-browser pass.
