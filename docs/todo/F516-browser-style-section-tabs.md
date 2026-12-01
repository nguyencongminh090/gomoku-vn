# F516 — Browser-style ("folder") tabs for page-section switching
**Status:** ✅ DONE 2026-12-01 — user approved the implementation (uncommitted on ui/widget-system)
**Area:** client/css/components.css (`.ptab`/`.ui-tab`/`.vtab` base + selected), client/css/platform.css (`.pset__tabs`), pages with `role="tablist"` page-switching rows
**From:** user, 2026-12-01 (screenshot: Chrome tab strip, compared to Settings tabs after #515)   **Depends:** ui/widget-system (#511, #515)

## Problem
Section tabs (Settings "Hồ sơ / Giao diện / Cài đặt / Tài khoản") use the #511 pill + ring look, which reads like a
filter chip, not like "switching to another page". User prefers the browser tab look: the selected tab has rounded
top corners only, sits on the strip baseline and fills with the panel's colour so it merges into the content below;
unselected tabs are flat labels (hover fill), separated by thin dividers.
## Scope
1. Go through `design-workflow`: list every page-switching tab row (Settings, profile, admin, tournament,
   clubs/club, rankings, …) vs. filter chips/segments, which keep the #511 chip look.
2. One shared "section tab" variant in components.css, 6 themes; selected tab = panel surface + top-rounded, no ring.
3. Apply to the page-switching rows only; real-browser pass desktop/390/360 + contrast (selected cue ≥ 3:1).
## Don't
- Copy Chrome's look literally (favicons, close ×, its colours); take only the folder-tab shape.
- Change filter chips / segmented controls (`.pchip`, `.mseg`, `.pseg`) — they stay #511.
## Traps
- Selected cue: panel-coloured tab on a page-coloured strip can be ~1.1:1 → needs the shape/edge or a brand top edge for ≥ 3:1.
- The tab must touch the panel (no gap/border between them); Settings panel (`.pset__panel`) radius is `0 0 lg lg`.
- 360px: 4 labelled tabs fit only without icons (#515 measurement).
## Done when
- Mockup approved by user; shared variant + tests; screenshots 6 themes × desktop/phone; npm test passes.
## Decision + result (2026-12-01)
- Mockup `features/widget-system/tabs516-mockup.html`: user picked **A** (tinted strip, selected tab = panel colour + curved feet, 3px brand top edge).
- Rows: Settings, Admin, Tournament sub-tabs, Login, Room + tournament-match sidebar. Filters stay #511 chips (rankings `#rk-scope`/`#rk-tabs`, profile, clubs, club, lobby rules, puzzle-editor).
- Shared `.ui-tabs--folder` (components.css §5), `--ftab-panel` per row (room desktop = surface-2 tile, room sheet/login = surface, rest = bg); old per-page looks deleted.
- Browser pass `features/widget-system/tabs516.js` (5 pages × 6 themes × desktop/900/390/360, each room/admin tab selected in turn): merge 1.0, gap 0, edge ≥4.87:1, unselected label ≥4.79:1, 44px phone. Scrolling strips: Admin phone (7 tabs, no longer wraps), Tournament 360 bento (+16px). Tournament checked with scripts blocked; room states switched by class (spectator page leaves for lobby); tournament-match not opened (same CSS as room).
