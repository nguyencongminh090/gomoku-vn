# 2026-12-24 15:20 — #676 home.test "Create room modal" flaky under load
## Prompt
"Work through the open TODO items" (#676)
## Root cause
Test harness, not the product. `tests/setup.ts` ran Preact's `useEffect` flush with `setTimeout(cb, 0)`, queued at
commit. The test's `flush()` timer (25 ms) is queued at the click, before the render microtask. When click-to-commit took
longer than 25 ms (loaded machine), `flush()` fired first and `Modal`'s focus effect had not run: focus on `<body>`.
## Fix
`tests/setup.ts`: run effects as a Promise microtask, so render and effects finish before any timer, for every test.
`Modal` is unchanged: focusing after paint is correct in the browser. The test now stalls 40 ms before the commit.
## Verification
Stalled test: red with the old `setup.ts` (got `<body>`, expected `<form>`), green with the new one (home.test 47/47).
`npm --prefix client-v2 run build` OK. 10 full client-v2 vitest runs: 10/10 green (1581 passed, 22 expected fail, 2 skipped).
