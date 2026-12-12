# F571 — V2 architecture: A-lite (Preact SPA + Vite + TS + Zod; keep Express + SQLite)
**Status:** ✅ CLOSED 2026-12-12 — steps 1–4 done (F572–F604 all closed); v2 SPA live at `/` on prod since 2026-12-10 (V2_ROOT on, dry run + on/off rollback rehearsed in F599); feature/v2-spa merged to dev. Not verified here: Firefox/real-phone pass (F600, owner accepted).
**Area:** `client/**`, `server/index.js`, `server/routes/**`, `server/socket/**`, `ops/vps/update-gomoku.sh`, `package.json`, `vite.config.*`
**From:** user request + [features/v2-architecture](../../features/v2-architecture/planning.md), 2026-12-07   **Depends:** F572, F573

## Problem
> Original request: "use React/Preact + Vite + Fastify + Drizzle + PostgreSQL — Dựng kiến trúc v2. Điều này sẽ làm trong branch độc lập với dev, và tách nhánh từ dev (không lấy main vì main chậm hơn)"

After two independent reviews ([Claude](../../features/v2-architecture/planning.md#review-claude-2026-12-07), [Gemini](../../features/v2-architecture/planning.md#review-gemini-2026-12-07)), owner chose **A-lite (2026-12-07)**: solve v1's real UI/typing scale debt (52.5k LOC Vanilla MPA across 20 pages, socket/shell teardown on page nav, untyped API/socket payloads) on an isolated branch while avoiding unmotivated PostgreSQL/Fastify rewrite risk.

## Scope (parent; details in [planning.md § Owner Decision 2](../../features/v2-architecture/planning.md#owner-decision-2-2026-12-07--tabs-presence-engine-order-of-work))
1. ✅ On `dev`: F572 room attachment, then F573 same-session multi-tab.
2. ✅ On `dev`: Zod at REST/socket boundaries + `checkJs`/JSDoc (F579, F581–F585; server stays JS).
3. ✅ On `feature/v2-spa` off `dev`: prototype (F580, passed; Safari iOS waived) + F586, F587, F589, B590; merge `dev` in weekly.
4. Active (`client/` features frozen 2026-12-09; stop date set after F591+F592): F591–F598 port remaining pages + room on `feature/v2-spa`; F599 build/deploy/cutover with switch back to old `client/`.

## Don't
- Do NOT branch from `main`, merge incomplete v2 into `dev`/`main`, or touch prod SQLite.
- Do NOT migrate to PostgreSQL/Drizzle or Fastify in F571 (PG stays gated on `#174` triggers).
- Do NOT freeze v1 before the prototype passes.
- Do NOT put board stone/clock animation or Rapfi WASM inside Preact render loops.

## Traps
- COEP is fixed per document load: send COOP/COEP on every v2 HTML response, or the multi-thread engine fails after SPA navigation.
- `update-gomoku.sh` runs `npm ci --omit=dev` while `vite` is a devDependency: build on the PC, tie the artifact to the commit hash, and make deploy refuse a mismatch; never ship stale `dist/` (#109).
- 152 client jsdom tests (26.4k LOC) are bound to Vanilla DOM and must be replaced/ported alongside SPA views.
- SPA catch-all must NOT swallow `/api`, `/socket.io`, `/og`, `/en/...` SEO `<head>`, `/oauth-complete.html`, `/offline.html`, `/diagnostic.html`, or COOP/COEP isolated pages; keep `#415` direct `:3001` listener intact.
- Clock sync & `/diag` parity (`.claude/rules/diagnostic-page-sync.md`) and `GRACEFUL_DRAIN=1` must survive unchanged.

## Why this way
A-lite gets the real wins (persistent SPA shell, Vite bundling, TS + Zod contracts, clean repo seam) on an isolated branch while skipping ~429 sync→async DB rewrites, PG `READ COMMITTED`/in-RAM re-entrancy races, DB cutover/rollback risk, and extra PG RAM on the 2 GB VPS. Rejected: full 4-layer A (PG/Fastify unmotivated at 4.8 MB / 117 users), incremental MPA B (owner prefers full SPA shell + clean branch). Refs: `docs/knowledge/vps-production-topology.md`, `features/platform/planning.md` (#174), `docs/todo/F524-continuous-wal-offsite-backup.md`.

## Done when
- Prototype pass criteria met; v1 freeze length signed off before step 4.
- v2 UI layout the same as v1 (owner requirement 2026-12-10, F604).
- Full parity on the v2 branch: backend + frontend tests, Playwright E2E, `ws-check.js`, capacity test, VPS dry run, rehearsed switch back to v1.
