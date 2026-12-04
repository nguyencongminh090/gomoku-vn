# F539 — Tournaments list + detail redesign (M4 Hành trình)
**Status:** ✅ DONE 2026-12-04 — slices 1-3 approved by user; npm test 321 suites / 5732 tests pass; merged to dev from ui/tournaments-m4
**Area:** client/index.html (`#panel-tournaments`), client/js/tournaments.js, client/tournament.html, client/js/tournament-detail.js, client/css/tournament.css
**From:** features/tournaments-redesign (planning.md, DESIGN.md › Tournaments), 2026-12-03   **Depends:** #538

## Problem
Generic admin grid; the player's next match / check-in is buried (`features/tournaments-redesign/audit/audit.md`).
## Scope
Implement `mockups/m4-hanh-trinh.html` (screens `list|reg|live`, light+dark, `done`, `nomatch`) on `ui/tournaments-m4` off `dev`:
1. List: hero "Trận tiếp theo" from `/api/home` `myMatches`; open-for-registration grouped by day (#538 fields);
   running with live count (group `live_matches:list` by tournamentId); finished collapsed with champion.
2. One-tap Đăng ký from the list, no confirm; toast ~5 s with "Hoàn tác" = unregister.
3. Detail, player: next match + **Sẵn sàng** (keep today's `tournament:ready` flow and `checkAutoEnterMatch`), my path timeline, then bracket/standings, then rules.
   Spectator: Xem nhánh đấu first.
4. "Toàn bộ nhánh đấu" on desktop: M5-style wide bracket canvas (pan/zoom for large DE); phone keeps M4's form.
5. Swiss/RR standings: "quanh bạn" (2 above, 2 below) then the full table on demand (DESIGN.md).
## Don't
- No `server/` change (beyond #538); `tournament-match.html` / BoardRenderer untouched.
- Don't re-skin the old DOM: restructure to the mockup (design-workflow Stage 4).
- No middle-dot "A · B · C" fact strings.
## Traps
- Cache-bust after every client edit; copy real data, not mockup placeholders; ask before informal copy.
## Done when
- jsdom tests for list grouping, undo toast, hero states; `npm test` green; real-browser pass desktop + 390 px, light + dark,
  screenshots compared with the mockup; user picks/approves before merge to `dev`.
## Decisions 2026-12-03 (user, at start)
- List: old filters ("Của nhóm", status pills, format select) and the live-matches panel are dropped outright.
- Organizer Start (swiss/RR/DE) moves to detail › Quản lý (with Cancel, Drop); the list shows only "Bạn tổ chức".
- Copy: formal ("Giải đấu của tôi", "Giải đang mở đăng ký", "Giải đang diễn ra", "Lộ trình của bạn").
- Slices, review stop after each, no commit until asked: 1 list; 2 detail; 3 bracket + "quanh bạn".
## Progress
- Slice 1 (list, undo toast, `?ready|report|pairing` deep links) and slice 2 (detail = M4 sections, no tabs, one filled primary,
  path timeline, page Đăng ký/Huỷ + re-get after unregister, `js/tournament-labels.js`) approved 2026-12-04 with copy;
  uncommitted on `ui/tournaments-m4`. Tab tests #464/#516 → `tournament-detail-anchors-css.test.js`.
- Slice 3 approved 2026-12-04 with copy (uncommitted): DE = tabs Nhánh thắng/thua/Chung kết; phone ≤860 one round + pager
  (opens on my open match / first open round; tab+round kept across re-renders); desktop = M5 canvas, 240px columns, SVG wires
  from slot defs (`data-from`), width set by `drawWires` (≤1240, centred), zoom −/+ and drag-pan only when the tree overflows.
  Swiss rounds: same pager, oldest→newest (was newest first). "Quanh bạn" `#around` (Swiss/RR entrant, 5-row clamped window)
  + chip + "Xem toàn bộ bảng xếp hạng". Tests `tournament-detail-slice3.test.js`; shots `shoot-detail.js --only bracket-*|around-rr`.
  861-1099px: canvas stays in the column and scrolls inside. Desktop canvas = agent's pick; DESIGN.md "Still open" not flipped.
## Slice 3 handoff (next session)
- Code: `renderStandings` / `renderBracketTree` / `bracketCard` in tournament-detail.js render into `#standings-container`
  (inside `details#bracket-more`); it scrolls sideways today (`tournaments-m4.css`). Desktop canvas = `mockups/m5-hai-ngan.html`;
  "Quanh bạn" = `m4-hanh-trinh.html` `#around` (+ anchor chip). Measure with `shoot-detail.js` (no DB; `--only <page>`; 375/390/1440).
- Traps: jsdom suites `require` tournament-labels.js onto `window`; no `CSS.escape` in jsdom; team test bans Vietnamese in
  code lines. #540 (stray `}` breaks `vite build`) is separate: `fix/*` off `main`.
