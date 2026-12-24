# B719 — A private-message toast covers the open notification panel
**Status:** ✅ FIXED 2026-12-24 (see fix-log)
**Area:** client-v2/src/shell-ui.tsx (`ToastStack`), client-v2/src/shell-store.ts (`onPrivateMessage`), `.v2-toasts` CSS
**From:** user "ghi item toast DM", from the #716 browser pass, 2026-12-24   **Depends:** #716

## Problem
With the bell open, a DM arriving puts its toast over the panel. Measured in Chromium at 1280x800 and 375x667 (at 375 px it
hides almost the whole panel). #716 hides only toasts whose `notifId` has a panel row, and the DM toast has no `notifId`.

## Scope
1. Choose one, then do it: move the toast stack off the panel while it is open (also covers the locally made info toasts),
   or do not draw toasts without a row while it is open.

## Don't
- Do not mark the message read, and do not change the DM badge or the chime.

## Traps
- An online recipient gets NO `dm` notification row (`PrivateChatHandler`: `notify: !hasPresentSocket`), so the #716 rule
  cannot apply: a hidden DM toast is shown nowhere in the panel.
- `INFO_TOAST_MS` is 5 s and the timer runs while hidden, so hiding usually means the toast is never seen.
- The panel closes on any click outside it, so a toast moved beside it still closes the panel when clicked.

## Done when
- In a real browser at 1280 and 375 px, a DM arriving while the bell is open leaves the panel fully readable.
