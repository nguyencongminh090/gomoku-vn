# e2e (Playwright) — how to run on localhost

Read the `playwright-e2e-safety` skill first. The server has **no DB path override**
(`server/db/database.js` → `server/db/gomoku.db`), so a run must use a throwaway DB.

## Recipe
1. Port 3000 must be free (`ss -ltn | grep :3000`). Never kill a server you didn't start.
2. Move the real DB aside: `mv server/db/gomoku.db server/db/gomoku.db.pre-e2e` (+ `-wal`/`-shm` if present).
3. Start the server under test with a localhost origin and a roomy auth limiter:
   `CORS_ORIGIN=http://localhost:3000 AUTH_LIMITER_MAX=5000 PLAIN_HTTP_TEST=1 node server/index.js`
   - `.env` sets `CORS_ORIGIN` to the production domain → without the override every localhost
     socket is rejected (`Socket handshake rejected: bad origin`).
   - `PLAIN_HTTP_TEST=1` drops HSTS + `upgrade-insecure-requests` (server/config/csp.js `helmetOptions`). Without it **WebKit**
     rewrites every `http://localhost` request to https and fails the TLS handshake (login never completes, every room
     spec times out in `createRoom`). Chromium/Firefox exempt loopback. Never set it on a real deployment.
   - Default `AUTH_LIMITER_MAX` is 20 per window; the suite mints far more guests.
   - Outside the repo checkout (worktrees, no `.env`) set the SAME `JWT_SECRET` for the server **and** the `playwright test` process:
     `flood-protection` signs its own JWTs with `server/config.js` and otherwise fails with `AUTH_INVALID`.
   - Do **not** raise `MAX_ROOMS_PER_IP` — `leave-then-create-room.spec.ts` asserts the quota.
4. `npx playwright test --project=chromium` (one worker is the config default; rooms/guests all come from one IP).
   Playwright 1.65.2 wants Chromium rev 1255, which is installed. After an upgrade, if the installed revision ≠ the wanted one, do **not** `playwright install`;
   point at the existing binary: `PW_CHROMIUM_PATH=/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-<rev>/chrome-linux64/chrome`.
5. Stop the server, delete the throwaway DB (+ sidecars), move the real one back, compare its checksum
   with the one taken before step 2.

## v2 SPA (#599)
Known state 2026-12-10: chromium + firefox + webkit, both UIs: v1 186 passed / 6 skipped / 0 failed, v2 the same (skips are
Chromium-only mechanisms). One-off seen once on v2 firefox: `board-keyboard` guest login exceeded 30 s (not reproduced).
Seat both players with `sitBoth` (`helpers/room.ts`), not two bare seat clicks.
The same specs run against v2: build `client-v2` (`npm run build` there), start the server with `V2_ENABLED=true V2_ROOT=true`,
run Playwright with `E2E_UI=v2` (shims in `helpers/fixtures.ts`).

## Writing specs
- Log in with `e2e/helpers/auth.ts` (`authAsGuest`, `authAsMember`, `seedSession`). Auth is a cookie
  session (#68); the client guard reads `localStorage.gvn_user`. The old `gvn_token` /
  `gvn_display_name` keys are ignored (the server logs `invalid legacy token`).
- Raw `socket.io-client` probes authenticate with the session cookie: pass the guest response's
  `Set-Cookie` as `extraHeaders: { cookie }` (see `security-boundary.spec.ts`).
- Two sessions of the *same* user need two browser contexts (own cookie jars); logging in again
  through the first page's `request` would overwrite its cookie.
- Shell gotcha: `pkill -f "playwright test"` inside a bash command also matches (and kills) that
  shell. Kill by PID.

## Known state (2026-12-09)
All three projects (chromium, firefox, webkit), Playwright 1.65.2, isolated server with `PLAIN_HTTP_TEST=1` (`PORT=3102`, `GOMOKU_DB_PATH` temp file):
192 tests → **186 passed, 6 skipped, 0 failed** (17.6 min, measured on dev 4b316f52). The 6 skips are Chromium-only mechanisms, `test.skip` on
Firefox/WebKit (CDP network throttling in `game-optimistic-render`; `context.setOffline` not closing an open WebSocket in
`reconnect-banner` and `real-player-gameplay`). Earlier suspect firefox `board-keyboard.spec.ts` (failed once) passed in this run.

### Earlier state (2026-11-24, chromium only)
Chromium, isolated server (`PORT=3102`, `GOMOKU_DB_PATH=/tmp/…`, `CORS_ORIGIN`, `AUTH_LIMITER_MAX=5000`, `PLAYWRIGHT_BASE_URL`, `PW_CHROMIUM_PATH` if the revision differs),
56 specs: **56 pass** (6.0 min). Specs reach room actions via `goto('/index.html#rooms')` (`helpers/room.ts`
`ROOM_URL_WITH_ID`/`createRoom`/`joinRoom`/`sit`), `helpers/board.ts` `cellPosition`, `helpers/actions.ts` `act`/`confirmAct`, and `helpers/fixtures.ts` (auto-leaves rooms and closes any unclosed contexts on teardown). Sign in with a FRESH
page load (`authAsGuest/authAsMember` before `goto`); registering through the login UI and then `goto('#rooms')` on mobile stayed on home.

## Shoot script (#628): real-app shots + measurements for home
`node scripts/shoot-home.js [--out DIR] [--live N] [--port P] [--only in|out] [--quick]` starts `server/index.js` itself
(`V2_ROOT=true`, throwaway `GOMOKU_DB_PATH` in a temp dir, spare port 3123, needs `client-v2/dist` built), seeds N live games,
runs the matrix (in/out × light/dark × widths × vi/en × reduced motion × scroll states, then live 0), writes PNGs +
`report.json` (overflow, h1 count/lines, slide fit, contrast, running animations, console/network errors), and stops
the server by PID + deletes the DB. Never touches `server/db/gomoku.db`. `--quick` = 4 runs at 1440 (~1 min).
Seeded sockets send no `room:presence`, so their games end after ~2 min (cause not confirmed); the script re-seeds ≥45 s
apart (grace-room cap per IP). Other pages: add a matrix + measure fn beside `scripts/lib/measure-page.js`.
