# B668 — Page stays blank after a quick return while another page loads
**Status:** ✅ FIXED 2026-12-22 — [fix-log](../fix-log/2026-12-22-blank-page-quick-return.md)
**Area:** `client-v2/src/app.tsx` (`lazyPage`, the `Suspense` in `App`)
**From:** found while testing the route-css fix, 2026-12-22   **Depends:** —

## Problem
`/clubs` → `/rankings` (its CSS held) → `/clubs` before it arrives: only the nav is shown, `#cl-app` is missing. It is still missing after the CSS arrives; opening another page recovers. Seen on Chromium, Firefox and WebKit, before and after the route-css fix.

## Scope
1. Find why the Suspense boundary does not render the already loaded page (cause not confirmed).
2. Fix it and keep a real-browser test.

## Don't
- Lose the server shell nodes on first render (#589, `client-v2/tests/shell.test.tsx`).

## Done when
- The sequence above shows `/clubs` at once, and `e2e/route-css-inflight.spec.ts` asserts it.
