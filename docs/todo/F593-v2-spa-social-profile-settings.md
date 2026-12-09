# F593 — v2 SPA: Social, Profile & Settings pages
**Status:** ✅ DONE 2026-12-09, code uncommitted in ../gomoku-vn-wt-580 (feature/v2-spa); see fix-log 2026-12-09-f593
**Area:** `client-v2/src/pages/social.tsx`, `client-v2/src/pages/profile.tsx`, `client-v2/src/pages/settings.tsx`, `client-v2/src/router.ts`, `server/v2/shell.js`, `client-v2/tests/**` (branch `feature/v2-spa`)
**From:** F571 step 4 (owner sign-off 2026-12-09)   **Depends:** F592

## Problem
`social.html`, `profile.html`, and `settings.html` have not yet been ported to `client-v2`.

## Scope
1. Port `social.html` (friends list/requests, block list, DM threads, challenges, notifications).
2. Port `profile.html` (player stats, rating history, recent games, achievements, avatar upload/display).
3. Port `settings.html` (account/password/OAuth, language, theme, board/stone/sound preferences, persisted identically to v1).
4. Register routes, static shell headings, and lazy chunks; add Vitest + real-browser check.

## Don't
- Do NOT diverge avatar rendering or preference storage keys from v1 (`.claude/rules/consistency.md`).

## Traps
- Theme/language changes in Settings must update both `localStorage` and the `play3cr_lang` cookie (F589) without full reload.
- Avatar uploads must stay compatible with v1 cache-busting `?v=` URLs.

## Why this way
Groups the three user/social CRUD pages sharing auth, avatar, and preference state.

## Done when
- Feature parity with `social.html`, `profile.html`, `settings.html`; Vitest + `npm test` + real-browser pass green.
