# 2026-12-05 20:48 — #552 Home my-matches shows finished pairings, no InProgress label
## Prompt
"DO #552"
## Root cause
server/routes/home.js myMatchesOf skipped only `Completed`; the other terminal states (Walkover,
DoubleNoShow, OrganizerAdjusted, Cancelled) reached the client, which rendered `home.match_<state>`
with no key. Live pairings are `InProgress` but i18n only had `home.match_Playing` (a state that
never exists), so the live row showed a raw key too.
## Fix
- home.js myMatchesOf: skip `PairingLifecycle.TERMINAL_STATES` (single source) instead of 'Completed'.
- i18n.js: rename `home.match_Playing` -> `home.match_InProgress` (vi+en; no other user of the key).
- #550 ordering untouched. Branch fix/home-my-matches-terminal-states off dev (#552 not on main).
- cache-bust --write; check prints OK.
## Verification
- home-route.test.js: every terminal state skipped, every open state (incl. InProgress) kept.
- lobby-home.test.js: each open state has a `home.match_` key in vi and en.
- Both new tests fail with the fix reverted; full `npm test` 5994/5994 pass.
- Not verified: real-browser pass (jsdom t() stub returns keys).
