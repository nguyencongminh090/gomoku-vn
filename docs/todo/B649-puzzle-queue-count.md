# B649 — Admin puzzle tab shows the page length instead of the open total
**Status:** ✅ FIXED 2026-12-17 — see `docs/fix-log/2026-12-17-b649-puzzle-queue-count.md`
**Area:** `client-v2/src/admin/puzzles-tab.tsx`
**From:** first GitHub CI run, 2026-12-17 (#648)   **Depends:** —

## Problem
The label first shows `pagination.total`, then `PuzzlesTab` overwrites it with the loaded page's length.
