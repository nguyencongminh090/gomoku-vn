# 2026-12-22 10:41 — confirm dialog showed raw keys (#655)

**Prompt:** "Do #654 #655" (found in #655's open real-browser pass).
**Root cause:** `client-v2/vite.config.ts` ships only listed i18n prefixes; `confirm.` was not listed, so
`confirm.title` / `confirm.ok` existed in `i18n.js` but not in the build. jsdom tests only used test ids.
**Fix:** added `confirm.` to `I18N_PREFIXES`. Branch `fix/close-654-655`, no `?v=` change.
**Verification:** `tests/confirm-i18n.test.tsx` (fails without the fix, passes with it); client 599 tests; Chromium
desktop + Pixel 7 on a temp DB: puzzle-editor unsaved leave and leaving a live room, no native dialog, no page error.
Not run in a browser: club bulk, replay branch delete, puzzles-mine delete, tournament, admin sites.
