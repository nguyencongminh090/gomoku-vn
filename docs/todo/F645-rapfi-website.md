# F645 — Integrate Rapfi into the website for Accuracy Check
**Status:** OPEN · [Accuracy v2 local verification](../../features/rapfi-engine/p5-verification.md#release-preparation). Owner accepts scoring provisionally. Revalidate when data suffice. [GPL scope approved 2026-12-15](../../tools/accuracy-source.md#scope-decision--approved-2026-12-15). Repackaged, source route built 2026-12-15. vn2telex attribution done. Package dcb888e6851d published on production 2026-12-15 (7d32bcd9), Tunnel check passed. Engine 72b5777a56c7 enabled on production 2026-12-15 on the owner's request. A signed-in run there is not verified yet.
**Area:** `server/engine/`, `server/v2/engine-access.js`, `server/routes/engine-files.js`, `client-v2/src/`
**From:** [Rapfi roadmap](../../features/rapfi-engine/planning.md), 2026-12-14   **Depends:** F644 (done), non-scoring workflow approved 2026-12-14

## Problem
P4 runs Rapfi and libgomo in a browser Worker. The website still needs workflow permissions,
download controls and a way to check a completed game. Accuracy Check is the first Normal feature.

## Scope
1. Implement the [P5 access matrix](../../features/rapfi-engine/p5-access-release.md) for sockets and HTTP.
   Allow signed-in, unlocked accounts to check any public completed game, including another player's.
   Enforce the live human game restriction across tabs and tournaments. Keep Lab access separate.
2. Bind downloads and jobs to the authorized session, game, build and variant. Use fresh build URLs,
   no-store and memory-only assets. Revoke access, terminate Workers and discard late results on lease end.
3. Implement [Accuracy v1](../../features/rapfi-engine/accuracy-check.md#accuracy-v1) using consecutive fixed-budget winrate loss.
   Keep minimax tactical checks and independent validation separate from implementation.
4. Add Accuracy Check to the v2 completed-game view. Offer Fast, Medium and High with either Time
   (5/30/60 s) or Nodes (5M/10M/50M) per move. Have the server issue bounded jobs from the game record.
5. Show player and move Accuracy, coverage, bounds, both graphs, preset, duration and engine version.
   Keep the last result locally per account and game. Defer labels and difficulty adjustment.
6. Prepare the P5 source package and verify both builds, licenses, model rights and a clean rebuild.

## Don't
- Leases and publication were approved by the owner 2026-12-15. Defer Pro analysis, AI opponent (#407), hints and puzzles.
- No VPS searches, server result storage or use of scores for ratings, moderation or cheat detection.

## Traps
[Unknown or unsupported rules](../fix-log/2026-12-14-645-recorded-rule.md) allow replay viewing only. Never infer Freestyle for Accuracy.
P4 caps searches at 5M nodes and sends both limits. Check higher presets and long runs against deadlines,
quotas and lease expiry. Distinguish early stops from completed budgets. See [Swap2 actor design](../../features/rapfi-engine/swap2-opening-record.md) before changing attribution.

## Why this way
Keep early stops separate from full budgets per [measurement guidance](../knowledge/engineering-method-lessons.md). Reuse P4 client searches and server authorization per [session guidance](../knowledge/auth-session-oauth.md).

## Done when
- Backend tests cover the P5 matrix, invalid targets, revocation, stale events and per-move limits.
- jsdom and real-browser tests on both builds cover presets, graphs, cancellation, retry, logout and account
  switching. Failed runs preserve the previous result. A fresh lease downloads fresh assets.
- Record source verification and any outstanding release blockers. Default access stays off.
