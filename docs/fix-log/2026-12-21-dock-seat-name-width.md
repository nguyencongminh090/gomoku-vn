# 2026-12-21 02:49 — #658 Own-seat name too narrow in the narrowed room dock
## Prompt
CI on dev failed after the dock was narrowed, which blocked a deploy.
## Root cause
04384d97 caps the dock at 30vw. At 1440 px each seat card is 200 px wide, so the own-seat name next to the ✕ got
94.5 px; `slot-card-stand-inline-touch-target.spec.ts` (#143) requires at least 100.
## Fix
`room-dock.css`: the seat card column gap goes from 12 to 8 px, the value the compact dock already uses.
## Verification
That spec failed before and passes after; `room-right-dock` and `seatcard-long-names` specs pass (Chromium).
