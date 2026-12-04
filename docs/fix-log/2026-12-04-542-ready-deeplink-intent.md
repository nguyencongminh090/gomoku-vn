# 2026-12-04 11:56 — #542 `?ready=` deep link checked a player in without a click
## Prompt
Fix #542
## Root cause
`handleDeepLink` (tournament-detail.js, #539) treated the URL param itself as the user's action and emitted
`tournament:ready` on load. A URL is attacker-postable, so it is not evidence of a gesture.
## Fix
- tournaments.js: the hero's Sẵn sàng link carries `data-ready-intent`; a delegated click on `#t-next` stores
  `sessionStorage.gvn_tournament_ready_intent = {tournamentId, pairingId, ts}`.
- tournament-detail.js: `takeReadyIntent` reads + always clears it; check-in only when tournament, pairing match
  and age ≤ 30 s. Otherwise `?ready=` scrolls to the pairing and focuses its Sẵn sàng button.
- Server handler and `?report=` flow untouched (per Don't).
## Verification
New tests in tournament-detail-deeplink.test.js (bare link, stale/other-pairing/other-tournament/malformed intent)
fail 6/12 on the old code, pass after; tournaments-list-m4 asserts the click stores the intent.
`npm test` 321 suites / 5737 tests green. cache-bust OK. No real-browser pass.
