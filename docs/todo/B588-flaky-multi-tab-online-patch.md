# B588 — Flaky: multi-tab.test.js "lobby watchers get online_patch" under full `npm test`
**Status:** ✅ FIXED 2026-12-09 — see fix-log; real race in state.js, see 2nd fix-log entry
**Area:** `server/tests/multi-tab.test.js` (~line 692)
**From:** F580, 2026-12-09   **Depends:** —

## Problem
Both `closeUserSockets` / `closeSessionSockets` cases fail in some full runs (1 of 1 on `dev` b3626c22, 2 of 3 on `feature/v2-spa`) and pass when the file runs alone (79/79). The file alone takes ~32 s.
## Traps
- Not diagnosed. Suspect: `until(…, 1000)` against the 1.5 s broadcast debounce the test's own comment names. Confirm before raising a timeout.
## Done when
- Cause known; 5 full runs in a row green.
