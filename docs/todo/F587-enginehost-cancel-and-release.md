# F587 — EngineHost: cancel a running start(), give the lease back on dispose
**Status:** ✅ DONE 2026-12-09 — committed on `feature/v2-spa` (`b6805d64`). EngineHost `_gen` cancel token + `engine:release` (END.RELEASED, owner only); NoWorker, `v2:engine_release`, EngineDeps.emit removed. jest + vitest (81) + `tools/v2-browser-check.js --browser chromium` (41/41, incl. "leaving during load") pass.
**Area:** `client/js/engine/engine-host.js`, `server/socket/handlers/EngineHandler.js`, `client-v2/src/engine-manager.ts`, `server/v2/engine-access.js`
**From:** F580, 2026-12-09   **Depends:** F580 pass verdict

## Problem
v1 ends an engine by leaving the page, so `EngineHost` lacks two things an SPA needs:
- `dispose()` during `start()` does not stop it: the worker is created afterwards and stays.
- `dispose()` does not tell the server: the lease lives until the socket dies or the idle limit.
v2 works around both (`NoWorker`, `v2:engine_release`).

## Scope
1. Cancel token in `EngineHost.start()`; `engine:release {leaseId}` in `EngineHandler`, owner socket only.
2. Remove both workarounds from v2.
## Done when
- jsdom + server tests for both; `tools/v2-browser-check.js` still passes "leaving during load".
