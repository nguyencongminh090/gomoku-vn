# Tournaments redesign — planning

Status: **M4 Hành trình chosen by the user 2026-12-03** (`mockups/m4-hanh-trinh.html`). Implementation starts in a new session. Nothing under `client/` changed, no branch, no commit yet.
Brief: `DESIGN.md` › Tournaments. Prompt: [prompt.md](prompt.md). Audit: [audit/audit.md](audit/audit.md).
Stories: [user_story.md](user_story.md). Sequence: [diagram/uml_diagram/sequence-one-tap-register.md](diagram/uml_diagram/sequence-one-tap-register.md). Primary action by state: [diagram/state-primary-action.md](diagram/state-primary-action.md).
Comparison page: [index.html](index.html). Regenerate: `node features/tournaments-redesign/shoot.js && node features/tournaments-redesign/build-index.js`.

## Files
- `mockups/m1-so-cai.html` … `m5-hai-ngan.html`, each with `?screen=list|reg|live`, `&mode=light`, `&done=1` (registration success); M4 also `&nomatch=1` (no match today).
- `mockups/common.css|js`, `data.js` (sample data + availability tags), `icons.js` (inline Phosphor subset; external `<use>` is blocked on file://).
- No generated imagery: no mockup needed a picture (M4's ink stroke is one inline SVG path). `assets/` not created.

## Decisions 2026-12-03 (open questions resolved)
1. Desktop "Toàn bộ nhánh đấu": borrow M5's wide bracket canvas; phone keeps M4.
2. Check-in stays "Sẵn sàng" (today's `tournament:ready` flow; no change to the match page).
3. One-tap register: no confirm, undo toast.
4. Standings (Swiss/RR): M4 "quanh bạn" then full table on demand.
5. Missing list fields: backend item first (#538), then UI (#539). Description column not included.

## Data each mockup needs (backend locked: record, do not build)
Sources: `now` = list summary today; `detail` = only in `tournament:detail` today; `server` = needs a new server field.

| Fact | Where used | Source |
|---|---|---|
| Start date, registration close, time control, rule on the LIST | M1 columns, M2 date block, M3 hero tile, M4 agenda by day, M5 rows | **server** (`listTournaments` lacks `ruleSet.startsAt`, `registrationClosesAt`, `timerSeconds`, `winningRule`) |
| Same facts on the detail page | all | detail (`ruleSet`) |
| My next match across tournaments (opponent, agreed time, state) on the list | M1 strip, M3 tile, M4 hero | now (`GET /api/home` → `myMatches` from `myMatchesOf`: opponent, agreedTime, deadline, state, tournamentName; the list lives in the same `index.html`). Time left is derived on the client |
| Live match count per tournament | M2, M3, M5 | now (group `live_matches:list` by `tournamentId` on the client; the tab already subscribes) |
| Champion on finished tournaments | M1, M2, M3 | detail (`entries[].finalRank`); list needs **server** |
| Seed of the opponent | M1, M2 | detail (`entries[].seed`) |
| "Still alive" with losses per player (DE) | M1 Kỳ thủ, M3, M4 | detail (derive from pairings) |
| Progress "6 trên 14 trận" | M3 | detail (derive) |
| Tournament description ("Giới thiệu") | M1, M2, M3, M5 | **server** (the `tournaments` table has no description column; only `clubs` has one) |

Sequencing after the pick: DESIGN.md "Chosen" line → `docs/todo/<CODE>-tournaments-redesign.md` + TODO line → server
fields as their own item (backend lock lifted only by the user) → `ui/tournaments-<slug>` off `dev`.
