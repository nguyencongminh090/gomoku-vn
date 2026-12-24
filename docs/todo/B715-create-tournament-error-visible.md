# B715 — Create-tournament dialog: the error message is off-screen and the field is not marked visibly
**Status:** ✅ FIXED 2026-12-24 — message under the field, red border. Checked in Chromium at 1280x800 and 375x667, light and dark; not on a phone, Safari or a screen reader.
**Area:** client-v2/src/tournament-modals.tsx (`CreateTournamentModal`), client-v2/src/shared/css/components.css (`.modal .timer-input`)
**From:** browser check after #712, 2026-12-24   **Depends:** —

## Problem
The `role="alert"` text is at the top of a long dialog. #712 focuses the wrong field, so the dialog is scrolled away from the text, and no
rule styles `aria-invalid` on `.timer-input` fields. A sighted user sees the focus jump and no reason. Measured in Chromium at 1280x800
and 375x667 for three errors (time without date, round robin without end date, empty board count): field in view, alert out of view,
normal border colour. The alert was out of view before #712 too.

## Scope
1. Show the message where the focused field is (for example under the field, linked with `aria-describedby`).
2. Give `[aria-invalid="true"]` in `.modal .timer-input` the error border the other inputs have (components.css, `.ui-input[aria-invalid]`).

## Don't
- Do not drop the announcement: a screen reader must still hear the message once.

## Traps
- `min`/`max` make the browser block most out-of-range numbers with its own bubble before this code runs.
- Edit under client-v2/src/shared → `node scripts/cache-bust.js --write`.

## Done when
- In a real browser at 1280 and 375 px, each reachable error shows its text and a marked field together in view, light and dark.
