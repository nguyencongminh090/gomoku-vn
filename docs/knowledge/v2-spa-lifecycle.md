---
name: v2-spa-lifecycle
description: What breaks when pages mount, suspend and leave in the v2 Preact SPA - static shell reuse, Suspense, route CSS, lazy chunks, Back lock, global classes, build-only failures
domain: gomoku-vn
tags: preact,spa,suspense,css,code-splitting,router,vite,ssr-shell
apply_when: "before editing client-v2 app.tsx / main.tsx / router.ts / route-css.ts, adding a page or route, changing nav / heading / landing markup or server/v2/shell.js, or on a report of a blank, unstyled or half-updated page"
sources: "2026-12-10-f599-v2-lazy-page-failure, 2026-12-10-f599-v2-chunk-carry-over, 2026-12-10-f599-v2-kicked-notice, 2026-12-10-f600-v2-pushed-room-not-joined, 2026-12-11-b608-v2-gvn-session, 2026-12-11-b609-v2-room-back-lock, 2026-12-11-b610-v2-tmatch-back-lock, 2026-12-11-b624-sticky-nav, 2026-12-12-625-shell-roots, 2026-12-13-mobile-nav-settings, 2026-12-19-653-review-ack-bell, 2026-12-20-656-roster-timeout, 2026-12-22-route-css-inflight, 2026-12-22-blank-page-quick-return, 2026-12-22-confirm-dialog-keys"
last_reviewed: 2026-12-22
confidence: high
---
# v2 SPA lifecycle

## Why this note exists
v1 was one document per page: leaving a page reset everything. In the SPA nothing resets by itself, and most of these bugs show only when the
user navigates **quickly**, on a **slow network**, or on the **built** app. jsdom unit tests stayed green for almost all of them.

## Facts and rules
1. **First paint is the server's.** `server/v2/shell.js` writes nav + heading into `#app`; Preact reuses the nodes. Its markup must equal App's first
   render (same elements, same order), else it is replaced and the page jumps. Nav, heading or landing markup changed in `client-v2` → change
   shell.js too, including its own copies of `PATHS` and `ACTIVE` (lit tab). `client-v2/tests/shell.test.tsx` checks node survival.
2. Signed in or not, the shell can hold nodes App skips: the final inert `<template ref={trimShell}>` in `App` removes leftovers (#625). Keep it last.
3. **One Suspense boundary per page: `<Suspense key={name}>`** (#668). `Page` reads `route` itself; without the key a quick return renders into the
   detached parking div and the page stays blank. State that must outlive a page belongs in `App` or a store, not inside the boundary.
4. Pages load through `lazyPage()`, not `lazy()`: it renders at once after `preload()`, and a failed import shows `LoadFailed` with a real reload (a
   deploy renames chunks). Nothing above `Page` catches errors: a throw in render blanks the whole app.
5. **Page CSS stays in the document.** `route-css.ts` turns other routes' sheets off with `media="not all"`. Never `link.disabled`: Chromium and
   WebKit never apply a sheet that was disabled while downloading. Two pages must not rely on each other's sheets.
6. **Global side effects need an owner and a cleanup:** classes on `html`/`body` (`gvn-session`, `arena-room`, `zen-lobby`), inline styles,
   listeners, `document.title`. Set them in an effect that undoes them. When a shared v1 sheet looks wrong in v2, check which class it expects (#608).
7. **Back is navigation, not leaving.** Pages with a seat or a running clock call `lockBack()` (`router.ts`); room and tournament match each
   register their own (#609, #610).
8. A page opened by a server push did not run its normal entry step: attach explicitly (`onJoined` → `enter({roomId})`, #600).
9. `connect()` runs on every document, login included: check a pending `gvn_kicked_notice` before opening a socket.
10. **Late answers.** A fetch or ack may return after the state moved on. Guard by what was asked (query, socket id, version, `moveCount`), and still
    handle the error branch: dropping a stale reply whole left a refused stone on the board (#653). A push during a fetch is merged, not lost.
    A timed-out request must leave the data marked stale, or reopening asks nothing (#656).

## Works in tests, broken in the build
| Symptom | Cause | Guard |
|---|---|---|
| Raw text key on screen | key not in `I18N_PREFIXES` / `I18N_KEYS` of `vite.config.ts` | `i18n-and-server-message-codes.md` rule 5 |
| Every page 503 | `client-v2/dist` missing (git-ignored) | build before starting the server |
| Edit has no effect | server serves `dist`, not `src` | rebuild. Live: compare the `X-V2-Build` header (a local build has none; `/lab` shows its commit) |
| Old tab cannot open a page after a deploy | its chunks were dropped | `update-gomoku.sh` carries replaced chunks 7 days |

## Verify before calling it fixed
- Vitest for the logic, then `npm --prefix client-v2 run build` and a browser on the built app.
- Navigate A → B → A while B's chunk or CSS is held (`e2e/route-css-inflight.spec.ts` shows how), on Chromium and WebKit.
- Open the page three ways: direct URL, in-app link, Back. Signed in and signed out.

## Do not use when
Socket reconnect or move sync (`realtime-reliability-resync.md`), or pure styling inside one page.

## Related
`static-assets-caching-csp-build.md`, `realtime-reliability-resync.md`, `ui-ux/fe-state-data-fetching.md`, `ui-ux/fe-css-architecture.md`.
