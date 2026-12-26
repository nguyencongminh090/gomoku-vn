'use strict';
const { emitJoined } = require('./snapshot');

/**
 * SocketHandler.js — Socket.io event routing orchestrator.
 *
 * This file is intentionally thin. All domain logic lives in handlers/:
 *   - handlers/LobbyHandler.js      — lobby:*, room:create, room:join
 *   - handlers/RoomHandler.js       — room:leave, sit, stand, settings, ready, kick
 *   - handlers/GameHandler.js       — game:*
 *   - handlers/ChatHandler.js       — chat:message
 *   - handlers/DisconnectHandler.js — disconnect grace period
 *   - handlers/TournamentHandler.js      — tournament:* (create/register/pairing scheduling)
 *   - handlers/TournamentMatchHandler.js — tmatch:* (a pairing's live GameEngine)
 *
 * No event names or payload structures are changed by this refactor.
 */

const logger             = require('../utils/logger');
const { clientInfoFromSocket } = require('../utils/geo');
const roomManager        = require('../managers/RoomManager');
const sessionManager     = require('../managers/SessionManager');
const config             = require('../config');
const database           = require('../db/database');
const chatManager        = require('../managers/ChatHandler'); // #396: was required per disconnect
const { createTransportStats } = require('./transport-stats');
const { metrics } = require('../utils/metrics'); // #526
const { createEventLimiter } = require('./event-rate-limit'); // #528
const attachments = require('./attachments'); // F572
const tickets = require('./socket-ticket'); // #728
const gameControl = require('./game-control'); // F573
const { syncRoomPresence } = require('./room-presence'); // B575

// #434: share of sockets on long-polling, logged every TRANSPORT_LOG_MS.
const transportStats = createTransportStats();
const TRANSPORT_LOG_MS = 10 * 60 * 1000;

// Room payloads carry each member's avatar URL (null for guests / no avatar) — same shape as profile.js.
roomManager.frameLookup = require('../managers/rank-cache').frameOf;
roomManager.avatarLookup = require('../managers/avatar-lookup').avatarUrlFor;
// #488: room members in grace carry their deadline (presence adapter reads the grace timers).
roomManager.graceLookup = (userId) => require('../presence').graceUntil(userId);
// Lobby cards show each seated member's rating in the room's rule pool (#364).
roomManager.ratingLookup = require('../managers/seat-rating').seatRating;
// F453: "Club members" rooms — who may take a seat.
roomManager.clubIdsOf = require('../managers/club-ids-lookup').clubIdsOf;
const {
  timerMap,
  trackSocket,
  evictSocket,
  untrackSocket,
  getActiveSockets,
  hasActiveSocket,
  isSocketActive,
  isSocketAway,
  emitToUser,
  pickPreferredSocket,
  broadcastLobbyUpdate,
  broadcastOnlineUsers,
  setHideOnline,
  awayUsers,
  getOnlineUsersSorted,
  broadcastRoomUpdate,
  clearRoomUpdateSnapshot,
  cleanupRoomTimer,
  buildRoomStatePayload,
  disconnectTimers,
  emptyRoomGraceTimers,
  spectatorGraceTimers,
  leaveLobby,
  onRatingsChanged,
} = require('./state');

const LobbyHandler      = require('./handlers/LobbyHandler');
const RoomHandler       = require('./handlers/RoomHandler');
const GameHandler       = require('./handlers/GameHandler');
const ChatHandler       = require('./handlers/ChatHandler');
const PrivateChatHandler = require('./handlers/PrivateChatHandler');
const DisconnectHandler = require('./handlers/DisconnectHandler');
const TournamentHandler      = require('./handlers/TournamentHandler');
const TournamentMatchHandler = require('./handlers/TournamentMatchHandler');
const EngineHandler     = require('./handlers/EngineHandler');
const presence               = require('../presence');
const tournamentState        = require('./tournamentState');
const HomeFeed               = require('./home-feed');

/**
 * Initialize the Socket.io event handler.
 * @param {import('socket.io').Server} io
 */
function init(io) {
  // #487: the one presence derivation reads activity from live tournament matches.
  presence.setHooks({
    inTournament: (userId) => {
      for (const m of tournamentState.tournamentGameMap.values()) if (m.entryByUserId && m.entryByUserId.has(userId)) return true;
      return false;
    },
  });

  // One-time wiring of TournamentManager's events (tournament_started,
  // tournament_completed, pairing_changed) to broadcasts — see
  // TournamentHandler.js's header for why this is init(), not register().
  TournamentHandler.init(io);

  // #439: after a rating write the rank cache rebuilds on a timer; the lobby re-sends what shows it.
  require('../managers/rank-cache').onChange((changedUserIds) => onRatingsChanged(io, changedUserIds));

  // Friend challenges (#198): a seated pair is redirected on whichever sockets are live;
  // socket-less pages rejoin by user id when room.html connects.
  require('../managers/ChallengeService').setHooks({
    // Seat check only: "did they ever connect a socket?" — NOT presence (#372 review). An away
    // room tab must keep its seat; a heartbeat from social.html is not a socket in the room.
    isOnline: (userId) => presence.hasSocket(userId),
    onlineUsers: () => getOnlineUsersSorted(), // #361 Home picker: visible presence only (ids — no avatar lookup per online user, #381)
    onRoomChanged: (room) => { broadcastRoomUpdate(io, room); broadcastLobbyUpdate(io, room.roomId); },
    onSeated: (room, userIds) => {
      const payload = roomManager.serializeRoom(room);
      for (const uid of userIds) {
        // F573: redirect ONE preferred tab (active/visible first) so a second lobby tab isn't dragged in.
        // Only a page that acts on room:joined: a tournament page would swallow it.
        const s = pickPreferredSocket(uid, attachments.opensRooms);
        if (!s || !attachments.opensRooms(s)) continue;
        leaveLobby(s);
        s.join(room.roomId);
        if (attachments.isRoomPage(s)) {
          // room-socket.js renders room:joined in-place (no reload / room:join), so attach & claim control here.
          attachments.attachRoom(s, room.roomId);
          const controlling = gameControl.ensureController(gameControl.roomKey(room.roomId), uid, s);
          s.emit('room:joined', payload);
          gameControl.emitRoomControl(s, room.roomId, controlling);
        } else {
          s.emit('room:joined', payload);
        }
      }
      broadcastRoomUpdate(io, room);
      broadcastLobbyUpdate(io, room.roomId);
    },
  });

  // Room invites (F443): the host's picker lists visible presence only (ids — no avatar lookup per online user, #381).
  require('../managers/RoomInviteService').setHooks({
    onlineUsers: () => getOnlineUsersSorted(),
    onRoomChanged: (room) => broadcastRoomUpdate(io, room), // F453: an accepted invite unlocks a seat for a viewer already inside
  });
  require('../managers/RoomInviteService').purgeStale(); // invites are in-memory: rows from before this boot can never be answered

  // Friend list presence (#222 picker, #370 activity): one wire `st` per friend, friend audience (#488/#498).
  const friendService = require('../managers/FriendService');
  friendService.setHooks({
    statusOf: (userId) => presence.statusOf(userId, 'friend'),
  });

  // A series player left the room → close the challenge series on what was played (#222).
  // Re-init (tests) replaces the listener; stubbed RoomManagers without an emitter skip it.
  if (typeof roomManager.removeAllListeners === 'function') {
    roomManager.removeAllListeners('series_abandoned');
    roomManager.on('series_abandoned', (room) => GameHandler.finishSeries(io, room, 'abandoned'));
  }

  // Persisted DMs (#198 slice 4): the socket handler stores member↔member messages; REST sends push live.
  const DmService = require('../managers/DmService');
  // Live push needs a visible socket: away tab or heartbeat-only page (no socket) → bell entry too.
  DmService.setHooks({ isOnline: (userId) => presence.canPushLive(userId), hasSocket: (userId) => presence.hasSocket(userId) });
  PrivateChatHandler.setStore(DmService);

  // Live push for the bell & REST DMs (#198, F573): fan out to every active tab of the user.
  // One preferred tab plays the sound; sibling tabs receive `silent: true` so they render the UI without double-chiming.
  require('../managers/NotificationService').setEmitter((userId, event, payload) => {
    if (event === 'private_message:receive') {
      PrivateChatHandler.deliverToRecipient(userId, payload);
      return;
    }
    if (event === 'notify:new') {
      const socks = getActiveSockets(userId);
      const soundSock = socks.length > 1 ? pickPreferredSocket(userId) : socks[0];
      for (const s of socks) s.emit(event, s === soundSock ? payload : { ...payload, silent: true });
      return;
    }
    emitToUser(userId, event, payload);
  });

  // Listen for idle room destructions and clean up
  roomManager.on('room_destroyed', (roomId, reason) => {
    // #612: also fires when the last member leaves, while their socket is still in the room.
    if (reason === 'idle') {
      io.to(roomId).emit('room:destroyed', { message: 'Phòng đã tự động đóng do quá lâu không có hoạt động.', code: 'ROOM_AUTO_CLOSED' });
    }
    io.in(roomId).socketsLeave(roomId);
    gameControl.clearBoard(gameControl.roomKey(roomId));
    // Goes through the shared broadcast so the lobby gets a delta like every
    // other mutation. Emitting a full list straight to the lobby here (as this
    // did) both wasted the payload and left the delta baseline stale, so the
    // next patch re-announced a removal the lobby had already been told about.
    broadcastLobbyUpdate(io, roomId);
    // `_destroyRoom` is the single choke point for every teardown path (idle
    // cleanup, last member leaving, etc.), so this is the one place that needs
    // to drop the room's `room:updated` diff baseline — otherwise state.js's
    // snapshot maps would grow forever as rooms are created and destroyed.
    clearRoomUpdateSnapshot(roomId);
  });

  // F573: per-session flood state (when sessionId is present) + per-user event limiters so
  // opening up to MAX_SOCKETS_PER_SESSION tabs cannot multiply rate limits.
  const sessionFloods = new Map(); // sessionId → bucket (newBucket)
  const eventLimiters = new Map(); // userId → createEventLimiter()

  const CLIENT_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

  // B576 / B578: active Engine.IO v4 liveness probe for existing same-session siblings when a new tab
  // hits MAX_SOCKETS_PER_SESSION. Runs in io.use() BEFORE _doConnect sends Socket.IO CONNECT
  // (so the client does not emit room:join / lobby:subscribe while we wait), and BEFORE the flood
  // middleware. That order alone does not protect bucket.refs: a tab that closed before CONNECT
  // (pre-middleware or mid-probe) never fires 'disconnect', so both middlewares refuse closed
  // connections before the flood middleware counts them (B577).
  const inFlightProbes = new WeakMap(); // sibling socket → Promise<'alive' | 'closed' | 'timeout'>
  const probeWaiters = new WeakMap();   // sibling socket → active unsettled probeSiblingsAtCap callers
  // B578: short-lived reclaim leases for probe-reaped siblings, so a slow-but-live tab whose pong
  // missed TAB_LIMIT_PROBE_MS can reclaim its slot on reconnect (same sessionId + clientId) and
  // evict the tab that displaced it with session:tab_limit, unless that tab matters more (tabRank).
  // sessionId → Map<clientId, { tabSeq, rank, reclaimedFrom, displacer, displacerClientId, minVictimSeq, expiresAt }>
  const reapedClaims = new Map();
  // B578: what a tab keeps over an ordinary drop the server saw before its reconnect. Without it a senior
  // tab comes back with the newest _tabSeq and is evicted as if it had just been opened.
  // sessionId → Map<clientId, { tabSeq, shieldUntil, reclaimedFrom, expiresAt }>
  const droppedTabs = new Map();
  let nextTabSeq = 1;

  function pruneTabMemory(now = Date.now()) {
    for (const store of [reapedClaims, droppedTabs]) {
      for (const [sid, map] of store) {
        for (const [cid, entry] of map) {
          if (entry.expiresAt <= now) map.delete(cid);
        }
        if (map.size === 0) store.delete(sid);
      }
    }
  }

  function forgetSessionTabs(sid) {
    reapedClaims.delete(sid);
    droppedTabs.delete(sid);
  }

  /** Store `entry` for (sid, cid) for TAB_LIMIT_RECLAIM_MS; bounded per session, oldest out first. */
  function putTabEntry(store, sid, cid, entry) {
    const now = Date.now();
    let map = store.get(sid);
    if (!map) {
      map = new Map();
      store.set(sid, map);
    }
    map.delete(cid); // re-insert as newest
    for (const [k, v] of map) {
      if (v.expiresAt <= now) map.delete(k);
    }
    const maxEntries = (config.MAX_SOCKETS_PER_SESSION || 5) * 2;
    while (map.size >= maxEntries) map.delete(map.keys().next().value);
    map.set(cid, { ...entry, expiresAt: now + (config.TAB_LIMIT_RECLAIM_MS || 60_000) });
  }

  function peekTabEntry(store, sid, cid) {
    const map = sid && cid ? store.get(sid) : null;
    const entry = map && map.get(cid);
    return entry && entry.expiresAt > Date.now() ? entry : null;
  }

  function dropTabEntry(store, sid, cid) {
    const map = store.get(sid);
    if (!map) return;
    map.delete(cid);
    if (map.size === 0) store.delete(sid);
  }

  /** B578: 2 = controls a live game, 1 = any other board page, 0 = the rest. A reclaim never evicts a higher rank. */
  function tabRank(s) {
    const uid = s.user && s.user.userId;
    const live = (engine) => !!engine && engine.status === 'ongoing' && engine.players.some((p) => p.userId === uid);
    const room = roomManager.getRoomByUser(uid);
    if (room && live(room.gameState) && gameControl.getController(gameControl.roomKey(room.roomId), uid) === s) return 2;
    for (const [pairingId, m] of tournamentState.tournamentGameMap) {
      if (live(m.engine) && gameControl.getController(gameControl.matchKey(pairingId), uid) === s) return 2;
    }
    return attachments.isBoardPage(s) ? 1 : 0;
  }

  function recordReclaimClaim(sibling, displacer, minVictimSeq) {
    const sid = sibling && typeof sibling.sessionId === 'string' && sibling.sessionId ? sibling.sessionId : null;
    const cid = sibling && typeof sibling.clientId === 'string' && sibling.clientId ? sibling.clientId : null;
    if (!sid || !cid) return;
    putTabEntry(reapedClaims, sid, cid, {
      tabSeq: sibling._tabSeq || 0,
      rank: tabRank(sibling), // before the disconnect releases its control
      reclaimedFrom: sibling._reclaimedFrom || null,
      displacer: displacer || null,
      displacerClientId: (displacer && displacer.clientId) || null,
      minVictimSeq,
    });
  }

  /** Who makes room for a reclaiming tab: the displacer or a newer tab, least important first. */
  function pickReclaimVictims(liveSiblings, claim, count) {
    if (!claim || count <= 0) return [];
    const isDisplacer = (s) => s === claim.displacer
      || (!!claim.displacerClientId && s.clientId === claim.displacerClientId);
    return liveSiblings
      .filter((s) => isDisplacer(s) || (s._tabSeq || 0) >= claim.minVictimSeq)
      .map((s) => ({ s, rank: tabRank(s), displacer: isDisplacer(s) ? 1 : 0 }))
      .filter((v) => v.rank <= claim.rank)
      .sort((a, b) => a.rank - b.rank || b.displacer - a.displacer || (b.s._tabSeq || 0) - (a.s._tabSeq || 0))
      .slice(0, count)
      .map((v) => v.s);
  }

  function probeSibling(sibling, timeoutMs, incomingClientId = null) {
    if (!sibling || sibling._evicted || sibling.disconnected || sibling.connected === false) {
      return Promise.resolve('closed');
    }
    const conn = sibling.conn;
    if (!conn || typeof conn.sendPacket !== 'function' || typeof conn.on !== 'function') {
      // Lightweight test double without a real Engine.IO socket: assume live.
      return Promise.resolve('alive');
    }
    if (conn.readyState === 'closed' || conn.readyState === 'closing') {
      return Promise.resolve('closed');
    }
    // B578: a tab that already proved itself slow-but-live by reclaiming its slot is not probed by the
    // tab it evicted, however late that one retries (a hidden tab waits until it is shown, and each brief
    // admission resets the client's retry count), nor by any tab for a bounded shield. Engine.IO's own
    // heartbeat (~45 s) still cleans it up if it genuinely goes half-open.
    if (incomingClientId && sibling._reclaimedFrom && sibling._reclaimedFrom.has(incomingClientId)) {
      return Promise.resolve('alive');
    }
    if (sibling._reclaimShieldUntil && Date.now() < sibling._reclaimShieldUntil) {
      return Promise.resolve('alive');
    }
    if (conn.protocol === 3) {
      return Promise.resolve('alive');
    }
    const existing = inFlightProbes.get(sibling);
    if (existing) return existing;

    const p = new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        conn.removeListener('packet', onAlive);
        conn.removeListener('heartbeat', onAlive);
        conn.removeListener('upgrade', onAlive);
        conn.removeListener('close', onClosed);
        sibling.removeListener('disconnect', onClosed);
        inFlightProbes.delete(sibling);
        resolve(result);
      };
      const onAlive = () => finish('alive');
      const onClosed = () => finish('closed');
      conn.on('packet', onAlive);
      conn.on('heartbeat', onAlive);
      conn.on('upgrade', onAlive);
      conn.on('close', onClosed);
      sibling.on('disconnect', onClosed);
      const timer = setTimeout(() => finish('timeout'), timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      try {
        conn.sendPacket('ping');
      } catch (_) {
        finish('closed');
      }
    });
    inFlightProbes.set(sibling, p);
    return p;
  }

  function disconnectDeadSibling(s) {
    // B578: close the Engine.IO transport directly (no Socket.IO DISCONNECT 41) so a slow-but-live
    // sibling receives 'transport close' and Socket.IO's Manager auto-reconnects instead of halting
    // on 'io server disconnect'. Discarding immediately also avoids Polling's 30 s closeTimeout.
    if (s.conn && typeof s.conn.close === 'function') {
      try { s.conn.close(true); } catch (_) { /* already closed */ }
    }
    if (s.connected !== false && !s.disconnected && typeof s.disconnect === 'function') {
      s.disconnect(true);
    }
  }

  function reapDeadSiblings(dead, recordClaims = true) {
    for (const s of dead) {
      if (!isSocketActive(s)) continue;
      if (recordClaims) recordReclaimClaim(s, null, nextTabSeq);
      logger.info('[Socket] Reaped half-open sibling on tab-cap probe', {
        uid: s.user && s.user.userId, sid: s.id,
      });
      disconnectDeadSibling(s);
    }
  }

  function probeSiblingsAtCap(siblings, maxTabs, timeoutMs, incomingSocket, incomingClientId) {
    if (!siblings.length) return Promise.resolve([]);
    for (const s of siblings) {
      probeWaiters.set(s, (probeWaiters.get(s) || 0) + 1);
    }
    return new Promise((resolve) => {
      let alive = 0;
      let closedCount = 0;
      let pending = siblings.length;
      const dead = [];
      let settled = false;
      let settledByAbort = false;

      const incomingConn = incomingSocket && incomingSocket.conn;
      const done = (aborted) => {
        if (settled) return;
        settled = true;
        settledByAbort = aborted;
        for (const s of siblings) {
          const left = (probeWaiters.get(s) || 0) - 1;
          if (left > 0) probeWaiters.set(s, left);
          else probeWaiters.delete(s);
        }
        if (incomingConn && typeof incomingConn.removeListener === 'function') {
          incomingConn.removeListener('close', onAbort);
        }
        resolve(dead);
      };
      const onAbort = () => done(true);

      if (incomingConn && typeof incomingConn.on === 'function') {
        incomingConn.on('close', onAbort);
      }

      for (const s of siblings) {
        probeSibling(s, timeoutMs, incomingClientId).then((res) => {
          if (settled) {
            // B578: only reap late timeouts when the incoming tab aborted mid-probe (background
            // zombie cleanup, B576/B577). Defer to setImmediate so any concurrent live waiter's
            // io.on('connection') handoff runs first (keeping trackSocket before disconnect and
            // preserving displacer attribution), and skip if another waiter still owns the probe
            // or the session already dropped under cap.
            if (settledByAbort && res !== 'alive') {
              setImmediate(() => {
                if ((probeWaiters.get(s) || 0) > 0 || !isSocketActive(s)) return;
                const uid = s.user && s.user.userId;
                const sSid = s.sessionId;
                const stillAtCap = !uid || !sSid
                  || getActiveSockets(uid).filter((x) => x.sessionId === sSid).length >= maxTabs;
                if (stillAtCap) reapDeadSiblings([s]);
              });
            }
            return;
          }
          pending--;
          if (res === 'alive') {
            alive++;
          } else {
            if (res === 'closed') closedCount++;
            dead.push(s);
          }
          if (alive >= maxTabs || siblings.length - closedCount < maxTabs || pending === 0) {
            done(false);
          }
        });
      }
    });
  }

  io.use((socket, next) => {
    // F631: admit only verified sockets before automatic room restores, spectator
    // subscriptions or broadcasts (including room:joined, init and Swap2 frames).
    if (!socket.ticketVerified) return next(new Error('AUTH_TICKET'));
    // B577: Namespace._add awaits _createSocket before running middlewares; refuse an already-closed
    // conn up front so it neither probes siblings nor leaks a flood ref on the unprobed path.
    if (socket.conn && socket.conn.readyState !== 'open') return next(new Error('CLIENT_CLOSED'));
    const user = socket.user;
    const sid = typeof socket.sessionId === 'string' && socket.sessionId.length > 0 ? socket.sessionId : null;
    if (!user || !sid) return next();
    const handshakeAuth = (socket.handshake && socket.handshake.auth) || {};
    const clientId = typeof handshakeAuth.clientId === 'string' && CLIENT_ID_RE.test(handshakeAuth.clientId)
      ? handshakeAuth.clientId : null;
    const isOwnReconnect = !!handshakeAuth.reconnect;
    const existing = getActiveSockets(user.userId, socket.id);
    const siblings = existing.filter((s) => s.sessionId === sid);
    const replacedByReconnect = isOwnReconnect && clientId
      ? siblings.filter((s) => s.clientId === clientId)
      : [];
    const liveSiblings = siblings.filter((s) => !replacedByReconnect.includes(s));
    const maxTabs = config.MAX_SOCKETS_PER_SESSION || 5;
    if (liveSiblings.length < maxTabs) return next();

    // B578: a wrongly reaped slow tab reconnecting (same clientId + auth.reconnect) to reclaim
    // its slot skips probing siblings when an eligible displacer/newer victim exists (do not
    // consume the claim here: a pre-connect abort must leave it intact for the next retry).
    const pendingClaim = isOwnReconnect ? peekTabEntry(reapedClaims, sid, clientId) : null;
    const needed = liveSiblings.length - (maxTabs - 1);
    if (pendingClaim && pickReclaimVictims(liveSiblings, pendingClaim, needed).length >= needed) {
      return next();
    }

    const timeoutMs = config.TAB_LIMIT_PROBE_MS || 2500;
    probeSiblingsAtCap(liveSiblings, maxTabs, timeoutMs, socket, clientId).then((dead) => {
      // B577: while we waited this socket was in no index, so a close or a revoke could not reach it.
      // Refuse with next(err), never by dropping next(): only its callback takes the socket out of
      // Socket.IO's _preConnectSockets. Direct-route sockets get AUTH_TICKET (matching verifySocketToken)
      // so the client falls back to CF instead of blacklisting the direct path for 15 min.
      const closed = !!socket.conn && socket.conn.readyState !== 'open';
      if (closed || !sessionManager.getValidSession(sid)) {
        if (!closed) forgetSessionTabs(sid);
        reapDeadSiblings(dead, closed);
        const authCode = socket.data && socket.data.route === 'direct' ? 'AUTH_TICKET' : 'AUTH_INVALID';
        return next(new Error(closed ? 'CLIENT_CLOSED' : authCode));
      }
      if (dead.length > 0) {
        // Hand off to io.on('connection') so trackSocket(incoming) runs BEFORE the dead
        // siblings' synchronous 'disconnect' fires (prevents false absence on room reload).
        socket._reapDeadSiblings = dead;
        setImmediate(() => {
          if (socket._reapDeadSiblings) {
            const leftover = socket._reapDeadSiblings;
            socket._reapDeadSiblings = null;
            reapDeadSiblings(leftover);
          }
        });
      }
      next();
    }).catch((err) => {
      // A failed lookup is not an invalid session, and AUTH_INVALID would sign the user out. Drop the
      // conn instead: the client's reconnect loop retries that, but not a middleware refusal.
      logger.error('[Socket] Tab-cap probe failed:', err && (err.stack || err.message));
      if (socket.conn) socket.conn.close();
      next(new Error('CLIENT_CLOSED'));
    });
  });

  // `counts`: events per socket in the open window. The bucket is shared, so the tab whose event closes a bad
  // window is not necessarily the one that flooded it.
  const newBucket = () => ({ windowStart: Date.now(), eventCount: 0, violationStreak: 0, refs: 0, counts: new Map() });

  io.use((socket, next) => {
    if (socket.conn && socket.conn.readyState !== 'open') return next(new Error('CLIENT_CLOSED'));
    const WINDOW_MS = 1000;
    const sid = typeof socket.sessionId === 'string' && socket.sessionId ? socket.sessionId : null;
    let bucket;
    if (sid) {
      bucket = sessionFloods.get(sid);
      if (!bucket) {
        bucket = newBucket();
        sessionFloods.set(sid, bucket);
      }
      bucket.refs++;
      socket.on('disconnect', () => {
        bucket.refs--;
        if (bucket.refs <= 0 && sessionFloods.get(sid) === bucket) {
          sessionFloods.delete(sid);
          forgetSessionTabs(sid);
        }
      });
    } else {
      bucket = newBucket();
    }
    let warnedWindowStart = -1;

    /**
     * Close out every window boundary that has passed since the last event and
     * open the current one. Returns true if this socket was disconnected, in
     * which case the caller must drop the event.
     *
     * F573: the streak cuts the tab that sent most of the last bad window, then starts from zero: the
     * bucket outlives that tab, and left as it was it would cut every sibling and new tab in turn.
     */
    const rollWindows = (now) => {
      const elapsed = Math.floor((now - bucket.windowStart) / WINDOW_MS);
      if (elapsed < 1) return false;
      let flooder = null;
      // Only the most recently opened window ever recorded events; any further
      // elapsed window passed with the socket silent, by construction.
      if (bucket.eventCount > config.MAX_EVENTS_PER_SECOND) {
        bucket.violationStreak++;
        if (bucket.violationStreak >= config.FLOOD_DISCONNECT_STREAK) {
          for (const [s, n] of bucket.counts) if (!flooder || n > bucket.counts.get(flooder)) flooder = s;
          bucket.violationStreak = 0;
        }
      } else {
        bucket.violationStreak = 0;
      }
      // A silent window is a clean window, so any gap breaks the streak.
      if (elapsed > 1) bucket.violationStreak = 0;
      // Advance on the original 1s grid, exactly where the interval would have
      // put it, instead of restarting the window at `now`.
      bucket.windowStart += elapsed * WINDOW_MS;
      bucket.eventCount = 0;
      bucket.counts.clear();
      if (flooder) flooder.disconnect(true); // no-op if it already left
      return flooder === socket;
    };

    const origEmit = socket.onevent;
    socket.onevent = function(packet) {
      if (rollWindows(Date.now())) return;
      bucket.eventCount++;
      bucket.counts.set(socket, (bucket.counts.get(socket) || 0) + 1);
      if (bucket.eventCount > config.MAX_EVENTS_PER_SECOND) {
        if (warnedWindowStart !== bucket.windowStart) {
          socket.emit('room:error', { message: 'Bạn đang gửi quá nhiều yêu cầu. Vui lòng chờ.', code: 'RATE_LIMITED' });
          warnedWindowStart = bucket.windowStart;
        }
        return;
      }
      origEmit.call(this, packet);
    };
    next();
  });

  io.on('connection', (socket) => {
    const user = socket.user;
    const { ip, geo } = clientInfoFromSocket(socket);
    const handshakeAuth = (socket.handshake && socket.handshake.auth) || {};
    const clientId = typeof handshakeAuth.clientId === 'string' && CLIENT_ID_RE.test(handshakeAuth.clientId)
      ? handshakeAuth.clientId : null;
    socket.clientId = clientId;
    const sid = typeof socket.sessionId === 'string' && socket.sessionId.length > 0 ? socket.sessionId : null;
    const isOwnReconnect = !!handshakeAuth.reconnect;

    logger.info('[Socket] Connected', {
      user: user.displayName, uid: user.userId, sid: socket.id, ip, geo,
      ...(socket.data && socket.data.route === 'direct' ? { route: 'direct' } : {}), // #415
      // #367: tells a page load apart from the same page re-establishing its transport.
      ...(isOwnReconnect ? { reconnect: 1 } : {}),
      ...(isOwnReconnect && typeof handshakeAuth.roomId === 'string' ? { room: handshakeAuth.roomId } : {}),
      // #434: websocket-first client landed on polling = its websocket handshake failed.
      ...(socket.conn && socket.conn.transport && socket.conn.transport.name === 'polling' ? { transport: 'polling' } : {}),
    });

    // ── Session admission, multi-tab cap, and cross-device eviction (F573 / B576) ──
    // Same sessionId → keep all tabs alive up to MAX_SOCKETS_PER_SESSION (5).
    // Different sessionId → revoke other sessions in SQLite and kick EVERY socket of the old session (#68).
    // Same sessionId + auth.reconnect + matching clientId → silently replace only that tab's stale socket
    // and transfer any game-controller lock onto the new socket without disturbing sibling tabs.
    const deadFromProbe = Array.isArray(socket._reapDeadSiblings) ? socket._reapDeadSiblings : [];
    socket._reapDeadSiblings = null;
    const deadSet = new Set(deadFromProbe.filter((s) => isSocketActive(s)));

    const existing = getActiveSockets(user.userId, socket.id);
    const sameSession = (s) => !!(sid && s.sessionId === sid);
    const foreign = existing.filter((s) => !sameSession(s));
    const siblings = existing.filter((s) => sameSession(s));
    const replacedByReconnect = isOwnReconnect && clientId
      ? siblings.filter((s) => s.clientId === clientId)
      : [];
    const nonReplacedSiblings = siblings.filter((s) => !replacedByReconnect.includes(s));
    const maxTabs = config.MAX_SOCKETS_PER_SESSION || 5;
    // B578: if another sibling closed mid-probe so we are already under cap without reaping,
    // spare deadSet so a slow sibling isn't disconnected when its slot wasn't needed.
    const needReap = nonReplacedSiblings.length >= maxTabs;
    const deadSiblings = needReap ? nonReplacedSiblings.filter((s) => deadSet.has(s)) : [];
    const liveSiblings = needReap
      ? nonReplacedSiblings.filter((s) => !deadSet.has(s))
      : nonReplacedSiblings;

    // Consumed only on admission: a refused tab may still reclaim on a retry within the lease.
    const reclaimClaim = isOwnReconnect ? peekTabEntry(reapedClaims, sid, clientId) : null;
    let reclaimedVictims = [];
    if (sid && liveSiblings.length >= maxTabs) {
      if (reclaimClaim) {
        const needed = liveSiblings.length - (maxTabs - 1);
        const victims = pickReclaimVictims(liveSiblings, reclaimClaim, needed);
        if (victims.length >= needed) reclaimedVictims = victims;
      }
      if (reclaimedVictims.length === 0) {
        if (deadSiblings.length > 0) reapDeadSiblings(deadSiblings);
        socket.emit('session:tab_limit', {
          message: `Bạn đang mở quá nhiều tab (tối đa ${maxTabs} tab). Hãy đóng bớt tab khác.`,
          code: 'TOO_MANY_TABS',
          limit: maxTabs,
        });
        socket.disconnect(true);
        return;
      }
    }

    const dropped = isOwnReconnect ? peekTabEntry(droppedTabs, sid, clientId) : null;
    let reclaimedFrom = [];
    if (replacedByReconnect.length > 0) {
      socket._tabSeq = Math.min(...replacedByReconnect.map((s) => s._tabSeq || nextTabSeq));
      socket._reclaimShieldUntil = Math.max(0, ...replacedByReconnect.map((s) => s._reclaimShieldUntil || 0));
      reclaimedFrom = replacedByReconnect.flatMap((s) => [...(s._reclaimedFrom || [])]);
    } else if (reclaimClaim) {
      socket._tabSeq = reclaimClaim.tabSeq || nextTabSeq++;
      socket._reclaimShieldUntil = Date.now() + (config.TAB_LIMIT_RECLAIM_SHIELD_MS || 70_000);
      reclaimedFrom = [...(reclaimClaim.reclaimedFrom || [])];
    } else if (dropped) {
      socket._tabSeq = dropped.tabSeq;
      socket._reclaimShieldUntil = dropped.shieldUntil;
      reclaimedFrom = [...(dropped.reclaimedFrom || [])];
    } else {
      socket._tabSeq = nextTabSeq++;
    }
    reclaimedFrom.push(...reclaimedVictims.map((s) => s.clientId).filter(Boolean));
    if (reclaimedFrom.length > 0) socket._reclaimedFrom = new Set(reclaimedFrom.slice(-maxTabs * 2));
    if (sid && clientId) {
      dropTabEntry(reapedClaims, sid, clientId);
      dropTabEntry(droppedTabs, sid, clientId);
    }

    transportStats.track(socket);

    // Capture whether the user was already online+active BEFORE mutating the socket index.
    const wasOnlineAndActive = hasActiveSocket(user.userId) && !awayUsers.has(user.userId);

    // Mark evicted sockets AND track the incoming socket BEFORE firing s.disconnect(true):
    // real Socket.IO runs 'disconnect' listeners synchronously inside disconnect(true), so any
    // DisconnectHandler / F572 attachment check on the departing socket must already see the
    // incoming socket in the active index (otherwise a same-tab room reconnect briefly triggers absence).
    let shouldKickForeign = false;
    if (foreign.length > 0) {
      // Two distinct real server-side sessions are NEVER an "own reconnect", even if a client sets auth.reconnect.
      const hasRealForeignSession = !!(sid && foreign.some((s) => typeof s.sessionId === 'string' && s.sessionId.length > 0));
      shouldKickForeign = hasRealForeignSession || !isOwnReconnect;
      if (shouldKickForeign) {
        // Revoke BEFORE disconnecting (TODO.md #68) so no evicted tab can reconnect and win the account back.
        sessionManager.revokeOtherSessionsForUser(user.userId, socket.sessionId);
        for (const s of foreign) if (s.sessionId) forgetSessionTabs(s.sessionId);
      } else {
        for (const s of foreign) gameControl.transferOnReconnect(s, socket);
      }
      for (const s of foreign) evictSocket(s);
    }

    for (const s of replacedByReconnect) {
      gameControl.transferOnReconnect(s, socket);
      evictSocket(s);
    }
    for (const s of deadSiblings) {
      recordReclaimClaim(s, socket, socket._tabSeq);
      evictSocket(s);
    }
    for (const s of reclaimedVictims) {
      evictSocket(s);
    }

    // userId → sockets index (#383, F573). Registered before any synchronous disconnect below, and
    // before the other 'disconnect' listeners so they see the updated index.
    trackSocket(socket);
    let disconnectOnlineSnap = null;
    let resumeTicket = null; // #728, issued below
    socket.on('disconnect', () => {
      tickets.expireResume(resumeTicket);
      const wasActive = hasActiveSocket(user.userId) && !awayUsers.has(user.userId);
      const wasOnline = hasActiveSocket(user.userId);
      untrackSocket(socket);
      // The flood middleware's listener ran first: no bucket = that was the session's last tab.
      if (sid && clientId && sessionFloods.has(sid)) {
        putTabEntry(droppedTabs, sid, clientId, {
          tabSeq: socket._tabSeq,
          shieldUntil: socket._reclaimShieldUntil || 0,
          reclaimedFrom: socket._reclaimedFrom || null,
        });
      }
      const nowOnline = hasActiveSocket(user.userId);
      const nowActive = nowOnline && !awayUsers.has(user.userId);
      disconnectOnlineSnap = { wasOnline, wasActive, nowOnline, nowActive };
    });

    if (foreign.length > 0) {
      for (const s of foreign) {
        if (shouldKickForeign) {
          s.emit('session:kicked', { message: 'Tài khoản của bạn vừa đăng nhập ở một thiết bị khác.', code: 'SESSION_KICKED' });
        }
        s.disconnect(true);
      }
    }

    for (const s of replacedByReconnect) {
      s.disconnect(true);
    }
    for (const s of deadSiblings) {
      logger.info('[Socket] Reaped half-open sibling on tab-cap admission', {
        uid: user.userId, sid: s.id, incomingSid: socket.id,
      });
      disconnectDeadSibling(s);
    }
    for (const s of reclaimedVictims) {
      logger.info('[Socket] Reclaimed slot for slow sibling; evicted displacing tab', {
        uid: user.userId, evictedSid: s.id, reclaimedSid: socket.id, clientId,
      });
      s.emit('session:tab_limit', {
        message: `Bạn đang mở quá nhiều tab (tối đa ${maxTabs} tab). Hãy đóng bớt tab khác.`,
        code: 'TOO_MANY_TABS',
        limit: maxTabs,
      });
      s.disconnect(true);
    }

    // Wrap socket.on so every domain handler registered below is automatically:
    //   1. protected from crashing the whole process on a thrown error, and
    //   2. guaranteed a plain-object payload, even if the client sends null/a
    //      string/a number instead of `undefined` (which is the only value
    //      default parameters like `(payload = {})` actually guard against).
    // Built-in lifecycle events (currently just 'disconnect') are exempted
    // from the payload coercion: socket.io calls their listener with a
    // string reason ('ping timeout', 'transport close', ...), and coercing
    // that string to {} turned every disconnect log into an unreadable
    // "reason=[object Object]" — destroying the exact signal needed to tell
    // a network-driven reconnect apart from a deliberate disconnect.
    const origOn = socket.on.bind(socket);
    const RAW_PAYLOAD_EVENTS = new Set(['disconnect']);
    // #528 / F573: per-event token buckets shared per userId so several tabs cannot multiply budgets.
    let limiter = eventLimiters.get(user.userId);
    if (!limiter) {
      limiter = createEventLimiter();
      eventLimiters.set(user.userId, limiter);
    }
    const lastLimitNotice = new Map(); // bucket → ms of the last room:error / log line
    socket.on = function wrappedOn(event, listener) {
      if (typeof listener !== 'function') return origOn(event, listener);
      return origOn(event, (...args) => {
        const bucket = limiter.take(event);
        if (bucket) {
          metrics.socketRateLimited();
          const message = 'Bạn đang gửi quá nhiều yêu cầu. Vui lòng chờ.'; // = i18n err.rate_limited
          const ack = args[args.length - 1];
          const t = Date.now();
          const quiet = t - (lastLimitNotice.get(bucket) || 0) < 1000;
          if (!quiet) {
            lastLimitNotice.set(bucket, t);
            logger.warn('[Socket] Event rate-limited', { event, bucket, uid: user.userId });
          }
          if (typeof ack === 'function') ack({ ok: false, error: message, code: 'RATE_LIMITED' });
          else if (!quiet) socket.emit('room:error', { message, code: 'RATE_LIMITED' });
          return;
        }
        if (!RAW_PAYLOAD_EVENTS.has(event) && args.length > 0 && (typeof args[0] !== 'object' || args[0] === null)) {
          args[0] = {};
        }
        try {
          listener(...args);
        } catch (err) {
          metrics.socketHandlerError();
          logger.error(`[Socket] Handler error on '${event}' for ${user.displayName} (${user.userId}):`, err.stack || err.message);
          socket.emit('room:error', { message: 'Đã xảy ra lỗi. Vui lòng thử lại.', code: 'GENERIC_ERROR' });
        }
      });
    };

    // Hand the client its own identity (TODO.md #68). The client used to read
    // this by base64-decoding the JWT it held; with an HttpOnly credential
    // there is nothing for it to decode, so the server — which is the real
    // source of truth anyway — states who this socket belongs to. Emitted
    // before any room state below, so the UI knows which player it is by the
    // time a room:joined arrives.
    socket.emit('session:me', {
      ...(config.ENGINE_LEASES_ENABLED && !user.isGuest && config.ENGINE_OWNER_IDS.has(user.userId) ? { accuracyEnabled: true } : {}),
      userId: user.userId,
      displayName: user.displayName,
      isGuest: !!user.isGuest,
    });

    // #728: the ticket for this tab's next connection. Not inside session:me, which the client caches in localStorage.
    if (sid) resumeTicket = tickets.issueResume(sid, socket.data && socket.data.route === 'direct' ? 'direct' : 'cf');
    if (resumeTicket) socket.emit('session:ticket', { ticket: resumeTicket, ttl: tickets.RESUME_MS });

    if (!user.isGuest) {
      const prof = database.getProfileById(user.userId);
      setHideOnline(user.userId, !!(prof && prof.hide_online));
    }
    if (!wasOnlineAndActive) {
      broadcastOnlineUsers(io);
    }

    // Cancel any pending empty-room grace for this user (see
    // DisconnectHandler.js) before the reconnect/rejoin checks below run, so
    // a returning socket — e.g. room.html's fresh connection right after
    // index.html's navigated away — finds the room still there.
    // F572: only a socket at that room ends its grace; a page elsewhere leaves it running.
    const awayFrom = (graceMap) => {
      const g = graceMap.get(user.userId);
      return !!g && !attachments.atRoom(socket, g.roomId);
    };
    const awayFromSeat = awayFrom(emptyRoomGraceTimers) || awayFrom(spectatorGraceTimers);
    if (!awayFromSeat) {
      DisconnectHandler.cancelEmptyRoomGrace(user.userId);
      // Same reasoning as above, for the spectator/non-ongoing-player grace
      // window (TODO.md #39 / instruction.md §39) — must also run before the
      // rejoin checks below.
      DisconnectHandler.cancelSpectatorGrace(user.userId);
    }

    // #422: a player who pressed Back mid-game is in the in-game grace and lands on another page
    // (lobby/home). Resuming here ran their clock on a page with no board. Instead fall through to
    // the existingRoom branch: its room:joined sends that page back into the room, and the room
    // page's own connection resumes the game. An older client that cannot say which page it is
    // keeps the old resume-anywhere behaviour (attachments.js `anywhere`).
    const awayFromGame = awayFrom(disconnectTimers);

    // Check if this is a reconnect during a disconnect grace period
    if (!awayFromGame && DisconnectHandler.cancelDisconnectGrace(io, socket)) {
      // Game resumed — nothing more to do
    } else {
      // Check if user was already in a room (normal page-refresh reconnect)
      const existingRoom = roomManager.getRoomByUser(user.userId);
      if (existingRoom) {
        const thisAtRoom = attachments.atRoom(socket, existingRoom.roomId);
        // F573: another tab is ALREADY showing this room → a second lobby/other tab must NOT be dragged into it.
        const otherAtRoom = getActiveSockets(user.userId, socket.id).some((s) => attachments.atRoom(s, existingRoom.roomId));
        if (thisAtRoom) {
          socket.join(existingRoom.roomId);
          // #373: only the room page (auth.roomId, set by room-socket.js on room:joined) puts the member back
          // to watching. Any other page (lobby, home…) of a member who never left: present on the site, not
          // at the table — 'away', so the room's spectator list drops them. A fresh room-page load has no
          // auth.roomId yet; its room:join (LobbyHandler) marks it active right after.
          const onRoomPage = attachments.isInRoom(socket, existingRoom.roomId);
          if (onRoomPage) attachments.attachRoom(socket, existingRoom.roomId);

          // A fresh connection replacing one lost during an empty-room/spectator
          // grace window (see DisconnectHandler.js) left this user's own entry
          // marked 'disconnected' — clear it now that they're actually back, and
          // tell the room's other occupants before this reconnecter's own
          // `room:joined` payload is built, so it reflects 'active' too.
          const reconnectedUser = existingRoom.users.get(user.userId);
          if (reconnectedUser && !awayFromGame && !awayFromSeat) { // #422: still in grace — the room keeps showing "disconnected"
            const next = onRoomPage
              ? (reconnectedUser.presence === 'disconnected' ? 'active' : reconnectedUser.presence)
              : (otherAtRoom ? reconnectedUser.presence : 'away');
            if (next !== reconnectedUser.presence) {
              reconnectedUser.presence = next;
              broadcastRoomUpdate(io, existingRoom);
            }
          }

          const controlling = gameControl.ensureController(gameControl.roomKey(existingRoom.roomId), user.userId, socket);
          // Shared with game:resync (TODO.md #152) so both rebuild paths hand
          // the client byte-identical state — see buildRoomStatePayload().
          emitJoined(socket, buildRoomStatePayload(existingRoom));
          gameControl.emitRoomControl(socket, existingRoom.roomId, controlling);
          logger.debug(`[Socket] ${user.displayName} reconnected to room ${existingRoom.roomId}`);
        } else if (!otherAtRoom) {
          // #422 / F572: no tab is showing the room (e.g. Back pressed mid-game) — tell this lobby tab
          // about the room so lobby.js navigates back into it, without joining room traffic.
          const reconnectedUser = existingRoom.users.get(user.userId);
          if (reconnectedUser && !awayFromGame && !awayFromSeat && reconnectedUser.presence !== 'away') {
            reconnectedUser.presence = 'away';
            broadcastRoomUpdate(io, existingRoom);
          }
          emitJoined(socket, buildRoomStatePayload(existingRoom));
          logger.debug(`[Socket] ${user.displayName} redirected back to room ${existingRoom.roomId}`);
        }
      } else if (handshakeAuth.reconnect && rejoinOnReconnect(io, socket, handshakeAuth.roomId)) {
        // #367: a room page whose user lost their place (grace ran out, server
        // restart kept the room) silently rejoins the room it is showing.
      } else if (handshakeAuth.reconnect) {
        // Room state lives in memory only, so a server restart (or an idle
        // cleanup that ran while this client was offline) leaves a room page
        // attached to a room that no longer exists. Socket.io reconnects
        // silently and the room page only sends room:join once per page load,
        // so without this the page waits forever for state that will never
        // arrive.
        //
        // The `reconnect` guard is essential, not defensive: on a *first*
        // connect no user is in a room yet — the room page connects and only
        // then sends room:create/room:join — so emitting here unconditionally
        // bounces every visitor out of the room they are in the middle of
        // creating or joining. The client sets this auth flag from the
        // Manager's reconnect_attempt (see client/js/socket-client.js), so it
        // is only ever true for a connection that replaces an earlier one.
        socket.emit('room:destroyed', { message: 'Phòng không còn tồn tại. Bạn sẽ được đưa về sảnh chờ.', code: 'ROOM_GONE' });
        logger.info(`[Socket] ${user.displayName} reconnected but room ${handshakeAuth.roomId || '?'} is gone — ROOM_GONE sent`);
      }
    }

    // Reconnect during a live tournament match — same reasoning as the
    // existingRoom check above, for TournamentMatchHandler's disjoint
    // room/session model.
    TournamentMatchHandler.resyncOnConnect(io, socket);

    // ── Wire domain handlers ──────────────────────────────────────────────
    LobbyHandler.register(io, socket);
    RoomHandler.register(io, socket);
    GameHandler.register(io, socket);
    ChatHandler.register(io, socket);
    PrivateChatHandler.register(io, socket);
    TournamentHandler.register(io, socket);
    TournamentMatchHandler.register(io, socket);
    HomeFeed.register(io, socket);
    EngineHandler.register(io, socket);

    // #435: client liveness probe. engine.io's own heartbeat only notices a silently dead path after
    // pingInterval + pingTimeout (~45 s); the page sends this every few seconds and, with no ack in
    // time, closes its engine so the same Manager reconnects. Ack only — no state, nothing logged.
    // The client sends a `{}` payload: wrappedOn above coerces a non-object FIRST arg (an ack fn too) to {}.
    socket.on('net:ping', (_payload, ack) => { if (typeof ack === 'function') ack(); });

    // ── Disconnect ────────────────────────────────────────────────────────
    socket.on('disconnect', (reason) => {
      logger.info('[Socket] Disconnected', {
        user: user.displayName, uid: user.userId, sid: socket.id, ip, geo, reason,
      });

      // F573: broadcast online-list change only when this disconnect actually changed the user's
      // online or active-away state (last socket gone, OR last active socket gone while an away tab remains).
      if (disconnectOnlineSnap && (disconnectOnlineSnap.wasOnline !== disconnectOnlineSnap.nowOnline
          || disconnectOnlineSnap.wasActive !== disconnectOnlineSnap.nowActive)) {
        broadcastOnlineUsers(io);
      }

      // F573: if this socket was controlling any board, promote another attached tab of the same user.
      const remaining = getActiveSockets(user.userId);
      for (const { boardKey, promoted } of gameControl.releaseAllForSocket(socket, remaining, isSocketAway)) {
        gameControl.emitPromotion(boardKey, promoted);
      }

      // F573 / B575: if an active room tab closed while an away tab on the same room remains, recompute room presence.
      const roomId = roomManager.getRoomIdByUser(user.userId);
      if (roomId) syncRoomPresence(io, user.userId, roomId, { sockets: remaining, skipIfEmpty: true });

      DisconnectHandler.handleDisconnect(io, socket);

      // Clean up per-user state only after the user's LAST active socket is gone (F573).
      if (!hasActiveSocket(user.userId)) {
        eventLimiters.delete(user.userId);
        chatManager.cleanupUser(user.userId);
        if (typeof LobbyHandler.cleanupUser === 'function') LobbyHandler.cleanupUser(user.userId);
        if (typeof EngineHandler.cleanupUser === 'function') EngineHandler.cleanupUser(user.userId);
      }
      PrivateChatHandler.cleanupUser(io, user.userId);
    });

    // ── Per-socket error handler ──────────────────────────────────────────
    socket.on('error', (err) => {
      logger.error(`[Socket] Unhandled error for ${user.displayName}:`, err.stack || err.message);
      socket.emit('room:error', { message: 'Đã xảy ra lỗi. Vui lòng thử lại.', code: 'GENERIC_ERROR' });
    });
  });

  io.engine.on('connection_error', (err) => {
    logger.warn('[Socket] Connection error:', err.message);
  });

  transportStats.start(io, TRANSPORT_LOG_MS); // #434

  // Periodic cleanup: remove orphan timers for rooms that no longer exist.
  // #433: unref()d — housekeeping must not keep the process alive (the HTTP server does).
  const orphanSweep = setInterval(() => {
    for (const [roomId] of timerMap) {
      if (!roomManager.getRoom(roomId)) {
        cleanupRoomTimer(roomId);
        logger.debug(`[Socket] Orphan timer cleaned for destroyed room ${roomId}`);
      }
    }
    pruneTabMemory();
  }, 60_000);
  if (typeof orphanSweep.unref === 'function') orphanSweep.unref();
}

/**
 * #367: a reconnecting room page whose user is no longer in any room rejoins the
 * room it is showing (`auth.roomId`, set by room-socket.js on room:joined) as a
 * viewer, if that room still exists, admitted them before and didn't kick them. Silent: no join chat
 * line, since to everyone else this person never really left.
 *
 * @returns {boolean} true if the socket was put back into the room
 */
function rejoinOnReconnect(io, socket, roomId) {
  if (typeof roomId !== 'string' || !roomId) return false;
  const room = roomManager.getRoom(roomId);
  if (!room) return false;
  const user = socket.user;
  // Only someone this room already admitted (and didn't kick) — an arbitrary roomId
  // in the handshake must not become a silent, unannounced join.
  if (!room.memberIds || !room.memberIds.has(user.userId)) return false;
  const result = roomManager.joinRoom(
    { userId: user.userId, displayName: user.displayName, isGuest: user.isGuest },
    roomId,
  );
  if (result.error) {
    logger.info(`[Socket] ${user.displayName} reconnect rejoin to room ${roomId} refused: ${result.code}`);
    return false;
  }
  leaveLobby(socket);
  socket.join(roomId);
  attachments.attachRoom(socket, roomId);
  const controlling = gameControl.ensureController(gameControl.roomKey(roomId), user.userId, socket);
  emitJoined(socket, buildRoomStatePayload(result.room));
  gameControl.emitRoomControl(socket, roomId, controlling);
  broadcastRoomUpdate(io, result.room);
  broadcastLobbyUpdate(io, roomId);
  logger.debug(`[Socket] ${user.displayName} rejoined room ${roomId} on reconnect (as viewer)`);
  return true;
}

module.exports = { init, _rejoinOnReconnect: rejoinOnReconnect };
