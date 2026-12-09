# F592 — v2 SPA: Lobby/Home, Login, Rankings full & global DM/notifications shell
**Status:** ✅ DONE 2026-12-09, code 7cc1074b on feature/v2-spa (not pushed)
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

## Result (2026-12-09)
- Shell: persistent DM drawer (`shell-store.ts`, `shell-ui.tsx`), notification bell/panel, incoming challenge & room-invite action toasts across all tabs; F573 single-tab sound (`SocketHandler.js` `notify:new` `silent` flag + DM `silent` flag) & single-tab redirect (`expectRoom` on `match:found` / `challenge_accepted`); F586 `page:set` on route change + mid-handshake connect.
- Pages: lazy-loaded `home.tsx` (landing, active game banner, quick-match + challenge picker, live games + news, room code, create-room modal, paged/searchable/filterable room list, ranked online roster + profile card/DM), `login.tsx` (Login/Register tabs, Google OAuth link preserving `/oauth-complete.html`, `#415` direct-route refresh), `rankings.tsx` (5 s RK17 intro + skip + mover ticker inside `.rk-arena` for 0 CLS).
- Bundles (gzip): entry `56.65 KB` JS / `18.38 KB` CSS, `dict vi` `12.95 KB`, lazy `home` `9.78 KB`, `login` `2.45 KB`, `rankings` `3.42 KB`.
- Evidence: Vitest 107/107, root `npm test` 6959/6959, `v2-lobby-check.js` 20/20, `v2-browser-check.js` 41/41, `v2-room-check.js` 25/25 (0 console errors); `v2-measure.js` (9 runs, `vncaro-sim.db`) rankings LCP cold 720.4 vs v1 872 ms, warm 328.4 vs v1 328 ms, rows cold/warm 1290.8/645.8 ms, CLS 0.000.
- Rate checkpoint + freeze stop date (`2026-12-23`) recorded in `features/v2-architecture/planning.md`. Not verified live: real Google OAuth consent round-trip (requires OAuth credentials; link + `?error=` handling + untouched `/oauth-complete.html` verified).
