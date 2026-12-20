# 2026-12-21 — untracked System chat lines: one syntax, fewer lines, no reconnect lines
## Prompt
Systematise the system messages in the chat box, limit their number, one shared syntax; a viewer/user reconnect shows
nothing, only entering and leaving do.
## Root cause
- `room:join` is also what a member's page sends after a reload or reconnect; `joinRoom()` did not say the user was
  already a member, so LobbyHandler announced "đã vào phòng" every time.
- ~40 hand-written emits in 6 files, each with its own sentence, duplicated toasts and each other (forfeit + left).
## Fix
- `server/socket/system-chat.js`: the only sender (`SYS` codes, `systemChat`, `announceHost`) and the house syntax.
  The server sends code + vars; the wording is only in i18n `sys.*` (vi + en).
- `joinRoom()` returns `rejoined`; only a real entry is announced. Reconnect lines removed (room + tournament match).
- Removed: draw/undo/time requests and undo accepted (toast / board show them), "mất kết nối" on seat release, series
  "stopped" line. Leave with forfeit = one line. A kick now has an exit line (it had none).
- Tournament match: drop/return only as the existing toast; system lines are translated (were always Vietnamese).
- Lines name the player, never Đen/Trắng (start, opening, forbidden move): the Paper skin draws X and O.
- Kept: a PLAYER dropping mid-game in a room ("{name} mất kết nối (chờ 60s)"), the only notice that the clock changes.
## Verification
Tests: `room-exit-chat`, LobbyHandler, DisconnectHandler, `error-codes-i18n-consistency` (syntax regex, same vars in
vi/en, no emit outside the helper), room-store, tournament-match. Full jest and vitest pass; both typechecks clean.
Chromium, real server on a temp DB: viewer join + reload + dropped socket = 1 line; player reload, leave, resign.
Not run: Playwright e2e suite.
