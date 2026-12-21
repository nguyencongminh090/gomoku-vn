# U659 — Replace player initials with a consistent avatar fallback
**Status:** ✅ DONE 2026-12-21
**Area:** client-v2/src player avatars including pages/home-rooms.ts and shared renderers
**From:** Vncaro comparison, 2026-12-21   **Depends:** —

## Problem
Players without photos appear as letters taken from their names.
## Scope
1. Choose a shared visual fallback. A default avatar is one option.
2. Center and size it consistently with uploaded avatars across player views.
3. Keep player names visible and preserve existing uploaded photos.
## Don't
- No frames, badge changes, club image changes or lobby redesign.
## Traps
The room list builds its own avatar markup. Check missing and broken images.
## Why this way
Follow .claude/rules/consistency.md for a single player identity across views.
## Done when
- jsdom and desktop/mobile browser checks cover missing, failed and valid photos
  in the roster, room cards and profile without layout shifts or initials.
