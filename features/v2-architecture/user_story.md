# V2 Architecture — User Story & Hard Constraints

Related: [planning.md](planning.md) · [architecture-layers.md](diagram/architecture-layers.md) · [request-realtime-flow.md](diagram/uml_diagram/request-realtime-flow.md) · [F571](../../docs/todo/F571-v2-architecture-react-fastify-drizzle-pg.md)

## Actors
- **Players (web & mobile PWA):** play Gomoku/Renju/WALL & PORTAL in real time, join tournaments, chat/DM, browse clubs, puzzles, rankings.
- **Maintainer / Developer:** iterates on full-platform features safely with typed contracts, fast tests, and predictable deploys.
- **VPS Operator (`play3cr.win`):** runs the platform reliably within VPS resource limits with safe backup/restore and minimal downtime.

## Stories
1. As a **developer**, I want REST and socket payloads checked by **Zod**, and typed code (TypeScript in the client, `checkJs`/JSDoc on the server), so contracts are safe to refactor.
2. As a **developer**, I want a component-driven SPA so shared state (auth, presence, notifications, DM, clubs, tournaments) stays consistent without manual DOM wiring.
3. As a **player**, I want to move between pages without losing my connection, and to open several tabs in my browser without being kicked from my game.
4. As an **opponent**, I want a player who leaves the game page to count as absent after the grace period, so I do not wait for someone who is gone.
5. As a **player**, I want the multi-thread engine wherever the device supports it, and board, clock and reconnect at least as good as v1.
6. As an **operator**, I want an automated, commit-tied client build and a fast switch back to the old client.

## Hard Constraints
- **Stack:** keep Express + `better-sqlite3`. PostgreSQL waits for a measured #174 trigger; no Fastify or Drizzle.
- **Branching:** SPA work lives on an independent branch off `dev` (not `main`). Shared server groundwork (F572, F573, Zod) goes to `dev`.
- **Multi-thread engine is mandatory:** all v2 HTML is cross-origin isolated (COOP + COEP). It outranks Cloudflare Web Analytics. Single-thread is only a fallback.
- **Sessions:** several tabs per browser session; another device still evicts the old session.
- **Gameplay isolation:** board rendering, optimistic stones, clock sync and the engine stay outside framework render loops.
- **Production parity:** preserve CSP, the Cloudflare Tunnel + CloudFront/Caddy direct WS route (#415), SEO/i18n (`/en/...`, OG images, sitemap), `/healthz` + `/readyz` + metrics, graceful drain.
- **No data migration:** same SQLite database; schema changes stay compatible with v1 until v1 is retired.
- **Resource fit:** runs on the current 2 vCPU / 2 GB VPS.
