# Knowledge index — read this, then ONLY the matched note

Tier 1 **inline** = copied here (used most; frontmatter keeps `source:` + `copied:`). Tier 2 **reference** =
path only, read in place in SKILLS_TREE (`K` = `/run/media/ngmint/Data/Programming/Programming/SKILLS/SKILLS_TREE/knowledge`).
Tier 3 = not listed → `K/../tools/find "<need>" -k knowledge`. Promote a reference to inline when used a 2nd time.
Notes are generic: `CLAUDE.md` and `.claude/rules/*` win on conflict. Check `apply_when` / "Do not use when".

## Inline (docs/knowledge/)
| Note | Use when (gomoku-vn) |
|---|---|
| [perf-http-caching-cdn](perf-http-caching-cdn.md) | `?v=N` cache-busting, stale assets after deploy, Cloudflare caching/ETag (#125) |
| [appsec-xss-csrf](appsec-xss-csrf.md) | chat/username rendering, escape-on-wire vs decode-at-render, CSP, SameSite |
| [authn-sessions-cookies](authn-sessions-cookies.md) | JWT httpOnly cookie, session kick ("logged in on another device"), logout |
| [be-realtime](be-realtime.md) | socket.io reconnect, dropped/piling connections, polling vs WS, resync |
| [pattern-state](pattern-state.md) | room/game lifecycle (waiting→ready→playing→ended), tournament match states |

## Inline — project-authored (distilled from our own fix-log; read BEFORE touching the area)
| Note | Use when |
|---|---|
| [ladder-placement](ladder-placement.md) | Ranking order, placement threshold, simulation limits and scoped rank consistency |
| [club-community](club-community.md) | Club moderation, composer shortcuts, mentions and team competition |
| [engineering-method-lessons](engineering-method-lessons.md) | ANY non-trivial fix: measure-don't-guess, instruction premise may be a no-op, fix the producing layer, merge drift, honest log corrections |
| [proxy-client-ip-rate-limit](proxy-client-ip-rate-limit.md) | anything keyed per IP: `getClientIp()`, limiters (`keyGenerator`), `MAX_ROOMS_PER_IP`, trust proxy |
| [v2-spa-lifecycle](v2-spa-lifecycle.md) | editing `client-v2` app/router/route CSS/lazy pages/nav or `server/v2/shell.js`; blank, unstyled or half-updated page; "works in tests, broken in the build" |
| [board-svg-pixel-grid](board-svg-pixel-grid.md) | missing/thick/blurry board lines, `board.js` sizing, zoom/DPR, taps landing on the wrong cell |
| [static-assets-caching-csp-build](static-assets-caching-csp-build.md) | who serves which path, Cache-Control, compression, CSP/Helmet, stale asset after a deploy, 503 "v2 is not built" |
| [auth-session-oauth](auth-session-oauth.md) | sessions/cookies, `Cache-Control` on auth, OAuth state/callback, false "logged in elsewhere" kick |
| [server-client-clock-sync](server-client-clock-sync.md) | room/tournament clocks, `clockOffsetMs`, `serverNow()`, ready deadline (+ `diagnostic-page-sync` rule) |
| [realtime-reliability-resync](realtime-reliability-resync.md) | reconnect/grace, connect timeout, `game:move2` ack/retry, socket tickets, watchdog resync, ghost viewers |
| [slow-links-and-overload](slow-links-and-overload.md) | making the site faster on a slow link or under load: known solutions of large sites, what is done here, lab numbers, **what was ruled out** (BBR, HTTP/3, WebSocket compression …) — #728-#732 |
| [tournament-match-lifecycle](tournament-match-lifecycle.md) | tournament pairings: check-in, no-show, walkover, reschedule, auto-queue, series, match clock slots, Swap2/Renju openings in a match, restart |
| [multi-tab-sessions](multi-tab-sessions.md) | one user with several tabs: who controls the board, sound/redirect target, tab cap, any `Map` keyed by user, session or socket |
| [presence-and-abandonment](presence-and-abandonment.md) | player status axes/vocabulary, disconnect grace, abandoned-game result, repeat leavers, fair-play away/disconnect logging |
| [broadcast-fanout-perf](broadcast-fanout-perf.md) | lobby/room/tournament broadcast cost, delta vs snapshot, debounce, capacity/backlog |
| [mobile-layout-zen-ui](mobile-layout-zen-ui.md) | phone/responsive layout: half-width fixed boxes, dead sticky, grid tracks, dvh, iOS keyboard, touch handling, stacked pills, layout shift (CLS) |
| [i18n-and-server-message-codes](i18n-and-server-message-codes.md) | any new text key (**the build ships only listed keys**), server message codes, system chat lines, aria-labels |
| [renju-rif-rules](renju-rif-rules.md) | RIF forbidden moves + opening procedures (Long Pro and 26 coordinates missing) |
| [seo-public-pages](seo-public-pages.md) | keyword titles (#548), page `<head>` meta, OG/link-preview images, robots/noindex, sitemap, JSON-LD (#545/#546) |
| [ui-ux/theme-contrast-cascade](ui-ux/theme-contrast-cascade.md) | text unreadable in one skin or mode, colour on a tint/photo/pill, `<a>` styled as a button, moving CSS between sheets |
| [ui-ux/INDEX](ui-ux/INDEX.md) | ANY UI/UX or front-end design work (42 notes: UX/IA/forms, a11y, CSS/state/media, perf, i18n, visual foundations, 10 style directions) — open the sub-index, then one note |
| [be-data-modeling-migrations](be-data-modeling-migrations.md) | database design for the platform: constraints, indexes from query patterns, versioned migrations (`server/db/`) |
| [data-schema-evolution](data-schema-evolution.md) | expand/migrate/contract when changing persisted data with old and new code live |
| [data-storage-selection](data-storage-selection.md) | when SQLite stops being enough (concurrency, scale-out, search, analytics) — see platform direction |
| [db-sqlite-migrations-user-version](db-sqlite-migrations-user-version.md) | versioned migration runner on `PRAGMA user_version`, table rebuild (adding CHECK) — #255, #257 |
| [db-backup-restore-retention](db-backup-restore-retention.md) | scheduled live backup + rotation + restore test, retention deletes, shrinking the file — #254, #256 |
| [db-query-plan-index-tuning](db-query-plan-index-tuning.md) | `EXPLAIN QUERY PLAN`, composite/covering/partial indexes, N+1 — slow hot paths (recent games, rankings, sessions) |
| [db-benchmarking-sqlite](db-benchmarking-sqlite.md) | measuring a query/index/pagination change: synthetic volume, ANALYZE, median of N runs, plan beside timing |
| [db-constraints-check-fk-sqlite](db-constraints-check-fk-sqlite.md) | adding NOT NULL / CHECK / json_valid / STRICT / FK actions to the live schema, safe backfill order — #257, #259 |
| [vps-production-topology](vps-production-topology.md) | production deploy/restart/rollback on the VPS, Cloudflare tunnel hostnames, CORS_ORIGIN, 502 / 'bad origin' on play3cr domains — skill `vps-deploy` |
| [observability-slo](observability-slo.md) | /healthz /readyz, loopback metrics (:9464), move p99 SLO, uptime alert via ntfy — #526 |
| [vps-ddos-self-defense](vps-ddos-self-defense.md) | hardening the VPS against DDoS/floods, per-IP connection limits, attack runbook |

## Engine and Accuracy Check (knowledge lives in `features/rapfi-engine/`, ~35 files: open only the matched one)
| File | Use when |
|---|---|
| `accuracy-requests.md` | who may request, run or see a check; GPL limits on the WASM build (**current rule**, supersedes P5 access) |
| `backend-design.md` | leases, jobs, purposes, server ↔ client engine protocol |
| `engine-integration.md` | Rapfi build, flags, WASM traps |
| `p5-protocol.md` | budgets, stop reasons, which readings may be scored or plotted |
| `accuracy-check.md` § Accuracy v1 | the scoring formula |
| `p3-report.md` | why libgomo was a no-go, what would reopen it |

Recurring cause in #645: a missing value was read as a good one (null rule → Freestyle, dropped colours, a stop past the cap → "reached"). Refuse or show a gap; never default.

## Reference (SKILLS_TREE, not copied)
| Path under `K/` | Use when |
|---|---|
| `security/items/appsec-input-validation-injection.md` | allowlist validation at socket/HTTP edge, SQL/command injection |
| `security/items/authn-tokens-jwt.md` | JWT signing/expiry/revocation choices |
| `web-development/items/websec-headers-csp.md` | Helmet/CSP/HSTS header decisions (full-CSP feature) |
| `web-development/items/websec-map.md` | router to the other web-security notes |
| `web-development/items/be-auth-integration.md` | Google OAuth / login flow integration |
| `software-architecture/items/apptype-game-engine.md` | game loop / fixed time step (closest to the room clock; no clock-sync note exists) |
| `software-design/items/pattern-observer.md` | event fan-out (room broadcasts, lobby deltas) |
| `web-development/items/webtest-strategy.md` | where a test belongs (unit/integration/e2e), "bug with no failing test" |
| `web-development/items/webtest-e2e-browser.md` | reliable Playwright tests |
| `database/items/db-sqlite-pragmas-wal-transactions.md` | pragmas (synchronous, busy_timeout, cache_size), WAL growth, batching writes in a short transaction (#259) |
| `database/items/db-keyset-pagination.md` | recent-games / history lists: keyset vs OFFSET |
| `database/items/db-sqlite-vs-client-server.md` | sanity check for when SQLite stops being enough |
| `database/items/db-sqlite-security-hardening.md` | file/backup permissions, .gitignore, trusted_schema, LIKE escaping, secure_delete, PII retention (#254, #256, #259) |
| `software-design/items/cleancode-module-split.md` | splitting database.js: connection module, facade, exports diff, mocks (#258) |
| `software-architecture/items/data-inprocess-read-cache.md` | in-process cache for slow rank/aggregate reads, TTL vs invalidate-on-write, single-process only |
| `security/items/threat-risk-rating.md` | ranking audit findings (weak fit; only for triage) |

## Platform direction (planned: playing site → full platform) — reference only, copy when the work starts
| Path under `K/` | Use when |
|---|---|
| `web-development/items/lifecycle-stack-selection.md` | deciding stack/hosting for the platform (keep vanilla + Express vs framework) |
| `web-development/items/fe-framework-choice.md` | does the platform UI justify a JS framework |
| `software-architecture/items/apptype-web-frontend.md` | rendering strategy (static/server/client), micro-frontends cost |
| `web-development/items/be-api-style-for-web.md` | REST vs GraphQL, pagination/versioning for new list endpoints |
| `web-development/items/be-background-jobs.md` | rankings, emails, tournament scheduling off the request path |
| `web-development/items/be-file-uploads.md` | avatars/attachments |
| `web-development/items/webx-privacy-consent-analytics.md` | accounts, profiles, analytics, GDPR-style consent |
| `web-development/items/webops-monitoring.md` · `webops-release-rollback.md` · `webops-environments-hosting.md` | operating a multi-feature platform |
| `web-development/items/lifecycle-requirements-nfr.md` | measurable NFRs before scaling features |
Skills worth considering later (not copied): `skills/architecture-backend/items/prisma-database-setup` (only if moving off raw better-sqlite3), `skills/agent-orchestration/items/as-db` (Vietnamese, multi-agent data-layer role).

## Gaps
- Fix-log root causes 2026-11-21 → 2026-12-22 were swept into these notes on 2026-12-22. To re-check: `node scripts/track.js log 60`, group by root cause; a cause seen 3+ times with no
  note here = write one and register it in the same edit.
- Not covered yet: puzzles. Two rules so far: judge an answer by rule, not by its stored line (`PuzzleVerifier.js`, #331, #667); wipe solves only when the
  position or answers change (`updatePuzzle`, #332, #338).
- Notes marked `confidence: medium` (auth-session-oauth, realtime-reliability-resync, broadcast-fanout-perf)
  contain claims taken from fix-log text only; re-verify against code before relying on a number.
