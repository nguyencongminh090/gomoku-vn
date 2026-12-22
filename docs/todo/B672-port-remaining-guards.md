# B672 — Port the remaining v1 guards whose subject still ships
**Status:** OPEN
**Area:** client-v2/tests
**From:** #670 inventory, 2026-12-22   **Depends:** #670

## Problem
Tests for files that still ship were deleted by ba638961 and have no, or only partial, replacement. Names:
docs/todo/B670-deleted-tests.md § Partly covered and § Keep. The sprite gap is #673.

## Scope
1. One group per session: socket-client first (reconnect paths), then board.js, then CSS, then the rest.
2. Old source: `git show ba638961^:client/tests/<name>.test.js`. Drop cases that need v1 HTML or page scripts.

## Don't
- No product code changes; a red guard on current code becomes its own item.

## Traps
- CSS imports are empty under Vitest: read files with `tests/css-sheets.ts`.

## Done when
- Each kept name is ported, or marked obsolete with a reason; each ported guard seen red once.
