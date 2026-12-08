# 2026-12-08 11:44 — #573 Reopened tab not sent to the tournament check-in

## Prompt
Review finding 2: the "already redirected" mark moved to localStorage, so a player who closes the tab and reopens the site is not redirected while the pairing is Ready.

## Root cause
`session.js` used one permanent browser-wide mark for two questions: "was this tab sent?" and "was another open tab sent?".

## Fix
- `assignedMatchUrl`: per-tab mark in sessionStorage + time of the last redirect in localStorage, compared with when this tab opened. Open at that time = done; opened later = sent again.
- Deviation from the suggested short-lived mark: the HTTP beat sends assignments only to a visible tab, so a hidden open tab can ask long after any short TTL (second redirect), and a reopen inside the TTL would be missed.
- `?v=` re-hashed.

## Verification
- `client/tests/multi-tab-client.test.js`: tabs open together, reopened after 1 s and 1 h, tab already on the check-in, broken storage. Replaces the test that asserted the bug. Not checked in a real browser. If the redirected tab is closed while another old tab stays open, that old tab is not redirected.
- `npm test` 350 suites / 6,316 tests; e2e `session-eviction` + `room-attachment` 6/6 (Chromium, throwaway DB). Branch `feature/573-same-session-multi-tab`, not committed.
