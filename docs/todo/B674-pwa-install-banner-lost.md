# B674 — PWA install banner lost in the move to v2
**Status:** ✅ FIXED 2026-12-22 (branch fix/pwa-banner-674; real Android Chrome and iOS Safari unverified)
**Area:** client-v2/src (pwa.ts, home), client-v2 CSS
**From:** #670 inventory; owner 2026-12-22: "banner install PWA đã mất khi chuyển qua v2 (tôi không bỏ)"   **Depends:** —

## Problem
v1 home showed a sticky "install the app" banner. #602 carried over only the manifest, icons and `sw.js` registration
(`client-v2/src/pwa.ts`), and ba638961 then deleted the banner. v2 handles neither `beforeinstallprompt` nor iOS.

## Scope
1. Port the behaviour of `git show ba638961^:client/js/pwa-install.js` to v2, home page only: Chrome/Android prompt, iOS
   "Share → Add to Home Screen" steps (in-app webviews excluded), hidden when standalone or dismissed within 14 days.
2. Styles from `git show ba638961^:client/css/pwa-banner.css`; texts are the `pwa.*` keys still in `shared/js/i18n.js`.
3. Port the 8 cases of `git show ba638961^:client/tests/pwa-install.test.js`.

## Don't
- No change to `sw.js` or the manifest.

## Traps
- `pwa.` is not in `I18N_PREFIXES` (client-v2/vite.config.ts): without it the banner shows raw keys in the build.
- `beforeinstallprompt` can fire before the lazy home chunk loads: capture it from the entry module.
- The banner must not cover the phone tab bar (v1 used `body.has-pwa-banner`).

## Done when
- Ported tests pass; build shows translated text; real Android Chrome and iOS Safari checked, or said unverified.
