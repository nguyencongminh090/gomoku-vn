'use strict';

/**
 * TournamentMatchHandler.js — drives GameEngine directly for a tournament
 * pairing once it reaches InProgress. Deliberately NOT GameHandler.js/
 * RoomManager — the architectural constraint from
 * features/tournament/user_story.md ("session model kept separate from
 * casual games"). Room key is `tournament-match:<pairingId>`, disjoint from
 * casual rooms' `roomId`-keyed Socket.io rooms.
 *
 * Events handled:
 *   tmatch:move / tmatch:swap2_place / tmatch:swap2_choice / tmatch:resign
 *   tmatch:draw_offer / tmatch:draw_accept / tmatch:draw_decline
 *   tmatch:request_time / tmatch:time_accept / tmatch:time_decline
 *   live_matches:subscribe / live_matches:unsubscribe — cross-tournament
 *     "what's live right now" discovery browser (TODO.md #60), separate from
 *     the per-match tmatch:* room above
 *
 * startMatch(io, tournamentId, pairingId) is exported for TournamentHandler's
 * init() to call when TournamentManager emits 'pairing_ready' (both players
 * checked in). resyncOnConnect(io, socket) is exported for SocketHandler.js
 * to call on every connection, so a reconnecting player rejoins their live
 * match room the same way the casual-room reconnect block does for RoomManager.
 *
 * Draw offers / bonus-time requests (TODO.md #57, docs/instruction/B57-*.md):
 * originally scoped out at Phase 4 (see the same file's earlier "Cập nhật
 * 2026-08-05" note in docs/instruction/B48-*.md), now ported. Draw reuses
 * GameEngine.offerDraw/acceptDraw/declineDraw as-is (already decoupled from
 * RoomManager). Bonus-time has no GameEngine equivalent — GameHandler.js
 * keeps that state on the casual `room` object
 * (`room._timeRequestsUsed`/`room._timeRequestPending`), which a tournament
 * match has no equivalent of, so the same two fields live on the `match`
 * object in `tournamentState.tournamentGameMap` instead, reset implicitly
 * every new game since `startMatch()` always creates a fresh `match` object
 * (decision: per-game limit, not per-series — see B57 instruction). The
 * request limit reuses `config.TIME_REQUEST_FREE`/`TIME_REQUEST_BONUS`
 * unchanged (no tournament-specific config).
 */

const logger = require('../../utils/logger');
const { v4: uuidv4 } = require('uuid');
const { GameEngine } = require('../../managers/GameEngine');
const WallGenerator = require('../../generators/WallGenerator');
const PortalGenerator = require('../../generators/PortalGenerator');
const tournamentManager = require('../../managers/tournament/TournamentManager');
const tournamentState = require('../tournamentState');
const { findSocketsByUserId, drainState } = require('../state');
const graceCore = require('../disconnect-grace-core');
const config = require('../../config');
const MovedCodec = require('../../../client/js/moved-codec');
const database = require('../../db/database');
const { avatarUrlFor } = require('../../managers/avatar-lookup');
// Reused as-is (TODO.md #50 step 7 "UI/component reuse" — the SAME rule
// applies to the chat mechanism underneath it): managers/ChatHandler.js's
// handleMessage() is already decoupled from RoomManager, it just broadcasts
// to whatever Socket.io room string it's given — passing matchRoom(pairingId)
// scopes it to a tournament match's own room instead of writing a parallel
// rate-limit/sanitize/profanity-filter pipeline from scratch.
const chatManager = require('../../managers/ChatHandler');

const MATCH_ROOM_PREFIX = 'tournament-match:';

function matchRoom(pairingId) {
  return `${MATCH_ROOM_PREFIX}${pairingId}`;
}

// Cross-tournament "what's live right now" discovery room (TODO.md #60) —
// deliberately separate from TournamentHandler.js's TOURNAMENT_LIST_ROOM
// (that one lists tournaments themselves, not their live matches) and from
// matchRoom() (that one is per-pairing, scoped to a single match's players/
// spectators/chat). No existing room fits this audience, per
// docs/instruction/B60-*.md's "verify before creating a new room" note.
const LIVE_MATCHES_ROOM = 'live-matches-lobby';

// Cap (docs/instruction/B60-*.md step 4) — the stress-test report shows the
// system already handles hundreds of concurrent games, so an uncapped list
// could get large; most-recently-started first, capped at N.
const MAX_LIVE_MATCHES = 20;

/**
 * Spectator/audience list for a live match (TODO.md #50 decision 9 — the
 * ported "Khán giả" tab needs real occupants, not just chrome). Deliberately
 * NOT a hand-rolled Map of who's present — Socket.io's own room membership
 * (io.sockets.adapter.rooms) is already the source of truth and already
 * self-cleans on disconnect, so reading it on demand can never drift out of
 * sync the way a separately-maintained presence Map could.
 *
 * @returns {Array<{userId: string, displayName: string}>} everyone in the
 *   match room who ISN'T one of the two players.
 */
function _getSpectators(io, pairingId) {
  const match = tournamentState.tournamentGameMap.get(pairingId);
  const room = io.sockets.adapter.rooms.get(matchRoom(pairingId));
  if (!match || !room) return [];

  const seen = new Set();
  const spectators = [];
  for (const socketId of room) {
    const sock = io.sockets.sockets.get(socketId);
    if (!sock || !sock.user) continue;
    const userId = sock.user.userId;
    if (match.entryByUserId.has(userId)) continue; // a player, not a spectator
    if (seen.has(userId)) continue; // same user, multiple tabs/sockets
    seen.add(userId);
    spectators.push({ userId, displayName: sock.user.displayName });
  }
  return spectators;
}

function _broadcastPresence(io, pairingId) {
  const spectators = _getSpectators(io, pairingId);
  io.to(matchRoom(pairingId)).emit('tmatch:presence', { pairingId, spectators });
}

/**
 * Build the board/wall/portal layout for a match, mirroring
 * GameHandler.startGame's retry loop exactly (same generators, same 1000-try
 * cap) since ruleSet's wall/portal fields are validated with the same rules
 * as a casual room's settings (see TournamentManager._validateRuleSet).
 */
function _generateLayout(ruleSet) {
  let walls = [], firstMoveZones = [], portals = [];
  let attempts = 0;

  while (attempts < 1000) {
    attempts++;
    walls = []; firstMoveZones = []; portals = [];

    let ok = true;
    if (ruleSet.ruleWall) {
      const wResult = WallGenerator.generate(ruleSet.boardSize);
      if (!wResult) { ok = false; }
      else { walls = wResult.walls; firstMoveZones = wResult.firstMoveZones; }
    }
    if (!ok) continue;

    if (ruleSet.rulePortal) {
      const pResult = PortalGenerator.generate(ruleSet.boardSize, walls);
      if (!pResult) { ok = false; }
      else { portals = pResult.portals; }
    }
    if (!ok) continue;

    return { walls, firstMoveZones, portals };
  }
  return null;
}

/**
 * A player's avatar URL (#473) — same source and URL form as the room (RoomManager's avatarLookup):
 * guests have none. `who` is an engine player or a tournament entry ({ userId, isGuest }).
 */
function _avatarOf(who) {
  return who && who.userId && !who.isGuest ? avatarUrlFor(who.userId) : null;
}

/** Engine players as sent to the page (tmatch:init, tmatch:swap2_state), avatarUrl included (#473). */
function _playersOut(engine) {
  return engine.players.map((p) => ({ userId: p.userId, displayName: p.displayName, color: p.color, avatarUrl: _avatarOf(p) }));
}

/** engine.serialize() for a tmatch:init payload, its players carrying avatarUrl (#473). */
function _serializeForInit(engine) {
  return { ...engine.serialize(), players: _playersOut(engine) };
}

/**
 * Series info block (TODO.md #50) attached to every tmatch:init — the
 * pairing's current game index + running score, always present (null-shaped
 * for a plain 'single'-mode pairing) so the client doesn't need two payload
 * shapes. Shared by startMatch, resyncOnConnect, and tmatch:subscribe, since
 * all three emit tmatch:init for a live-or-just-started game and gameIndex
 * means the same thing in each case: how many games in the series are
 * already recorded (the live/about-to-start one isn't pushed until it ends).
 */
function _seriesInfo(tournament, pairing) {
  const ruleSet = tournament.ruleSet;
  // pairing.seriesScore is keyed by entryId — meaningless to the client on
  // its own, since GameEngine.serialize()'s players[] only carries userId.
  // Resolve display names here (server already has tournament.entries in
  // scope) rather than pushing an entryId->displayName lookup onto the
  // client for a field it only ever renders as-is.
  const entry1 = tournament.entries.get(pairing.player1EntryId);
  const entry2 = tournament.entries.get(pairing.player2EntryId);
  const scores = pairing.seriesScore
    ? [
        { displayName: entry1 ? entry1.displayName : '—', score: pairing.seriesScore[pairing.player1EntryId] || 0, avatarUrl: _avatarOf(entry1) },
        { displayName: entry2 ? entry2.displayName : '—', score: pairing.seriesScore[pairing.player2EntryId] || 0, avatarUrl: _avatarOf(entry2) },
      ]
    : null;
  return {
    seriesMode: ruleSet.seriesMode,
    gameIndex: pairing.games.length,
    scores,
    seriesGameCount: ruleSet.seriesGameCount,
    seriesTargetScore: ruleSet.seriesTargetScore,
    seriesMargin: ruleSet.seriesMargin,
    absenceUntil: pairing.state === 'Ready' ? (pairing.absenceUntil || null) : null, // #558
  };
}

/**
 * Start the live game for a pairing that just reached InProgress. Called
 * from TournamentHandler's 'pairing_ready' listener — TournamentManager
 * itself never touches io (see its class header), so this is the one place
 * a pairing's checked-in state turns into an actual GameEngine.
 *
 * @param {import('socket.io').Server} io
 * @param {string} tournamentId
 * @param {string} pairingId
 */
function startMatch(io, tournamentId, pairingId) {
  const tournament = tournamentManager.getTournament(tournamentId);
  const pairing = tournamentManager.getPairing(pairingId);
  if (!tournament || !pairing || pairing.state !== 'InProgress') return;

  const entry1 = tournament.entries.get(pairing.player1EntryId);
  const entry2 = tournament.entries.get(pairing.player2EntryId);
  if (!entry1 || !entry2) return;

  const ruleSet = tournament.ruleSet;
  const layout = _generateLayout(ruleSet);
  if (!layout) {
    logger.warn(`[TournamentMatch] Map generation failed for pairing ${pairingId} — leaving pairing InProgress without a match.`);
    return;
  }

  // This new game's 0-based index within the pairing's series (TODO.md #50)
  // — equal to how many games are already recorded, since recordPairingResult
  // pushes a game BEFORE looping the pairing back to Ready for the next one.
  // Single-game (non-series) pairings always start at gameIndex 0.
  const gameIndex = pairing.games.length;

  // Color alternates every game in the series (planning.md decision 4) —
  // swap which entry sits in the "first" seat based on gameIndex parity.
  // player1EntryId/player2EntryId stay FIXED as the entryByUserId/userIdByEntry keys below;
  // the GameEngine seat (stone colour / opening first-mover) and the clock slots alternate (#565).
  const evenGame = gameIndex % 2 === 0;
  const first = evenGame ? entry1 : entry2;
  const second = evenGame ? entry2 : entry1;

  const engine = new GameEngine({
    roomId: pairingId,
    boardSize: ruleSet.boardSize,
    players: ruleSet.ruleSwap2 || ruleSet.openingRule
      ? [
          { userId: first.userId, displayName: first.displayName, color: null, isGuest: first.isGuest },
          { userId: second.userId, displayName: second.displayName, color: null, isGuest: second.isGuest },
        ]
      : [
          { userId: first.userId, displayName: first.displayName, color: 'BLACK', isGuest: first.isGuest },
          { userId: second.userId, displayName: second.displayName, color: 'WHITE', isGuest: second.isGuest },
        ],
    walls: layout.walls,
    portals: layout.portals,
    firstMoveZones: layout.firstMoveZones,
    winningRule: ruleSet.winningRule,
    ruleSwap2: ruleSet.ruleSwap2,
    openingRule: ruleSet.openingRule || null, // Renju Taraguchi-10 / Yamaguchi (#427)
  });

  const entryByUserId = new Map([[entry1.userId, entry1.entryId], [entry2.userId, entry2.entryId]]);
  const userIdByEntry = new Map([[entry1.entryId, entry1.userId], [entry2.entryId, entry2.userId]]);

  tournamentState.tournamentGameMap.set(pairingId, {
    engine, tournamentId, entryByUserId, userIdByEntry,
    // Bonus-time state (TODO.md #57) — per-game, since this object is
    // recreated fresh by every startMatch() call.
    _timeRequestsUsed: {}, _timeRequestPending: null,
    // Live-matches browser sort key (TODO.md #60) — "most recently started
    // first" ordering for listLiveMatches().
    startedAt: Date.now(),
  });

  for (const userId of [entry1.userId, entry2.userId]) {
    for (const sock of findSocketsByUserId(io, userId)) sock.join(matchRoom(pairingId));
  }

  const timer = tournamentState.tournamentTimerMap.get(pairingId);
  if (timer) {
    // markReady() (PairingLifecycle.js) constructs the TimerManager before
    // any GameEngine exists, so onTimeout is wired here instead of at
    // construction — see that function's doc comment.
    timer.onTimeout = (timedOutEntryId) => _handleTimeout(io, tournamentId, pairingId, timedOutEntryId);
    // #565: the clock's black/white slots mean STONE COLOUR (what the page and moved-codec read), as in
    // a normal room. markReady() created them as player1/player2 seats; on odd games player2 moves
    // first, and with an opening 'black' is the first mover until colours are assigned (remapForSwap2).
    timer.blackPlayerId = first.entryId;
    timer.whitePlayerId = second.entryId;
    timer.activeColor = 'black';
  }

  io.to(matchRoom(pairingId)).emit('tmatch:init', {
    tournamentId,
    pairingId,
    ..._serializeForInit(engine),
    timer: timer ? timer.getTimers() : null,
    timerSync: timer ? timer.getSync() : null,
    // Series info (TODO.md #50) — always present, null-shaped the same way
    // for a plain 1-game ('single' mode) pairing as for an actual series, so
    // the client doesn't need two different payload shapes. This doubles as
    // the "next game in the series has started" transition signal from
    // features/tournament-match-series/diagram/uml_diagram/
    // sequence-match-series-game-transition.md — that diagram's proposed
    // event name is `tmatch:started`, but tmatch:init is the real event this
    // codebase already uses for every "a live GameEngine now exists for this
    // pairing" case (initial start, reconnect resync, subscribe); reusing it
    // here keeps one event instead of two doing the same job.
    series: _seriesInfo(tournament, pairing),
  });
  _broadcastPresence(io, pairingId);
  broadcastLiveMatchesUpdate(io);
  logger.info(`[TournamentMatch] Match started for pairing ${pairingId} (game ${gameIndex + 1})`);
}

/**
 * Live-matches browser aggregation (TODO.md #60) — read-only query over
 * `tournamentState.tournamentGameMap`, the existing single source of truth
 * for "what's live right now" (no parallel tracking structure — see
 * docs/instruction/B60-*.md's "đừng đụng" list). For each live pairing,
 * joins in the tournament name and both players' display names, reuses
 * `_seriesInfo`/`_getSpectators` rather than re-deriving that data.
 *
 * @param {import('socket.io').Server} io
 * @returns {Array<object>} at most MAX_LIVE_MATCHES entries, newest first
 */
function listLiveMatches(io) {
  const list = [];
  for (const [pairingId, match] of tournamentState.tournamentGameMap) {
    const tournament = tournamentManager.getTournament(match.tournamentId);
    const pairing = tournamentManager.getPairing(pairingId);
    if (!tournament || !pairing) continue; // defensive: shouldn't happen, map entries always have a live pairing

    const entry1 = tournament.entries.get(pairing.player1EntryId);
    const entry2 = tournament.entries.get(pairing.player2EntryId);

    list.push({
      tournamentId: match.tournamentId,
      tournamentName: tournament.name,
      pairingId,
      player1: entry1 ? { userId: entry1.userId, displayName: entry1.displayName } : null,
      player2: entry2 ? { userId: entry2.userId, displayName: entry2.displayName } : null,
      series: _seriesInfo(tournament, pairing),
      spectatorCount: _getSpectators(io, pairingId).length,
      startedAt: match.startedAt,
    });
  }
  list.sort((a, b) => b.startedAt - a.startedAt);
  return list.slice(0, MAX_LIVE_MATCHES);
}

// Coalesce + diff (TODO.md #87) — mirrors TournamentHandler.js's
// _queuePairingChanged: several broadcastLiveMatchesUpdate() calls in the
// same synchronous tick (e.g. forceCancelMatch looping over every live
// pairing of a cancelled tournament) collapse into a single setImmediate
// flush, and the flush is skipped entirely if the resulting list is byte-
// for-byte identical to what was last actually broadcast. Only one `io` per
// process, so module-level state (no per-io Map/WeakMap needed) — same
// simplification _pairingPatchQueues/_pairingPatchTimers already make.
let _liveMatchesUpdateTimer = null;
let _lastLiveMatchesBroadcast = null;

/** Push the current live-matches snapshot to everyone with the browser open (coalesced, diffed). */
function broadcastLiveMatchesUpdate(io) {
  if (_liveMatchesUpdateTimer) return;
  _liveMatchesUpdateTimer = setImmediate(() => {
    _liveMatchesUpdateTimer = null;
    const matches = listLiveMatches(io);
    const serialized = JSON.stringify(matches);
    if (serialized === _lastLiveMatchesBroadcast) return;
    _lastLiveMatchesBroadcast = serialized;
    io.to(LIVE_MATCHES_ROOM).emit('live_matches:list', { matches });
  });
}

// ── Disconnect grace (#566, room parity with DisconnectHandler.startDisconnectGrace) ──────────────
// A seated player's last socket drops -> the clock stops and the player's per-game budget (shared core,
// #494) counts down; any socket of theirs coming back resumes it. Budget out = loss of that game (the room
// cancels with no score; a tournament game needs a result). Slots stay colour-keyed (#565): only stop/start.

function _graceKey(pairingId, userId) {
  return `${pairingId}:${userId}`;
}

function _graceEntriesOf(pairingId) {
  const out = [];
  for (const g of tournamentState.tournamentGraceTimers.values()) if (g.pairingId === pairingId) out.push(g);
  return out;
}

/** Who of this pairing is inside grace, for tmatch:init (a reload / late spectator sees the pause). */
function _graceInfo(pairingId) {
  const now = Date.now();
  return _graceEntriesOf(pairingId).map((g) => ({
    playerId: g.userId, playerName: g.playerName, secondsLeft: Math.max(0, Math.ceil((g.until - now) / 1000)),
  }));
}

function _startGrace(io, pairingId, match, userId) {
  const key = _graceKey(pairingId, userId);
  // Already in grace (a page bounce): keep the running window, as the room does (#422).
  if (tournamentState.tournamentGraceTimers.has(key)) return;
  const engine = match.engine;
  if (engine.status !== 'ongoing') return;
  const player = engine.players.find((p) => p.userId === userId);
  if (!player) return;

  const budgetMs = graceCore.graceBudgetMs(engine, userId);
  const timer = tournamentState.tournamentTimerMap.get(pairingId);
  if (timer) timer.stop();

  const since = Date.now();
  const timeout = setTimeout(() => _graceExpired(io, pairingId, userId, engine), budgetMs);
  if (typeof timeout.unref === 'function') timeout.unref();
  tournamentState.tournamentGraceTimers.set(key, {
    pairingId, userId, playerName: player.displayName, engine, since, until: since + budgetMs, timeout,
  });
  io.to(matchRoom(pairingId)).emit('tmatch:interrupted', {
    pairingId, playerId: userId, playerName: player.displayName,
    secondsLeft: Math.ceil(budgetMs / 1000),
    timerSync: timer ? timer.getSync() : null,
  });
  logger.debug(`[TournamentMatch] Grace started for ${player.displayName} in pairing ${pairingId} (${budgetMs} ms)`);
}

function _graceExpired(io, pairingId, userId, engine) {
  const key = _graceKey(pairingId, userId);
  const entry = tournamentState.tournamentGraceTimers.get(key);
  if (!entry || entry.engine !== engine) return;
  tournamentState.tournamentGraceTimers.delete(key);
  const match = tournamentState.tournamentGameMap.get(pairingId);
  // The pairing id outlives one game of a series: only the game this grace belongs to can be lost here.
  if (!match || match.engine !== engine || engine.status !== 'ongoing') return;
  graceCore.spendGraceBudget(engine, userId, entry.since);
  logger.info(`[TournamentMatch] Grace expired for ${entry.playerName} in pairing ${pairingId} — game lost`);
  _handleTimeout(io, match.tournamentId, pairingId, match.entryByUserId.get(userId));
}

/** Drop every grace entry of a pairing (its game ended some other way, or the match was cancelled). */
function _clearGrace(pairingId) {
  for (const g of _graceEntriesOf(pairingId)) {
    clearTimeout(g.timeout);
    tournamentState.tournamentGraceTimers.delete(_graceKey(g.pairingId, g.userId));
  }
}

/**
 * The user is back on the match page for `pairingId`: end their grace for that pairing (charging the
 * budget), and restart the clock if no other seat of that pairing is still away. The returning socket
 * gets tmatch:init afterwards (resyncOnConnect / tmatch:subscribe); the others get tmatch:resumed.
 */
function _resumeGrace(io, socket, userId, pairingId) {
  if (!pairingId) return;
  const key = _graceKey(pairingId, userId);
  const g = tournamentState.tournamentGraceTimers.get(key);
  if (!g) return;
  clearTimeout(g.timeout);
  tournamentState.tournamentGraceTimers.delete(key);
  const match = tournamentState.tournamentGameMap.get(pairingId);
  if (!match || match.engine !== g.engine) return;
  graceCore.spendGraceBudget(g.engine, userId, g.since);
  const stillAway = _graceEntriesOf(pairingId).map((o) => o.userId);
  const timer = tournamentState.tournamentTimerMap.get(pairingId);
  if (timer && stillAway.length === 0) timer.start();
  socket.to(matchRoom(pairingId)).emit('tmatch:resumed', {
    pairingId, playerId: userId, playerName: g.playerName, stillAway,
    timerSync: timer ? timer.getSync() : null,
  });
  logger.debug(`[TournamentMatch] ${g.playerName} back in pairing ${pairingId}${stillAway.length ? ' — opponent still away, clock stays stopped' : ' — clock resumed'}`);
}

/**
 * Reconnect support: if this user has a live tournament match, rejoin them
 * to its room and resync current state — mirrors SocketHandler.js's
 * existingRoom reconnect block for casual rooms.
 *
 * @param {import('socket.io').Server} io
 * @param {import('socket.io').Socket} socket
 */
function resyncOnConnect(io, socket) {
  const userId = socket.user.userId;
  // #567: only a socket on tournament-match.html for that pairing resumes its grace (room #422 parity).
  // Other pages still join the match room below, leaving the clock stopped while the player is elsewhere.
  const auth = (socket.handshake && socket.handshake.auth) || {};
  const matchPairingId = typeof auth.tmatchPairingId === 'string' && auth.tmatchPairingId ? auth.tmatchPairingId : null;
  if (matchPairingId) _resumeGrace(io, socket, userId, matchPairingId);
  for (const [pairingId, match] of tournamentState.tournamentGameMap) {
    if (!match.entryByUserId.has(userId)) continue;
    socket.join(matchRoom(pairingId));
    const timer = tournamentState.tournamentTimerMap.get(pairingId);
    const tournament = tournamentManager.getTournament(match.tournamentId);
    const pairing = tournamentManager.getPairing(pairingId);
    socket.emit('tmatch:init', {
      tournamentId: match.tournamentId,
      pairingId,
      ..._serializeForInit(match.engine),
      timer: timer ? timer.getTimers() : null,
      timerSync: timer ? timer.getSync() : null,
      series: (tournament && pairing) ? _seriesInfo(tournament, pairing) : null,
      disconnected: _graceInfo(pairingId), // #566
    });
    return;
  }
}

function _handleTimeout(io, tournamentId, pairingId, timedOutEntryId) {
  const match = tournamentState.tournamentGameMap.get(pairingId);
  if (!match) return;
  const timedOutUserId = match.userIdByEntry.get(timedOutEntryId);
  if (!timedOutUserId) return;

  match.engine.handleTimeout(timedOutUserId);
  _endMatch(io, tournamentId, pairingId, match.engine.result);
}

/**
 * Resolve TournamentManager.recordPairingResult from a finished engine's
 * result, tear down local match state, and emit tmatch:ended — the single
 * place that happens now (TODO.md #50), since whether the match room should
 * stay joined depends on the SERIES outcome (which only recordPairingResult
 * knows), not just this one game's outcome.
 */
function _endMatch(io, tournamentId, pairingId, engineResult) {
  const match = tournamentState.tournamentGameMap.get(pairingId);
  if (!match) return;

  const pairing = tournamentManager.getPairing(pairingId);

  // Full per-game history (TODO.md #78) — one row per individual game,
  // never overwritten. tournament_games owns replay data; the pairing keeps only
  // the series summary (B345). gameIndex mirrors startMatch()'s own computation:
  // pairing.games.length BEFORE recordPairingResult() below pushes this
  // game's summary entry. Placed unconditionally, not inside `if (outcome)`
  // — _endMatch is only ever called from a genuinely finished GameEngine
  // (win/draw/resign/timeout); forceCancelMatch deliberately never routes
  // through here (see its own doc comment), so there's always a real game
  // to record here, same as GameHandler.js's saveGame() guard.
  if (pairing) {
    database.saveTournamentGame({
      gameId: uuidv4(),
      tournamentId,
      pairingId,
      gameIndex: pairing.games.length,
      players: match.engine.players.map((p) => ({
        id: p.userId,
        name: p.displayName,
        color: match.engine.recordColor(p.userId), // provisional colour if the game ended mid-opening (#430)
        isGuest: p.isGuest,
        entryId: match.entryByUserId.get(p.userId),
      })),
      result: engineResult,
      boardSize: match.engine.boardSize,
      ruleWall: match.engine.walls.length > 0,
      rulePortal: match.engine.portals.length > 0,
      moveHistory: match.engine.moveHistory,
      walls: match.engine.walls,
      portals: match.engine.portals,
      startedAt: match.engine.moveHistory.length > 0
        ? new Date(match.engine.moveHistory[0].timestamp).toISOString()
        : new Date().toISOString(),
      endedAt: new Date().toISOString(),
      winningRule: match.engine.settings && match.engine.settings.winningRule, // #501
    });
  }

  const outcome = engineResult.winner === 'draw' ? 'draw' : match.entryByUserId.get(engineResult.winner);
  tournamentState.tournamentGameMap.delete(pairingId);
  _clearGrace(pairingId); // #566: a grace left running must not end the series' next game

  // seriesComplete stays true (not just "truthy") for anything that isn't
  // the explicit "loop back to Ready for the next game" signal —
  // recordPairingResult only sets `seriesComplete: false` on that one path;
  // a fully Completed pairing or a double_elim void/replay both count as
  // "this match session is over" from the socket layer's point of view.
  let seriesInfo = null;
  if (outcome) {
    const recordResult = tournamentManager.recordPairingResult(tournamentId, pairingId, outcome);
    const updatedPairing = tournamentManager.getPairing(pairingId);
    const tournament = tournamentManager.getTournament(tournamentId);
    seriesInfo = {
      seriesComplete: recordResult.seriesComplete !== false,
      scores: (tournament && updatedPairing) ? _seriesInfo(tournament, updatedPairing).scores : null,
      absenceUntil: updatedPairing && updatedPairing.state === 'Ready' ? (updatedPairing.absenceUntil || null) : null, // #558
    };
    // The PAIRING's overall winner (once the series itself is decided) can
    // differ from who won this last individual GAME — e.g. a series tied
    // 1-1 after 2 games, where the second game's winner still resigns-loses
    // the series overall. `engineResult.winner` only ever carries the game's
    // outcome, so the client needs this to render the final overlay
    // correctly for anything beyond 'single' mode (see showResultOverlay's
    // caller in tournament-match.js for why).
    if (seriesInfo.seriesComplete && updatedPairing && updatedPairing.result) {
      const winnerEntryId = updatedPairing.result.winnerEntryId;
      seriesInfo.seriesWinnerUserId = winnerEntryId ? (match.userIdByEntry.get(winnerEntryId) || null) : null;
      seriesInfo.seriesIsDraw = winnerEntryId === null;
    }
  }

  io.to(matchRoom(pairingId)).emit('tmatch:ended', {
    tournamentId, pairingId, result: engineResult, series: seriesInfo,
  });

  if (!seriesInfo || seriesInfo.seriesComplete) {
    io.in(matchRoom(pairingId)).socketsLeave(matchRoom(pairingId));
  }
  // else: series continues — players/spectators stay in the match room so
  // they receive the next game's tmatch:init once both players re-check-in,
  // without having to re-navigate or re-subscribe.

  broadcastLiveMatchesUpdate(io);
}

/**
 * Force-terminate a live match because the whole tournament was cancelled
 * (TournamentManager.cancelTournament, TODO.md #59) — called by
 * TournamentHandler's 'tournament_cancelled' listener, once per pairingId in
 * `cancelledLivePairingIds`. Deliberately NOT routed through
 * GameEngine.resign()/handleTimeout() or recordPairingResult() (see
 * docs/instruction/B59-*.md "đừng định tuyến qua GameEngine thật") — this is
 * an external, tournament-level force-stop, not an in-game outcome, and the
 * pairing's own state was already flipped to 'Cancelled' by
 * TournamentManager itself (which never touches io — see file header). This
 * only tears down the socket room + local match state TournamentManager
 * couldn't reach.
 *
 * @param {import('socket.io').Server} io
 * @param {string} tournamentId
 * @param {string} pairingId
 */
function forceCancelMatch(io, tournamentId, pairingId, reason = 'tournament_cancelled') {
  const match = tournamentState.tournamentGameMap.get(pairingId);
  if (!match) return;
  tournamentState.tournamentGameMap.delete(pairingId);
  _clearGrace(pairingId); // #566

  io.to(matchRoom(pairingId)).emit('tmatch:ended', {
    tournamentId,
    pairingId,
    result: { winner: null, reason },
    series: null,
  });
  io.in(matchRoom(pairingId)).socketsLeave(matchRoom(pairingId));
  broadcastLiveMatchesUpdate(io);
}

/**
 * Clock slot ('black'|'white') of a user. Slots follow stone colour; while an opening has not assigned
 * colours yet, 'black' is the first mover (same placeholder rule as GameHandler / the page's clockKey).
 */
function timerSlotFor(engine, userId) {
  if (engine.colorsAssigned === false) return userId === engine.firstPlayerId ? 'black' : 'white';
  const p = engine.players.find((pl) => pl.userId === userId);
  return p && p.color === 'BLACK' ? 'black' : 'white';
}

/** Opening just assigned colours: relabel the clock slots in place (keeps the time already spent). */
function remapClockForOpening(match, timer) {
  const engine = match.engine;
  if (!timer || engine.colorsAssigned === false) return;
  const black = engine.players.find((p) => p.color === 'BLACK');
  const white = engine.players.find((p) => p.color === 'WHITE');
  if (!black || !white) return;
  timer.remapForSwap2(match.entryByUserId.get(black.userId), match.entryByUserId.get(white.userId));
}

/**
 * @param {import('socket.io').Server} io
 * @param {import('socket.io').Socket} socket
 */
/**
 * per_move clock in a Renju opening (#427, user 2026-11-21): each completed step (stone, offered 5th,
 * choice) refreshes the actor's window. Timer slots follow stone colour (#565). Swap2 unchanged.
 */
function refreshOpeningClock(match, pairingId, userId) {
  if (!match.engine.openingRule) return false;
  const timer = tournamentState.tournamentTimerMap.get(pairingId);
  if (!timer || typeof timer.refreshPerMove !== 'function') return false;
  return timer.refreshPerMove(timerSlotFor(match.engine, userId));
}

function register(io, socket) {
  const user = socket.user;

  // ── live_matches:subscribe / unsubscribe (TODO.md #60) ──────────────────
  // Cross-tournament "what's live right now" browser — any authenticated
  // user, visitor or not (same open-to-everyone posture as tmatch:subscribe
  // above, since this only surfaces already-public per-match data).
  socket.on('live_matches:subscribe', () => {
    socket.join(LIVE_MATCHES_ROOM);
    socket.emit('live_matches:list', { matches: listLiveMatches(io) });
  });

  socket.on('live_matches:unsubscribe', () => {
    socket.leave(LIVE_MATCHES_ROOM);
  });

  function getOwnMatch(pairingId, tournamentId) {
    const match = tournamentState.tournamentGameMap.get(pairingId);
    if (!match || match.tournamentId !== tournamentId) return null;
    if (!match.entryByUserId.has(user.userId)) return null;
    return match;
  }

  // ── tmatch:subscribe ────────────────────────────────────────────────────
  // startMatch()/resyncOnConnect() push tmatch:init automatically for the two
  // participants (match start, socket reconnect), but neither covers a plain
  // page navigation straight to the match URL (tournament.html's "Vào trận"
  // link) — the client has to actively ask for the current state. Also the
  // only way for a SPECTATOR (anyone with the pairingId, not just the two
  // players) to watch a tournament match, matching casual rooms allowing
  // spectators via room:join.
  socket.on('tmatch:subscribe', (payload = {}) => {
    const match = tournamentState.tournamentGameMap.get(payload.pairingId);
    if (!match || match.tournamentId !== payload.tournamentId) {
      socket.emit('tmatch:error', { message: 'Không có ván đấu đang diễn ra.', code: 'NO_ACTIVE_MATCH' });
      return;
    }

    socket.join(matchRoom(payload.pairingId));
    // #567: resume grace on subscribe too (covers cached clients without auth.tmatchPairingId and direct subscribe).
    if (match.entryByUserId.has(user.userId)) _resumeGrace(io, socket, user.userId, payload.pairingId);
    const timer = tournamentState.tournamentTimerMap.get(payload.pairingId);
    const tournament = tournamentManager.getTournament(payload.tournamentId);
    const pairing = tournamentManager.getPairing(payload.pairingId);
    socket.emit('tmatch:init', {
      tournamentId: payload.tournamentId,
      pairingId: payload.pairingId,
      ..._serializeForInit(match.engine),
      timer: timer ? timer.getTimers() : null,
      timerSync: timer ? timer.getSync() : null,
      series: (tournament && pairing) ? _seriesInfo(tournament, pairing) : null,
      disconnected: _graceInfo(payload.pairingId), // #566
    });
    _broadcastPresence(io, payload.pairingId);
  });

  // ── tmatch:chat_message ─────────────────────────────────────────────────
  // Reuses managers/ChatHandler.js's handleMessage() as-is (rate limit,
  // sanitize, profanity filter) — see the require above for why this is
  // "reuse the mechanism" rather than a parallel chat implementation.
  // Anyone actually in the match room (a player OR a subscribed spectator)
  // may chat, unlike getOwnMatch()'s player-only check above.
  socket.on('tmatch:chat_message', (payload = {}) => {
    if (!socket.rooms.has(matchRoom(payload.pairingId))) {
      socket.emit('tmatch:error', { message: 'Bạn cần vào trận đấu để trò chuyện.', code: 'MUST_BE_IN_MATCH_TO_CHAT' });
      return;
    }
    chatManager.handleMessage(io, socket, matchRoom(payload.pairingId), payload.text || '');
  });

  // ── disconnecting: presence cleanup ─────────────────────────────────────
  // 'disconnecting' (not 'disconnect') fires while socket.rooms is still
  // populated — by 'disconnect' time Socket.io has already emptied it, so
  // there would be no way to know which match room(s) to re-broadcast for.
  // setImmediate lets socket.io finish actually removing this socket from
  // its rooms first, so _getSpectators' room-membership read reflects the
  // departure instead of racing ahead of it.
  socket.on('disconnecting', () => {
    for (const room of socket.rooms) {
      if (!room.startsWith(MATCH_ROOM_PREFIX)) continue;
      const pairingId = room.slice(MATCH_ROOM_PREFIX.length);
      setImmediate(() => _broadcastPresence(io, pairingId));
    }
  });

  // ── disconnect: grace for a seated player's last socket (#566) ──────────
  // 'disconnect' (not 'disconnecting'): the socket is already untracked, so findSocketsByUserId sees only
  // the user's other sockets (excluded explicitly too). Matches are found by user, not by socket.rooms.
  socket.on('disconnect', () => {
    if (drainState && drainState.draining) return;
    if (findSocketsByUserId(io, user.userId, socket.id).length > 0) return;
    for (const [pairingId, match] of tournamentState.tournamentGameMap) {
      if (match.entryByUserId.has(user.userId)) _startGrace(io, pairingId, match, user.userId);
    }
  });

  // #560: same path as the room's `game:move2` — positional frame in, ack out, moveId makes a retry idempotent.
  // `tmatch:move` (object, no ack) stays for a tab still running the old client.
  // Frame: [x, y, moveId, pairingId] (the room derives the room from the user; a user can sit in
  // several live matches here, so the pairing travels with the move). tournamentId comes from the match.
  socket.on('tmatch:move2', (arr, ack) => {
    const m = Array.isArray(arr) ? { x: arr[0], y: arr[1], moveId: arr[2], pairingId: arr[3] } : {};
    const live = tournamentState.tournamentGameMap.get(m.pairingId);
    if (live) m.tournamentId = live.tournamentId;
    onMove(m, ack);
  });
  socket.on('tmatch:move', (payload, ack) => onMove(payload, ack));

  function onMove(payload = {}, ack) {
    const hasAck = typeof ack === 'function';
    const fail = (message, code) => {
      if (hasAck) ack({ error: message, code });
      else socket.emit('tmatch:error', { message, code });
    };
    const match = getOwnMatch(payload.pairingId, payload.tournamentId);
    if (!match) {
      fail('Không có ván đấu đang diễn ra.', 'NO_ACTIVE_MATCH');
      return;
    }

    const moveId = typeof payload.moveId === 'string' && payload.moveId ? payload.moveId : null;
    if (moveId && match._moveAcks && match._moveAcks.has(moveId)) {
      // The move landed, only its ack was lost: replay to the retrying socket alone (a second
      // broadcast would hand the opponent a moveCount that went backwards).
      const prev = match._moveAcks.get(moveId);
      socket.emit('tmatch:moved2', MovedCodec.encode(prev));
      if (hasAck) ack({ ok: true, moveCount: prev.moveCount, duplicate: true });
      return;
    }

    if (_graceEntriesOf(payload.pairingId).length > 0) {
      fail('Ván đấu đang tạm dừng chờ đối thủ kết nối lại.', 'MATCH_INTERRUPTED');
      return;
    }

    const x = parseInt(payload.x, 10);
    const y = parseInt(payload.y, 10);
    if (isNaN(x) || isNaN(y)) {
      fail('Toạ độ không hợp lệ.', 'INVALID_COORDS');
      return;
    }

    const engine = match.engine;
    const result = engine.makeMove(user.userId, x, y);
    if (result.error) {
      fail(result.error, result.code);
      return;
    }

    const timer = tournamentState.tournamentTimerMap.get(payload.pairingId);
    const movePayload = { x, y, color: result.color, moveCount: engine.moveCount };
    const room = matchRoom(payload.pairingId);

    if (result.won || result.draw) {
      movePayload.gameOver = true;
      movePayload.result = engine.result;
      if (timer) movePayload.timer = timer.getTimers();
      io.to(room).emit('tmatch:moved2', MovedCodec.encode(movePayload));
      if (hasAck) ack({ ok: true, moveCount: movePayload.moveCount });
      _endMatch(io, payload.tournamentId, payload.pairingId, engine.result); // emits tmatch:ended itself
      return;
    }

    if (timer) {
      timer.switchTurn(timerSlotFor(engine, result.nextTurn));
      // Rides on the move (no separate timer_sync packet); the codec derives deadline/activeColor.
      movePayload.timerSync = timer.getSync();
    }

    if (moveId) {
      if (!match._moveAcks) match._moveAcks = new Map();
      match._moveAcks.set(moveId, movePayload);
    }
    // Broadcast first, ack second: two independent routes to learn the move landed.
    io.to(room).emit('tmatch:moved2', MovedCodec.encode(movePayload));
    if (hasAck) ack({ ok: true, moveCount: movePayload.moveCount });
  }

  socket.on('tmatch:swap2_place', (payload = {}) => {
    const match = getOwnMatch(payload.pairingId, payload.tournamentId);
    if (!match || !match.engine.hasOpening()) {
      socket.emit('tmatch:error', { message: 'Không có ván Swap2 đang diễn ra.', code: 'NO_ACTIVE_SWAP2' });
      return;
    }
    if (_graceEntriesOf(payload.pairingId).length > 0) {
      socket.emit('tmatch:error', { message: 'Ván đấu đang tạm dừng chờ đối thủ kết nối lại.', code: 'MATCH_INTERRUPTED' });
      return;
    }

    const x = parseInt(payload.x, 10);
    const y = parseInt(payload.y, 10);
    if (isNaN(x) || isNaN(y)) {
      socket.emit('tmatch:error', { message: 'Toạ độ không hợp lệ.', code: 'INVALID_COORDS' });
      return;
    }

    const engine = match.engine;
    const r = engine.placeOpeningStone(user.userId, x, y);
    if (r.error) {
      socket.emit('tmatch:error', { message: r.error, code: r.code, vars: r.vars });
      return;
    }

    io.to(matchRoom(payload.pairingId)).emit('tmatch:swap2_state', {
      tournamentId: payload.tournamentId,
      pairingId: payload.pairingId,
      board: engine.board,
      moveCount: engine.moveCount,
      moveHistory: engine.moveHistory,
      currentTurn: engine.currentTurn,
      openingPhase: engine.openingPhase,
      swap2: engine.serialize().swap2,
      // Colours are assigned when the opening ends — the page needs them to play on (#427 / B428).
      players: _playersOut(engine),
      lastStone: r.offered ? null : { x: r.x, y: r.y, color: r.color }, // offered 5ths stay off the board (#427)
      nextColor: r.nextColor,
    });

    // A Renju opening ends on the picked 5th stone: relabel the clock slots before using them (#565).
    if (r.done) remapClockForOpening(match, tournamentState.tournamentTimerMap.get(payload.pairingId));
    const refreshed = refreshOpeningClock(match, payload.pairingId, user.userId);
    if (r.currentTurn !== user.userId) {
      const timer = tournamentState.tournamentTimerMap.get(payload.pairingId);
      if (timer) {
        timer.switchTurn(timerSlotFor(engine, r.currentTurn));
        io.to(matchRoom(payload.pairingId)).emit('tmatch:timer_sync', { pairingId: payload.pairingId, ...timer.getSync() });
      }
    } else if (refreshed || r.done) {
      const timer = tournamentState.tournamentTimerMap.get(payload.pairingId);
      if (timer) io.to(matchRoom(payload.pairingId)).emit('tmatch:timer_sync', { pairingId: payload.pairingId, ...timer.getSync() });
    }
  });

  socket.on('tmatch:swap2_choice', (payload = {}) => {
    const match = getOwnMatch(payload.pairingId, payload.tournamentId);
    if (!match || !match.engine.hasOpening()) {
      socket.emit('tmatch:error', { message: 'Không có ván Swap2 đang diễn ra.', code: 'NO_ACTIVE_SWAP2' });
      return;
    }
    if (_graceEntriesOf(payload.pairingId).length > 0) {
      socket.emit('tmatch:error', { message: 'Ván đấu đang tạm dừng chờ đối thủ kết nối lại.', code: 'MATCH_INTERRUPTED' });
      return;
    }

    const engine = match.engine;
    const r = engine.swap2Choice(user.userId, payload.choice, payload.n);
    if (r.error) {
      socket.emit('tmatch:error', { message: r.error, code: r.code });
      return;
    }

    io.to(matchRoom(payload.pairingId)).emit('tmatch:swap2_state', {
      tournamentId: payload.tournamentId,
      pairingId: payload.pairingId,
      board: engine.board,
      moveCount: engine.moveCount,
      moveHistory: engine.moveHistory,
      currentTurn: engine.currentTurn,
      openingPhase: engine.openingPhase,
      swap2: engine.serialize().swap2,
      // Colours are assigned when the opening ends — the page needs them to play on (#427 / B428).
      players: _playersOut(engine),
      lastStone: null,
      nextColor: r.done ? null : r.nextColor,
    });

    // Colours are now real: relabel the placeholder clock slots first (#565), as GameHandler.finishOpening.
    if (r.done) remapClockForOpening(match, tournamentState.tournamentTimerMap.get(payload.pairingId));
    const refreshed = refreshOpeningClock(match, payload.pairingId, user.userId);
    if (engine.openingRule && r.currentTurn !== user.userId) {
      // A Renju swap / choice can hand the move to the other player (#427).
      const timer = tournamentState.tournamentTimerMap.get(payload.pairingId);
      if (timer) {
        timer.switchTurn(timerSlotFor(engine, r.currentTurn));
        io.to(matchRoom(payload.pairingId)).emit('tmatch:timer_sync', { pairingId: payload.pairingId, ...timer.getSync() });
      }
    } else if (r.done || refreshed) {
      const timer = tournamentState.tournamentTimerMap.get(payload.pairingId);
      if (timer) io.to(matchRoom(payload.pairingId)).emit('tmatch:timer_sync', { pairingId: payload.pairingId, ...timer.getSync() });
    }
  });

  socket.on('tmatch:resign', (payload = {}) => {
    const match = getOwnMatch(payload.pairingId, payload.tournamentId);
    if (!match) {
      socket.emit('tmatch:error', { message: 'Không có ván đấu đang diễn ra.', code: 'NO_ACTIVE_MATCH' });
      return;
    }

    const result = match.engine.resign(user.userId);
    if (result.error) {
      socket.emit('tmatch:error', { message: result.error, code: result.code });
      return;
    }

    _endMatch(io, payload.tournamentId, payload.pairingId, match.engine.result); // emits tmatch:ended itself
  });

  // ── tmatch:draw_offer / draw_accept / draw_decline (TODO.md #57) ────────
  // Reuses GameEngine.offerDraw/acceptDraw/declineDraw as-is — see file
  // header. Self-agreed between the two players, no organizer approval
  // (B57 decision).

  socket.on('tmatch:draw_offer', (payload = {}) => {
    const match = getOwnMatch(payload.pairingId, payload.tournamentId);
    if (!match) {
      socket.emit('tmatch:error', { message: 'Không có ván đấu đang diễn ra.', code: 'NO_ACTIVE_MATCH' });
      return;
    }

    const result = match.engine.offerDraw(user.userId);
    if (result.error) {
      socket.emit('tmatch:error', { message: result.error, code: result.code });
      return;
    }

    io.to(matchRoom(payload.pairingId)).emit('tmatch:draw_offered', {
      pairingId: payload.pairingId, from: user.userId, fromName: user.displayName,
    });
    io.to(matchRoom(payload.pairingId)).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} đề nghị hoà.`,
      code: 'GAME_DRAW_OFFERED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
  });

  socket.on('tmatch:draw_accept', (payload = {}) => {
    const match = getOwnMatch(payload.pairingId, payload.tournamentId);
    if (!match) {
      socket.emit('tmatch:error', { message: 'Không có ván đấu đang diễn ra.', code: 'NO_ACTIVE_MATCH' });
      return;
    }

    const result = match.engine.acceptDraw(user.userId);
    if (result.error) {
      socket.emit('tmatch:error', { message: result.error, code: result.code });
      return;
    }

    io.to(matchRoom(payload.pairingId)).emit('chat:message', {
      from: null, fromId: null,
      text: 'Ván đấu hoà theo thoả thuận.',
      code: 'GAME_DRAW_AGREED',
      timestamp: Date.now(), isSystem: true,
    });
    _endMatch(io, payload.tournamentId, payload.pairingId, match.engine.result); // emits tmatch:ended itself
  });

  socket.on('tmatch:draw_decline', (payload = {}) => {
    const match = getOwnMatch(payload.pairingId, payload.tournamentId);
    if (!match) {
      socket.emit('tmatch:error', { message: 'Không có ván đấu đang diễn ra.', code: 'NO_ACTIVE_MATCH' });
      return;
    }

    const result = match.engine.declineDraw(user.userId);
    if (result.error) {
      socket.emit('tmatch:error', { message: result.error, code: result.code });
      return;
    }

    io.to(matchRoom(payload.pairingId)).emit('tmatch:draw_declined', { pairingId: payload.pairingId, by: user.userId });
    io.to(matchRoom(payload.pairingId)).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} từ chối hoà.`,
      code: 'GAME_DRAW_DECLINED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
  });

  // ── tmatch:request_time / time_accept / time_decline (TODO.md #57) ──────
  // Same free-request/permission-gate flow as GameHandler.js's
  // game:request_time, but the "used count"/"pending request" bookkeeping
  // lives on the `match` object (see file header) instead of a `room`.
  //
  // Clock slots follow stone colour (#565); see timerSlotFor.

  function _timerSlotForUser(pairingId, userId) {
    const match = tournamentState.tournamentGameMap.get(pairingId);
    const pairing = tournamentManager.getPairing(pairingId);
    if (!match || !pairing) return null;
    return timerSlotFor(match.engine, userId);
  }

  socket.on('tmatch:request_time', (payload = {}) => {
    const match = getOwnMatch(payload.pairingId, payload.tournamentId);
    if (!match || match.engine.status !== 'ongoing') {
      socket.emit('tmatch:error', { message: 'Không có ván đấu đang diễn ra.', code: 'NO_ACTIVE_MATCH' });
      return;
    }

    if (match.engine.currentTurn !== user.userId) {
      socket.emit('tmatch:error', { message: 'Chỉ được xin thời gian trong lượt của bạn.', code: 'TIME_REQUEST_ONLY_ON_YOUR_TURN' });
      return;
    }

    if (match._timeRequestPending) {
      socket.emit('tmatch:error', { message: 'Đang chờ đối thủ phản hồi yêu cầu xin thời gian.', code: 'TIME_REQUEST_PENDING' });
      return;
    }

    const used = match._timeRequestsUsed[user.userId] || 0;
    const color = _timerSlotForUser(payload.pairingId, user.userId);
    const timer = tournamentState.tournamentTimerMap.get(payload.pairingId);

    if (used < config.TIME_REQUEST_FREE) {
      match._timeRequestsUsed[user.userId] = used + 1;
      const remaining = config.TIME_REQUEST_FREE - match._timeRequestsUsed[user.userId];

      if (timer && color) {
        timer.addTime(color, config.TIME_REQUEST_BONUS);
        io.to(matchRoom(payload.pairingId)).emit('tmatch:timer_sync', { pairingId: payload.pairingId, ...timer.getSync() });
        io.to(matchRoom(payload.pairingId)).emit('chat:message', {
          from: null, fromId: null,
          text: `${user.displayName} đã dùng quyền thêm thời gian tự động (+${config.TIME_REQUEST_BONUS}s). Còn ${remaining} lần.`,
          code: 'GAME_TIME_AUTO_BONUS', vars: { name: user.displayName, bonus: config.TIME_REQUEST_BONUS, remaining },
          timestamp: Date.now(), isSystem: true,
        });
      }
      return;
    }

    match._timeRequestPending = { from: user.userId, fromName: user.displayName, bonus: config.TIME_REQUEST_BONUS };
    io.to(matchRoom(payload.pairingId)).emit('tmatch:time_offered', {
      pairingId: payload.pairingId, from: user.userId, fromName: user.displayName, bonus: config.TIME_REQUEST_BONUS,
    });
    io.to(matchRoom(payload.pairingId)).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} xin thêm ${config.TIME_REQUEST_BONUS} giây (đã hết lượt tự động).`,
      code: 'GAME_TIME_REQUESTED_MANUAL', vars: { name: user.displayName, bonus: config.TIME_REQUEST_BONUS },
      timestamp: Date.now(), isSystem: true,
    });
  });

  socket.on('tmatch:time_accept', (payload = {}) => {
    const match = getOwnMatch(payload.pairingId, payload.tournamentId);
    if (!match || match.engine.status !== 'ongoing') return;

    if (!match._timeRequestPending) {
      socket.emit('tmatch:error', { message: 'Không có yêu cầu xin thời gian.', code: 'NO_TIME_REQUEST' });
      return;
    }
    if (match._timeRequestPending.from === user.userId) {
      socket.emit('tmatch:error', { message: 'Bạn không thể tự chấp nhận.', code: 'CANNOT_SELF_ACCEPT' });
      return;
    }

    const requesterId = match._timeRequestPending.from;
    match._timeRequestPending = null;
    const color = _timerSlotForUser(payload.pairingId, requesterId);
    const timer = tournamentState.tournamentTimerMap.get(payload.pairingId);

    if (timer && color) {
      timer.addTime(color, config.TIME_REQUEST_BONUS);
      io.to(matchRoom(payload.pairingId)).emit('tmatch:timer_sync', { pairingId: payload.pairingId, ...timer.getSync() });
      io.to(matchRoom(payload.pairingId)).emit('tmatch:time_granted', {
        pairingId: payload.pairingId, playerId: requesterId, bonus: config.TIME_REQUEST_BONUS,
      });
      io.to(matchRoom(payload.pairingId)).emit('chat:message', {
        from: null, fromId: null,
        text: `${user.displayName} đồng ý cho thêm ${config.TIME_REQUEST_BONUS} giây.`,
        code: 'GAME_TIME_ACCEPTED', vars: { name: user.displayName, bonus: config.TIME_REQUEST_BONUS },
        timestamp: Date.now(), isSystem: true,
      });
    }
  });

  socket.on('tmatch:time_decline', (payload = {}) => {
    const match = getOwnMatch(payload.pairingId, payload.tournamentId);
    if (!match || match.engine.status !== 'ongoing') return;

    if (!match._timeRequestPending) {
      socket.emit('tmatch:error', { message: 'Không có yêu cầu xin thời gian.', code: 'NO_TIME_REQUEST' });
      return;
    }
    if (match._timeRequestPending.from === user.userId) {
      socket.emit('tmatch:error', { message: 'Bạn không thể tự từ chối.', code: 'CANNOT_SELF_DECLINE' });
      return;
    }

    match._timeRequestPending = null;
    io.to(matchRoom(payload.pairingId)).emit('tmatch:time_declined', { pairingId: payload.pairingId, by: user.userId });
    io.to(matchRoom(payload.pairingId)).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} từ chối yêu cầu xin thời gian.`,
      code: 'GAME_TIME_DECLINED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
  });
}

module.exports = {
  register, startMatch, resyncOnConnect, matchRoom, forceCancelMatch, listLiveMatches,
  broadcastLiveMatchesUpdate,
};
