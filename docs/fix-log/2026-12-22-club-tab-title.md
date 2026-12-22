# 2026-12-22 10:43 — club tab title showed `seo.title_club`

**Prompt:** "fix seo.title_club".
**Root cause:** `client-v2/vite.config.ts` ships `seo.*` texts only when listed one by one; `seo.title_club`
(used by `pages/club.tsx`) was not listed.
**Fix:** added it to `I18N_KEYS`. No `?v=` change.
**Verification:** `tests/club-title-i18n.test.tsx` (failed before, passes after); client 601 tests; a scan of
literal `t('…')` keys against the built JS finds none dropped. Club page not opened in a browser.
