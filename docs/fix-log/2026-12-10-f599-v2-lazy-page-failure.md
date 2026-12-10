# 2026-12-10 17:34 — #599 v2: a failed page chunk import unmounted the whole app and was never retried
## Prompt
"Do #599: fix các lỗi ở mục \"Review 2026-12-10\"" (`docs/todo/F599-v2-spa-build-deploy-cutover.md`). Branch `fix/599-deploy-review` off `dev`. Review point 4.
## Root cause
`client-v2/src/app.tsx` lazyPage stored the rejection and threw it from render. Suspense catches only promises and nothing above
Page catches errors, so the app unmounted (blank page); the settled `pending` meant `preload()` never called `load()` again.
## Fix
lazyPage (now exported): a failure sets `failed`, clears `pending`; Page renders LoadFailed, whose unmount (user went to
another page) clears `failed`, so coming back calls `load()` again. Its button (`role="alert"`, "Tải lại trang") calls
`location.reload()`: browsers may keep the failed module, and a deploy renames chunks. New texts
`v2.page_load_failed`, `v2.reload` (vi + en). No error boundary added. Vite-hashed, no cache-bust.
## Verification
`client-v2/tests/lazy-page.test.tsx` (4: panel + reload, preload retries, retry after leaving and coming back, no double load). Vitest all green,
`tsc --noEmit` clean. No real-browser pass (chunk failure not simulated in a browser).
