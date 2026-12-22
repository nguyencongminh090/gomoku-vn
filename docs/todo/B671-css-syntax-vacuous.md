# B671 — css-syntax.test.ts parses empty strings and can never fail
**Status:** ✅ FIXED 2026-12-22 — reads every sheet with fs; stray `}` seen red.
**Area:** client-v2/tests/css-syntax.test.ts
**From:** found during #670, 2026-12-22   **Depends:** #670

## Problem
`import.meta.glob(..., { query: '?raw' })` gives `''` for all 34 sheets under Vitest 5 (probed: every length 0), so
`postcss.parse` always succeeds. A broken sheet is caught only by `vite build`.

## Scope
1. Read the sheets through `ALL_SHEETS` / `source()` from `tests/css-sheets.ts` (parse the raw text, comments kept).

## Traps
- `css: true` in the Vitest config changes every other test; not needed.

## Done when
- A stray `}` in one sheet turns the test red, then green again after undoing it.
