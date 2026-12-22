# U655 — Replace native confirm()/alert() with the site's modal
**Status:** ✅ DONE 2026-12-22 (real-browser desktop+mobile: editor leave, room leave; fixed dropped confirm.* texts)
**Area:** client-v2/src/pages/{room,club,replay,puzzles_editor}.tsx, client-v2/src/admin/{moderation-tabs,users-tab,puzzles-tab}.tsx
**From:** connection-banner restyle audit, 2026-12-19   **Depends:** —

## Problem
Browser-native dialogs clash with the site look and block the page. Sites: room.tsx:720 (leave a live game),
club.tsx:124 and :346 (bulk action; hard-coded Vietnamese string, not i18n), replay.tsx:393,
puzzles_editor.tsx:165 (unsaved leave), admin tabs (alert/confirm). Re-grep: `rg -n "alert\(|confirm\(" client-v2/src`.
## Scope
1. Find/extend one shared confirm modal (check existing v2 modals first; one component, promise-based `confirmDialog()`).
2. Replace the user-facing sites (room, club, replay, puzzle editor) first; admin tabs after.
3. Move the club.tsx:346 string to i18n (vi + en).
## Don't
- Change what each confirm guards or its wording beyond i18n; no new design (reuse existing modal look).
## Traps
- `puzzles_editor` unsaved-leave is a router/`beforeunload` guard: it needs a sync answer, the modal is async.
## Why this way
One shared dialog = one look everywhere. Knowledge notes: none yet (check docs/knowledge/ui-ux/INDEX.md at pickup).
## Done when
- No `window.confirm`/`alert` left in the listed files; jsdom test per replaced site; real-browser pass desktop+mobile.
