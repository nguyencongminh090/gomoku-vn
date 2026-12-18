# F653 — Slow network performance
**Status:** ✅ DONE 2026-12-19 — [measurements and test results](../fix-log/2026-12-19-653-slow-network.md)
**Area:** SPA assets, dashboard and shell API, game and tournament recovery
**From:** [slow-network](../../features/slow-network/planning.md), 2026-12-19

## Problem
Redundant startup requests and repeated compression compete with game traffic. Resync sends verbose histories. A lost move broadcast wastes time even after a successful ack.
## Scope
1. Precompress immutable JS/CSS on build. Keep normal Express compression as fallback.
2. Bound live card work and reduce member startup requests.
3. Compact opt-in snapshots and use the ack count to detect missing updates.
## Don't
- Change game rules, timer semantics, auth, DB storage, transport order or the live deployment.
## Traps
- Keep exact board cells, nonalternating moves and timer fields. Old tabs lack a decoder.
- Refresh notifications after socket admission to cover the handshake gap.
## Why this way
- docs/knowledge/static-assets-caching-csp-build.md and docs/knowledge/realtime-reliability-resync.md.
- Avoid compressing every WebSocket move. A complete snapshot can recover any gap without a delta baseline.
## Done when
- Backend, jsdom, Chromium packet loss and reconnect checks pass. Compare transferred bytes on a throttled cold load.
