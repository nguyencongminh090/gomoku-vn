# 2026-12-24 15:23 — #694 Tournament undo toast does not wait for pointer or keyboard focus
## Prompt
"Work through the open TODO items" (#694)
## Root cause
The v2 list view ported v1's toast as a fixed 5 s `setTimeout`; v1's pause on pointer/focus and its
keyboard focus moves (`ba638961^:client/js/tournaments.js`) were not ported.
## Fix
- `client-v2/src/pages/tournament.tsx` `TournamentListView`: timer pauses on pointer or focus and resumes
  with the time left (min 1 s) once both have left; one `hideToast` also clears the hover flag.
- Keyboard mode (Tab/Enter/Space, reset by pointerdown, as v1): focus Undo after a registration, the row's
  register button (else its title link) after an unregistration.
- Detail page and `armPendingTimeout` (#693) untouched. Branch `fix/694-undo-toast-pause`.
## Verification
- `tournament-v1-guards.test.tsx`: #694 `test.fails` is now `test`, plus focus, hover+focus (both orders),
  Undo-click reset, keyboard and pointer registration cases; 108 pass, 6 expected fail. client-v2 build OK.
- Not verified: real browser (hover, touch, focus, screen reader).
