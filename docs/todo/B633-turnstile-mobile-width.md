# B633 — Turnstile challenge squeezed to half width on phones
**Status:** ✅ FIXED 2026-12-12 — [fix-log](../fix-log/2026-12-12-633-turnstile-mobile-width.md)
**Area:** client/js/socket-client.js (`SocketClient._challenge`), client/tests/socket-client-direct-route.test.js
**From:** owner 2026-12-12, screenshot review of the #631 challenge with the forced-interactive test sitekey   **Depends:** #631

## Problem
The challenge box was `position:fixed; left:50%; transform:translate(-50%,-50%)` with no width. A fixed box
starting at 50% shrinks to the remaining half of the viewport, so below 600 px the 300 px widget measured
180 px (360 px screen) / 195 px (390 px). Its checkbox could not be seen or tapped.

## Scope
1. Full-viewport flex overlay that centres the widget; clicks pass through the overlay, only the widget takes them.
## Don't
- No wording/backdrop/theme change here (separate UX item if wanted).
## Traps
- Playwright with `deviceScaleFactor` > 1 renders the cross-origin Turnstile iframe at 300/DPR px (150 px at DPR 2,
  also on a 1440 px desktop): emulation artefact, not page layout. Measure the host box in CSS px instead.
## Done when
- Host box is 300 px wide and centred at 360/390/600/768 px; jsdom regression test; real browser passes the challenge.
