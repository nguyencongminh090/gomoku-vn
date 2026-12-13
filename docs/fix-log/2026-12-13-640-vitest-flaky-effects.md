# 2026-12-13 — #640 Flaky async vitest (different test each full run)
## Prompt
"Điều tra test async không ổn định" (leftover of #640): full `vitest run` failed ~1 in 6-8 runs, a different test each time (tournament list/detail, home).
## Root cause
Preact runs `useEffect` after the next paint: `requestAnimationFrame` or a 35 ms timeout, whichever comes first (preact/hooks `afterNextFrame`, RAF_TIMEOUT = 35). Tests wait for effects with fixed real-timer flushes of 20-25 ms (tournament, home, shell-social, auth-lab). With 25 jsdom workers on 8 cores the frame lands after the flush, so e.g. `tournament:subscribe` was not emitted yet. Reproduced: tournament+home+shell-social under 12 busy loops failed 1 of 6 runs.
## Fix
`client-v2/tests/setup.ts` (vitest `setupFiles`): `options.requestAnimationFrame = cb => setTimeout(cb, 0)` so effects run on the next macrotask. No test edited, no flush lengthened.
## Verification
Same stress run: 0 of 8 failures. Whole suite 20 runs: 20 passed (363/363); before: 2 failures in 12 runs. Not a regression test: a timing race, the setup file is the kept change.
