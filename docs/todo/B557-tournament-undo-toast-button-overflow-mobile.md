# B557 — "Hoàn tác" in the tournament registration toast overflows its border (phone)
**Status:** ✅ CLOSED 2026-12-06 (merged to dev c049f3dc; closed by user)
**Area:** client/css/tournaments-m4.css (`.tm4-toast`, `.tm4-toast button`), client/index.html:322, client/js/tournaments.js (~233)
**From:** user report 2026-12-06, while testing the bot RR on a phone: "Chữ Hoàn tác sau khi đăng ký bị tràn viền"   **Depends:** —

## Problem
After registering for a tournament on a phone, the undo toast shows; its "Hoàn tác" label spills past the button's outline border.

## Scope
1. Reproduce at phone width (real browser, ~360-390 px) right after `tournament:register`; measure the button vs its label.
2. Root cause first (suspect: `.tm4-toast` is a `border-radius:999px` flex pill with the button's inset-shadow outline, label wider than the button or the toast squeezed by `max-width: calc(100vw - 32px)`; unverified).
3. Fix at the cause, keep a regression test where the layout is testable (else say so).
4. Bump `?v=` (`node scripts/cache-bust.js --write`).

## Don't
- No toast redesign; other toasts untouched.

## Done when
- Label sits inside its border at 320/360/390 px, vi + en strings.
