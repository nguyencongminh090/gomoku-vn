# 2026-12-21 02:10 — #658 Desktop dock review
## Prompt
Fix the three findings from the Mock B comparison.
## Root cause
Bottom-anchored requests grew over the clocks. Seats stacked at 250px instead of 300px. Clock sizes followed dock width and Focus Mode added 10px extra padding per side.
## Fix
On ui/room-right-dock, room-dock.css reserves a scrollable row below centered clocks, drops decorative request icons on short screens and follows Mock B for stacking, clock scale and focus spacing. No timer or renderer changes.
## Verification
Kept Playwright checks in e2e/room-right-dock.spec.ts. Chromium at 1366×650 went from 20px overlap to 40px clearance with simultaneous draw and undo requests. Compared four desktop sizes in both modes.
Build, 4,976 Jest tests, 578 Vitest tests and 8 Chromium tests passed. Jest reported a worker teardown warning.
