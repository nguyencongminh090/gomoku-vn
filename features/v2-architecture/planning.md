# V2 Architecture — Planning & Open Questions

Related: [user_story.md](user_story.md) · [architecture-layers.md](diagram/architecture-layers.md) · [request-realtime-flow.md](diagram/uml_diagram/request-realtime-flow.md) · [F571](../../docs/todo/F571-v2-architecture-react-fastify-drizzle-pg.md)

> **Current plan: [Owner Decision 2](#owner-decision-2-2026-12-07--tabs-presence-engine-order-of-work) at the end.** Everything above it is history; where they differ, the last section wins.

## Open Questions (original; current status in Owner Decision 2)
1. **Frontend framework:** **React + Vite + Zustand** (full ecosystem, SPA/hybrid shell) vs **Preact + Vite + Signals** (smaller bundle, MPA islands)?
2. **Frontend routing model:** Full SPA (single shell, instant page transitions + Fastify serves SEO `<head>` per route) vs Vite multi-page (MPA)?
3. **VPS sizing:** Stay on **2 vCPU / 2 GB RAM** (requires tight PostgreSQL memory tuning) or upgrade to **4 GB RAM** for v2?
4. **Realtime scaling in v2:** Keep single-process in-RAM rooms initially (same as v1), or introduce **Valkey/Redis + `@socket.io/redis-adapter`** in v2?
5. **Branch name & sync cadence:** Confirm branch name (e.g. `feature/v2-architecture` off `dev`) and whether v1 `dev` bugfixes should be periodically merged in or ported manually.
6. **Test runner:** Migrate Jest → **Vitest** alongside Vite/TypeScript, or keep Jest?

## Proposed Sequencing (superseded: original full-rewrite plan)
1. **Stage 0 — Lock decisions & scaffold branch:** Resolve questions above, branch off `dev`, set up TypeScript + Fastify + Drizzle + Vite workspace skeleton and CI/test runner.
2. **Stage 1 — Data layer (Drizzle + PostgreSQL):** Define Drizzle schema matching current SQLite tables/constraints/indexes, write versioned migrations, build & rehearse SQLite → PostgreSQL migration + integrity verifier on a production backup snapshot.
3. **Stage 2 — Backend core (Fastify + Socket.io + Zod):** Port config, security plugins (Helmet/CSP, COOP/COEP, CORS, rate-limit, originGuard), auth/OAuth/session, health/metrics, and Socket.io attachment (`fastify.server`).
4. **Stage 3 — Backend domains:** Port REST routers (15+ modules) and socket handlers (rooms, timers, tournaments, Rapfi engine leases, presence, DM, notifications) with full unit/integration tests.
5. **Stage 4 — Frontend v2 (React/Preact + Vite):** Build shared shell (auth, i18n, notifications, DM, presence), port platform pages, integrate isolated board/clock/WASM engine modules, preserve SEO/OG routes.
6. **Stage 5 — Ops, cutover & verification:** Update `ops/vps/` scripts (`vite build`, PostgreSQL backup/restore, tuned `postgresql.conf`), run Playwright E2E + `ws-check.js` + capacity test + staging rehearsal before production cutover.

## Review (Claude, 2026-12-07)
Reviewer opinion, not an owner decision. Verdict: **not ready for Stage 0**. The sections above are unchanged.

### Blockers
1. **PostgreSQL has no recorded need.** #174 ([platform planning Q8](../platform/planning.md)) kept SQLite: ~25× write headroom on an assumed load. Its re-evaluate triggers: >50 game-ends/s sustained, multiple server processes, DB >~10 GB, leaderboard joins beyond `ratings`+`users`. None is known to have fired. F524 (2026-12-03) rejected Postgres as overkill at 4.8 MB / 117 users. `data-storage-selection.md`, cited by F571, says keep one store while it meets needs. If the driver is types/maintainability, say so and explicitly supersede #174.
2. **Sync→async DB rewrite is missing.** ~319 `.prepare(` and 44 `.transaction(` calls in `server/` (scripts included, tests excluded) are synchronous; on PG they and their callers become async. New races follow: `ClubService.js` `createClub` counts clubs, then inserts; two parallel requests can both pass at PG's default READ COMMITTED. Needs a lock/constraint/isolation rule and concurrency tests.
3. **Branch drift.** Last 30 days on `dev`: 281 non-merge commits touching `server/` or `client/`, 20 new migrations. Q5 must be settled first, plus a v1 feature-freeze point and a stop criterion.
4. **No cutover/rollback plan.** Once PG takes writes, going back to SQLite loses them. Define the write freeze, the point of no return and the handling of new data; add rollback to F571 "Done when".
5. **Test cost not estimated.** 361 test files, ~70.8k lines; ~102 server test files reference the DB, isolated today by a temp SQLite file. Needs a PG isolation scheme per Jest worker.
6. **Deploy/ops gaps.** Production serves `client/` unbuilt (#109). `update-gomoku.sh` runs `npm ci --omit=dev` and Vite is a devDependency, so adding `vite build` alone fails. `vite.config.js` lists 13 of 20 pages (admin and puzzle pages missing). The `?v=` cache-bust rule, 12 h backup, `verify-backup.js` and restore drill all need replacements.

### Options
| | Approach | Gain | Cost |
|---|---|---|---|
| A | Rewrite all four layers on a separate branch (this plan) | One consistent new stack | All six blockers |
| B | Step by step on `dev`: TypeScript + Zod → Drizzle on SQLite → Preact per page → Fastify; PG only when a #174 trigger fires | Most of the typing benefit; each step ships and rolls back alone | Mixed styles for a while; still needs a build step; changes the owner's "independent branch" request |
| C | Keep #571 as an idea, no code | No cost or production risk | Maintainability unchanged |

**Opinion:** C is sound now: nothing found forces a migration. If maintainability starts to hurt, reopen as B, starting with one small typed module, rather than A.
Checked in source: Drizzle's better-sqlite3 driver is synchronous, transactions included, so B avoids blocker 2. Drizzle has no table definition shared across dialects, so a later PG move still rewrites the schema and goes async.
If A is chosen anyway: Preact, MPA, single process without Redis, keep Jest; measure RAM on the VPS before deciding on an upgrade.

### Doc corrections to make if the plan goes ahead
- `request-realtime-flow.md`: games are saved at game end, not per move; current events are `game:move2` / `game:moved2`.
- F571 has 4 phases, this file has 6 stages: keep one list. F571 "Incremental" describes a parallel rewrite with one cutover.
- Too large for one todo: keep #571 as parent, one item per stage.

## Review (Gemini, 2026-12-07)
Independent second review of F571 and Claude's review. Verdict: **recommend C now** (keep as an idea; if reopened for maintainability later, prefer a narrower **B** without Fastify or Drizzle/PG).

### Check of Claude's 6 blockers (re-measured on `dev` `0ac5d245`)
1. **No PG need — AGREE (with nuances).** `F524:22,27` records 4.8 MB / 117 users / 2,952 games (2026-12-03); `#174` (`platform/planning.md:21-32`) measured 112–150 game-ends/s (~25× assumed peak). Headroom isn't even maxed: `server/db/connection.js:33-40` never enabled `#174`'s `synchronous=NORMAL` (still default `FULL`), while `RatingService.js:315-373` already queues rating batches and `slow-query.js` times every query. *Nuances:* `server/db/rankings.js:52-68,144-153` and `ClubService.js:406,422` now join `club_members`/`clubs` with `ratings` (structurally tripping `#174`'s 4th trigger, though sub-ms at 117 users); `data-storage-selection.md:68` targets polyglot persistence rather than SQLite-vs-PG. No measured evidence justifies PG now or within ~1 year.
2. **Sync→async DB rewrite — AGREE (larger & subtler than Claude stated).** Re-measured in `server/` (excl. `tests/`): **319** `.prepare(` (32 files) **+ 110 `stmt(`** cached-statement calls Claude missed (`connection.js:87`: 33 `tournaments.js`, 20 `profiles.js`, 17 `users.js`, 14 `rankings.js`, 11 `games.js`, 9 `page-meta.js`, etc.) = **~429 sync query sites**, plus **44** `.transaction(` (16 files), **67** `.exec(` (19 files), and SQLite-specific SQL/errors (`12` `INSERT OR`, `json_each` `rankings.js:167`, `COLLATE NOCASE` `profiles.js:36`, `SQLITE_CONSTRAINT` `routes/auth.js:653`). Verified `ClubService.js:162-184` (`createClub`): `countUserClubs >= 3` then `INSERT` races under PG `READ COMMITTED` and cannot be enforced by a `UNIQUE` index (same pattern in `join:292`, `approve:328`, `invite:360`). Worse: non-transactional check-then-act (`updateClub:186`, `deleteClub:227`, `leave:315`, `remove:345`) and in-RAM state machines (`TournamentManager.js:1727` `"One synchronous assignment pass"`, 20 `database.*` calls; `TournamentHandler.js:146-182` sync-tick coalescing; `routes/auth.js:639`) rely on single-tick JS atomicity — adding `await` creates JS re-entrancy races, not just SQL races.
   - *Safest migration path if ever needed:* isolate SQL behind async repositories first; keep in-RAM tournament/room transitions synchronous with an ordered write queue or per-aggregate lock; enforce `UNIQUE`+`23505` for uniqueness and `SELECT ... FOR UPDATE` on parent rows (or `pg_advisory_xact_lock`) for count caps; gate every invariant with `Promise.all` concurrency tests.
3. **Branch drift — AGREE.** Re-measured exact match: **281** non-merge commits touching `server/` or `client/` (406 total) and **20** new migrations (35 total) on `dev` in the last 30 days; `main` lags `dev` by 275 non-merge commits.
4. **No cutover/rollback plan — AGREE.** `planning.md`, `user_story.md`, and `F571` define no write freeze, PG→SQLite rollback or point-of-no-return, or interaction with `GRACEFUL_DRAIN=1` (`server/index.js:333,395`).
5. **Test cost — AGREE (larger than Claude stated).** Re-measured: **381** test/spec files, **73,773** lines (`server`: 194 / 43,095; `client`: 152 / 26,435; `e2e`: 35 / 4,243) vs Claude's 361 / 70.8k. **101–102** server tests reference the DB directly (`isolate-db.js` gives each file a temp SQLite DB). Claude also understated that Vanilla→React/Preact invalidates nearly all **152 client jsdom tests (26.4k lines)**.
6. **Deploy/ops gaps — AGREE (2 extra missing pages).** Confirmed `server/index.js:155` serves raw `client/`, `update-gomoku.sh:35` & `provision.sh:120` run `npm ci --omit=dev` while `vite` is a devDependency (`package.json:43`), and `vite.config.js:53-69` lists 13 of 20 `client/*.html` pages — missing admin, 4 puzzle pages, **plus `oauth-complete.html` and `offline.html`**. `cache-bust.js`, `backup-gomoku.sh`, `verify-backup.js` all need replacements. Also confirmed Claude's `request-realtime-flow.md` corrections (`GameHandler.js:69,1123`, `moved-emit.js:10`).

### Missed risks & benefits (incl. strongest case for A)
- **Missed risks:** (1) Express→Fastify parity across `server/index.js`'s delicate middleware stack (`trust proxy: loopback`, `#415` direct `:3001` listener, CSP/`ENGINE_WORKER_CSP`/COOP-COEP, `enPrefix` `/en/`, SEO/OG, 103 Early Hints, `/vendor/socket.io`) for little runtime gain while Socket.io is the hot path. (2) PG + Node (`ecosystem.config.cjs` `700M` cap) + Caddy + `cloudflared` + on-box `vite build`/`tsc` on 2 GB RAM risks OOM/swap thrash unless builds run off-box. (3) Dual-maintenance fatigue across **86k app LOC** (`server` 33.5k + `client` 52.5k) + 73.8k test LOC.
- **Strongest honest case for A:** v1 already carries real UI/typing scale debt (`client/` 52.5k LOC across 20 MPA pages: `tournament-detail.js` 2,655, `club.js` 2,086, `i18n.js` 5,079; `TournamentManager.js` 2,581; manual `?v=` Merkle hashing and `copyClassicScripts()` hacks). Option A pays the migration tax *once* for cohesive end-to-end TS/Zod contracts, avoids B's mixed Vanilla+Preact / JS+TS period and double-rewriting queries if PG is ever needed, unlocks a true persistent SPA shell (no socket/DM/presence teardown on page nav), and isolates prod while building.

### Recommendation & decision triggers
- **Recommend C now.** Deciding reasons: (1) zero measured scaling trigger for PG or Fastify while all 4-layer rewrite costs are certain and large; (2) `dev` velocity (281 code commits, 20 migrations / 30d) makes a parallel rewrite branch untenable without freezing v1.
- **Disagreement with Claude on B:** If maintainability hurts later, do a **narrower B**: TS (`checkJs`/`.ts`) + Zod + Vite + React/Preact on `dev`, **keeping Express + `better-sqlite3`** (skip Fastify and Drizzle-on-SQLite, which add churn without addressing the real UI/typing pain).
- **What would change this verdict:** *C → narrow B* if vanilla DOM/untyped refactors measurably slow shipping or persistent SPA navigation becomes a product priority; *add PG* if live metrics show sustained slow-query/WAL stalls even after `synchronous=NORMAL`, DB > 5–10 GB, or >1 Node process needed; *→ A* only with an explicit multi-month v1 feature freeze + 4 GB+ VPS.

### Verified vs Assumed / Unchecked
- **Verified:** All code/git/test/LOC counts, `connection.js` pragmas, `ClubService.js`/`TournamentManager.js`/`routes/auth.js` sync patterns, `vite.config.js`, `server/index.js`, `ops/vps/` scripts.
- **Assumed / unchecked:** Live VPS RAM, `127.0.0.1:9464/metrics`, live `slow-query.js` logs, and prod growth since 2026-12-03 (VPS untouched); Drizzle's driver internals (`drizzle-orm` not installed); owner's dev-time budget and 12-month growth target.

## Owner Decision (2026-12-07) — A-lite (SPA + TS/Zod, keep Express + SQLite)
- **Chosen direction:** **A-lite** on an independent branch off `dev` (v1 feature-frozen during build; bugfixes ported as needed). Build a new **Frontend SPA (React or Preact + Vite + TypeScript + Zod)** while **keeping Express 4 + `better-sqlite3` (SQLite)**.
- **Deferred / dropped:** **PostgreSQL + Drizzle** deferred until a measured `#174` trigger fires (avoids the 429-site sync→async rewrite, PG concurrency races, DB cutover/rollback risk, and VPS RAM pressure); **Fastify** dropped (hot path is Socket.io; Express middleware parity cost outweighs gain).
- **Resolved Open Questions:**
  - **Q2 (Routing):** Full SPA shell (instant nav, persistent socket/presence/DM/notifications) + Express keeps serving SEO `<head>`, `/en/...`, `/og`, `/oauth-complete.html`, `/offline.html`, `/diagnostic.html`, and COOP/COEP isolated pages.
  - **Q3 (VPS):** Stay on **2 vCPU / 2 GB RAM** (no PG daemon; keep `vite build`/`tsc` off-box or verify VPS RAM budget).
  - **Q4 (Realtime):** Keep single-process in-RAM rooms (no Redis/Valkey).
- **Still open before Stage 0:**
  - **Q1:** React + Zustand vs Preact + Signals.
  - **Q5:** Branch name (e.g. `feature/v2-architecture` off `dev`), exact v1 feature-freeze point, and bugfix port cadence.
  - **Q6:** Frontend test runner (**Vitest** vs **Jest**).
  - **Build/deploy:** Build `dist/` off-box (CI/PC release) vs installing devDeps + `vite build` on VPS (`update-gomoku.sh` currently runs `npm ci --omit=dev`).
- **Revised Sequencing (superseded by Owner Decision 2):**
  1. **Stage 0 — Lock Q1/Q5/Q6/build & scaffold:** Freeze v1 features, branch off `dev`, set up TypeScript + Zod shared contracts + Vite SPA workspace + test runner; optionally enable `#174`'s `synchronous=NORMAL` on SQLite.
  2. **Stage 1 — Typed boundaries on Express + SQLite:** Add Zod request/socket payload validation and typed repository wrappers around hot SQLite modules (prepares a clean seam if PG is ever needed later) without changing sync SQLite semantics.
  3. **Stage 2 — Frontend SPA (React/Preact + Vite):** Build persistent App Shell (auth, i18n, presence, DM, notifications), port all 20 pages/views (incl. admin, puzzles, oauth-complete, offline, diagnostic), keep board canvas/clock/Rapfi WASM isolated outside framework render loops, replace client jsdom tests.
  4. **Stage 3 — Deploy parity & cutover:** Wire atomic `vite build` / artifact serving in `server/index.js` + `ops/vps/update-gomoku.sh` (retiring `?v=` cache-busting & `copyClassicScripts`), preserve SEO/i18n/CSP/COOP-COEP/`#415` direct WS, pass backend + frontend + Playwright E2E + `ws-check.js` + load test.

## Owner Decision 2 (2026-12-07) — tabs, presence, engine, order of work
A-lite stays. The owner confirmed these after a Claude/Gemini cross-review:
1. **Tabs:** several tabs of the same browser session may be connected; they do not kick each other. Another device/session still evicts the old one. This replaces the "single-device eviction" reason in #562 for rejecting sockets on platform pages; its HTTP poll stays for v1.
2. **Leaving the game page while playing counts as absent** after the existing grace (rated absence budget, casual grace, tournament #566), even if another tab is still connected.
3. **The multi-thread engine is mandatory.** If Cloudflare Web Analytics conflicts with it, the engine wins and Analytics is turned off on v2.

### Design
- **Isolation:** every v2 HTML response carries COOP `same-origin` + COEP `require-corp` from the first load, so `crossOriginIsolated` survives SPA navigation with no reload. The single-thread build is only the fallback for devices without support.
  The beacon script answered `cross-origin-resource-policy: cross-origin` on 2026-12-07 (headers only), so the "COEP blocks the beacon" comment in `server/config/csp.js` may be outdated; a real browser decides.
- **Room attachment:** a socket is *attached* to a room, separately from being logged in. `enter` = attach; `detach` = route change, starts the same grace as a drop; `leave` = explicit exit, immediate. Disconnect checks ask "any socket attached to THIS room?", not "any socket of this user?".
- **One controlling tab per game:** another tab on the same game is view-only with a "play here" takeover. Notifications and DMs reach all tabs; one tab plays the sound or follows an auto-redirect.
- **EngineManager (client, outside Preact):** `idle → loading → ready → searching → ready → disposed`.
  - One engine per browser (Web Locks); another tab must ask to take it over. Components never create workers.
  - Threads: server rule today is cores − 1, max 8 (`threadsFor`); measure phones before choosing a lower cap.
  - Dispose on leaving the game/analysis route. Hidden tab: stop analysis, keep a running bot game.
  - A lease dies with its socket; after a reconnect request a new one and reuse the cached files.
  - The server refuses a lease while the user is in a live game against a human, in any tab. This cannot stop external engines.

### Order of work
1. **`dev`:** [F572](../../docs/todo/F572-room-attachment-enter-detach-leave.md) room attachment, then [F573](../../docs/todo/F573-same-session-multi-tab.md) multi-tab. This order matters: multi-tab first would hide real absences.
2. **`dev`, in parallel:** Zod at REST/socket boundaries + `checkJs`/JSDoc, in small parts. The server stays JS with no build step. → [F579](../../docs/todo/F579-zod-boundaries-checkjs.md) (part 1).
3. **`feature/v2-spa` off `dev`:** prototype = shell + rankings + room + multi-thread engine. Needs step 1. → [F580](../../docs/todo/F580-v2-spa-prototype.md).
4. **If the prototype passes:** freeze features in `client/` only (backend work continues on `dev`), port the other pages, cut over. Keep the old `client/` and a switch back to it; DB migrations stay compatible with v1.

### Prototype pass criteria (fail = stop and rethink, no freeze)
- `crossOriginIsolated === true` on Chrome, Chrome Android and Safari iOS, also after SPA navigation; the engine really runs the multi build.
- The Analytics beacon loads and reports with no console error, or it is turned off on v2.
- Two tabs do not kick each other; closing the game tab shows the player as absent to the opponent; a reconnect resumes the game.
- Leaving the route frees the engine worker. Load time and move latency on a phone are no worse than v1.

### Dropped
- `synchronous=NORMAL`: already in effect. SQLite applies its WAL default at first access (`connection.js` measured = 1; both reviewers confirmed).

### Tooling (owner confirmed 2026-12-07)
| Question | Decision | Why |
|---|---|---|
| Framework (Q1) | **Preact + Signals** | Small bundle for phones, own UI/CSS so few React libraries needed, fits frequent realtime updates |
| Client tests (Q6) | **Vitest** for the new client; Jest stays on the server | Shares the Vite config |
| Branch sync (Q5) | Merge `dev` into `feature/v2-spa` **weekly** | `dev` moves fast |
| Build | **On the PC**, artifact tied to the commit hash; the VPS only receives it | VPS has 2 GB RAM; avoids a stale `dist/` (#109) |

The prototype must measure the real bundle size; library sizes quoted in review were estimates.

### Still open
- Freeze length and stop date: set from the prototype's measured effort, before step 4.

## Prototype results (F580, 2026-12-09) — PASS with one condition
**Verdict (owner, 2026-12-09): pass ("đạt").** Given in answer to two phone checks on Android: leaving a game shows the absence and returning resumes it; rankings does not feel slower than v1. Both are the owner's observation, without numbers.
**Condition before the v1 freeze (step 4):** [F589](../../docs/todo/F589-v2-rankings-lcp-static-shell.md), rankings LCP. **Known risk:** Safari iOS was never tried.

Branch `feature/v2-spa`, `client-v2/` + `server/v2/`, flag `V2_ENABLED`. Reproduce: `tools/v2-browser-check.js`, `tools/v2-measure.js`.
Unless marked as a phone, everything below ran headless on the PC (7 engine threads). Playwright WebKit is not Safari on iOS.

| Criterion | Chromium | Firefox | WebKit | Chrome Android | Safari iOS |
|---|---|---|---|---|---|
| `crossOriginIsolated` on first load, SPA navigation, deep links, `/en`, 404 | ok | ok | ok | ok on `/v2/lab` | waived |
| Multi build runs (2M-node job) | 1.9–2.7 Mn/s | 0.28 Mn/s | 0.08–1.1 Mn/s, varies by run | 0.60 Mn/s, 7 threads (1 run) | waived |
| Two tabs stay; route leave / tab close = absent; reconnect resumes; view-only + takeover | ok | ok | ok | absence + resume ok (owner); rest not tried | waived |
| Route leave frees lease and worker, also during loading | ok | ok | lease only (tool cannot list workers) | not tried | waived |
| Beacon script loads and posts under COEP, no console error | ok | ok | ok | edge tag requested; report not confirmed | waived |

WebKit speed is erratic (same job: depth 19 at 1.1 Mn/s, then depth 5 at 0.08 Mn/s), cause unknown: not checked on a real iPhone (waived, see below).
Beacon: tag added to the HTML by hand, report POST intercepted. The edge does inject it on `dev.play3cr.win` (seen on Android); that its report is accepted is not confirmed.

**Real phone, Chrome 158 on Android, 8 cores, via `dev.play3cr.win` (owner, 2026-12-09, `/v2/lab`, build `b3626c22-dirty`):** isolated, SharedArrayBuffer and Web Locks yes; engine multi, 7 threads, 602 kn/s, depth 17, load 1343 ms; TTFB 162 ms, DOMContentLoaded 757 ms; socket RTT p50/p95 80/84 ms. Second visit, one real game: move ack p50 112 ms, slowest 429 ms (n=11, so "p95" is the single worst move); own move → next frame p50 8 ms; socket RTT 89/94 ms; TTFB 138 ms, DOMContentLoaded 243 ms. `ready: board` 55.7 s is the wait for the game to start, not load time. Not measured in numbers: v1 on the same phone.

**Safari iOS: not measured, the owner has no iPhone (2026-12-09).** Only evidence is Playwright WebKit on Linux. **Owner waived this criterion the same day** ("you can treat it as done, skip Iphone"): it no longer blocks the verdict. Waived, not passed: iPhone behaviour is unknown.

**Load, emulated phone** (Chromium 390×844, CPU ÷4, 150 ms RTT, 1.6 Mbit/s, HTTP/2, sim DB; p50 of 9, v1 and v2 alternating)

| | v1 cold | v2 cold | v1 warm | v2 warm |
|---|---|---|---|---|
| Rankings: rows in DOM | 2043 ms | 1476 ms | 890 ms | 654 ms |
| Rankings: LCP | **872 ms** | 1219 ms | **340 ms** | 428 ms |
| Rankings: transfer / requests | 220 KB / 26 | 140 KB / 12 | | |
| Room: running game on the board | 2568 ms | 1241 ms | 638 ms | 552 ms |
| Room: LCP | 2640 ms | 1058 ms | 468 ms | 393 ms |
| Room: transfer / requests | 371 KB / 42 | 134 KB / 12 | | |

- Rankings LCP is **worse** in v2: v1 has its heading in the HTML, v2 paints after JS. Fix before step 4: static shell in the served HTML → F589.
- In-app navigation to rankings: 190 ms (no v1 equivalent).
- v2 does less than v1 (list below), so part of the gap will close as features are ported. Read it as "no framework penalty", not "twice as fast".

**Moves** (CPU ÷4, localhost, n=24, p50 / p95): own stone v1 3.0/6.6 ms, v2 2.0/3.3; stone at the opponent v1 9.8/13.9, v2 5.8/7.6. A move or clock tick renders 0 components (Vitest).

**Bundle, gzip:** shell 50.1 KB JS (Preact, Signals, socket.io-client, v1 board + socket client; initial `f386e65c` was 48.3 KB) + 17.8 KB CSS; one language 6.4–7.0 KB; rankings 2.6 + 3.2 CSS; room 1.7 + 0.6 CSS; engine code 2.7, on demand. Zod adds 0: types only.

**Not in the prototype:** Swap2/Renju openings, chat input, sounds, score table, room settings/invites/kick, asking for undo/draw/time (answering works), rankings intro and ticker, DM/notifications, Google login, register form.

**Found on the way:** [F586](../../docs/todo/F586-attachment-page-follows-spa-route.md) server keeps the page type from the handshake; [F587](../../docs/todo/F587-enginehost-cancel-and-release.md) `EngineHost` cannot cancel a start or give a lease back; [B588](../../docs/todo/B588-flaky-multi-tab-online-patch.md) flaky test, also on `dev`.

**Freeze length (estimate, low confidence):** 4–6 weeks at one working session a day. Basis: the prototype took one long session for rankings and a reduced room; left are the rest of the room, about 15 user pages and the tournament match page, out of ~35k lines of `client/js`. Set the stop date after the first two ported pages give a real rate.

## Step 4 kickoff (2026-12-09)
- **Owner sign-off:** `client/` v1 features are frozen (urgent bugfixes only; backend work on `dev` continues). Exact freeze stop date will be set after measuring actual effort on the first two slices (**F591 + F592**).
- **Order (Core-first, `feature/v2-spa`):** F591 (Room full) → F592 (Lobby/Home, Login, Rankings full & global DM/notifications shell; **stop-date checkpoint**) → F593 (Social, Profile, Settings) → F594 (Replay + engine) → F595 (Puzzles ×4) → F596 (Clubs ×2) → F597 (Tournament + Tournament Match) → F598 (Admin) → F599 (PC build artifact, VPS deploy/rollback, full cutover). Kept outside SPA catch-all: `oauth-complete.html`, `offline.html`, `diagnostic.html`.

## Rate checkpoint & v1 freeze stop date (F591 + F592, 2026-12-09)
- **Measured porting speed (two real slices, incl. Vitest + Chromium browser passes + `v2-measure`):**
  - **F591** (Room full parity, `82a933a4`): ~1h 29m wall time, +1,188 LOC (11 files), 25 Chromium checks + 41 Vitest tests.
  - **F592** (Home/Lobby, Login, Rankings full & global DM/notifications shell, `7cc1074b`): ~25m wall time, +3,329 LOC (21 files), 20 Chromium lobby checks + 41 browser + 25 room + 9-run `v2-measure` (rankings cold LCP 720 ms vs v1 872 ms, warm 328 ms vs 328 ms, CLS 0).
  - **Observed rate:** ~1 full slice per focused working session (~0.5–1.5 h agent time + verification), roughly 2–3× faster than the pre-freeze 4–6 week estimate.
- **Remaining work:** 7 slices (F593 Social/Profile/Settings, F594 Replay, F595 Puzzles ×4, F596 Clubs ×2, F597 Tournament + Match [highest complexity, 2 sessions], F598 Admin, F599 PC build/VPS cutover + F600 room rail extras) ≈ 9–11 sessions.
- **v1 `client/` freeze stop date: `2026-12-23` (14 calendar days from kickoff).** Review trigger: if **F597** (Tournament + Match) is not green by `2026-12-21`, either extend the freeze explicitly or lift the v1 freeze and cut scope.
