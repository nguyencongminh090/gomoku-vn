# F611 — Room settings: quick board style + tap mode, and a way back from Settings
**Status:** ✅ DONE 2026-12-11, on prod 2026-12-11 (127749e2)
**Area:** client-v2 (room.tsx, room-store.ts, click-mode.ts, ui.tsx, settings.tsx), client/css/room.css
**From:** user request    **Depends:** —

## Problem
Changing Paper/Stone or 1/2 taps mid-game needed a trip to Settings. The v2 "Board look" link also dropped
v1's `?return=`, so Settings had no back-to-room button.
## Scope
1. Room settings tab, personal group: Paper/Stone (BoardPrefs.set) and 1/2 taps, applied live.
2. Board look link: `/settings?return=<roomPath>#look` (roomPath, not location: ROOM_RETURN rejects `/en/`).
## Don't
- No v1 room changes; no tournament match page (it has no settings tab).
- The shell nav's Settings item still carries no `?return=` (not asked).
## Traps
- Switching tap mode calls `clearPending()`, or a half-picked cell stays on the board.
- `.pseg` chips have no own height: wrapped in the narrow rail they were squashed (room.css min-height).
## Done when
- `client-v2/tests/room-store.test.tsx` #611; browser pass 1280 and 390 wide: switch, open Settings, return.
