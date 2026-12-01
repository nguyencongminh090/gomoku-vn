# B513 — <a class="mbtn--primary"> text loses --c-on-brand on .pl pages (ui/widget-system regression)
**Status:** ✅ FIXED 2026-12-01 (uncommitted, ui/widget-system)
**Area:** client/css/components.css (primary variant list), client/css/platform.css:18 (`.pl a { color: inherit }`)
**From:** #511 real-browser pass, 2026-12-01   **Depends:** ui/widget-system branch (not merged to dev)

## Problem
puzzles-mine.html `<a class="mbtn mbtn--primary">Đăng puzzle mới</a>`: text = page ink on brand fill.
Measured (Chromium, real server, throwaway DB): Zen dark/light 1.00:1, Arena light 2.91, Bento light 2.46, Arena dark 3.93.
Cause: `.pl a { color: inherit }` (0,1,1) beats `.mbtn--primary` (0,1,0). dev had `.pl a.mbtn--primary` in
platform.css; the widget-system move kept only `.pl a.pbtn--primary` in components.css. Present at HEAD 60f09d1d (before #511).

## Scope
1. Add `.pl a.mbtn--primary` (and :hover) to the components.css primary variant lists; check other `a.` variants.
2. Regression test in client/tests/widget-system-css-regressions.test.js.

## Done when
- features/widget-system/real511.js shows no primary-button text failure on /puzzles/mine in 6 themes; npm test passes.
