# B609 — v2: the phone's Back button leaves the room by accident
**Status:** ✅ FIXED 2026-12-11 — on prod 2026-12-11 08:39 VN (ad31cd97); Pixel 7 emulation check on play3cr.win OK, real-phone Back not checked
**Area:** `client-v2/src/router.ts`, `client-v2/src/pages/room.tsx`, `client-v2/src/texts.ts`
**From:** user report, 2026-12-11   **Depends:** —

## Problem
Back (button or swipe) in a room goes to the previous page. Leaving must go through the room's own controls.
Detail: [fix-log](../fix-log/2026-12-11-b609-v2-room-back-lock.md).
