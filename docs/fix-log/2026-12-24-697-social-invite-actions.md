# 2026-12-24 15:38 — #697 Room invite on #notifs has no Accept / Decline
## Prompt
"Work through the open TODO items" (#697)
## Root cause
`Notifs` (client-v2/src/pages/social.tsx) rendered its own row, an unconditional `<a>`, for every
notification kind; the invite branch lived only inside the bell's `NotifRow`.
## Fix
- shell-ui.tsx: the invite branch of `NotifRow` is now the exported `RoomInviteRow` (markup unchanged);
  the bell uses it as before.
- social.tsx `Notifs`: `room_invite` rows render `RoomInviteRow`; states and requests stay in
  `answerRoomInvite` / `actionState`. Other kinds (challenge, DM included) remain links.
- "Locked room" in the todo: neither v1, the bell nor `RoomInviteService` has a distinct locked-room
  state; covered as locked buttons while pending and the 409 refusal shown in the row.
- Branch fix/697-social-invite-actions (off dev). No `?v=` change.
## Verification
- social-profile-settings.test.tsx: #697 guard now `test`, plus accept/pending, decline, 409, 404 cases
  (5 red before the fix) and a links-only boundary case (green before and after).
- That file + shell-social + shell-poll: 104 passed, 2 expected fail; client-v2 build OK.
- Not verified: real browser (row look inside the #notifs list, desktop and phone), full gate, e2e.
