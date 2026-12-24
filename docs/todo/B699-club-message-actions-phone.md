# B699 — Club chat: phones cannot edit, report or delete a message
**Status:** OPEN: code fixed and merged to dev 2026-12-24 (see fix-log); the real-browser pass at phone width is still to do
**Area:** client-v2/src/club-chat.tsx
**From:** #672 guard port, 2026-12-24   **Depends:** —

## Problem
On touch, `club.css` hides every `.cb-tools` child except `.cb-tools__more`, and v2 renders no such button. v1 (B476) had the menu, a 450 ms long-press sheet (edit, copy, select text, delete/report) and a one-tab-stop toolbar. Highest priority of this batch. Found by test and CSS reading; not tried on a phone.

## Scope
1. Restore the ⋯ button with its menu / phone sheet (the CSS still ships). Real-browser pass at phone width.
   Also v1 focus handling not ported: the delete dialog focuses Cancel, closing delete/report returns focus to ⋯,
   deleting focuses the composer.
2. Turn the `test.fails` marked #699 in client-v2/tests/club-guards.test.tsx into `test`.

## Traps
- v1 test: `git show ba638961^:client/tests/clubs-pages.test.js`

## Done when
- The guard passes as a plain test.
