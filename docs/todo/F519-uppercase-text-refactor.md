# F519 — Stop uppercase overuse (sentence case, caps only for emphasis)
**Status:** IN PROGRESS 2026-12-02 — code + guard test done (commits A,B,C on ui/uppercase-text); real-browser screenshot pass pending
**Area:** client/css/{platform,profile,tournament,room,room-arena,shell,puzzles,lobby,lobby-zen,rankings,login,social,settings-panel,rooms-h,game,main}.css, client/js/rankings.js, new guard test
**From:** user 2026-12-01/02, `features/uppercase-text/` (inventory, planning)   **Depends:** —

## Problem
56 `text-transform: uppercase` rules + 1 JS `toUpperCase()` shout multi-word Vietnamese phrases,
user display names, buttons and table headers. Stacked tone marks on caps hurt legibility.

## Scope
1. Guard test first (red): scan `client/css/*.css`; uppercase only for allowlisted selectors (group K in inventory).
2. Commit A (group H): `.pf-top h1`, `rankings.js` ticker name, `.rk-page .pintro h1`, `.btn-game`.
3. Commit B (group P, 30 rules), commit C (group T, 16 rules); drop the matching wide `letter-spacing`.
4. Keep hierarchy via size/weight/colour; check 6 themes; `cache-bust --write` per commit.

## Don't
- Don't touch i18n strings or user-text rendering other than removing caps.
- Don't remove caps on room/join code inputs, VS, CP, VI/EN, initials, `::first-letter`, emphasis tags (LÊN/XUỐNG).

## Why this way
User decisions: caps only for emphasis; same rule in English; small commits; add test.
Knowledge: docs/knowledge/ui-ux/letter-case.md.

## Done when
- Guard test green; `npm test` green; `cache-bust` OK.
- Before/after screenshots of home, login, room, profile, rankings, settings, social, tournament, puzzles in 6 themes.
