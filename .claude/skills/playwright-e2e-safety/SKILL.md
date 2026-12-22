---
name: playwright-e2e-safety
description: "Safety rules for running Playwright/e2e tests against gomoku-vn's server: never touch the real user database, never speculatively (re)install browser binaries, and how to actually get an authenticated session in a script. Load before running 'npx playwright test', 'npm run test:e2e', starting server/index.js yourself for verification, or writing any Playwright script that needs a logged-in page."
compatibility: claude-code-only
---

# Playwright / e2e safety

## Never run against the real user database

`server/db/connection.js`'s `DB_PATH` defaults to `server/db/gomoku.db`, the user's own data. A plain `node server/index.js` reads and writes
it, and finished guest games add rows (`database.saveGame()`). `npm test` never touches it (`server/tests/setup/isolate-db.js`).

**Always set `GOMOKU_DB_PATH=<scratchpad>/x.db`** when you start the server yourself. A fresh file gets the full schema at boot.
1. Never restart, stop or reuse a server the user is running: spare `PORT`, own DB.
2. After the run (pass or fail) stop your server **by PID**, confirm the port is closed, delete the temp DB + `-wal`/`-shm`.
3. Never move, copy over or merge rows into `gomoku.db`. If a run did hit it, stop and tell the user which rows were written.

## Never run `npx playwright install` speculatively

Browser binaries live at `/run/media/ngmint/Data/Application/playwright/ms-playwright/` via `PLAYWRIGHT_BROWSERS_PATH` (set in
`~/.bashrc` and `/etc/environment`). `/etc/environment` only reaches shells whose session started
*after* it was set — a persistent tool/harness shell opened earlier keeps whatever it started with
and will NOT have picked it up. Don't assume propagation; check every time:

```
echo $PLAYWRIGHT_BROWSERS_PATH
```

- **Check before installing, never install as a "just in case" step**: `ls
  /run/media/ngmint/Data/Application/playwright/ms-playwright/` (or `npx playwright install --dry-run chromium`) to confirm the
  needed revision is already present. Running `install` in a shell where the env var hasn't
  propagated makes Playwright silently fall back to its default `~/.cache/ms-playwright/` and
  download a full second copy (~656MB) — this has happened before and had to be cleaned up
  manually. If `~/.cache/ms-playwright/` ever reappears, that's the signal it happened again.
- **If the var is empty in the shell you're about to use, don't install and don't ask the user to
  reboot** — just prefix the one command that needs it:
  `PLAYWRIGHT_BROWSERS_PATH="/run/media/ngmint/Data/Application/playwright/ms-playwright" node your-script.js`. This is a
  one-command workaround, not a persistent fix — check again in any *different* session.

## Browser revision vs Playwright version

`@playwright/test` is `^1.65.2`, which wants Chromium rev **1255** (`node_modules/playwright-core/browsers.json`); that
rev is in the shared store, so a bare `chromium.launch()` / `npx playwright test` works. Verified 2026-12-09.

After **any Playwright upgrade** compare the wanted rev with `ls /run/media/ngmint/Data/Application/playwright/ms-playwright/`.
If it is missing (error `Executable doesn't exist … -<rev>`), that is **not** a reason to install. Use the newest installed
full Chromium:

- Specs: `PW_CHROMIUM_PATH=<store>/chromium-<rev>/chrome-linux64/chrome npx playwright test --project=chromium`
  (`playwright.config.ts` maps it to `launchOptions.executablePath`).
- Ad-hoc scripts: `chromium.launch({ executablePath: '<same path>' })`.
- Or ask the user to install once, in a shell where `PLAYWRIGHT_BROWSERS_PATH` is set (see above).

## Starting the server for a browser pass (also in worktrees, which have no `.env`)

**The recipe is `e2e/README.md` § Recipe: copy the command from there** (temp DB, throwaway `JWT_SECRET`, `CORS_ORIGIN`, `AUTH_LIMITER_MAX`,
`PLAIN_HTTP_TEST=1`, `--require ./e2e/helpers/turnstile.cjs`), and run it with `run_in_background`. What goes wrong without each part:

| Symptom | Missing |
|---|---|
| Every page answers 503 "v2 is not built" | `npm --prefix client-v2 run build` (dist is git-ignored, so never in a fresh worktree) |
| You test old code | the build again after the edit: the server serves `client-v2/dist`, not `src` |
| `bad origin`, sockets never connect | `CORS_ORIGIN` = the exact origin (scheme, host, port) you open |
| Login never completes in WebKit | `PLAIN_HTTP_TEST=1` |
| Helpers or specs expect v1 markup and URLs | `E2E_UI=v2` on the Playwright side (unset still means v1, which no longer exists) |
| `POST /api/socket-ticket` 403 / challenge never ends | Turnstile fixture + `E2E_TURNSTILE=1` on the Playwright side |
| `playwright test` hits the user's server on :3000 | `PLAYWRIGHT_BASE_URL=http://localhost:<port>` |

Pages are at `/` (`/room?id=…`, `/#rooms`); `/v2/…` only redirects, and there is no `V2_ENABLED` flag.

## Authenticated pages need the cookie **and** `localStorage.gvn_user`

The session cookie is HttpOnly, so the client decides "signed in" from the `gvn_user` profile cache
(`GvnSession.hasBelievedSession()`, `client-v2/src/shared/js/session.js`). A raw `POST /api/auth/guest` alone leaves it unset: no socket
opens and the page shows its signed-out view.

- Specs: `authAsGuest` / `authAsMember` from `e2e/helpers/auth.ts` **before** the first `goto`; they set both.
- Ad-hoc scripts: do what the helper does (POST through `page.request`, then `addInitScript` that stores `body.user` as `gvn_user`), or
  drive `/login` → `#btn-guest`. Testing login itself: only the real UI counts.
- Two users = two browser contexts. One user in two tabs = one context.

## Ad-hoc passes: what the browser cannot do for you

- **Swipe or drag on touch:** CDP `Input.synthesizeScrollGesture` scrolls nothing in headless Chromium. Send `Input.dispatchTouchEvent`: touchStart, ~12
  touchMove 16 ms apart, touchEnd, all inside the viewport and off sticky bars. Mobile WebKit has no `mouse.wheel`: use `locator.tap()`.
- **Many finished games fast:** sign in through the browser, take the cookies, close the pages, then drive both users with `socket.io-client`. Each socket
  needs its own ticket: POST `/api/socket-ticket` with that user's cookie, the way `e2e/helpers/socket-ticket.ts` does (the helper itself always makes
  a new guest). Loop: both `room:ready` → `game:init` → the loser `game:resign` → `game:ended` → ready again. Send acked events with a payload
  object, or the ack never comes.
- **Going to a URL that differs only by its hash does not reload.** Add a throwaway query. Room ids contain `#`: `encodeURIComponent`.
- **Language:** the server renders Vietnamese unless the path starts with `/en` or the cookie `play3cr_lang=en` is set (`shellLang`). Check both when text length matters.
- A `fullPage` screenshot draws the fixed tab bar mid-page: an artifact, not a bug. Wait for transitions to end before a shot.
- iOS keyboard, `dvh` and audible sound cannot be checked here: report them as unverified.

**Seeding data beyond what the UI can practically create** (e.g. 20+ rows to prove pagination): use
a small `socket.io-client` script (not the browser) once to drive the real create/register/start
flow and get real, FK-valid ids, then bulk-insert only the remaining leaf-table rows directly via
`sqlite3`/`python3 sqlite3` using those ids. Fabricating the whole parent/child graph by hand to
satisfy FKs is much more work and easy to get subtly wrong against hydration logic
(`TournamentManager._hydrateTournament()` etc.) — let the server generate the parent rows.
