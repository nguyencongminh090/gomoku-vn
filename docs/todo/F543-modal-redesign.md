# F543 — Modal redesign: one shared modal/sheet style (M4)
**Status:** ✅ DONE 2026-12-04 — closed by owner; committed 209d9fed, merged to dev 9841908d (pushed to origin/dev); not on main/prod. Full 375/1440 dark/light/Zen browser pass not recorded.
**Area:** client/css (lobby.css modal block, components.css §10, club.css cb-sheet, game.css start-modal, room.css), client/*.html modal markup (classes only)
**From:** user 2026-12-04 "Redesign modal in tournament create. Redesign all modals." + "Đồng bộ style modals"   **Depends:** —

## Problem
Modals predate the M4 tournaments look: tracked labels (.1em), square segmented groups whose labels wrap
("Swiss / system"), actions scrolled off-screen on the long create-tournament form, centred box on phones,
four separate implementations (.modal, JS overlays, dialog.cb-sheet, .vsheet) that look different.

## Scope
1. One modal shell for every modal (incl. room/tournament-match start card): desktop centred dialog, phone bottom sheet.
2. Create-tournament form first; then all other modals. Work folder `features/modal-redesign/`.
## Don't
- Rename ids / hook classes (.visible, #modal-create, .modal__actions, #btn-create) — tests + e2e key on them.
- Migrate to <dialog> (behaviour change). No server change. No board/stones rules in game.css.
- Make start-modal blocking (it is a non-blocking card over the board).
## Traps
- Zen/Bento skins set --c-brand to ink (lobby-zen.css:435-503 overrides .modal).
- Club CL4 sheets are a chosen design: harmonise, say so before overriding.
## Done when
- Mockups chosen, implemented on ui/* branch, jsdom + real-browser pass 375/1440 dark/light + Zen.
