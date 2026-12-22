# 2026-12-22 09:15 — #668 Page stays blank after a quick return while another page loads
## Prompt
"Do #B668. Tìm nguyên nhân gốc trước, rồi sửa trên nhánh fix/* tách từ dev, kèm test trình duyệt thật."
## Root cause
`Page` (`client-v2/src/app.tsx`) reads the `route` signal itself, so it re-renders while Suspense keeps it parked in a detached `<div>`. On the quick return it rendered Clubs into that div; the same diff unmounted Rankings, which Preact's Suspense takes as "resolved" before Clubs' DOM exists, so nothing moved it back to `#app`. Measured in jsdom: `#cl-app` parent = a detached div. Not a chunk or CSS problem; the held CSS only keeps the import pending.
## Fix
`App`: `<Suspense key={pageName()}>` — each page gets its own boundary; the old one is dropped with its parked tree. `TitleSync`'s "opened page" ref moved to `App`, since the boundary now remounts (#614 would break otherwise). `CssScope`/`TitleSync` take the name as a prop. Branch `fix/blank-page-quick-return` off `dev` (#668 is not on `main`). No `?v=` change (bundled source).
## Verification
- `client-v2/tests/quick-return.test.tsx` (new, incl. titles): fails before, passes after.
- `e2e/route-css-inflight.spec.ts` asserts `#cl-app` before and after the CSS arrives: old build fails, new build passes on Chromium, Firefox, WebKit.
- 10 other e2e specs (home, tabs, rooms, sessions, auto-queue), Chromium: 28 passed. `npm test` 5005 passed; client-v2 vitest 597 passed (shell reuse #589 included).
- Not verified: a real phone; the full e2e suite.
