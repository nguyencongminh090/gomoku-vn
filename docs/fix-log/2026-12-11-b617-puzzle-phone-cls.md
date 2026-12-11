# 2026-12-11 15:22 — #617 /puzzle/:id phone layout shift

## Prompt
"Do #617".

## Root cause
v2 renders `#pz-view` with an empty board host; `BoardRenderer` mounts in `useEffect` and sizes in a rAF,
after first paint. In the single column the side panel was then pushed down by the board's height
(CLS 0.370). The 401 was the signed-out `/api/rankings/me` member probe in the same page.

## Fix
- `client/css/puzzles.css`: `.pz-page .pz-solve__board { aspect-ratio: 1 }` at `max-width: 768px`
  (= `board.js compactScreen()`; wider screens cap the board by viewport height, so a square would resize it).
- `client-v2/src/pages/puzzles_play.tsx`: probe removed; no cached user = signed out. A session cookie
  without `gvn_user` now shows "login needed" here, like the rest of v2 (header included).
- Board rendering and puzzle rules untouched. Branch `fix/puzzle-phone-cls` off dev; `?v=` rewritten.

## Verification
- Tests: CSS contract in `client/tests/puzzle-solve-page.test.js`, no-probe case in
  `client-v2/tests/puzzles.test.tsx`; both failed before the fix. `npm test` 7109/7109, v2 vitest.
- Headless Chromium, temp DB, puzzle API delayed 2.5 s. CLS before → after: 390×844 signed out / in /
  cookie-only 0.372 → 0.000; 740×360 0.635 → 0.000; 768×1024 0.639 → 0.000; board size unchanged.
- Not fixed: 800×1100 still 0.606 (#618). Desktop 0.011 unchanged. Real phone not checked.
