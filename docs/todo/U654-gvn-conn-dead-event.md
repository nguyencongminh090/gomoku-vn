# U654 — Remove the dead `gvn:conn` event
**Status:** ✅ DONE 2026-12-22 (3 dispatches removed; client vitest + npm test pass), uncommitted
**Area:** client-v2/src/shared/js/socket-client.js (lines ~40, 325, 910), client-v2/src/shared/js/session.js
**From:** connection-banner restyle audit, 2026-12-19   **Depends:** —

## Problem
`SocketClient` dispatches `window` event `gvn:conn` ('connecting'|'connected'|status) but nothing in v2 listens
(rg over client-v2/src, public, standalone: only the 3 dispatch sites). The v1 full-screen lag overlay it drove is gone.
Comment at `_setStatus` still says it drives "the full-screen lag overlay (session.js)".
## Scope
1. Re-check with rg that no listener exists (incl. standalone/, tests).
2. Remove the 3 dispatches and the stale comment; run `node scripts/cache-bust.js --write`.
## Don't
- Touch the status pill (`.status-banner`) or `_setStatus` timing (#367 8 s delay).
## Why this way
Dead code removal; alternative (build a lag overlay) not asked. Knowledge notes: none.
## Done when
- rg finds no `gvn:conn`; `cd client-v2 && npx vitest run`; cache-bust verify OK.
