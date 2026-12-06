# F558 — Series: 15-min absence limit between games, forfeit game goes to the opponent
**Status:** ✅ DONE 2026-12-06 — backend + jsdom tests; real-browser pass on an isolated server (25 s window): overlay countdown shown, forfeit to the present bot confirmed over sockets
**Area:** server/managers/tournament/{PairingLifecycle,TournamentManager,series}.js, tournamentState.js (deadline sweep), client tournament-match UI (countdown)
**From:** user report 2026-12-06 (bot RR UX test)   **Depends:** — (touches #555 check-in expiry, #554 no-show, #556 walkover claims)

## Problem
Between games of a series (fixedCount / raceToMargin) a player can leave and not come back; the only limit is the
pairing `deadline` set by `startNextGame` = now + `schedulingWindowMs` (default 2 days), so the opponent waits that long.
User: "giữa các ván trong một micromatch (pair), người chơi có thể thoát/rời đi khi chưa hết số trận ... chưa có ngưỡng thời gian để hủy.
Tôi đề xuất giới hạn 15 phút, nếu ng chơi không quay lại thì kết quả được tính cho đối thủ."

## Rule (user, 2026-12-06; the example shows the MECHANISM only, not the scoring system)
Applies ONLY between games of a series; the first game's scheduling flow is untouched.
After each game ends, both players get a 15-min window to check in again. On expiry:
- exactly one present: a forfeit game is awarded to the present player, then a new 15-min window opens (repeats until the series completes);
- both absent: the game is voided, not counted; the series result stays as of the last PLAYED game; a new 15-min window opens;
- if one player returns in a later window, the one-present rule applies from then on.
Example (mechanism): 0-1, #2 leaves -> 15 min -> 1-1; #2 returns and wins -> 1-2; leaves again -> 2-2 -> 3-2 -> 4-2 ...

## Scope
1. Server: when a series game ends and the pairing returns to `Ready`, start the 15-min window (constant for now).
2. On expiry apply the rule above (forfeit entry in `games[]` flagged forfeit / void = no entry), re-run `evaluateSeries`, finish or reopen the window.
3. Client: visible countdown + who is being waited for.

## Decisions (user 2026-12-06)
- A forfeit game counts toward `seriesGameCount`. The 2-day pairing `deadline` stays the outer cap (windows never extend it).
- Impl: `pairing.absenceUntil` (PairingLifecycle.startNextGame/reopenAbsenceWindow), `_resolveSeriesAbsence` + `_applyGameResult` in TournamentManager, `TOURNAMENT_SERIES_ABSENCE_MS` (config). Forfeit game = `{forfeit:true}` in games[]. Presence = walkoverClaimants. Restart reopens a window.
- Client: countdown on the series-transition overlay only (first window; a later rolled window is not pushed over tmatch).

## Don't
- No change to the first-game scheduling flow; mid-game disconnect handling stays as is.

## Done when
- Backend tests for each transition (one present / both absent = void / returns in a later window / returns at 14:59 and 15:01 / series completes on a forfeit) + jsdom countdown + real-browser pass.
