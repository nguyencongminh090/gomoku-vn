# Anti-bot — planning (open questions)
Research: [research.md](research.md). Design only; not authorized to implement.

## Open questions (owner)
1. ~~Do guests play rated games?~~ **Answered 2026-12-12: no. Guests cannot play rated games or tournaments.** So rating/tournament bots need a registered account: put Turnstile on register (and login after failures); the socket ticket may be required only for non-guest sessions, guests stay unrated and ungated.
2. Accept a soft action (unrated hold / rating hold) pending staff review, never auto-ban?
3. Phase 1 scope: L4 think-time report on existing move timestamps + L2 socket-provenance counters + Turnstile on guest/register?
4. L6 (engine agreement) waits on Rapfi #407 — keep deferred?
5. Fetch lichess/chess.com methods via `agy` before setting thresholds?

## Sequencing
Phase 1 (no deps) → Phase 2 L3 only if abuse shows → Phase 3 L6 after Rapfi.

## Verified 2026-12-12 (guest vs rated/tournament)
- Rated: guests never rated (`RatingService.isRatedSetup`), but may play in ranked rooms as friendly.
- Tournament: guests CAN register today (`registerPlayer`, no guest check) — contradicts owner's expectation. Decision needed: forbid guests in `registerPlayer` (small fix, own item) or keep the socket ticket for guests.
