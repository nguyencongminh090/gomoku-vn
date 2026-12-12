# 2026-12-12 — #632 Forbid guests from registering in tournaments
## Prompt
Do #632 (owner: "Cấm guest đăng ký tournament")
## Root cause
`TournamentManager.registerPlayer` had no guest check; only team format / club-hosted organizers rejected guests.
## Fix
`registerPlayer` returns `GUEST_FORBIDDEN` (via `isGuestUser`, also catches `guest_` ids with isGuest false) before any
state change. UI: guests see i18n `tournaments.guest_login_to_register` instead of Register in v1 list + detail and v2 list + detail.
History untouched (`guest_id` rows still load). Kept tests: TournamentManager.test.js (guest refused, nothing stored;
#240 reload test now seeds the legacy guest row directly), client/tests/tournament-detail-guest-632.test.js.
## Verification
npm test 6974/6974 (+2 new), tsc client-v2 clean, cache-bust OK.
Not verified: real-browser pass as guest/member; prod read-only count of existing guest entries in draft tournaments (left as is, no drop).
