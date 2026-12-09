# 2026-12-09 10:55 — #588 multi-tab online_patch cases flaky under full run
## Prompt
do #588
## Root cause
Test order, not timeout. The lobby online baseline (`_onlineSnapshots`) is per-io and shared by every test in the file. The previous test's tabs leave an ONLINE_USERS_DEBOUNCE_MS (1.5 s) flush pending; if it lands after this test's tabs 'a' open, the diff sees 'a' identical to the old baseline, emits no `joined`, and the first `until` (line ~699) fails. Reproduced 2/2 under 8 CPU-burner processes; alone it passes.
## Fix
server/tests/multi-tab.test.js: beforeEach in 'online list after account lock / logout' waits ONLINE_USERS_DEBOUNCE_MS + 150 ms so the old flush lands first. Test timeout comment updated. No product change.
## Verification
Full file under the same CPU load: 79/79, twice (was 2 failed each run before). Not verified: 5 full `npm test` runs.
Side note (not built): a lobby subscriber arriving while a flush is pending after a user left and rejoined within one window can miss that user in production too (narrow race).
