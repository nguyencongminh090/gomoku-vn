# 2026-12-21 02:49 — untracked: back-to-game and match-ready notices use the connection pill
## Prompt
"Làm luôn 3 thông báo đó": the last full-width strips (`.v2-return`) should look like "Kết nối lại…".
## Root cause
Same as the room-gone notice: 1ac2d99e restyled only `#status-banner`. "Kicked from the room" already goes through
`notice`, so c6bb3fc4 covers it; production still ran the old build.
## Fix
- `app.tsx`: connection, back-to-game, match-ready and room-gone pills share one stack (`.v2-pills`), so they never
  overlap; this replaces the fixed offsets of c6bb3fc4. The stack stays the first shell node (the SSR shell is reused).
- In a live room nothing covers the board: over the top bar on desktop, its own row on phones.
- Phone with the DM drawer open: the stack moves to the top, away from the DM input.
- Desktop home hides the back-to-game pill (its own card shows the game); phones hide that card, so the pill stays.
## Verification
`shell-social.test.tsx` (failed before). Chromium at 1280, 390 and 320 px: leave a live game, return by the pill, a real
kick, both pills at once; `tournament-auto-queue-direct` with the casual player on desktop and phone.
