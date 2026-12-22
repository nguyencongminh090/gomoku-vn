# 2026-12-22 08:55 — untracked: page unstyled after leaving it while its CSS downloads
## Prompt
"đôi lúc mạng chậm hoặc chuyển trang nhanh, UI chưa render theo kịp" (phone screenshot: room without its CSS), then "sửa route-css.ts trên nhánh fix, kèm test".
## Root cause
`route-css.ts` switched other routes' sheets off with `link.disabled = true`. Chromium and WebKit fire `load` for a sheet disabled mid-download but never apply it after `disabled = false`, so the page stays unstyled until the next toggle or a reload. Firefox is not affected.
## Fix
`client-v2/src/route-css.ts` `apply()`: off = `media="not all"`, on = `media=""`. Branch `fix/route-css-inflight` off `dev` (the file is not on `main`). No `?v=` change (bundled source).
## Verification
- `client-v2/tests/route-css.test.ts`: new in-flight case.
- `e2e/route-css-inflight.spec.ts`: old build fails on Chromium + WebKit, new build passes on Chromium, Firefox, WebKit.
- `npm test` 5005 passed.
- Checked on rankings (no login needed), not on the room page or a real iPhone.
- Found on the way, not fixed: #668.
