# gomoku-vn settings for the `ux-audit` skill (read this instead of stack discovery)

- **URL:** local `http://localhost:3000` (`PORT` env, default 3000; `npm run dev:stable`). Live domain is the deploy behind Cloudflare Tunnel — audit it only if the user names it.
- **Before starting the server yourself:** follow `playwright-e2e-safety` (throwaway `GOMOKU_DB_PATH`). Never restart a server the user already runs.
- **Auth:** see `playwright-e2e-safety` § Authenticated pages (a cookie without `localStorage.gvn_user` counts as signed out).
- **Pages:** every route in `client-v2/src/router.ts` `PATHS`, plus `standalone/` (oauth-complete, offline, diagnostic). Room and tournament match need a session; other pages have a signed-out view worth auditing too. Skip `*-mockup.html`.
- **Needs 2 sessions:** room play, draw/undo/swap2, tournament match, spectator — use two browser contexts.
- **Viewports:** skill default (375/768/1024/1280/1440). Mobile room layout and the board grid are the regression areas (`docs/knowledge/mobile-layout-zen-ui.md`, `board-svg-pixel-grid.md`).
- **Allowlist:** `.audit/config.yml` (empty — add noise only after proving it is not a bug).
- **Evidence/report:** `docs/audits/<date>/`, report `docs/audits/ux-audit-YYYY-MM-DD.md`. Findings become `docs/todo/` items, not direct fixes (CLAUDE.md rule 1).
- **Ground in:** `docs/knowledge/ui-ux/INDEX.md` (heuristics, a11y, responsive) — cite the note per finding.
