'use strict';

/**
 * index.js — GomokuVN Express + Socket.io entry point.
 *
 * Responsibilities:
 *   1. Create Express app + HTTP server
 *   2. Serve static client files from /client
 *   3. Mount REST routes (/api/auth)
 *   4. Initialize Socket.io with auth middleware
 *   5. Wire SocketHandler
 *   6. Start listening
 */

const compression  = require('compression');
const express      = require('express');
const helmet       = require('helmet');
const http         = require('http');
const { Server }   = require('socket.io');
const path         = require('path');

const config         = require('./config');
const { cspDirectives, helmetOptions, ENGINE_WORKER_PATH, ENGINE_WORKER_CSP, parseIsolatedPages, isolationMiddleware } = require('./config/csp');
const { createEngineFilesRouter } = require('./routes/engine-files');
const EngineHandler = require('./socket/handlers/EngineHandler');
const { staticOptions, socketIoClientOptions, setHtmlHeaders, REVALIDATE } = require('./config/staticCache');
const { indexLinkHints } = require('./config/earlyHints');
const logger         = require('./utils/logger');
const authRouter     = require('./routes/auth');
const gamesRouter    = require('./routes/games');
const rankingsRouter = require('./routes/rankings');
const homeRouter = require('./routes/home');
const profileRouter  = require('./routes/profile');
const puzzlesRouter  = require('./routes/puzzles');
const adminRouter    = require('./routes/admin');
const clubsRouter    = require('./routes/clubs');
const friendsRouter  = require('./routes/friends');
const notificationsRouter = require('./routes/notifications');
const presenceRouter = require('./routes/presence');
const shellRouter = require('./routes/shell');
const challengesRouter = require('./routes/challenges');
const roomInvitesRouter = require('./routes/room-invites');
const dmRouter = require('./routes/dm');
const tournamentGamesRouter = require('./routes/tournamentGames');
const { verifySocketToken } = require('./middleware/auth');
const { accessLog } = require('./middleware/accessLog');
const { errorHandler } = require('./middleware/errorHandler');
const { originGuard } = require('./middleware/origin-guard');
const { legacyHostRedirect } = require('./middleware/legacy-host-redirect');
const { noindexHosts, seoRouter, isFileLikePath } = require('./middleware/seo');
const { seoPage, staticSeoPage, clubVisible } = require('./seo/page-meta');
const { guidesRouter } = require('./seo/guides');
const { enPrefix } = require('./seo/lang');
const { ogImageRouter } = require('./seo/og-image');
const { sitemapEntities } = require('./seo/sitemap-entities');
const socketHandler  = require('./socket/SocketHandler');
const diagNamespace  = require('./socket/diag-namespace');
const directRoute    = require('./socket/direct-route');
const sessionManager = require('./managers/SessionManager');
const tournamentManager = require('./managers/tournament/TournamentManager');
const { db }         = require('./db/database');
const database       = require('./db/database');
const { optionalUserId } = require('./utils/optional-user');
const { metrics } = require('./utils/metrics');
const { createHealthRouter, startMetricsServer } = require('./routes/health');

// ---------------------------------------------------------------------------
// Express
// ---------------------------------------------------------------------------
const app = express();

// Trust exactly one hop: a proxy/tunnel (e.g. cloudflared) running on this
// same machine and connecting in over loopback. Without this, Express reads
// req.ip from the raw TCP peer (always loopback behind such a tunnel) and
// express-rate-limit refuses to start its key generator at all once it sees
// an X-Forwarded-For header arrive while trust proxy is unset — see
// ERR_ERL_UNEXPECTED_X_FORWARDED_FOR. 'loopback' (not `true`) means the
// header is only honored when the immediate connection actually is
// loopback, so a client that could reach this port directly (bypassing the
// tunnel) can't spoof its own X-Forwarded-For to dodge the auth rate limit
// or the per-IP room quota.
app.set('trust proxy', 'loopback');

// #415: the direct (Caddy) listener serves socket.io only — refuse every Express route there.
const directCfg = directRoute.readConfig();
if (directCfg.enabled) app.use(directRoute.expressGuard(directCfg.port));

// Security headers, CSP enforced (TODO.md #65 — was `contentSecurityPolicy:
// false` because the client used to ship inline <script> IIFEs and a
// non-pinned https://unpkg.com script; both are gone now, see
// docs/fix-log.md). Directives live in ./config/csp.js so the policy itself
// is unit-testable (server/tests/csp.test.js) without booting this server.
app.use(helmet(helmetOptions(directRoute.withDirectConnectSrc(cspDirectives, directCfg), config.PLAIN_HTTP_TEST)));

// Compress text responses (TODO.md #105). Must be mounted BEFORE the static
// handler and the routes below: compression works by wrapping res.write/end,
// so anything that already wrote its response higher up would go out
// uncompressed.
//
// Scope note, so nobody "completes" this later by mistake: Cloudflare already
// applies Brotli at the edge, so end users were never receiving these assets
// uncompressed. What this fixes is the origin→CF hop — which rides the home
// connection's *upload* path through the tunnel, the narrowest link in the
// chain — plus direct-to-origin access (dev, Playwright, manual curl), where
// there is no CF to compress anything. Measured on the lobby page: 327 486 B
// of css/js/html left the origin uncompressed, 79 018 B after gzip (-76%).
//
// Defaults are kept deliberately: level 6 (not 9 — the gzip -9 table in
// TODO.md #105 measures the ceiling of the benefit, it is not a proposed
// setting), and the built-in `compressible` content-type filter, which
// already skips .woff2/.ttf/images — re-compressing compressed bytes burns
// CPU and can grow the payload. socket.io's WebSocket `perMessageDeflate` is
// a separate mechanism and is explicitly out of scope here (it costs CPU per
// move and affects realtime latency — see TODO.md #86/#20).
app.use(compression());

// Parse JSON bodies for REST endpoints
app.use(express.json());

// #526 probes: before accessLog (a 1-min uptime probe must not flood LOG_HTTP) and the SPA catch-all.
app.use(createHealthRouter({ db }));

// Opt-in HTTP access log (LOG_HTTP=true) — one line per request, with the
// Cloudflare-resolved client IP + geo. Mounted before static/routes so it
// covers every response. No-op with zero overhead when disabled.
app.use(accessLog);

// Old public hostname → canonical one for page navigations (no-op unless LEGACY_HOSTS + CANONICAL_ORIGIN are set).
app.use(legacyHostRedirect({ hosts: process.env.LEGACY_HOSTS, canonical: process.env.CANONICAL_ORIGIN }));
// #545: test hosts never indexed; robots.txt/sitemap.xml before express.static (which would make them immutable).
app.use(noindexHosts());
// #548 (features/seo-i18n): every page also lives under /en/…; strip it here, routes see req.lang.
app.use(enPrefix());
app.use(seoRouter({ entities: sitemapEntities }));
// #546: per-entity link-preview images (text cards, disk-cached).
app.use('/og', ogImageRouter());
// #616: crawlable bilingual rules & strategy guide pages (full static HTML, no JS required).
app.use(guidesRouter(setHtmlHeaders));

// `client/` is what ships, in every environment (TODO.md #109).
//
// This used to switch to `dist/` under NODE_ENV=production. The switch was a
// silent trap: nothing guaranteed `dist/` had been rebuilt, so turning
// production mode on served whatever the last `vite build` happened to
// produce. It was measured 4 days stale, missing #103, #104, the whole
// #95-#102 OAuth work, and then #107/#108/#111 — i.e. enabling it would have
// *reverted* shipped fixes while looking like a performance improvement.
// That is exactly how TODO.md #65 shipped a known-vulnerable HTML file to
// production after the fix had already landed in `client/`.
//
// The bundle's remaining advantage was fewer requests, and that has largely
// been overtaken: #105 gzips every text asset, and #106/#111 make a repeat
// visit transfer 0 bytes. Removing the branch outright beats adding a build
// step someone has to remember, because there is no longer a second copy of
// the client that can drift out of date.
const clientPath = path.join(__dirname, '..', 'client');
const { mountStandalone } = require('./standalone'); // #636

// Serve the socket.io browser client ourselves (TODO.md #111).
//
// socket.io ships its own handler for this file, but hardcodes
// `Cache-Control: public, max-age=0` (socket.io/dist/index.js) with no option
// to change it — so after #106 made every other asset immutable, this was the
// only asset still costing an origin round-trip on every page load, on all
// four pages. A 304 is still a full round-trip through the tunnel, which is
// exactly the latency #106 was about.
//
// It has to be served from a path OUTSIDE `/socket.io/`: engine.io claims
// that entire prefix at the HTTP-server level (it intercepts before Express
// is ever reached, and answers 400 for anything it doesn't recognise), so
// neither an Express route nor an express.static mount under `/socket.io/`
// can take effect. Verified empirically — see docs/fix-log for #111.
//
// socket.io's own `serveClient` is left ENABLED on purpose: the old
// `/socket.io/socket.io.min.js` URL keeps working, so any HTML still
// referencing it (a stale dist/ build — see TODO.md #109 — or a cached page)
// degrades to the previous behaviour instead of breaking with no global `io`.
const socketIoClientPath = path.join(
  path.dirname(require.resolve('socket.io/package.json')),
  'client-dist'
);
app.use('/vendor/socket.io', express.static(socketIoClientPath, socketIoClientOptions));

// Serve client static files. Cache policy (assets immutable, HTML always
// revalidated) lives in ./config/staticCache so it is unit-testable without
// booting this server — see TODO.md #106 for why the express.static default
// (`public, max-age=0`) was actively harmful here.
// Engine worker gets its own CSP (WASM compile), engine files are lease-gated (#405).
app.use(ENGINE_WORKER_PATH, (req, res, next) => { res.setHeader('Content-Security-Policy', ENGINE_WORKER_CSP); next(); });
// Multi-thread engine pages (#408): cross-origin isolation only where ENGINE_ISOLATED_PAGES lists it.
app.use(isolationMiddleware(parseIsolatedPages(config.ENGINE_ISOLATED_PAGES)));
app.use('/engine', createEngineFilesRouter({
  getLeaseManager: EngineHandler.getLeaseManager,
  dir: config.ENGINE_FILES_DIR || undefined,
  buildId: config.ENGINE_BUILD_ID,
}));

// #415 socket-direct (off unless DIRECT_SOCKET_URL): the direct port serves socket.io only; page
// navigations through Cloudflare get the route cookie (ticket) for eligible countries.
if (directCfg.enabled) app.use(directRoute.routeCookieMiddleware(directCfg, sessionManager));

// v2 SPA (F580), off unless V2_ENABLED. After the route cookie (v2 pages open the socket too), before
// express.static and the catch-all. V2_ROOT (#599): its pages at `/`; v1's routes below serve whatever it doesn't.
const v2 = require('./v2/serve');
if (config.V2_ENABLED) app.use('/v2', v2.createV2Router({ directCfg, sessionManager, root: config.V2_ROOT }));
const v2Root = config.V2_ROOT ? v2.createV2RootPages() : null;
if (v2Root) app.use(v2Root.router);

// Lobby preload hints as an origin `Link` header, replayed by Cloudflare Early Hints as 103 (#410).
app.use(indexLinkHints(clientPath));
// #548: static pages get their <head> in the request language (+ hreflang), so they precede express.static.
for (const [route, file, page] of [['/', 'index.html', 'home'], ['/index.html', 'index.html', 'home'],
  ['/login.html', 'login.html', 'login'], ['/rankings.html', 'rankings.html', 'rankings'], ['/clubs.html', 'clubs.html', 'clubs']]) {
  app.get(route, staticSeoPage(path.join(clientPath, file), page, setHtmlHeaders));
}
// #546: tournament detail is a static file URL (?id=), so its meta route must precede express.static.
app.get('/tournament.html', seoPage(path.join(clientPath, 'tournament.html'), 'tournament',
  (req) => ({ id: typeof req.query.id === 'string' ? req.query.id : '' }), setHtmlHeaders));
// #636: oauth-complete, offline + sw.js, diagnostic live in standalone/ (old URLs), with /shared/ for what they load.
mountStandalone(app);
app.use(express.static(clientPath, staticOptions));

// Reject cross-site writes before any /api router (#350).
app.use('/api', originGuard);

// REST API routes
app.use('/api/auth', authRouter);
app.use('/api/socket-ticket', require('./routes/socket-ticket'));
app.use('/api/games', gamesRouter);
app.use('/api/rankings', rankingsRouter);
app.use('/api/home', homeRouter);
app.use('/api/profile', profileRouter);
app.use('/api/clubs', clubsRouter);
app.use('/api/puzzles', puzzlesRouter);
app.use('/api/admin', adminRouter);
app.use('/api/friends', friendsRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/presence', presenceRouter);
app.use('/api/shell', shellRouter);
app.use('/api/challenges', challengesRouter);
app.use('/api/room-invites', roomInvitesRouter);
app.use('/api/dm', dmRouter);

// Public profile page: /u/<username> — same HTML for every name; profile.js reads the path.
// Club pages: /clubs.html (discover) and /c/<slug> (one club).
app.get('/c/:slug', staticSeoPage(path.join(clientPath, 'club.html'), 'club', setHtmlHeaders, (req) => !clubVisible(req.params.slug)));

// Puzzles (B203 7a-2): /puzzles (list) and /puzzle/<id> (solve); puzzle.js reads the path.
app.get('/puzzles', staticSeoPage(path.join(clientPath, 'puzzles.html'), 'puzzles', setHtmlHeaders));
// Authoring pages (7a-3): static paths, so they never collide with /puzzle/:id.
for (const [route, file] of [['/puzzles/new', 'puzzle-editor.html'], ['/puzzles/mine', 'puzzles-mine.html']]) {
  app.get(route, (req, res) => {
    setHtmlHeaders(res);
    res.sendFile(path.join(clientPath, file));
  });
}
// Staff console (R8 #205): one page, tabs read the hash. The old puzzle review URL redirects into it.
app.get('/admin', (req, res) => {
  setHtmlHeaders(res);
  res.sendFile(path.join(clientPath, 'admin.html'));
});
app.get('/puzzles/review', (req, res) => res.redirect(301, '/admin#puzzles'));
// #546: server-rendered meta (title/OG/canonical/robots) per entity; see server/seo/page-meta.js.
app.get('/puzzle/:id', seoPage(path.join(clientPath, 'puzzle.html'), 'puzzle', (req) => ({ id: req.params.id }), setHtmlHeaders));

// Replay page (B202): /replay/<gameId> — same HTML for every id; replay.js reads the path.
app.get('/replay/:id', seoPage(path.join(clientPath, 'replay.html'), 'replay',
  (req) => ({ id: req.params.id, source: req.query.source === 'tournament' ? 'tournament' : undefined }), setHtmlHeaders));

// Retired global history page (B202): old shared links keep working. `?id=` → the replay;
// otherwise the visitor's own profile history, or the login page. The file itself is gone, so
// express.static falls through to this route.
app.get('/history.html', (req, res) => {
  const id = typeof req.query.id === 'string' ? req.query.id.slice(0, 64) : '';
  if (id) {
    const source = req.query.source === 'tournament' ? '?source=tournament' : '';
    return res.redirect(302, `/replay/${encodeURIComponent(id)}${source}`);
  }
  const me = optionalUserId(req);
  const user = me ? database.getUserById(me) : null;
  res.redirect(302, user ? `/u/${encodeURIComponent(user.username)}#games` : '/login.html');
});

app.get('/u/:username', seoPage(path.join(clientPath, 'profile.html'), 'profile', (req) => ({ username: req.params.username }), setHtmlHeaders));
app.use('/api', tournamentGamesRouter);

// #599: v2's clean page URLs (room invites /room?id=…) still open the v1 page while V2_ROOT is off (rollback).
app.use(v2.v1AliasRouter());

// Catch-all: serve login page for unknown routes (SPA-style fallback)
app.get('*', (req, res) => {
  // If not an API request, redirect to login
  // #545: a file-looking path (robots-style probes, stale asset URLs) is a real 404, not a soft-404 login page.
  if (!req.path.startsWith('/api') && isFileLikePath(req.path)) {
    res.setHeader('Cache-Control', REVALIDATE);
    res.status(404).type('text/plain').send('Not found');
    return;
  }
  if (!req.path.startsWith('/api')) {
    if (v2Root && v2Root.missing(req, res)) return;
    // Same policy as express.static gives HTML — this path bypasses its
    // setHeaders hook, so set it explicitly (TODO.md #106). Browser policy only: this answers
    // every unknown URL, so letting the edge cache it would fill the cache with junk keys.
    res.setHeader('Cache-Control', REVALIDATE);
    res.sendFile(path.join(clientPath, 'login.html'));
    return;
  }
  res.status(404).json({ error: 'Not found' });
});

// Centralized Express error handler — must be mounted AFTER all routes
app.use(errorHandler);

// ---------------------------------------------------------------------------
// HTTP Server
// ---------------------------------------------------------------------------
const server = http.createServer(app);

// ---------------------------------------------------------------------------
// Socket.io
// ---------------------------------------------------------------------------
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || (process.env.NODE_ENV === 'production' ? false : '*'),
    methods: ['GET', 'POST'],
  },
});

// #415: strip client-supplied cf-* on the direct listener before anything reads them.
if (directCfg.enabled) {
  io.engine.use(directRoute.engineMiddleware(directCfg, sessionManager));
  io.engine.on('initial_headers', directRoute.directCookieHeaders(directCfg));
}

// Gate the main namespace before any board emission, subscription or room broadcast
io.use(verifySocketToken);

// Rebuild live/historical tournament state from SQLite (TODO.md #77) —
// before socketHandler.init() so every handler sees a warm state from the
// first connection, not an empty one that fills in only as new mutations
// happen.
tournamentManager.loadTournamentsFromDb();

// Wire up event handlers
socketHandler.init(io);

// F580: lease authorizer + analysis job for the v2 prototype.
if (config.V2_ENABLED) require('./v2/engine-access').wire(io);

// F525: put back the games saved by the previous process's graceful drain (flag-gated; before listen).
const drain = require('./socket/drain');
if (config.GRACEFUL_DRAIN) {
  drain.restoreOnBoot(io, { file: config.DRAIN_SNAPSHOT_PATH, ttlMs: config.DRAIN_SNAPSHOT_TTL_MS, rejoinMs: config.DRAIN_REJOIN_MS });
}

// The unlisted diagnostic namespace (TODO.md #168). Registered AFTER
// `io.use(verifySocketToken)` above and deliberately unaffected by it —
// `io.use` binds to the main namespace only, which is what lets `/diag` be
// unauthenticated without loosening anything for real players. It brings its
// own per-IP limiter; see server/socket/diag-namespace.js.
diagNamespace.register(io);

// Expired session rows do not clean themselves up the way an expired JWT did
// (TODO.md #68) — sweep once at startup, then hourly.
sessionManager.sweepExpiredSessions();
setInterval(() => sessionManager.sweepExpiredSessions(), config.SESSION_SWEEP_INTERVAL_MS).unref();
// B220: private chats expire after 3 days (reads also prune, throttled).
const dmService = require('./managers/DmService');
dmService.pruneExpired(Date.now(), true);
setInterval(() => dmService.pruneExpired(Date.now(), true), 3600 * 1000).unref();
// #495: repeat-leaver events are kept 7 days.
const abandonmentService = require('./managers/AbandonmentService');
abandonmentService.prune();
setInterval(() => abandonmentService.prune(), 3600 * 1000).unref();
// #496: rated-game presence summaries are kept 90 days.
const fairPlayPresence = require('./managers/FairPlayPresence');
fairPlayPresence.prune();
setInterval(() => fairPlayPresence.prune(), 3600 * 1000).unref();
// B450: club event reminders (30 min before, RSVPs only). Derived from club_events.starts_at/reminded_at, so a
// restart or deploy loses nothing; once at boot, then every minute.
const clubService = require('./managers/ClubService');
const remindClubEvents = () => {
  try { clubService.remindDueEvents(); } catch (err) { logger.error('[Club] event reminder sweep failed:', err); }
};
remindClubEvents();
setInterval(remindClubEvents, 60 * 1000).unref();

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
server.listen({ port: config.HTTP_PORT, host: config.LISTEN_HOST, backlog: config.LISTEN_BACKLOG }, () => {
  logger.info(`[Server] Play3CR listening on http://${config.LISTEN_HOST || 'localhost'}:${config.HTTP_PORT}`);
});
// #526: RED counters + move p99 on 127.0.0.1 only (never through the tunnel).
startMetricsServer({ port: config.METRICS_PORT, metrics, liveStats: () => ({ sockets: io.of('/').sockets.size }), logger });
const directListener = directCfg.enabled ? directRoute.startDirectListener(server, directCfg.port) : null;

// Last-resort safety net: an error that escapes every other try/catch (e.g. a
// bug in a socket handler not covered by SocketHandler.js's per-handler wrap)
// must not silently kill the whole process and drop every connected player.
process.on('uncaughtException', (err) => {
  metrics.uncaught();
  logger.error('[Server] Uncaught exception:', err.stack || err.message);
});

process.on('unhandledRejection', (reason) => {
  metrics.uncaught();
  logger.error('[Server] Unhandled rejection:', reason instanceof Error ? (reason.stack || reason.message) : reason);
});

const gracefulShutdown = () => {
  logger.info('[Server] Shutdown signal received. Shutting down gracefully.');
  // F525: freeze + save ongoing games first (sync), before anything that can take pm2's kill_timeout.
  if (config.GRACEFUL_DRAIN && drain.drainForShutdown(io, { file: config.DRAIN_SNAPSHOT_PATH }) === null) return;
  io.emit('server:shutdown', { message: 'Server đang khởi động lại. Vui lòng chờ.', code: 'SERVER_RESTARTING' });
  
  // Force close socket connections so the HTTP server can actually close
  io.disconnectSockets();
  if (directListener) directListener.close();

  server.close(() => {
    try { db.pragma('optimize'); db.close(); } catch (err) { logger.error('DB close error', err); }
    process.exit(0);
  });
};

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

module.exports = { app, server, io };
