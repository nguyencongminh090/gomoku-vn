# B680 — Tournament undo toast button shows the raw i18n key
**Status:** ✅ FIXED 2026-12-24 — test seen red then green; branch fix/678-680-tournament-undo-toast
**Area:** client-v2/src/pages/tournament.tsx
**From:** found while reproducing #678, 2026-12-24   **Depends:** —

## Problem
`tournament.tsx:449` calls `t('tournaments.toast_undo')`; no dictionary has that key (i18n.js has `tournaments.undo`),
so the button reads "tournaments.toast_undo". Present since 787c700a (#597).

## Scope
1. Use `tournaments.undo`; add a test that the toast button shows the translated label.
## Done when
- The button reads "Hoàn tác" / "Undo".
