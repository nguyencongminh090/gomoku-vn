# F666 — Report button on puzzles
**Status:** ✅ DONE 2026-12-22, merged to `dev` from `feature/puzzle-report`
**Area:** `server/managers/PuzzleService.js`, `server/routes/puzzles.js`, new migration, `client-v2/src/pages/puzzles_play.tsx`, `client-v2/src/admin/puzzles-tab.tsx`
**From:** `features/puzzle-community`, 2026-12-22   **Depends:** community puzzles built (management list)

## Problem
Puzzles go public without review. The verifier cannot judge many of them (VCT, defense, traps, caro fours), so viewers
need a way to tell staff that one is wrong or abusive.

## Scope
1. Table `puzzle_reports` (puzzle_id FK cascade, reporter_id, reason, note ≤ 200, created_at, resolved_at, resolved_by),
   `UNIQUE (puzzle_id, reporter_id)`. Same shape as `club_reports` (migration 023).
2. Fixed reasons: `wrong_answer`, `wrong_prompt`, `duplicate`, `offensive_title`, `other` (note required).
3. `POST /api/puzzles/:id/report`: members only, not one's own puzzle, 10 per day per member.
4. Play page: a quiet "Báo cáo" / "Report" button that opens the site modal.
5. Admin Puzzles tab: "Có báo cáo" filter, reasons in the detail pane, "resolve" action, open reports added to the tab badge.

## Don't
- No automatic hiding after N reports: a few accounts could remove any puzzle.
- Don't put these in the admin `reports` tab: that one lists cheat reports from games.
- Don't show the reporter's name to the author.

## Traps
- A report about a wrong answer must not reveal the stored answers to the reporter.
- An edit that changes the position or answers should mark open reports as "edited since", not resolve them.

## Why this way
Reuses the club report model and the existing `puzzle.review` permission. Rejected: free-text only (cannot be filtered).

## Done when
- Route tests: guest 403, own puzzle refused, second report refused, limit, staff resolve, member cannot list.
- jsdom: modal and admin filter. Real-browser pass in vi and en.

## Built (2026-12-22)
- Built before community puzzles (owner: "Do #666"), so the admin filter sits in the current review tab, not a management list.
- Migration `037_puzzle_reports.sql`: community puzzles must take 038 (its plan says 037, and rollback to 36).
- Resolve sends the report ids staff saw; later reports stay open. A reviewer who is the author gets no reporter names.
- Tests: `puzzles-route` (#666), `puzzles.test.tsx`, `admin.test.tsx`; Chromium pass vi + en, desktop + phone, temp DB.
