# 2026-12-24 22:18 — #715 Create-tournament error off-screen, field not marked
## Prompt
TODO #715 (browser check after #712): show the reason where the focused field is, give the field an error border.
## Root cause
`CreateTournamentModal` rendered one `role="alert"` at the top of a long, scrolling dialog body, away from the field
`fail()` focuses. `components.css` had no `aria-invalid` rule for `.modal .timer-input` inputs.
## Fix
- `tournament-modals.tsx`: message under the field (`TextField error=`; one `<p>` under the start date/time row,
  described by the wrong input). Top alert removed. `err` + `badField` merged into one state so they clear together.
- A layout effect centres the field's row after render (`nearest` could leave it behind the sticky buttons).
- `components.css`: error border placed after the two equal-specificity rules, plus 8px above the message.
  The border also applies to invalid inputs in `TimePickerModal`.
- `app.css`: unused `.v2-err` removed. `?v=` re-hashed (`standalone/diagnostic.html`). Branch fix/715-create-tournament-error.
## Verification
- `tournament-v1-guards` (table extended, scroll test; the old "message stays after edit" assertion now expects it
  gone) and `css-widget-regressions`: 15 failed before, pass after. Those two plus `tournament`, `kit`, `css-*` and the build pass.
- NOT verified: real browser (1280x800, 375x667, light and dark), screen-reader output, full gate, e2e.
