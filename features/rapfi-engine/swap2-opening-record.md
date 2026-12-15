# Recording who placed each Swap2 stone

Design proposal for [#645](../../docs/todo/F645-rapfi-website.md) · 2026-12-14.
[Planning](planning.md) · [Ambiguous histories](p5-verification.md#swap2-attribution) · [Accuracy v1](accuracy-check.md#accuracy-v1)

A replay viewer should be able to identify the player who placed each stone,
including a guest, even when that player placed both colors. Preserve the
existing move format and the distinction between a stone's color and its actor.

## Proposed record

Add one nullable column to each completed game in `games` and `tournament_games`.
Use the next numbered migration in [server/db/migrations](../../server/db/migrations/).
Apply the following definition to both tables in the same migration transaction.

```sql
ALTER TABLE games ADD COLUMN opening_record TEXT
  CHECK (opening_record IN (
    'ordinary', 'swap2_pending',
    'swap2_3_black', 'swap2_3_white',
    'swap2_5_black', 'swap2_5_white'
  ));
```

P1 placed the first three stones. P2 is the other player. The suffix gives
**P1's recorded seat**. The number counts placements before color assignment.
Seat references work with room guests whose stored account IDs can be null
and tournament players whose saved keys are entry IDs.

| Value | Evidence at game end | Actor for stones 1–3 | Actor for stones 4–5 |
|---|---|---|---|
| `ordinary` | Verified ordinary play | By stone color | By stone color |
| `swap2_3_black` | P2 chose White | Black seat | White, Black |
| `swap2_3_white` | P2 chose Black | White seat | White, Black |
| `swap2_5_black` | P2 added two, P1 chose Black | Black seat | White, White |
| `swap2_5_white` | P2 added two, P1 chose White | White seat | Black, Black |
| `swap2_pending` | Ended before assignment | Provisional Black (P1) | Provisional White (P2) |
| `NULL` | Unknown, legacy or unsupported procedure | Existing evidence policy | Existing evidence policy |

Only decode stones that exist. From stone six onward both completed Swap2
branches use the stone's color. A pending row can contain zero to five stones.
It records who placed them, without claiming whether P2 had selected “place”
when exactly three stones survive. Choice events are outside this record.

Example with identical saved seats and first five colors B W B W B.
If P2 took White after three, the fifth stone belongs to the Black player.
If P2 added two and P1 then took Black, the White player placed stone five.
A Swap2 flag alone cannot distinguish these histories.

## Write once at game end

Use one server helper over [GameEngine](../../server/managers/GameEngine.js).
Call it from [GameHandler](../../server/socket/handlers/GameHandler.js) and
[TournamentMatchHandler](../../server/socket/handlers/TournamentMatchHandler.js)
beside the existing `recordColor()` mapping, before teardown.

1. Use the surviving engine state after undo. Require explicit ordinary play
   (`ruleSwap2 === false`, no other opening, assigned colors and boundary zero)
   for `ordinary`. Keep other opening procedures separate.
2. For Swap2 verify two distinct participants and the B W B W B prefix up
   to the opening boundary. Verify no wall or portal. Before assignment require
   a null boundary, a valid opening phase and matching length (`place3` 0–2,
   `p2choice` 3, `place2` 3–4, `p1choice` 5). Verify provisional P1 Black.
3. After assignment require play phase, `playPhaseStartIndex` of 3 or 5,
   at least that many moves and complementary assigned colors. Read P1's
   seat via `recordColor(firstPlayerId)`. Never derive the branch from total
   game length, timestamps, winner, player order in the replay or names.
4. On inconsistent evidence save the game with NULL and log a diagnostic
   without player identifiers. Include the value in the original game INSERT,
   including room replacements and each tournament game separately. Keep
   current no-save paths. No separate update, action log or client input.

## Read and score separately

Use one decoder for both sources. Include the column in the explicit room
lookup. Audit tournament `SELECT *` and project public replay fields deliberately.
Keep the raw enum internal. Return derived seat and provisional status where
needed. Bind the record to the pinned Accuracy replay. Never reuse cached
attribution after the evidence changes.

Validate the branch against the saved rule, layout, count and colors. Invalid
records leave affected actors unknown. For NULL retain the [existing fallback](p5-verification.md#accuracy-v1-local-verification)
for supported rules. Never backfill from final seats. Preserve the existing
Renju exclusion. Keep player identifiers out of move JSON and engine jobs.

**Scoring decision pending.** A player can place an opponent-colored stone
before choosing sides. The current scorer signs winrate change by stone color
and groups by actor. Feeding it newly recovered opening actors would change
personal scores without validating that interpretation. For the initial rollout
show placement ownership separately, preserve v1 scoring eligibility and keep
choice actions outside the denominator. Review the opening scoring policy
and version any changed results before enabling new personal totals.

## Trade-offs and rollout

- Keeping today's format costs nothing but loses opening ownership permanently.
- A per-stone actor field supports arbitrary openings but changes the exact
  four-key [binary codec](../../server/db/moves-codec.js) and both replay formats.
- The proposed enum needs one field per game, no identity duplication and no
  index for lookup by game ID. A future opening protocol needs its own definition.

Follow [data modeling](../../docs/knowledge/be-data-modeling-migrations.md) and
[SQLite migration guidance](../../docs/knowledge/db-sqlite-migrations-user-version.md).
Expand first, then deploy tolerant readers and both writers. Existing rows and
old writers get NULL. On rollback leave the column in place. An old room writer
replacing a row can lose the value, so check replacement behavior before rollout.

## Verification before implementation can ship

- Test fresh and upgraded disposable databases, old inserts, invalid enum values,
  both save paths, same game ID in different sources and per-game tournament seats.
- Round-trip all four choices, ordinary games, pending resignation and timeout,
  undo across color assignment followed by a different branch, guests, renamed
  or deleted accounts, duplicate names and the identical histories above.
- Compare JSON and binary reads with and without the JSON fallback. Check
  malformed records, old caches, seat labels, unchanged stone colors, no extra
  decision for a choice and unchanged v1 scores under the initial policy.

Design check only. In-memory SQLite accepted the six values on two minimal
tables, retained NULL for preexisting rows and rejected an invalid value.
Synthetic GameEngine runs confirmed all four final mappings and provisional P1
Black. No application migration, save-path change or production access.
