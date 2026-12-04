# F544 — Create modals in sync: create room + create tournament
**Status:** IN PROGRESS — on ui/create-modals, merged to dev 2026-12-04; jsdom + real-browser pass done; e2e not re-run
**Area:** client/index.html (#modal-create, #modal-create-tournament), client/js/lobby.js, client/js/tournaments.js, client/css/lobby.css, client/js/i18n.js, e2e/** (create-room clicks)
**From:** user 2026-12-04 "Redesign modals for create (all): sync style, create room remove advance, reorder (bàn cờ, thời gian, luật)"   **Depends:** F543

## Problem
Create room used <select>s with a Lite "Tạo nhanh" + collapsed "Tuỳ chọn nâng cao"; create tournament used pill radios. Different controls, different order.
## Scope
1. Both modals use native <select> for every choice (user picked select over pills; keeps F402).
2. Create room: no Advanced disclosure, no "Tạo nhanh", no summary chips; one confirm "Tạo phòng".
3. Order in both: name/mode/scope (room) or name/format (tournament) → board (size, wall/portal) → time (mode, seconds, increment) → rules (win, opening).
## Don't
- Rename ids still keyed by tests/e2e (#modal-create, #modal-confirm, #rule-wall, #t-*). No server change.
## Traps
- e2e helpers clicked #modal-advanced-toggle / #btn-quick-match → now #modal-confirm.
- Tournament Renju→15 listener must stay registered before the interlock sync listener.
## Done when
- jsdom (create-room-modal-mode, tournaments-list-m4, modal-shell) + real-browser 1440 light / 375 dark: done 2026-12-04.
- User reviews screenshots, then commit + merge to dev.
