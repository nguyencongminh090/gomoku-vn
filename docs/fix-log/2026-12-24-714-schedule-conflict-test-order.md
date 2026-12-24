# 2026-12-24 16:43 — #714 "a schedule conflict is told" test fails when run alone
## Prompt
"Work through the open TODO items" (#714)
## Root cause
`serverMessage` (`client-v2/src/i18n.ts`) falls back to the server's `message` when the `err.*` key is not loaded. The test never loaded a dictionary itself; in the full file the `setLang` of the earlier #471 history test had done it.
## Fix
`client-v2/tests/tournament-v1-guards.test.tsx`: the test now calls `setLang('en')` first (the language already loaded at that point of the full file). Assertions unchanged; no app code changed. Not at file level: earlier tests assert raw keys and must stay above the first `setLang`. The #471 and #689 blocks marked "Last" load their own dictionary, so they need no change. Branch `fix/714-schedule-conflict-test-order`; no `?v=` bump.
## Verification
Each of the 136 tests run alone before the fix: only this one failed. After: it passes alone, each of the 20 describes passes alone, the full file is 136/136, client-v2 build OK. Not run: full gate.
