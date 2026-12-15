// @ts-check
'use strict';
/**
 * Client-hosted engine socket protocol (#405, features/rapfi-engine/backend-design.md §3–§5).
 *
 *   engine:request {purpose, gameId?, variant}  C→S  ack {ok, leaseId, token, base, files, variant} | {ok:false, code}
 *                  variant 'multi' (#408) is granted only when the build has it; otherwise the ack says 'single'
 *   engine:ready   {leaseId, info?}             C→S  worker loaded → lease READY, jobs may flow; info.cores sizes multi threads
 *   engine:job     {leaseId, jobId, request, graceMs} S→C  libgomo rules, options, position and limits
 *   engine:event    {leaseId, jobId, events[]}    C→S  batched progress output
 *   engine:done    {leaseId, jobId, coord}   C→S  final best move
 *   engine:stop    {leaseId, jobId, hard} S→C  hard: terminate + respawn worker; false: request stop (multi YXSTOP)
 *   engine:end     {leaseId, reason}            S→C  lease over: client terminates its worker
 *   engine:error   {leaseId, jobId?, code}      C→S  load failure / crash
 *   engine:release {leaseId}                    C→S  host disposed: lease ends now (owner socket only, #587)
 *
 * The client is untrusted: every C→S event is checked for lease ownership (socket id), rate-limited and
 * size-capped; jobs are built only by the server (EngineService/JobFactory). Who may lease for a purpose is
 * decided by that purpose's injected authorizer (#590: one per purpose, so v2 analysis and the #407 bot seat
 * cannot overwrite each other, whatever the wiring order); a purpose with no authorizer is refused.
 * A lease dies with its socket (no reconnect grace): the host re-requests after a reconnect.
 */
const config = require('../../config');
const logger = require('../../utils/logger');
const { LeaseManager } = require('../../engine/LeaseManager');
const { EngineService } = require('../../engine/EngineService');
const { ClientWasmTransport } = require('../../engine/transports/ClientWasmTransport');
const { defaultRegistry } = require('../../engine/purposes');
const { resolveBuild, ENGINE_VARIANTS } = require('../../engine/build');
const { ERR, END } = require('../../engine/constants');
const { onValidated } = require('../../contracts/socket');
const {
  engineRequestSchema, engineReadySchema, engineEventSchema, engineDoneSchema, engineErrorSchema,
} = require('../../contracts/engine');

const MAX_TIMEOUTS = 2;          // consecutive job timeouts before the lease is ended (slow/silent client)
const MAX_STRIKES = 3;           // oversize / malformed / over-rate events before the lease is ended
const RATE = Object.freeze({
  request: { limit: 6, windowMs: 60 * 1000 },
  output: { limit: 30, windowMs: 1000 },     // line+done+error; the global flood cap is 50/s per socket
});

/** @type {any} */
const state = {
  enabled: config.ENGINE_LEASES_ENABLED,
  leases: null,
  build: undefined,
  buildOpts: { dir: config.ENGINE_FILES_DIR || undefined, buildId: config.ENGINE_BUILD_ID },
  authorizers: new Map(),         // #590: purpose → fn
  purposes: defaultRegistry(),
  sessions: new Map(),            // leaseId → { lease, socket, transport, service }
  requestLimiters: new Map(),     // F573: userId → { start, n } (oldest window first, pruned on expiry)
  readyHooks: new Set(),
  serviceOpts: {},
};

function leaseManager() {
  if (!state.leases) {
    state.leases = new LeaseManager(/** @type {any} */ ({ secret: config.JWT_SECRET, maxLeases: config.ENGINE_MAX_LEASES }));
    state.leases.on('end', onLeaseEnd);
    state.leases.startSweeper();
  }
  return state.leases;
}

function currentBuild() {
  if (state.build === undefined) state.build = resolveBuild(state.buildOpts);
  return state.build;
}

function onLeaseEnd(lease, reason) {
  const s = state.sessions.get(lease.id);
  state.sessions.delete(lease.id);
  if (!s) return;
  s.transport.close();
  s.service.removeAllListeners();
  if (s.socket.connected) s.socket.emit('engine:end', { leaseId: lease.id, reason });
  logger.info('[Engine] Lease ended', { leaseId: lease.id, uid: lease.userId, purpose: lease.purpose, reason });
}

/** Fixed-window counter per socket+bucket. → true when allowed. */
function makeLimiter(now = Date.now) {
  const hits = new Map();
  return (bucket) => {
    const { limit, windowMs } = RATE[bucket];
    const t = now();
    let h = hits.get(bucket);
    if (!h || t - h.start >= windowMs) { h = { start: t, n: 0 }; hits.set(bucket, h); }
    h.n++;
    return h.n <= limit;
  };
}

/** Drop expired per-user request-limit windows from the front of the Map (O(1) amortized). */
function _pruneRequestLimiters(now) {
  for (const [k, h] of state.requestLimiters) {
    if (now - h.start < RATE.request.windowMs) break;
    state.requestLimiters.delete(k);
  }
}

/** Shared per-user fixed-window limiter for `engine:request` (survives reconnect within window, pruned after). */
function allowRequestFor(uid, now = Date.now()) {
  _pruneRequestLimiters(now);
  let h = state.requestLimiters.get(uid);
  if (!h || now - h.start >= RATE.request.windowMs) {
    state.requestLimiters.delete(uid); // refresh insertion order so oldest windows stay at the front
    h = { start: now, n: 0 };
    state.requestLimiters.set(uid, h);
  }
  h.n++;
  return h.n <= RATE.request.limit;
}

/** F573: prune expired request-limit entries when a user's last socket disconnects (keeps active windows). */
function cleanupUser(userId) {
  const now = Date.now();
  _pruneRequestLimiters(now);
  const h = state.requestLimiters.get(userId);
  if (h && now - h.start >= RATE.request.windowMs) state.requestLimiters.delete(userId);
}

// Reuse the grant policy at every trust boundary. Session ids never enter the grant payload.
function recheck(lease) {
  const s = state.sessions.get(lease.id);
  try {
    if (s && state.enabled && config.ENGINE_OWNER_IDS.has(lease.userId) && s.socket.connected && s.socket.sessionId === lease.sessionId
        && s.socket.user.userId === lease.userId && leaseManager().owned(lease.id, s.socket.id) === lease
        && currentBuild()?.buildId === lease.buildId
        && state.authorizers.get(lease.purpose)?.(s.context) === true) return true;
  } catch (_) { /* fail closed on account or game lookup errors */ }
  revokeLease(lease.id);
  return false;
}

function register(io, socket) {
  const user = socket.user;
  const allowOutput = makeLimiter();
  const allowRequest = () => allowRequestFor((user && user.userId) || socket.id);
  const ackOf = (ack) => (typeof ack === 'function' ? ack : () => {});

  const strike = (s, code) => {
    s.lease.strikes = (s.lease.strikes || 0) + 1;
    logger.warn('[Engine] Client strike', { leaseId: s.lease.id, uid: user.userId, code, strikes: s.lease.strikes });
    if (s.lease.strikes >= MAX_STRIKES) leaseManager().revoke(s.lease.id, END.ABUSE);
  };

  /** Owner session for a C→S payload, or null (foreign socket, dead lease, bad payload). */
  const own = (p) => {
    if (!p || typeof p.leaseId !== 'string') return null;
    if (!leaseManager().owned(p.leaseId, socket.id)) return null;
    const s = state.sessions.get(p.leaseId);
    if (s && !state.enabled) { revokeLease(s.lease.id); return null; }
    return s || null;
  };

  onValidated(socket, 'engine:request', engineRequestSchema, async (p, ack) => {
    const reply = ackOf(ack);
    try {
      if (!state.enabled) return reply({ ok: false, code: ERR.DISABLED });
      if (!allowRequest()) return reply({ ok: false, code: ERR.RATE_LIMITED });
      // For every purpose, before its authorizer: the private build goes to the owner's accounts only (#645).
      if (!user || user.isGuest || !config.ENGINE_OWNER_IDS.has(user.userId)) return reply({ ok: false, code: ERR.FORBIDDEN });
      const purpose = typeof p.purpose === 'string' ? p.purpose : '';
      const gameId = p.gameId == null ? null : String(p.gameId).slice(0, 64);
      if (!state.purposes.get(purpose)) return reply({ ok: false, code: ERR.UNKNOWN_PURPOSE });
      if (p.variant !== undefined && !Object.hasOwn(ENGINE_VARIANTS, p.variant)) return reply({ ok: false, code: ERR.BAD_REQUEST });
      const build = currentBuild();
      if (!build) return reply({ ok: false, code: ERR.NO_BUILD });
      const authorize = state.authorizers.get(purpose);
      const context = { user, purpose, gameId, socket, mode: p.mode, preset: p.preset, source: p.source };
      if (purpose === 'accuracy' && (typeof p.gameId !== 'string' || gameId !== p.gameId)) return reply({ ok: false, code: ERR.BAD_REQUEST });
      let verdict = authorize ? authorize(context) : ERR.FORBIDDEN;
      if (verdict?.then) {
        verdict = await verdict;
        if (verdict === true && (!state.enabled || state.authorizers.get(purpose) !== authorize
            || currentBuild() !== build || socket.user !== user)) verdict = ERR.FORBIDDEN;
      }
      if (verdict !== true) return reply({ ok: false, code: typeof verdict === 'string' ? verdict : ERR.FORBIDDEN });
      if (!socket.connected) return undefined;
      const { lease, token } = leaseManager().grant({
        userId: user.userId, socketId: socket.id, purpose, gameId, takeover: p.takeover === true,
      });
      const variant = p.variant === 'multi' && build.variants.multi ? 'multi' : 'single';
      Object.assign(lease, { sessionId: socket.sessionId, buildId: build.buildId, variant,
        mode: p.mode, preset: p.preset, source: p.source, nextPly: 0 });
      const transport = new ClientWasmTransport({ leaseId: lease.id, variant, emit: (ev, data) => socket.emit(ev, data) });
      const service = new EngineService({ transport, purposes: state.purposes, ...state.serviceOpts });
      service.on('job:done', () => { lease.timeouts = 0; });
      service.on('job:error', ({ error }) => {
        if (error.code !== ERR.TIMEOUT) return;
        lease.timeouts++;
        if (lease.timeouts >= MAX_TIMEOUTS) leaseManager().revoke(lease.id, END.SLOW);
      });
      state.sessions.set(lease.id, { lease, socket, transport, service, context });
      logger.info('[Engine] Lease granted', { leaseId: lease.id, uid: user.userId, purpose, gameId });
      return reply({
        ok: true, leaseId: lease.id, token, variant,
        buildId: build.buildId, base: `/engine/p5/${build.buildId}/`, files: { ...build.variants[variant] },
      });
    } catch (e) {
      return reply({ ok: false, code: e && e.code && String(e.code).startsWith('ENGINE_') ? e.code : ERR.ENGINE_ERROR });
    }
  });

  onValidated(socket, 'engine:ready', engineReadySchema, (payload) => {
    const s = own(payload);
    if (!s || s.transport.ready || !recheck(s.lease)) return;
    leaseManager().markReady(s.lease.id);
    s.transport.setReady(payload.info);
    for (const fn of state.readyHooks) {
      try { fn({ leaseId: s.lease.id, lease: s.lease, service: s.service }); } catch (e) {
        logger.warn('[Engine] ready hook failed', { err: e && e.message });
      }
    }
  });

  // A rejected batch must never vanish silently: a dropped event corrupts the PV reducer and a dropped move
  // turns into a TIMEOUT. So any cap/rate violation fails the in-flight job explicitly (ENGINE_ERROR → caller
  // fallback) and counts a strike. engine:done skips the rate bucket: inFlight already allows one per job.
  /** @type {(fn: (s: any, p: any) => string | null | undefined, opts?: { limited?: boolean }) => (payload: any) => void} */
  const output = (fn, { limited = true } = {}) => (payload) => {
    const s = own(payload);
    if (!s) return;
    /** @type {string | null | undefined} */
    let r = limited && !allowOutput('output') ? ERR.RATE_LIMITED : null;
    if (!r) r = fn(s, payload);
    if (r === 'ok') leaseManager().touch(s.lease.id);
    if (r === 'ok' || r === 'stale') return;
    s.transport.deliverError(payload.jobId);
    strike(s, r);
  };

  onValidated(socket, 'engine:event', engineEventSchema, output((s, p) => s.transport.deliverEvents(p.jobId, p.events)));
  onValidated(socket, 'engine:done', engineDoneSchema, output((s, p) => s.transport.deliverDone(p.jobId, p.coord, p.finalStats), { limited: false }));
  onValidated(socket, 'engine:error', engineErrorSchema, output((s, p) => {
    if (!s.transport.ready) { leaseManager().revoke(s.lease.id, END.CLIENT_ERROR); return 'ok'; }
    return s.transport.deliverError(p.jobId, p.code);
  }));

  // #587: the owner gives the lease back (host disposed while the socket lives on). Owner socket only; no
  // touch(), no strike: a stale or foreign id is ignored.
  socket.on('engine:release', (payload) => {
    const id = payload && payload.leaseId;
    if (typeof id === 'string' && leaseManager().owned(id, socket.id)) leaseManager().revoke(id, END.RELEASED);
  });

  socket.on('disconnect', () => {
    if (state.leases) state.leases.revokeBySocket(socket.id, END.DISCONNECT);
  });
}

// ── Hooks for purposes wired elsewhere (#407 bot seat, analysis, …) ─────────

/** #590: authorizer for ONE purpose; fn({user, purpose, gameId, socket}) → true | ERR code (sync or async); null clears. */
function setAuthorizer(purpose, fn) {
  if (typeof purpose !== 'string' || !purpose) throw new TypeError('setAuthorizer(purpose, fn): purpose required');
  if (fn) state.authorizers.set(purpose, fn); else state.authorizers.delete(purpose);
}
/** fn({leaseId, lease, service}) on engine:ready. → unsubscribe. */
function onLeaseReady(fn) { state.readyHooks.add(fn); return () => state.readyHooks.delete(fn); }
function getService(leaseId) { const s = state.sessions.get(leaseId); return s ? s.service : null; }
function revokeLease(leaseId, reason = END.REVOKED) { return state.leases ? state.leases.revoke(leaseId, reason) : false; }
function revokeForGame(gameId, reason = END.GAME_OVER) { return state.leases ? state.leases.revokeByGame(gameId, reason) : 0; }
function getLeaseManager() { return leaseManager(); }

/** Test seam. */
/** @param {{ enabled?: boolean, buildOpts?: any, serviceOpts?: any, purposes?: any, leases?: any }} [opts] */
function _configure({ enabled, buildOpts, serviceOpts, purposes, leases } = {}) {
  if (enabled !== undefined) state.enabled = enabled;
  if (buildOpts) { state.buildOpts = buildOpts; state.build = undefined; }
  if (serviceOpts) state.serviceOpts = serviceOpts;
  if (purposes) state.purposes = purposes;
  if (leases) {
    if (state.leases) state.leases.stopSweeper();
    state.leases = leases;
    leases.on('end', onLeaseEnd);
  }
}
function _reset() {
  if (state.leases) { state.leases.revokeWhere(() => true, END.REVOKED); state.leases.stopSweeper(); }
  state.leases = null;
  state.sessions.clear();
  state.requestLimiters.clear();
  state.readyHooks.clear();
  state.authorizers.clear();
  state.enabled = config.ENGINE_LEASES_ENABLED;
  state.build = undefined;
  state.buildOpts = { dir: config.ENGINE_FILES_DIR || undefined, buildId: config.ENGINE_BUILD_ID };
  state.serviceOpts = {};
  state.purposes = defaultRegistry();
}

module.exports = {
  register, recheck, cleanupUser, setAuthorizer, onLeaseReady, getService, revokeLease, revokeForGame, getLeaseManager,
  ENGINE_RATE: RATE, _configure, _reset, _requestLimiterCount: () => state.requestLimiters.size,
};
