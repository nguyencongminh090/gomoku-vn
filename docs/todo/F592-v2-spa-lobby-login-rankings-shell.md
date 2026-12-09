# F592 — v2 SPA: Lobby/Home, Login, Rankings full & global DM/notifications shell
**Status:** OPEN
**Area:** `client-v2/src/app.tsx`, `client-v2/src/pages/home.tsx`, `client-v2/src/pages/login.tsx`, `client-v2/src/pages/rankings.tsx`, `server/v2/shell.js`, `client-v2/tests/**` (branch `feature/v2-spa`)
**From:** F571 step 4 (owner sign-off 2026-12-09)   **Depends:** F591

## Problem
The prototype home, login, and rankings pages are reduced slices and the persistent shell lacks global DM, notifications, and challenge toasts.

## Scope
1. Expand `home.tsx` to full `client/index.html` parity: room list (paged/search/filter), online users mirror, create-room form, quick-match, and active game banner.
2. Complete `login.tsx` (Google OAuth flow + register form) and `rankings.tsx` (intro copy + ticker, keeping F589 LCP ≤ v1).
3. Add persistent shell DM drawer, notification bell/panel, and incoming challenge/invite toasts (reach all tabs; only one tab plays sound or auto-redirects per F573).
4. **Rate checkpoint:** record actual porting speed from F591 + F592 and set the v1 freeze stop date in `features/v2-architecture/planning.md`.

## Don't
- Do NOT break `/oauth-complete.html` popup/redirect callback or `#415` direct-route cookie refresh on login/logout.
- Do NOT regress F589 rankings LCP or CLS (keep static shell in `server/v2/shell.js`).

## Traps
- `page:set` (F586) must fire on every route change so server knows which tab shows DMs vs room.
- Keep `client/js/session.js` `gvn_user` / cookie parity so switching between v1 and v2 stays logged in.

## Why this way
Finishes all core landing/navigation flows early and gives two real slices (F591 + F592) to calibrate the freeze schedule.

## Done when
- Parity with `index.html`, `login.html`, `rankings.html` + global DM/notifications; Vitest + `tools/v2-measure.js` (LCP/CLS) + real-browser pass green; freeze stop date recorded in `planning.md`.
