# B722 — `health-metrics` loopback test times out on CI now and then
**Status:** ✅ FIXED 2026-12-25, test-only, on `fix/722-metrics-port-flake`
**Area:** `server/tests/health-metrics.test.js` (`startMetricsServer listens on loopback`)
**From:** CI run 51704170303, 2026-12-25 (rerun passed; passes locally)   **Depends:** —

## Problem
The test listens on `39464 + pid % 1000` and waits only for `listening`; it timed out after 5 s.
Likely cause, unverified: the port was taken, so `error` fired and `listening` never did.

## Scope
1. Let the OS pick the port (`startMetricsServer` returns null for port 0, so the helper or the test must allow it), or fail on `error`.

## Don't
- Don't just raise the timeout.

## Done when
- The test cannot collide with a port in use.
