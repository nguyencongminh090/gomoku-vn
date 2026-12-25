# 2026-12-25 19:44 — #722 health-metrics loopback test timed out on CI
## Prompt
"okay, continue" (to #722, after CI run 51704170303 timed out and passed on rerun).
## Root cause
The test bound `39464 + pid % 1000` and awaited only `listening`. With the port taken, `error` fires, the helper
swallows it, and the test hangs for 5 s. Mechanism reproduced by occupying the port; the CI log did not show the port.
## Fix
`server/tests/health-metrics.test.js` only: the bind is redirected to an OS-picked port (the helper treats 0 as off),
the passed port and host are asserted, and `events.once` rejects on `error`. Branch `fix/722-metrics-port-flake` off dev.
## Verification
17/17 in that file. Without the redirect the new test fails at once with EADDRINUSE. Not run on CI.
