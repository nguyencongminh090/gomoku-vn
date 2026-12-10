# 2026-12-10 23:00 — #599 e2e specs failing on Firefox/WebKit (test-only)
## Prompt
"Do #599" — remaining step: run the suite on Firefox and WebKit, v1 and v2.
## Root cause
- WebKit (`game-move-ack-resync`, `turn-watchdog-resync`, v2): `goto()` right after guest login cancels the lobby's `/api/home` fetch; WebKit reports it as a `pageerror` although the fetch has `.catch`.
- Firefox (`swap2-opening`, v1): A's `room:updated` redraws B's seat cards during B's click; Firefox fires no `click` when the pressed node is removed (B emitted no `room:sit`).
## Fix
Specs only: wait for `networkidle` after login; B waits until seat 1 shows taken before sitting (`sitBoth`, 21 specs — the same race then hit `start-modal-board-centering`).
## Verification
WebKit pair failed 7/8 before, 8/8 pass after (v2), 2/2 (v1). swap2 firefox v1 failed 4/12 before, 16/16 after; v2 firefox+webkit 6/6; chromium v1 3/3.
Final full run, chromium + firefox + webkit: v1 186 passed / 6 skipped, v2 186 passed / 6 skipped.
Not fixed (app): on Firefox a v1 user can lose a seat click if the cards redraw mid-press; v2 showed no such failure.
