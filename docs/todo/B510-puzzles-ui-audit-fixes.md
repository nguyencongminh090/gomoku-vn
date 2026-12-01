# B510 — Fix blocking and major Puzzles UI audit findings
**Status:** ✅ CLOSED 2026-11-30 — F1–F5, F8–F10 fixed (d234c8a2), deployed to prod 05c8196e. F6/F7 copy not applied (closed by user without copy approval).
**Area:** `/puzzles` (`client/puzzles.html`, `client/js/puzzles.js`, `client/js/i18n.js`, `client/css/puzzles.css`, relevant shared tokens and shell styles, client tests)
**From:** [2026-11-30 Puzzles UI audit](../../ui-audit-2026-11-30.md)   **Depends:** F508 (done)

**2026-11-30 progress:** F1–F5 and F8–F10 fixed. F6 and F7 await copy approval. See the [fix results](../../ui-fix-2026-11-30.md).

## Problem
Light-mode difficulty badges miss 4.5:1 contrast, and activating a difficulty filter with Enter drops keyboard focus. The audit also documents eight major findings across mobile layout, result states, labels, and styling.

## Scope
1. Run `ui-fix` against the linked report with F1–F10. Apply each finding in order and prefer existing semantic tokens.
2. F1–F3: correct difficulty badge contrast, retain or restore visible keyboard focus after filter, shelf, and pager actions, and keep focused controls clear of the mobile tab bar.
3. F4–F7: contain long titles and bylines, distinguish loading, empty, and error states, clear stale result controls on failure, and address retry and shelf-action labels. Proposed Vietnamese copy for review: “Thử lại” and “Xem tất cả bài {level}”. Follow `ui-fix` for wording that requires a user decision.
4. F8–F10: clarify the progress track boundary, use the body type token for card prompts, and use named stone and edge tokens for the side-to-move dots.

## Don't
- Keep F11–F14 outside this task. Preserve the Training Path layout, horizontal shelves, filter URL behavior, and API contracts.
- Keep shared CSS changes scoped to the affected components. Leave the audit report intact.

## Traps
- Evaluate badge contrast against the composited tint at full precision. A displayed 4.50:1 can still fall below the threshold.
- Preserve the latest-request-wins guard when adding loading, reset, and retry behavior. Re-check current source locations before making edits.

## Why this way
The [Training Path brief](F508-puzzle-redesign-training-path.md#scope) defines the page layout. [WCAG essentials](../knowledge/ui-ux/a11y-wcag-essentials.md) and [Depth and motion](../knowledge/ui-ux/vbase-depth-motion.md) ground the contrast and focus checks.

## Done when
- Re-check F1–F10 against the audit rules and write `ui-fix-YYYY-MM-DD.md` with a result and status for each finding. Record any outstanding user decisions there.
- Keep regression tests for the bugs fixed and add a fix-log entry. Run targeted client tests and the cache-bust write and verification commands.
- Use an isolated browser run to verify badge text at ≥4.5:1, the progress track boundary at ≥3:1, keyboard focus at 320px, maximum-length copy, and loading, empty, error, and retry states. Check light and dark, desktop and mobile, and record whether 200% zoom and safe areas were verified.
