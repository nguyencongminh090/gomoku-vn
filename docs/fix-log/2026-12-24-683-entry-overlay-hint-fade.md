# 2026-12-24 13:42 — #683 Room entry overlay lost the slow-network hint and the fade-out
## Prompt
"do #683"
## Root cause
The v2 port of room.html/room-socket.js kept the CSS but rendered the overlay as `{!r && …}`: no `.game-overlay__slow` line, and unmounted at once so `.leaving` was never applied.
## Fix
client-v2/src/pages/room.tsx: `EntryOverlay` adds the `conn.lagging` line and keeps the overlay as `.leaving` until animationend (300 ms timer fallback). Branch fix/683-entry-overlay-hint (off dev).
## Verification
Guard in tests/page-load-guards.test.ts is now `test`; new behaviour test in tests/room-store.test.tsx. client-v2 suite 1309 passed, 9 expected fail, 2 skipped; build OK. No real-browser pass.
