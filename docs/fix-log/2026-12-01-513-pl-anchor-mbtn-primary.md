# 2026-12-01 — #513 <a class="mbtn--primary"> text loses --c-on-brand on .pl pages
## Prompt
Do #513 (found by the #511 real-browser pass on ui/widget-system).
## Root cause
`.pl a { color: inherit }` (platform.css:18, specificity 0,1,1) beats `.mbtn--primary` (0,1,0) on an `<a>`.
dev had `.pl a.mbtn--primary` in platform.css; the widget-system move to components.css carried only
`.pl a.pbtn--primary` into the shared primary list, so puzzles-mine "Đăng puzzle mới" drew page ink on brand fill.
## Fix
components.css primary variant lists: add `.pl a.mbtn--primary` and `.pl a.mbtn--primary:hover`.
Other `<a>` variants checked: `.mtbtn`, `.mtbtn--quiet`, `.mback`, `.mseg__opt` already have `.pl a.` rules;
`<a class="pbtn">`/`pbtn--ghost` had no `.pl a.` rule on dev either (not a regression, not touched).
## Verification
- New test `client/tests/widget-system-css-regressions.test.js` (`.pl a.{pbtn,mbtn}--primary` keep --c-on-brand + hover): failed before, passes after.
- `features/widget-system/real511.js` (real server, throwaway DB): 12 /puzzles/mine failures (Zen 1.00, Bento light 2.46,
  Arena light 2.91, Arena dark 3.93) → 0 in 6 themes × desktop/phone. Remaining failures = #514 only (+ a flaky /tournament.html goto timeout).
- `npm test`: 301 suites, 5420 tests pass. cache-bust OK.
