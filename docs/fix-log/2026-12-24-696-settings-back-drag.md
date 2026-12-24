# 2026-12-24 15:44 — #696 Settings floating back button cannot be dragged
## Prompt
"Work through the open TODO items" (#696)
## Root cause
The v2 port of /settings rendered the back button as a plain `Link`; v1's `makeDraggable` (settings-page.js) was never ported, so only its CSS shipped.
## Fix
- `client-v2/src/pages/settings.tsx`: `makeDraggable` ported from ba638961^, mounted by `BackToRoom`, listeners removed on unmount.
  The drag-release click is cancelled in the capture phase so `Link` skips it. CSS untouched; no `?v=` bump.
- Storage is `sessionStorage` `gvn_back_pos` as in v1 (place kept for the tab session, not across browser restarts).
- Deviations from v1: tab bar height read without the `offsetParent` test (null for a fixed element, so v1 ignored the bar);
  resize keeps the saved side; a drag with no following click no longer swallows the next keyboard activation.
- Branch `fix/696-settings-back-drag` (off dev).
## Verification
- #696 tests in `social-profile-settings.test.tsx` (guard now a plain `test`): 12 failed before the fix; tap/broken-value cases
  are preservation tests and passed before. Second-finger and detail-0 cases added after review. File 100/100, build OK.
- NOT verified: real browser, touch drag / pointer capture, layout against the real nav and tab bar (jsdom has no layout).
