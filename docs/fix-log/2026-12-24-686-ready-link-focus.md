# 2026-12-24 14:50 — #686 bare ?ready= link did not focus the check-in button

**Prompt:** "Do #686"

**Root cause:** the v2 port of `handleDeepLinks` (client-v2/src/pages/tournament.tsx) kept the #542 intent gate but dropped v1's no-intent branch.

**Fix:** same file: the branch records the pairing id; a one-shot layout effect focuses the button after render. Plain `focus()` (not v1's `preventScroll`), since v2 does not scroll to the pairing first. Branch `fix/686-ready-link-focus`. No cache-bust (`src/pages/`).

**Verification:** #686 guard in tournament-v1-guards.test.tsx turned into `test`, plus a once-only assertion. Client-v2 vitest and build. NOT verified in a real browser.
