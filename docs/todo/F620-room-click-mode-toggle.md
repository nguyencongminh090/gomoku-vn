# F620 — Phone rooms: one-tap click-mode switch (1× / 2×) in the bottom dock
**Status:** ✅ DONE 2026-12-11
**Area:** `client-v2/src/{click-mode.ts,room-extras.tsx,tmatch-store.ts}`, `client-v2/src/pages/{room,tournament-match,settings}.tsx`
**From:** user request, 2026-12-11   **Depends:** —

## Problem
On a phone the place-click mode is only reachable inside Settings / the sheet. Both room types need it on screen.

## Scope
1. A `1×`/`2×` button in `#rdock`, phone only (≤768px), seated players only, in all room phases.
2. One reactive source for the mode (button, sheet QuickLook, Settings page).
3. Tournament match: a mode change drops the pending cell, as casual rooms do.

## Don't
- No desktop/tablet layout change; no change to v1 `client/`.

## Traps
- Desktop `.rdock` is a grid with explicit cells: do not render the button there (CSS hide is not enough).
- `isPhone` is read once at import: jsdom tests set the signal.

## Why this way
The dock stays visible in every phase and is far from the board (no mis-taps); the action-tile row is gone
while waiting and during the opening.

## Done when
- Vitest for both room types, real-browser pass at 360×645 and 320×568.

## Progress 2026-12-11
Implemented on `feature/620-room-click-toggle`. Vitest 325/325, Jest 7118/7118, typecheck + build.
Chromium pass, throwaway DB: 360×645 and 320×568, both room types, 1280×800 shows no button; the switch hides
while the chat field holds text (field width as before).
Not checked: real phone, WebKit, on-screen keyboard.
