# B610 — v2: the phone's Back button leaves a tournament match room
**Status:** ✅ FIXED 2026-12-11 — on prod 2026-12-11 16:04 VN (e2505119), real-phone Back not checked; [fix-log](../fix-log/2026-12-11-b610-v2-tmatch-back-lock.md)
**Area:** `client-v2/src/pages/tournament-match.tsx`
**From:** found while fixing B609, 2026-12-11   **Depends:** B609

## Problem
`/tournament-match` has the same Back behaviour as `/room` had before B609 (not reproduced in a browser).

## Scope
1. Use `lockBack()` from `router.ts` while the match is shown.
## Don't
- Don't trap the page where it offers no on-screen exit.
## Done when
- Back stays on a joined match; its own back link still leaves.
