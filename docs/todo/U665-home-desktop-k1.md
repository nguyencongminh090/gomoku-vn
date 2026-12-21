# U665 — Desktop Home V5, K1 Mùa phượng
**Status:** ✅ DONE 2026-12-22. Desktop K1 in Vietnamese and English.
**Area:** client-v2/src/pages/home*, client-v2/src/assets/home, client-v2/tests, e2e/homepage.spec.ts
**From:** “Choose K1” · [decision](../../features/home-redesign-v5/edition-3/planning.md) · [mockup](../../features/home-redesign-v5/edition-3/home.html?k=1)   **Depends:** —

## Problem
The user selected K1 for a warmer desktop Home with one clear entry and a visible live pairing.

## Scope
1. Use K1 from 861 px, including both summer exposures, ink on paper, the invitation and stone-style arrow.
2. Preserve guest room entry, account and navigation actions, independent room and tournament returns.
3. Use Home data for the online count, featured pairing and expandable live list. Keep the empty state usable.

## Don't
- Leave mobile Home, server, board renderer, stones and game rules unchanged. Hourly history belongs to F657.

## Traps
The mockup uses local examples. Never ship sample players, hourly curves or simulated destinations.
Keep the tip over the empty fifth cell across viewport crops. The illustration is independent of live positions.

## Why this way
K1 combines the school notebook with a single filled action. See docs/knowledge/ui-ux/vbase-visual-principles.md.

## Done when
- Home jsdom and existing server tests pass. Check guest, member, resume, spectate and empty states in a real browser.
- Compare both themes with K1, including keyboard and reduced motion. Verify the 860/861 px boundary.

## Verification
- Jest 4,978 passed, client 590 passed, Home and shell 72 passed on rerun.
- Chromium 6 passed on isolated SQLite, including a live two-player game, guest spectator and resume.
- Both themes, reduced motion, keyboard, 860/861 px, empty feed and simultaneous returns (fixture).
- Server markup stays intact. The desktop invitation replaces the fallback on client mount.
