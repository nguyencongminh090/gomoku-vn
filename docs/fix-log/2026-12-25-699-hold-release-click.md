# 2026-12-25 05:46 — #699 club chat: lifting the finger after a hold could fire a sheet action
## Prompt
"do #699" (the pending phone-width browser pass).
## Root cause
The hold opens a modal sheet while the finger is still down, so the click from lifting it is hit-tested on the sheet.
`Sheet` ignored that click only on the backdrop; an item under the finger (Edit, Report, Delete) fired. v1 had the same gap.
Expected on real phones (not measured): a lift between 450 ms and the OS long-press delay, after which no click is sent.
## Fix
- `club-msg-actions.tsx` `Sheet` `held` (only the action sheet opened by hold / contextmenu): until a press starts inside
  the dialog, a pointer click (`detail > 0`) is swallowed in the capture phase; keyboard activation (`detail` 0) passes.
  Sheets opened by a click (⋯, delete, report, poll) are not guarded, so assistive-tech clicks work there.
- Branch `fix/699-hold-release-click` off dev. No CSS / shared change, no `?v=` bump.
## Verification
- `club-guards.test.tsx`: new "lifting the finger" test, failed before the fix, passes after.
- New `e2e/club-message-actions-phone.spec.ts` (Chromium, 360x640 + 390x844 + desktop menu): 5/5 on an isolated server; 3 more runs as CI
  runs it (no `SHOT_DIR` / `--timeout`, 2 CPUs) 5/5 each.
  Every hold in it lifts into a click (headless has no OS long-press); before the fix an item fired.
- Gate: cache-bust OK, typecheck, client build, vitest 1801 passed / 2 skipped, jest 5015 passed.
- Not verified: physical phone (Android / iOS long-press and callout), on-screen keyboard, Android Back, TalkBack /
  VoiceOver activation inside a sheet; e2e in Firefox / WebKit (the spec skips them).
