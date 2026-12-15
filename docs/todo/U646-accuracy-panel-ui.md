# U646 — Clean up the Accuracy Check panel
**Status:** OPEN
**Area:** `client-v2/src/accuracy.tsx`, `client-v2/src/pages/replay.css`, `client-v2/src/admin/accuracy-tab.tsx`, their tests
**From:** owner report on the #645 screenshots, 2026-12-15   **Depends:** #645 (on production, 7e46acd9)

## Problem
Owner's words: the UI uses the "A · B · C" pattern, the widget has too much text, and the result view still keeps the Run button.
Checked on 2026-12-15:
- `accuracy.tsx` joins facts with " · " in about 15 places (presets, player lines, coverage, run summary, table cells).
- Members read internals: `accuracy-v2`, build ID, `(multi)`, "Stopped early", "No estimate", "Unknown player".
- Run and both selects stay above a finished result **for accounts that can run** (all three admins). The member screenshot
  has no Run button. The owner was looking at the runner's screenshot, or used an admin account. Confirm on production.
- The panel is `max-height: 35dvh` with its own scroll, so the second graph and the table are hidden below the fold.

## Scope
1. One result view for everyone: each player's score first, then the graph, then the move table. No run controls in it.
2. Runner: when a result exists, replace the controls with a small "Run again" that opens them.
3. No " · " anywhere in the panel. Use label/value rows, columns, pills or separate lines.
4. Cut the text. Put coverage and bounds in one short line only when they matter. Move version, build, variant, stop reasons and
   gap reasons behind a closed "Details", or show them to the runner only.
5. Review the request, pending and declined states and the admin queue tab for the same problems.

## Don't
- Don't change scoring, the stored result, the API or who may run. Don't hide missing coverage: a partial score must still say so.
- Don't deploy or enable anything new without the owner's go.

## Traps
- `accuracy-browser-check.js` and `replay.test.tsx` match today's text ("· 100.0%", "Before assignment"). Update them in the same commit.
- Use kit components (`client-v2/src/kit.tsx`, #640). New screens go through the `design-workflow` skill: mockup, owner's pick, then code.

## Done when
- The request, run and notice flow has been seen working once on production (#645 closed without it).
- Owner approves the look at 1280 and 390 px, for a member and for a runner, in vi and en.
- `node tools/accuracy-request-check.js --shots <dir>` passes. Set `ENGINE_FILES_DIR` and `ENGINE_BUILD_ID` first (`tools/accuracy-source.md`).
