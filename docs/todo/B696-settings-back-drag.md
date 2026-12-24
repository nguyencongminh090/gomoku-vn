# B696 — Settings floating back button cannot be dragged
**Status:** ✅ FIXED 2026-12-24 (drag + remembered place restored; real touch drag not checked in a browser)
**Area:** client-v2/src/pages/settings.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
v1 let the player drag the back-to-room button and remembered the place (`gvn_back_pos`). In v2 it is a plain link; the `.is-dragging` CSS still ships.

## Scope
1. Restore drag + remembered position, or drop the dead CSS if the owner does not want it.
2. Turn the `test.fails` marked #696 in client-v2/tests/social-profile-settings.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/settings-page.test.js`

## Done when
- The guard passes as a plain test.
