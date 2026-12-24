# 2026-12-24 15:42 — #700 club poll sheet lost the v1 editing and validation
## Prompt
"Work through the open TODO items" (#700)
## Root cause
The v2 port (client-v2/src/club-chat.tsx) rewrote the B479 sheet as a small inline form: the whole slash argument went
into the question, and reorder/remove, Enter handling, client validation, the summary and the counters were never ported.
## Fix
- New client-v2/src/club-poll-sheet.tsx: v1 markup (`dialog.cb-sheet` through the #699 `Sheet`), slash split, move/remove
  with focus, Enter in options, per-field errors + summary, duplicate rule as server `validatePoll`, counters.
- `Sheet` takes an extra class; `act` (pages/club.tsx) takes `onError` so the server text also shows inside the modal.
- Kept from v2: the preview markup and the add button hidden at six. No CSS, i18n or server change; no `?v=` bump.
- Branch fix/700-club-poll-sheet, off dev.
## Verification
- club-guards.test.tsx: #700 guard is now a plain test, plus a "#700 poll sheet" block (incl. parity with `validatePoll`);
  seen failing before the fix. The preview guard now fills six options, since blanks are no longer sent.
- club-guards + clubs vitest files and the client-v2 build pass. jest and e2e not run.
- Not verified: real browser (layout at phone/desktop widths, keyboard, IME, screen reader), jsdom stubs the modal dialog.
