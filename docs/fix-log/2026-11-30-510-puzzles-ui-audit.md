# 2026-11-30 02:25 — #510 Puzzles UI audit fixes

## Prompt

Apply F1–F10 from the [Puzzles UI audit](../../ui-audit-2026-11-30.md).

## Root cause

Filter rendering replaced focused buttons. Result requests lacked a loading state and kept the previous heading and pager on failure. The mobile document inset covered only the header. Badge tints, track edges, long strings and prompt sizing missed their audit thresholds.

## Fix

Keep filter buttons mounted, restore focus when result controls disappear, clear stale results before loading, and provide a Clear filters action. Use the shared tab bar inset, wrap long text, and update the badge, progress, body and stone styles. F6 and F7 await copy approval under ui-fix.

## Verification

Kept Jest regressions for focus, loading, empty reset, failed pagination and stale responses. Cache-bust verification and isolated Chromium checks passed at 320px and 1366px across both modes. Browser zoom at 200% and a 34px emulated safe area passed. See the [fix results](../../ui-fix-2026-11-30.md).
