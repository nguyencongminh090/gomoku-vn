# B717 — Club invite: picking a suggestion loses the focus
**Status:** ✅ FIXED 2026-12-24 — a pick focuses the field; a held Enter no longer submits it. Checked in Chromium at 1280x800 and 375x667 (click or tap, Enter, Space, held Enter); not on a phone or Safari.
**Area:** client-v2/src/pages/club.tsx (`Requests`)
**From:** agent note on #709, 2026-12-24   **Depends:** —

## Problem
The picked button unmounts with the list, so the focus falls to `<body>`; a keyboard user starts again from the top of the page. v1 put the
focus back in the field. Confirmed in Chromium at 1280 and 375 px: `document.activeElement` is BODY after a pick.

## Scope
1. After a pick focus `#cb-invite-name`.

## Don't
- Do not let the focus or the filled value start a new search (#709).

## Done when
- A test: pick, focus is in the field, no list and no second request; checked in a real browser.
