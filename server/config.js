'use strict';

// =============================================================================
// GomokuVN — Server Configuration
// All constants are defined here. Never use magic numbers elsewhere.
// =============================================================================

// Pull in a local .env before anything reads process.env. Real environment
// variables always win; see server/utils/load-env.js for why this exists and
// what it deliberately does not do.
require('./utils/load-env').loadEnv();

// --- Room limits ---
// Overridable via env var so the capacity-test harness (scripts/capacity-test/)
// can dial concurrency for a run without editing this tracked file each time
// (see TODO.md #26 / instruction.md §B26). Unset in production — the literal
// defaults below are what actually ships.
//
// Raised 2026-08-03 (TODO.md #31) from the original 10/20 (200 total
// room-members) to 50/40 (2000 total): these were always an abuse-prevention
// choice, not a capacity one (see docs/stress-test-report.md §8) — the
// server itself is verified clean up to ~3000-4000 concurrent players
// (docs/stress-test-report.md §9-10, TODO.md #27-29), so 2000 total
// room-members still leaves comfortable headroom under that ceiling.
// MAX_ROOMS_PER_IP was deliberately left at 3 (not asked for, not scaled
// up) — see the comment on it below for why that's still a meaningful cap
// at the new pool size.
const MAX_ROOMS             = parseInt(process.env.MAX_ROOMS, 10) || 50;
// Per-IP share of MAX_ROOMS. Deliberately not 1: phones on the same mobile
// carrier NAT, and everyone on one office/school/home wifi, share a public IP,
// so a limit of 1 would lock out real users who did nothing wrong. 3 still
// stops one client from taking the whole MAX_ROOMS pool — and still does at
// MAX_ROOMS=50 (3/50 = 6% of the pool, tighter in relative terms than the
// original 3/10 = 30%), so this was not raised alongside MAX_ROOMS.
const MAX_ROOMS_PER_IP      = parseInt(process.env.MAX_ROOMS_PER_IP, 10) || 3;
// A room whose sole occupant just disconnected sits in EMPTY_ROOM_GRACE_MS
// (below) still counting toward MAX_ROOMS_PER_IP even though it's abandoned
// in every practical sense — that let a stray disconnect eat into a shared
// IP's quota for up to 20s with nobody actually online. MAX_ROOMS_PER_IP
// itself now only counts rooms NOT currently in that grace window (see
// RoomManager.createRoom's graceRoomIds param), so a real new room isn't
// blocked by one that's mid-teardown. This second, separate cap exists so
// that exemption can't be turned into a bypass: an attacker repeatedly
// creating a room and immediately disconnecting it (which starts a fresh
// grace timer each time) can still be capped, since grace-room count is
// checked on its own instead of being uncounted entirely. See TODO.md #43 /
// instruction.md §43.
const MAX_GRACE_ROOMS_PER_IP = parseInt(process.env.MAX_GRACE_ROOMS_PER_IP, 10) || 3;
const MAX_USERS_PER_ROOM    = parseInt(process.env.MAX_USERS_PER_ROOM, 10) || 40; // 2 players + 38 guests
// #381: how many online users a lobby client mirrors (snapshot + patches); the rest is searched on demand.
// #382: how many rooms a lobby client mirrors live; the rest is fetched a page at a time on demand.
const LOBBY_ROOM_PAGE_SIZE  = parseInt(process.env.LOBBY_ROOM_PAGE_SIZE, 10) || 30;
const ONLINE_PAGE_SIZE      = parseInt(process.env.ONLINE_PAGE_SIZE, 10) || 50;

// --- Auth rate limit ---
// `authLimiter` in server/routes/auth.js — 20 req/15min/IP by default, same
// override pattern as MAX_ROOMS_PER_IP above (TODO.md #141): lets the e2e
// harness raise the budget for a run without touching this tracked file.
// Unset in production — 20 is what actually ships (instruction.md §B141).
const AUTH_LIMITER_MAX      = parseInt(process.env.AUTH_LIMITER_MAX, 10) || 20;
const IDLE_TIMEOUT_MS       = 600_000; // 10 minutes
const IDLE_SCAN_INTERVAL_MS = 60_000;  // How often rooms are scanned against IDLE_TIMEOUT_MS

// --- Disconnect grace ---
const DISCONNECT_GRACE_MS   = 60_000; // 60 seconds
// How long a room with exactly one occupant is kept alive after that
// occupant's socket drops before being destroyed as "empty". A full-page
// navigation (index.html -> room.html, or any reload) always disconnects the
// old socket before the new page's socket reconnects; over a real network
// that gap can be several seconds, not the near-zero gap seen on localhost.
// Without this grace, that gap alone destroys a just-created room before its
// creator's room.html socket ever gets to join it. Bounded — not "wait
// forever" — so a genuinely abandoned solo room still gets reclaimed
// promptly. See TODO.md #18 / instruction.md §B18 (second pass).
const EMPTY_ROOM_GRACE_MS   = parseInt(process.env.EMPTY_ROOM_GRACE_MS, 10) || 20_000;
// A guest/spectator (or a seated player whose game isn't 'ongoing' yet) who
// drops connection while other people remain in the room used to be removed
// immediately — no grace at all — unlike the two cases above. That gap made a
// brief mobile network blip (screen lock, wifi handoff) permanently evict
// them and, on reconnect, made the client wrongly show "Phòng không còn tồn
// tại" even though the room was still alive with other people in it. See
// TODO.md #39 / instruction.md §39.
const SPECTATOR_GRACE_MS    = parseInt(process.env.SPECTATOR_GRACE_MS, 10) || 30_000;

// --- Game / Board ---
const DEFAULT_BOARD_SIZE    = 17;
const VALID_BOARD_SIZES     = [15, 17, 19, 20];
const DEFAULT_TIMER_MODE    = 'per_move';
const DEFAULT_TIMER_SECONDS = 60;
const DEFAULT_TIMER_INCREMENT_SECONDS = 0;
const TIME_REQUEST_BONUS    = 30;  // Seconds added per "Xin Time" request
const TIME_REQUEST_FREE     = 3;   // Number of free "Xin Time" requests before needing permission

// --- Friend challenge (#222) ---
const CHALLENGE_SERIES_MAX_GAMES = 99;               // any integer 1..99 (presets 1/3/5 + custom)
const SWAP_MIN_RATED_GAMES     = 20;               // both players, in the played category
const SWAP_COOLDOWN_MS         = 24 * 60 * 60 * 1000; // per pair, any category

// --- WALL mechanic ---
const WALL_COUNT            = 3;
const WALL_EDGE_MIN_DIST    = 4;   // Min distance from any board edge
const WALL_CENTER_ZONE      = 1;   // Center ±1 cells is forbidden (3x3 zone)
const WALL_MIN_CHEBYSHEV    = 5;   // Chebyshev dist between any 2 walls must be >= 5
const WALL_RETRY_LIMIT      = 100;

// --- PORTAL mechanic ---
const PORTAL_PAIR_COUNT     = 2;
const PORTAL_MIN_CHEBYSHEV  = 5;   // Min Chebyshev dist between any 2 portal cells
const PORTAL_EDGE_MIN_DIST  = 4;   // Min distance from any board edge
const PORTAL_RETRY_LIMIT    = 100;

// --- Chat rate limiting ---
const CHAT_RATE_LIMIT       = 5;    // Max messages per window
const CHAT_RATE_WINDOW_MS   = 3000; // Window duration

// --- Private (1-on-1 lobby) chat — #159 ---
// Deliberately separate constants from the room-chat limits above: the two
// flows are tuned independently and sharing CHAT_RATE_LIMIT would couple them.
const PRIVATE_CHAT_RATE_LIMIT     = 5;    // Max private messages per window per user
const PRIVATE_CHAT_RATE_WINDOW_MS = 3000; // Window duration
const PRIVATE_CHAT_ALLOW_GUESTS   = true; // When false, guests can neither send nor receive private chat

// --- Authentication ---
const JWT_SECRET  = process.env.JWT_SECRET || 'gomokuvn-dev-secret-change-in-production';
if (process.env.NODE_ENV !== 'test' && JWT_SECRET === 'gomokuvn-dev-secret-change-in-production') {
  throw new Error(
    'JWT_SECRET must be set (no default secret allowed outside test).\n' +
    'For local development, run ./start.sh — it generates one into .env on ' +
    'first run. Otherwise export JWT_SECRET yourself, e.g.\n' +
    "  JWT_SECRET=$(node -e \"console.log(require('crypto').randomBytes(48).toString('base64url'))\") npm start"
  );
}
// JWT is no longer the session credential (TODO.md #68 — sessions now live in
// the `sessions` table, browser holds an opaque id). These two remain ONLY for
// the time-boxed migration path: POST /api/auth/upgrade-session still verifies
// a legacy token issued before the switch. Sockets require a session and a ticket.
const JWT_EXPIRY  = '7d';
const JWT_GUEST_EXPIRY = '24h';
const BCRYPT_ROUNDS = 12;

// --- OAuth (Google, TODO.md #91) ---
// Optional, unlike JWT_SECRET: an environment that hasn't configured Google
// OAuth (local dev without it, CI) must still boot. The routes check for
// null themselves and respond with a clear "not configured" error instead.
//
// No GOOGLE_CALLBACK_URL here on purpose (removed post-launch — see
// docs/fix-log for the incident): a single fixed callback URL breaks the
// moment the app is reachable under more than one origin at once (e.g.
// localhost:3000 for local testing AND a Cloudflare Tunnel domain for real
// use) — the state cookie set on one origin never reaches Google's redirect
// back to the other. routes/auth.js now derives the callback URL from each
// request's own Host header instead, so every origin that's actually
// registered as an authorized redirect URI in Google Cloud Console works.
const GOOGLE_CLIENT_ID     = process.env.GOOGLE_CLIENT_ID || null;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || null;

// --- Sessions (TODO.md #68) ---
// Same lifetimes the JWTs had, so the switch changes the mechanism without
// silently changing how long people stay signed in.
const SESSION_TTL_MS       = 7 * 24 * 60 * 60 * 1000;  // 7 days  — registered users
const SESSION_GUEST_TTL_MS = 24 * 60 * 60 * 1000;      // 24 hours — guests
const SESSION_COOKIE_NAME  = 'gvn_session';
// Expired rows do not disappear on their own the way an expired JWT does.
const SESSION_SWEEP_INTERVAL_MS = 60 * 60 * 1000;      // hourly
// F573: max simultaneous socket connections (tabs) sharing one browser sessionId.
const MAX_SOCKETS_PER_SESSION   = parseInt(process.env.MAX_SOCKETS_PER_SESSION, 10) || 5;
// B576: wait window for active Engine.IO ping of existing siblings when a session hits the tab cap.
// Stays below SocketClient.DIRECT_TIMEOUT_MS (4000 ms) so direct-route handshakes never time out.
const TAB_LIMIT_PROBE_MS        = parseInt(process.env.TAB_LIMIT_PROBE_MS, 10) || 2500;
// B578: how long a sibling reaped by the tab-cap probe can reclaim its slot on reconnect (same
// sessionId + clientId) and evict the tab that displaced it. Matches DISCONNECT_GRACE_MS (60 s).
const TAB_LIMIT_RECLAIM_MS      = parseInt(process.env.TAB_LIMIT_RECLAIM_MS, 10) || 60 * 1000;
// B578: probe exemption window after a tab reclaims its slot, against any new tab. The tab it evicted is
// exempted for good (SocketHandler `_reclaimedFrom`), so no retry schedule has to fit in this window.
// Engine.IO's own heartbeat (~45 s) still reaps a genuinely half-open socket regardless of this shield.
const TAB_LIMIT_RECLAIM_SHIELD_MS = parseInt(process.env.TAB_LIMIT_RECLAIM_SHIELD_MS, 10) || 70 * 1000;

// Guest name generation moved into auth.js (TODO.md #163) — names are now
// `guest` + 4 digits, so the adjective/noun word lists are gone.

// --- HTTP ---
const HTTP_PORT = process.env.PORT || 3000;
// TCP accept-queue depth passed to server.listen(). Node's own default is 511,
// which the kernel silently overflows (dropping SYNs — surfacing to clients as
// "connect timeout", and NEVER as a server-side log line) once thousands of NEW
// connections arrive in the same burst. Measured directly, at 4000 players
// connecting at once: with 511 the run lost ~12-14% of connections and
// TcpExtListenOverflows climbed by ~14 000; with 4096 the same run completed
// 100% with zero errors. See docs/stress-test-report.md §10.
// The kernel caps this at net.core.somaxconn, so a value larger than the host
// allows is silently clamped rather than failing — safe to leave high.
const LISTEN_BACKLOG = parseInt(process.env.LISTEN_BACKLOG, 10) || 4096;
// #729: how long an idle HTTP connection stays open. Must exceed the idle time of every proxy in front (cloudflared 90 s,
// Caddy 2 min), so that the proxy always closes first. Node's default is 5 s: it closed connections just as a proxy put
// the next request on them, and a POST lost that way is not retried (502).
const HTTP_KEEP_ALIVE_MS = 125_000;
// #730: page reads take turns behind live play (server/middleware/live-first.js). LIVE_FIRST=0 switches it off.
const LIVE_FIRST = process.env.LIVE_FIRST !== '0';
// #417: interface for HTTP_PORT. Unset = all interfaces (dev/LAN). Production sets
// 127.0.0.1 so only the local cloudflared can reach Node even if ufw is misconfigured.
const LISTEN_HOST = (process.env.LISTEN_HOST || '').trim() || undefined;
// #526: loopback-only metrics listener (127.0.0.1). 0 = off; off under Jest so suites that boot
// index.js don't fight over the port.
const METRICS_PORT = process.env.METRICS_PORT !== undefined
  ? (parseInt(process.env.METRICS_PORT, 10) || 0)
  : (process.env.NODE_ENV === 'test' ? 0 : 9464);

// --- Security ---
const MAX_EVENTS_PER_SECOND = 50; // Socket flood protection
const FLOOD_DISCONNECT_STREAK = 5; // Consecutive over-limit 1s windows before force-disconnect

// --- Tournament (features/tournament/, TODO.md #48) ---
const TOURNAMENT_FORMATS = ['swiss', 'round_robin', 'double_elim', 'team'];
// Per-match scheduling deadline (decision 2 in features/tournament/planning.md):
// counted from when a pairing is announced, not per-round/per-tournament.
// 48h gives a same-day-negotiate, next-day-play window without forcing same-day
// play — a real "self-dealt" World-Blitz-Cup-style pair needs room to find a
// mutually free slot. Organizer-configurable per tournament via ruleSet.
const DEFAULT_SCHEDULING_WINDOW_MS = parseInt(process.env.TOURNAMENT_SCHEDULING_WINDOW_MS, 10) || 48 * 60 * 60 * 1000;
// Only one tiebreak method is implemented (decision 9) — kept as a ruleSet
// field, not a hardcoded constant, so a future format-specific override has
// somewhere to live without a schema change.
const DEFAULT_TIEBREAK_RULE = 'buchholz_sonneborn_berger';
// Deadline-sweep cadence (design answer (b) in the Phase 1-6 plan): mirrors
// RoomManager's IDLE_SCAN_INTERVAL_MS pattern — one setInterval scanning a
// Map of only currently-pending deadlines, not one timer per pairing. 10s is
// tight enough that a missed deadline resolves promptly, loose enough to be
// cheap even with many concurrent tournaments.
const TOURNAMENT_DEADLINE_SCAN_INTERVAL_MS = parseInt(process.env.TOURNAMENT_DEADLINE_SCAN_INTERVAL_MS, 10) || 10_000;
// #554 (user 2026-12-05): open round robin decides a no-show at agreedTime + this grace
// (one checked in -> walkover, none -> void 0-0), not at the end date weeks later.
const RR_OPEN_AGREED_TIME_GRACE_MS = parseInt(process.env.RR_OPEN_AGREED_TIME_GRACE_MS, 10) || 30 * 60 * 1000;
// #555 (user 2026-12-06): a tournament check-in lapses after this long if the opponent hasn't
// checked in too, so a stale check-in can't start a game days later with the player gone.
const TOURNAMENT_CHECKIN_TTL_MS = parseInt(process.env.TOURNAMENT_CHECKIN_TTL_MS, 10) || 10 * 60 * 1000;
// #558 (user 2026-12-06): between games of a series, each window of this length that ends with one
// player absent awards a forfeit game to the present one (both absent: void, nothing counted).
const TOURNAMENT_SERIES_ABSENCE_MS = parseInt(process.env.TOURNAMENT_SERIES_ABSENCE_MS, 10) || 15 * 60 * 1000;
// #561 (user 2026-12-06): auto-queue mode — a match assigned by the server is decided as a no-show
// at assignment + this grace (same length as the check-in TTL).
const AUTO_QUEUE_GRACE_MS = parseInt(process.env.AUTO_QUEUE_GRACE_MS, 10) || 10 * 60 * 1000;

// --- Diagnostic latency page (/diag) — TODO.md #168 ---
// An UNLISTED, UNAUTHENTICATED namespace a reporting player is sent directly,
// so that the high-latency players behind #155/#165 can measure their own
// connection without playing a ranked game. Every limit below is this
// namespace's own: it deliberately shares nothing with the main socket's
// rate-limiter or room quotas (see server/socket/diag-namespace.js).
//
// 5 runs/IP/hour, counted when a run STARTS, not when it is submitted —
// counting on submit would let someone run the probe a hundred times and
// simply never press send.
const DIAG_RUNS_PER_IP        = parseInt(process.env.DIAG_RUNS_PER_IP, 10) || 5;
const DIAG_RUN_WINDOW_MS      = parseInt(process.env.DIAG_RUN_WINDOW_MS, 10) || 60 * 60 * 1000;
// Hard cap on a submitted result, measured on the JSON text. The legitimate
// payload is ~1-2 KB; this is headroom, not a target.
const DIAG_MAX_PAYLOAD_BYTES  = parseInt(process.env.DIAG_MAX_PAYLOAD_BYTES, 10) || 8 * 1024;
const DIAG_MAX_NAME_LEN       = parseInt(process.env.DIAG_MAX_NAME_LEN, 10) || 40;
const DIAG_MAX_FEEDBACK_LEN   = parseInt(process.env.DIAG_MAX_FEEDBACK_LEN, 10) || 500;
// Privacy retention (R6): JSONL files older than this are deleted. Pruning
// runs on write — a server that records nothing for 90 days keeps its old
// files, which is accepted rather than adding a cron for it.
const DIAG_RETENTION_DAYS     = parseInt(process.env.DIAG_RETENTION_DAYS, 10) || 90;
// Where the JSONL lives. Overridable so tests never touch the real folder.
const DIAG_RESULTS_DIR        = process.env.DIAG_RESULTS_DIR || null;
// Browser engine, off by default. Only the accounts listed in ENGINE_OWNER_IDS (user ids, comma list) ever get it, whatever
// their role: sending the private GPL build to anyone else would oblige us to send its source too (#645). Empty = nobody.
const ENGINE_OWNER_IDS = new Set((process.env.ENGINE_OWNER_IDS || '').split(',').map(id => id.trim()).filter(Boolean));
const ENGINE_LEASES_ENABLED   = process.env.ENGINE_LEASES_ENABLED === 'true';
// Where `<buildId>/rapfi-*.{js,wasm,data}` live (#406 output). Overridable so tests use a fixture dir.
const ENGINE_FILES_DIR        = process.env.ENGINE_FILES_DIR || null;
// Which build to hand out; null = the only/first `<hex12>` dir found in ENGINE_FILES_DIR.
const ENGINE_BUILD_ID         = process.env.ENGINE_BUILD_ID || null;
const ENGINE_MAX_LEASES       = parseInt(process.env.ENGINE_MAX_LEASES, 10) || 200;
// Comma list of HTML paths served cross-origin isolated (COEP require-corp) so the multi-thread engine can run
// there (#408). Empty by default: COEP blocks cross-origin subresources such as the Cloudflare beacon.
const ENGINE_ISOLATED_PAGES   = process.env.ENGINE_ISOLATED_PAGES || '';


// e2e only: WebKit applies `upgrade-insecure-requests` + HSTS to http://localhost (Chromium/Firefox exempt loopback),
// so every asset becomes https://localhost and fails the TLS handshake. Set only on a throwaway local test server.
const PLAIN_HTTP_TEST         = process.env.PLAIN_HTTP_TEST === '1' || process.env.PLAIN_HTTP_TEST === 'true';

// Graceful drain on deploy (F525, features/graceful-drain). OFF by default: SIGTERM then writes ongoing games to
// a JSON file next to the DB and the next boot restores them. Older than the TTL = a stale file, ignored.
const GRACEFUL_DRAIN          = process.env.GRACEFUL_DRAIN === '1' || process.env.GRACEFUL_DRAIN === 'true';
const DRAIN_SNAPSHOT_PATH     = process.env.DRAIN_SNAPSHOT_PATH
  || require('path').join(require('path').dirname(process.env.GOMOKU_DB_PATH || require('path').join(__dirname, 'db', 'gomoku.db')), 'room-snapshot.json');
const DRAIN_SNAPSHOT_TTL_MS   = parseInt(process.env.DRAIN_SNAPSHOT_TTL_MS, 10) || 120_000;
// After a restore, a seated player still without a socket after this long enters the normal disconnect path.
const DRAIN_REJOIN_MS         = parseInt(process.env.DRAIN_REJOIN_MS, 10) || 30_000;

// Per-game clock for the solo measurement board. Deliberately NOT
// DEFAULT_TIMER_SECONDS: a ~60s run against a 60s per-game budget would time
// out mid-measurement and end the session before enough samples exist. Sized
// to outlast a full run with room to spare.
const DIAG_TIMER_SECONDS      = parseInt(process.env.DIAG_TIMER_SECONDS, 10) || 300;

module.exports = {
  GRACEFUL_DRAIN,
  DRAIN_SNAPSHOT_PATH,
  DRAIN_SNAPSHOT_TTL_MS,
  DRAIN_REJOIN_MS,
  MAX_ROOMS,
  MAX_ROOMS_PER_IP,
  MAX_GRACE_ROOMS_PER_IP,
  MAX_USERS_PER_ROOM,
  ONLINE_PAGE_SIZE,
  LOBBY_ROOM_PAGE_SIZE,
  AUTH_LIMITER_MAX,
  IDLE_TIMEOUT_MS,
  IDLE_SCAN_INTERVAL_MS,
  DISCONNECT_GRACE_MS,
  EMPTY_ROOM_GRACE_MS,
  SPECTATOR_GRACE_MS,
  DEFAULT_BOARD_SIZE,
  VALID_BOARD_SIZES,
  DEFAULT_TIMER_MODE,
  DEFAULT_TIMER_SECONDS,
  DEFAULT_TIMER_INCREMENT_SECONDS,
  TIME_REQUEST_BONUS,
  TIME_REQUEST_FREE,
  CHALLENGE_SERIES_MAX_GAMES,
  SWAP_MIN_RATED_GAMES,
  SWAP_COOLDOWN_MS,
  WALL_COUNT,
  WALL_EDGE_MIN_DIST,
  WALL_CENTER_ZONE,
  WALL_MIN_CHEBYSHEV,
  WALL_RETRY_LIMIT,
  PORTAL_PAIR_COUNT,
  PORTAL_MIN_CHEBYSHEV,
  PORTAL_EDGE_MIN_DIST,
  PORTAL_RETRY_LIMIT,
  CHAT_RATE_LIMIT,
  CHAT_RATE_WINDOW_MS,
  PRIVATE_CHAT_RATE_LIMIT,
  PRIVATE_CHAT_RATE_WINDOW_MS,
  PRIVATE_CHAT_ALLOW_GUESTS,
  JWT_SECRET,
  JWT_EXPIRY,
  JWT_GUEST_EXPIRY,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  SESSION_TTL_MS,
  SESSION_GUEST_TTL_MS,
  SESSION_COOKIE_NAME,
  SESSION_SWEEP_INTERVAL_MS,
  MAX_SOCKETS_PER_SESSION,
  TAB_LIMIT_PROBE_MS,
  TAB_LIMIT_RECLAIM_MS,
  TAB_LIMIT_RECLAIM_SHIELD_MS,
  BCRYPT_ROUNDS,
  HTTP_PORT,
  PLAIN_HTTP_TEST,
  LISTEN_BACKLOG,
  HTTP_KEEP_ALIVE_MS,
  LIVE_FIRST,
  LISTEN_HOST,
  METRICS_PORT,
  MAX_EVENTS_PER_SECOND,
  FLOOD_DISCONNECT_STREAK,
  TOURNAMENT_FORMATS,
  DEFAULT_SCHEDULING_WINDOW_MS,
  DEFAULT_TIEBREAK_RULE,
  TOURNAMENT_DEADLINE_SCAN_INTERVAL_MS,
  RR_OPEN_AGREED_TIME_GRACE_MS,
  TOURNAMENT_CHECKIN_TTL_MS,
  TOURNAMENT_SERIES_ABSENCE_MS,
  AUTO_QUEUE_GRACE_MS,
  DIAG_RUNS_PER_IP,
  DIAG_RUN_WINDOW_MS,
  DIAG_MAX_PAYLOAD_BYTES,
  DIAG_MAX_NAME_LEN,
  DIAG_MAX_FEEDBACK_LEN,
  DIAG_RETENTION_DAYS,
  DIAG_RESULTS_DIR,
  DIAG_TIMER_SECONDS,
  ENGINE_LEASES_ENABLED,
  ENGINE_OWNER_IDS,
  ENGINE_FILES_DIR,
  ENGINE_BUILD_ID,
  ENGINE_MAX_LEASES,
  ENGINE_ISOLATED_PAGES,
};
