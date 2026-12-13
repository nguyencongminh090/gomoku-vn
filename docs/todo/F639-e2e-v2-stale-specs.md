# F639 — 5 e2e specs fail on v2 (E2E_UI=v2, chromium), same before and after #638 4c
**Status:** ✅ FIXED 2026-12-13 (specs only; see fix-log)
**Area:** e2e/homepage.spec.ts, real-player-gameplay, room-ghost-viewers-cleanup, topnav-minimal-mobile (Pixel 5 + iPhone SE)
**From:** #638 4c browser pass 2026-12-13 (identical failures on baseline 52b3a6a0)   **Depends:** —

## Problem
- homepage: expects title `Chơi Cờ Caro Online miễn phí — Play3CR`; server sends `… Miễn Phí (Gomoku, Elo) — Play3CR` (unchanged by 4c). Stale spec.
- topnav-minimal-mobile: `waitForURL` timeout (10 s). room-ghost-viewers-cleanup: row still present after 60 s. real-player-gameplay: not read. Causes unknown.

## Scope
1. Fix homepage title expectation. 2. Find root cause of the other four (spec stale vs real v2 bug) before touching anything.
## Don't
- Don't change the SEO title to satisfy the spec.
## Done when
- `E2E_UI=v2 npx playwright test --project=chromium` passes (isolated DB, see e2e/README.md).
