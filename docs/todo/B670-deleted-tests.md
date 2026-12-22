# B670 — Tests deleted by ba638961 (#638 4c): verdicts
**Status:** ✅ DONE 2026-12-22 (inventory for #670; open work is #671 and #672)

159 files. "Covered" = the headline behaviour has a current test; case-by-case parity was not checked.
Verdicts come from file subjects and test titles, so re-read the old file before acting on one.

## Ported by #670 (4)
skin-contrast, no-uppercase-text, lobby-text-floor, widget-system-css-regressions

## Covered (30)
- client-v2/tests/admin.test.tsx: admin-page, admin-users, admin-clubs, admin-news, admin-reports
- client-v2/tests/clubs.test.tsx: club-calendar, clubs-list-page
- client-v2/tests/puzzles.test.tsx: puzzle-solve-page, puzzle-authoring-pages
- client-v2/tests/replay.test.tsx: replay-page, admin-cheat-replay
- client-v2/tests/room-store.test.tsx: game-ui-actions, game-moved2-compact, room-invite
- client-v2/tests/tournament-match.test.tsx: tournament-match-leave-lock, tournament-match-reconnect, tournament-match-disconnect-grace-566, tournament-match-absence-558
- client-v2/tests/tournament.test.tsx: tournament-detail-public
- client-v2/tests/shell-social.test.tsx: notify-toast, private-chat-history
- client-v2/tests/social-profile-settings.test.tsx: social-add-friend
- client-v2/tests/home.test.tsx + shell.test.tsx: public-landing
- client-v2/tests/auth-lab.test.tsx: login-oauth-error-banner
- client-v2/tests/tab-swipe.test.ts: tab-swipe
- client-v2/tests/clock-router.test.ts: en-prefix-link-rewrite
- e2e/board-keyboard.spec.ts: board-keyboard
- e2e/game-move-ack-resync.spec.ts: game-move-ack-retry-resync
- e2e/turn-watchdog-resync.spec.ts: turn-watchdog-resync
- e2e/game-optimistic-render.spec.ts: game-optimistic-render

## Partly covered, so keep the rest (30) → #672
- engine-host.test.ts (3 of ~27 cases): engine-host
- admin.test.tsx: admin-integrity
- clubs.test.tsx: clubs-pages
- social-profile-settings.test.tsx: profile-page, settings-page, settings-tabs
- rankings.test.tsx: rankings-page
- home.test.tsx: lobby-home, create-room-modal-mode, resubscribe-on-reconnect
- home-user-card.test.tsx: user-card
- challenge-dialog.test.tsx: challenge-modal
- shell-social / shell.test.tsx: social-bell, platform-shell, page-title-server-meta
- assigned-match-url.test.ts: platform-shell-assignment
- room-store.test.tsx: room-chat-ack-retry, room-nav-rules, room-stage, room-ui-card-clocks, ranked-toggle-rating-ui
- clock-router.test.ts: room-socket-server-clock-ready-phase, room-start-modal-countdown-server-clock
- tournament-match.test.tsx: tournament-match-move2, tournament-match-arena
- tournament.test.tsx: tournament-detail-http-first, tournament-detail-bracket, tournament-detail-rr-open, tournament-detail-team, tournaments-list-m4

## Brace/parse checks (2) → #671
css-rule-structure, shell-css-braces

## Keep: no test found (81) → #672
- `shared/js/board.js`: board-incremental-draw, board-optimistic-stone, board-pinch-zoom, board-prefs, board-renju-forbidden, board-touch-scroll-page, board-touch-scroll-prevention, board-viewer-peek
- `shared/js/socket-client.js`, `session.js`: socket-client-connect-options, socket-client-direct-route, socket-client-enter-detach, socket-client-liveness, socket-client-match-assigned, socket-client-on-reconnect, socket-client-quiet-banner, socket-client-reupgrade, socket-client-server-disconnect, multi-tab-client, session-complete-login, session-kicked-notice
- other shared modules and i18n: audio-volume, avatar-crop, rooms-h, room-rules-guide, renju-opening-ui, settings-panel-no-theme-row, a11y-checkbox-names, color-mode, skin-select, rankings-i18n-mojibake, i18n-wall-second-move-error
- shared CSS: card-tokens, home-light-menu-text, home-live-thumb-stones, lobby-cls-reserve, modal-shell, page-paper, ptbl-cell-padding, room-arena-blank-space, room-arena-layout, room-arena-mobile-sticky, room-btn-primary-style, settings-save-bar-sticky, sticky-nav-body, tm4-toast-undo-overflow, toggle-row-alignment, tournament-detail-anchors-css, tournament-match-board-css, tournament-stone-dot-css, icon-site-wide, icon-label-review, e2e/tournament-match-board-phone-width.spec.ts
- behaviour not found in v2 tests: api-early, online-users-patch, platform-shell-presence-beat, private-chat-online-paging, login-always-light, move-tree-coords, room-copy-code-qr, room-entry-overlay, room-return-tab, room-score-table-sort, room-settings-notice, room-site-links, room-slot-status-active-inactive, room-socket-strict-presence, room-ui-viewer-presence-dot, schedule-picker, tournament-detail-auto-queue, tournament-detail-deeplink, tournament-detail-guest-632, tournament-detail-live-games, tournament-detail-m4, tournament-detail-slice3, tournament-detail-withdraw, tournament-history-reason, tournament-tables-m4, tournament-match-board-resize, tournament-match-opening-colours
- sprite URLs (**live gap**, see below): sprite-url-versioned
- install banner lost in v2, not removed on purpose (owner 2026-12-22) → #674: pwa-install

## Obsolete (12)
- deleted server code (classic-script scan, client dir switch, early hints, settings-panel <link>): server/tests/classic-scripts-scan, server/tests/client-path, server/tests/early-hints-link, server/tests/settings-panel-css-link
- v1 script loading (modulepreload list, ?v= on page scripts, early socket, lazy profanity): Vite hashes chunks: modulepreload-hints-match-entry-imports, club-scripts-versioned, renju-script-versioned, socket-early-connect, room-early-socket, room-profanity-lazy
- v1 HTML structure or mount selector: lobby-no-nested-aside, login-lang-switch-mount

## Live gap found while sorting
`/assets/*` is served `immutable` for a year, but the .tsx files name `phosphor-sprite.svg` without `?v=`
(ui-base, home-screen, home-rooms, tournament-match): returning users keep the old sprite after it changes.
