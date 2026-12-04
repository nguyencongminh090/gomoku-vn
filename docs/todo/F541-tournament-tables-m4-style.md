# F541 — Standings, cross table and games history in the M4 style
**Status:** ✅ DONE 2026-12-04 — reviewed + committed with #539; npm test 5732 pass; merged to dev from ui/tournaments-m4
**Area:** client/js/tournament-detail.js (`renderStandings`, `renderCrossTable`, `renderGamesHistory`, `renderGamesPagination`), client/css/tournaments-m4.css, client/css/tournament.css
**From:** user, 2026-12-04, after #539 slice 3 review ("UI Bảng xếp hạng và lịch sử ván đấu chưa phù hợp style")   **Depends:** #539

## Problem
The three tables inside `#bracket-more` / `#games-more` still use the pre-M4 CSS (tournament.css):
- 12–13px text, `--c-ink-3` column headers; `tr.is-me` filled `--c-brand-light`.
- Cross table: wins `--c-success`, champion row `--c-accent-light` + accent trophy = a second accent hue (DESIGN.md › Forbidden).
- Games history: 5-column table squeezed at 375px, "A vs B" string, current page button filled brand
  (a second filled button per view), `.pagination button { transition: all }` (DESIGN.md › Motion forbids).
## Scope
1. Swiss standings + RR cross table: M4 type (15px, labels 13px w700 `--c-ink-2`, tabular nums), me = brand-text weight,
   no row fills; champion/runner-up = trophy icon + label, not a colour; one accent only.
2. Games history: phone = row list (match label, players, result, time, Xem lại link); desktop = compact table.
   Copy: keep "A vs B" between the players (user, 2026-12-04).
3. Pagination: quiet buttons, current page = ink outline + `aria-current`, 44px on phones, transitions on transform/opacity only.
## Don't
- Change standings math (`computeStandings`), the cross-table cell content or the games API.
- Touch other pages that share `.standings-table` / `.pagination` (scope rules under `.tm4-page`).
## Traps
- Cache-bust after edits. Keep the `.cross-table-wrap` scroll wrapper (slice 3 relies on it: `#standings-container` is `overflow: visible` when it holds a `.tm4-br`).
- Team format renders its own `.standings-table` (`renderTeamStandings`): check it after the restyle.
## Done when
- jsdom: is-me / champion markers, games rows + pagination `aria-current`; `npm test` green; `shoot-detail.js` with a games fixture
  at 375/390/1024/1440 light + dark, `hs=0`; user approves.
## Notes (2026-12-04)
- Deviation: Vô địch / Á quân markers read `entries[].finalRank` when set (same source as the podium), computed rank only as fallback.
- Games result = two spans (outcome / reason) instead of "A — B"; pagination is a `<nav class="tm4-pages">` (old `.pagination` class dropped on this page).
- Not touched: team roster boxes (`.team-box`) under the team table still truncate names at 1024px.
