# 2026-12-14 14:57 — #645 Use final search counters for Accuracy Check
## Prompt
Continue #645 from the handoff and verify budget completion.
## Root cause
The server compared the preset with the last principal variation. That frame can lag
the search by millions of nodes. Rapfi rounded the summary and libgomo returned only
the coordinate on completion. The replay could also save a timed-out node search.
## Fix
Instrument a private copy of Rapfi. Capture the first stop reason and emit exact totals
after joining search threads. Pass them with the matching completion, keep legacy totals
unknown and reject a node watchdog without replacing the previous graph.
See [engineering method](../knowledge/engineering-method-lessons.md) and
[verification](../../features/rapfi-engine/p5-verification.md#final-counters-and-stop-reasons--2026-12-14).
## Verification
Engine job, transport, host and replay tests cover missing or malformed data, stale jobs,
early endings, budget limits and interruption. Both Chromium variants passed the shortened
watchdog and Standard checks. No changes to production or the original Rapfi tree.
