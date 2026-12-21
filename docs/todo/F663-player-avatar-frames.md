# F663 — Use the best settled global standing for player avatars everywhere
**Status:** ✅ DONE 2026-12-21
**Area:** rank-cache, player payloads, client-v2
**From:** [Player avatar frames](../../features/player-avatar-frames/planning.md), 2026-12-21
**Depends:** #662, #661, #439

## Scope
1. One of Top 1, 10, 100 or 500 by best current settled global rank across rules.
2. Include profile, Rankings regardless of filters, replay and every other player avatar.
3. Keep the fallback photo, identity privacy, rating labels and club logos intact.

## Reasoning
[Placement](../knowledge/ladder-placement.md) excludes provisional rows. Reuse the invalidated
rank cache and send an optional tier with player data. A lookup per picture repeats queries,
and a downloadable player directory adds unnecessary data. Never match by display name.
Check anonymous seats, missing photos, stale tiers after changes and image clipping.

## Done when
Server and jsdom tests, production build, cache hashes, desktop and mobile browser checks.

## Verification
4,978 Jest and 598 client tests passed, including global tiers, privacy, replay and live room updates.
Type checks, cache hashes and production build passed. Chromium at 390 and 1366 px verified scoped
Rankings and profile against a temporary DB plus replay with a fixture, including 24–148 px photos.
