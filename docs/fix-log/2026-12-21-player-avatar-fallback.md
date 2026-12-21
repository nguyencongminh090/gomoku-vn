# 2026-12-21 11:40 — #659 Player avatar fallback
## Prompt
Do #659
## Root cause
Several player views generated initials independently. Lobby background images could fail silently.
The profile's club tiles also used the shared avatar component.
## Fix
On fix/player-avatar-fallback, player-avatar.tsx shares a neutral silhouette and guarded error handling
between Preact and the lobby HTML renderer. Lobby errors are captured on the persistent panel.
Kept player names, photo URLs, rank frames and club tiles intact. Vite hashes the SVG.
## Verification
Regression tests cover the roster, preview, room seats, pop-up, profile, spectator chat and admin preview.
Build and cache verification passed. Separate runs passed 593 Vitest and 4976 Jest tests
after two failures under concurrent load. Jest warned about worker teardown.
Chromium with temporary SQLite, missing photos, intercepted WebP and 404 responses at 1366 and 390 px.
Images filled the same centered boxes in every state. Seats measured 24/28 px, roster 28 px,
pop-up 56 px and profile 148/76 px. Upload processing was unchanged and outside the browser check.
