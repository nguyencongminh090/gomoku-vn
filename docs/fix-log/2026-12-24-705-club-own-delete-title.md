# 2026-12-24 15:18 — #705 club chat: deleting my own message used the "someone else" title
## Prompt
"Work through the open TODO items" (#705)
## Root cause
The delete dialog in `client-v2/src/club-chat.tsx` always rendered `clubs.delete_title_other` with the author's
name; only the warning line below it branched on `delMsg.mine`. v1 asked `clubs.confirm_delete_message`.
## Fix
`club-chat.tsx` delete dialog: title is `clubs.confirm_delete_message` when `delMsg.mine`, else
`clubs.delete_title_other`. Both keys already exist in vi and en; no shared file or `?v=` change.
Branch `fix/705-club-own-delete-title` off `dev`. Dialog focus and the menu (#699) left alone.
## Verification
`client-v2/tests/club-guards.test.tsx`: the #705 `test.fails` is now `test` (fails without the fix, passes with it);
the other-author title stays covered by the staff-delete test. File: 68 passed, 6 expected fail. `npm --prefix client-v2 run build` OK.
Not verified: real browser, e2e, full gate.
