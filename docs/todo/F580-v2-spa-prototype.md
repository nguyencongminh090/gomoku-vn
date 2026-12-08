# F580 — v2 SPA prototype: shell + rankings + room + multi-thread engine
**Status:** OPEN — built and measured on the PC 2026-12-09 ([results](../../features/v2-architecture/planning.md)); Chrome Android: isolation, engine, moves measured; Safari iOS waived by the owner (no device); pending: absence on route leave and v1 comparison on a phone, beacon report accepted, verdict
**Area:** new `client-v2/**` (or `web/`), `vite.config.*`, `server/index.js` (v2 serving behind a flag), `server/config/csp.js`
**From:** [features/v2-architecture § Order of work step 3](../../features/v2-architecture/planning.md#order-of-work), 2026-12-08   **Depends:** F572 ✅, F573 ✅

## Problem
A-lite needs proof before any v1 freeze: does a Preact + Signals SPA keep `crossOriginIsolated`, the multi-thread engine, multi-tab presence and phone performance at least as good as v1?

## Scope
1. Branch `feature/v2-spa` off `dev`; merge `dev` in weekly.
2. Scaffold Preact + Signals + Vite + TS + Vitest in a separate folder; v1 `client/` untouched. Served only behind an env flag/path on the PC (`dev.play3cr.win`), never on prod.
3. Shell: auth, i18n, persistent socket, presence, routing. Pages: rankings, room (board/clock outside Preact render loop).
4. `EngineManager` outside Preact per planning.md § Design (Web Locks, lease, dispose on route leave).
5. COOP/COEP on every v2 HTML response; test Cloudflare Analytics beacon.
6. Measure against § Prototype pass criteria; write results + bundle size + freeze-length estimate into planning.md.

## Don't
- Do NOT merge into `dev`/`main`, deploy to prod, or touch prod SQLite.
- Do NOT port other pages or freeze `client/` (step 4, after pass).
- Do NOT put board/clock animation or Rapfi WASM in Preact renders.

## Traps
- COEP is per document load: missing on one HTML response breaks the engine after SPA navigation.
- SPA catch-all must not swallow `/api`, `/socket.io`, `/og`, `/en/...`, `oauth-complete`, `offline`, `diagnostic`; keep #415 `:3001` listener.
- Clock code is coupled to `/diag` → `.claude/rules/diagnostic-page-sync.md`.

## Why this way
Owner Decision 2 (planning.md): prototype first, freeze only on pass. Real browser decides COEP vs beacon.

## Done when
- Each pass criterion measured on Chrome and Chrome Android with numbers (Safari iOS waived by the owner 2026-12-09); verdict pass/fail recorded in planning.md.
