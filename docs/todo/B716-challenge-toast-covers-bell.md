# B716 — A challenge toast covers the open notification panel
**Status:** ✅ FIXED 2026-12-24 — the open bell hides the toasts of its own rows. Checked in Chromium at 1280x800 and 375x667; DM toasts still cover the panel. Not on a phone or Safari.
**Area:** client-v2/src/shell-ui.tsx (toast stack, bell), client-v2/src/shared/css/main.css (`.v2-toasts`), platform-shell.css (`.pbell__panel`)
**From:** browser check after #713, 2026-12-24   **Depends:** —

## Problem
The toast stack (fixed, top 68px right 16px, `--z-toast`) sits over `.pbell__panel` (z-index 30). With a challenge toast up, opening the
bell shows the same challenge behind the toast: at 375 px its text is hidden, at 1280 px the end of the terms line is. Seen in Chromium.
The toast shows the same terms, but it also hides any other notification at that place.

## Scope
1. Choose one: hide or dismiss a toast whose notification is in the open panel, or move the stack while the panel is open.

## Don't
- Do not mark the challenge read or answered by hiding its toast.

## Traps
- Room invites use the same stack and the same panel row type.

## Done when
- At 1280 and 375 px in a real browser no toast covers the open panel, and a challenge arriving while it is open can still be answered.
