# F613 — Redesign the signed-out landing to mimic the home page (desktop + phone)
**Status:** ✅ DONE 2026-12-11 — merged to dev, deployed to prod
**Area:** `client-v2/src/pages/home.tsx` (signed-out branch), `home-screen.tsx`, `home.css`, `server/v2/shell.js` `landingHtml`, vi/en i18n
**From:** user request 2026-12-11   **Depends:** #549, #602, #606

## Scope (decided by user 2026-12-11; overrides #549 "static, no live data")
1. First screen = home screen (desktop lamp, phone photo hero), signed-out nav.
2. Play works: guest login → wait for socket → `match:join`.
3. Real data: `/api/home` over HTTP polling; no socket before the visitor acts.
4. Intro + 4 feature cards + CTAs below the first screen. 1 mockup: `features/public-landing/mockup-home/`.

## Don't
- No change to board/stones or the signed-in home.

## Traps
- `shell.js` `landingHtml` mirrors the signed-out markup (needs the user's OK: server edit).
- `HomeScreen` has three `<h1>`; the landing keeps exactly one (`landing.title`).
- Keep `data-testid="public-landing"` / `landing-guest`, `#pland-err`, the `#screen-home` header rule.
- #606: phone LCP element = AVIF hero preloaded by `shell.js`, signed-out head JS deprioritised (LCP ~1.2 s). Shell must paint the first-screen frame (photo / lamp wood) at final height with the intro below, or LCP/CLS regress; measure both. Lamp JS must not load heavy for signed-out.
- About section: theme tokens (mockup hard-codes colours); verify light mode.
- Create room / room code need a session: pick one behaviour for signed-out.

## Done when
- jsdom + backend tests; real-browser signed-out pass vi/en, desktop + phone; no-JS source still has the intro.

## Result (2026-12-11)
User approved mockup, the `shell.js` edit, and guest auto-login for Play / Create / room code (also rooms pill, live games).
- `npm test` 7077, client-v2 308, e2e `homepage.spec.ts` v2 2/2.
- Chromium signed out, vi dark + en light, 1366 + 390: no console errors, no socket before an action.
- Throttled Pixel 7 (as #606), 5 loads: `/` LCP 1148–1198 ms CLS 0.002; `/en/` 1144–1159 ms CLS 0.
- Trap found: `home-lamp.js` auto-mounts on `#home-lamp` at import; the server frame must not carry that id.
- Unverified: Firefox/WebKit, real phone, prod. Screens: `features/public-landing/mockup-home/built/`.
- Fixed in review: the landing also shows at `/tournaments` and `/#rooms`; the guest action is module-level data and login goes to `/` first. client-v2 now 312; Play/Create/rooms checked from 4 entry URLs.
- Desktop, same throttle: LCP 2130–2163 ms (element = JS-rendered Play pill), CLS 0.001. Option: put the pill in the server frame.
- Watch after deploy: anonymous visitors poll `/api/home` every 60 s and share its 300/15 min per-IP limit (CGNAT).
- After deploy: GSC live test `/` + `/en/` still renders `#pland-title`.
- 2026-12-11 on prod `333712e2` (previous `5ab242e0`, 0 live games at drain): `/` + `/en/` 200 with `#pland-title` in source, guest 200, socket OK / evil origin rejected, Chromium desk + Pixel 7 no console errors. GSC live test still open.
