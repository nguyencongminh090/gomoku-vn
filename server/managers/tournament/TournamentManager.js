'use strict';

/**
 * TournamentManager.js — Tournament CRUD + player registration.
 *
 * Singleton, mirrors RoomManager.js's shape (see that file's header) but is
 * NOT the same domain model — this is the "separate from casual game
 * sessions" architectural constraint from features/tournament/user_story.md.
 * Nothing here touches RoomManager.rooms/userRoomMap.
 *
 * Unlike rooms (in-memory only), tournaments ARE persisted from creation —
 * see schema.sql's header comment for why. In-memory state here is the live
 * working copy; database.js calls keep SQLite as the durable record of every
 * transition.
 *
 * Tournament structure:
 *   { tournamentId, name, format, organizerId, ruleSet, status,
 *     entries: Map<entryId, entry>, createdAt, startedAt, completedAt }
 * Entry structure:
 *   { entryId, userId (null for guest), displayName, isGuest, seed,
 *     finalRank, withdrawn }
 *
 * Phase 1 scope (docs/instruction/B48-*.md): CRUD + registration only.
 * startTournament() is a stub — round/pairing generation is Phase 3.
 *
 * Manual test checklist:
 *   [ ] createTournament rejects an invalid format
 *   [ ] registerPlayer rejects once status is no longer 'draft'
 *   [ ] a user can be registered in multiple tournaments at once (decision 6)
 *   [ ] unregisterPlayer is idempotent-safe (never-registered → error, not throw)
 */

const { v4: uuidv4 } = require('uuid');
const config = require('../../config');
const { WINNING_RULES, applyOpeningRule } = require('../rules');
const logger = require('../../utils/logger');
const database = require('../../db/database');
const clubService = require('../ClubService');
const { isGuestUser } = require('../../middleware/guest-guard');
const EventEmitter = require('events');

const PairingLifecycle = require('./PairingLifecycle');
const swissPairing = require('./pairing/swiss');
const roundRobinPairing = require('./pairing/roundRobin');
const doubleElimPairing = require('./pairing/doubleElim');
const teamPairing = require('./pairing/team');
const standingsModule = require('./standings');
const seriesModule = require('./series');
const tournamentState = require('../../socket/tournamentState');

/** B241: consecutive double-no-show replays allowed before the higher seed advances. */
const NO_SHOW_REPLAY_CAP = 2;

class TournamentManager extends EventEmitter {
  constructor() {
    super();
    /** @type {Map<string, object>} tournamentId → tournament object */
    this.tournaments = new Map();

    /**
     * userId → Set<tournamentId>. A Set, not a single id — decision 6
     * (features/tournament/planning.md) allows unrestricted concurrency: a
     * player may be registered in many tournaments at once, unlike
     * RoomManager's one-room-per-user constraint.
     * @type {Map<string, Set<string>>}
     */
    this.userTournamentMap = new Map();

    /** @type {Map<string, object>} pairingId → pairing object (PairingLifecycle shape) */
    this.pairings = new Map();

    /** #561: tournamentIds inside an _assignFree pass / asked to run one more pass. */
    this._assigning = new Set();
    this._assignAgain = new Set();

    // One-directional dependency (tournamentState never requires this
    // module back) — see tournamentState.js's header for why.
    tournamentState.setDeadlineHandler((pairingId, tournamentId) => this._handlePairingDeadline(pairingId, tournamentId));
    tournamentState.setScheduledStartHandler((tournamentId) => this._handleScheduledStart(tournamentId));

    logger.info('[TournamentManager] Initialized');
  }

  // ---------------------------------------------------------------------------
  // Reload from DB (TODO.md #77) — rebuilds tournaments/pairings/
  // userTournamentMap from SQLite at server boot, so live and historical
  // tournaments survive a restart instead of only living in these Maps.
  //
  // NOT called from the constructor — kept explicit and side-effect-free at
  // require() time; server/index.js calls this once, before accepting
  // connections (see docs/instruction/B77-*.md for the full design
  // rationale: what's DB-backed vs. reconstructed via the same pure
  // generator functions startTournament() uses vs. an accepted gap).
  // ---------------------------------------------------------------------------

  loadTournamentsFromDb() {
    const rows = database.getAllTournaments();
    for (const row of rows) {
      const tournament = this._hydrateTournament(row);
      this.tournaments.set(tournament.tournamentId, tournament);

      for (const [, entry] of tournament.entries) {
        // Guest entries are re-linked via tournament_players.guest_id (#240);
        // legacy guest rows without it stay unlinked.
        if (!entry.userId) continue;
        if (!this.userTournamentMap.has(entry.userId)) {
          this.userTournamentMap.set(entry.userId, new Set());
        }
        this.userTournamentMap.get(entry.userId).add(tournament.tournamentId);
      }
    }
    logger.info(`[TournamentManager] Reloaded ${rows.length} tournament(s) from DB`);
  }

  /** Build one tournament object — entries, pairings, format-derived state — from its DB row. */
  _hydrateTournament(row) {
    const tournament = {
      tournamentId: row.id,
      name: row.name,
      format: row.format,
      organizerId: row.organizer_id,
      organizerName: row.organizer_name,
      ruleSet: row.rule_set,
      status: row.status,
      entries: new Map(),
      teams: new Map(),
      createdAt: row.created_at,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      cancelledAt: row.cancelled_at ?? null,
      cancelReason: row.cancel_reason ?? null,
    };

    for (const playerRow of database.getTournamentPlayers(row.id)) {
      tournament.entries.set(playerRow.entry_id, {
        entryId: playerRow.entry_id,
        userId: playerRow.player_id ?? playerRow.guest_id ?? null,
        displayName: playerRow.display_name,
        isGuest: playerRow.player_id === null,
        seed: playerRow.seed,
        finalRank: playerRow.final_rank,
        withdrawn: !!playerRow.withdrawn,
        hadBye: false, // set below, from reloaded bye pairings
      });
    }

    if (tournament.format === 'team') {
      const rosterByTeam = new Map();
      for (const r of database.getTournamentTeamRoster(row.id)) {
        const entry = tournament.entries.get(r.entry_id);
        if (entry) {
          entry.teamId = r.team_id;
          entry.boardNumber = r.board_number;
          entry.ratingAtReg = r.rating_at_reg ?? null;
        }
        if (!rosterByTeam.has(r.team_id)) rosterByTeam.set(r.team_id, []);
        rosterByTeam.get(r.team_id).push(r.entry_id);
      }
      for (const tRow of database.getTournamentTeams(row.id)) {
        tournament.teams.set(tRow.id, {
          teamId: tRow.id,
          tournamentId: tRow.tournament_id,
          clubId: tRow.club_id,
          clubSlug: tRow.club_slug,
          clubName: tRow.club_name,
          clubTag: tRow.club_tag || '',
          clubColor: tRow.club_color || 'blue',
          captainId: tRow.captain_id,
          captainName: tRow.captain_name,
          teamOrder: tRow.team_order,
          finalRank: tRow.final_rank ?? null,
          createdAt: tRow.created_at,
          rosterEntryIds: rosterByTeam.get(tRow.id) || [],
        });
      }
    }

    if (tournament.status === 'draft') {
      const startsAtMs = this._parseStartsAtMs(tournament.ruleSet?.startsAt);
      if (startsAtMs !== null) tournamentState.trackScheduledStart(tournament.tournamentId, startsAtMs);
      return tournament; // never started: no rounds/pairings yet
    }

    const roundsById = new Map();
    for (const r of database.getTournamentRounds(row.id)) {
      roundsById.set(r.id, { roundIndex: r.round_index, bracketSide: r.bracket_side });
    }

    tournament.completedPairings = []; // for standings.js (Swiss/Round robin)
    const pairingRows = database.getPairingsByTournament(row.id);
    for (const pairingRow of pairingRows) {
      const pairing = this._hydratePairing(tournament, pairingRow, roundsById);
      this.pairings.set(pairing.pairingId, pairing);

      if (pairing.player2EntryId === null) {
        const entry = tournament.entries.get(pairing.player1EntryId);
        if (entry) entry.hadBye = true;
      }
      // Same set _recordCompletion pushes to live — OrganizerAdjusted/
      // Cancelled/DoubleNoShow never record a completedPairings entry either.
      if (pairing.state === 'Completed' || pairing.state === 'Walkover') {
        tournament.completedPairings.push({
          player1: pairing.player1EntryId,
          player2: pairing.player2EntryId,
          winner: pairing.result.winnerEntryId ?? 'draw',
        });
      }
      if (!PairingLifecycle.TERMINAL_STATES.has(pairing.state)) {
        this._trackPairingDeadline(tournament, pairing);
      }
    }

    this._hydrateFormatState(tournament, roundsById);
    this._assignFree(tournament); // #561: after the self-heal above, from persisted states only
    return tournament;
  }

  /**
   * Build one pairing object from its DB row. Every DB-backed field is set
   * directly; fields with no DB column (proposedTime, reportedBy, disputed,
   * overdue, rescheduleRequest, readyPlayers) default to createPairing()'s
   * initial values — reasonable degradation (a player re-clicks ready, or
   * re-proposes a time), except:
   *   - 'Reported' is demoted to 'Negotiating': confirmTime/disputeTime's
   *     self-report guard reads the (unrecoverable) reportedBy field, so
   *     leaving it in 'Reported' would silently make that guard unenforceable.
   *   - 'InProgress' falls back one game via the same PairingLifecycle.
   *     startNextGame() transition already used for "series not decided yet" —
   *     no move data survives a crash mid-game (games[] only records
   *     COMPLETED games), but any earlier games in the series are untouched.
   * Both fixups are persisted immediately so a second reload sees the
   * corrected state, not the stale one.
   */
  _hydratePairing(tournament, row, roundsById) {
    const round = roundsById.get(row.round_id);
    const pairing = {
      pairingId: row.id,
      tournamentId: row.tournament_id,
      roundId: row.round_id,
      player1EntryId: row.player1_entry_id,
      player2EntryId: row.player2_entry_id,
      state: row.state,
      proposedTime: null,
      reportedBy: null,
      disputed: false,
      overdue: false,
      noShowCount: row.noshow_count || 0,
      agreedTime: row.agreed_time,
      rescheduleRequest: null,
      readyPlayers: new Set(),
      ...PairingLifecycle.freshCheckInState(),
      deadline: row.deadline,
      pairedAt: row.paired_at,
      result: row.result || null,
      games: row.games || [],
      seriesScore: null,
      absenceUntil: null,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      bracketMatchId: tournament.format === 'double_elim' ? this._bracketMatchIdFromPairingId(tournament, row.id) : null,
      // Open round robin (#550) has one synthetic round row: no round number to show.
      roundIndex: round && !this._isOpenRoundRobin(tournament) ? round.roundIndex : null,
    };
    pairing.seriesScore = seriesModule.computeSeriesScore(pairing.games, pairing.player1EntryId, pairing.player2EntryId);

    let mutated = false;
    if (pairing.state === 'Reported') {
      pairing.state = 'Negotiating';
      mutated = true;
    } else if (pairing.state === 'InProgress') {
      PairingLifecycle.startNextGame(pairing, tournament.ruleSet.schedulingWindowMs, config.TOURNAMENT_SERIES_ABSENCE_MS);
      // #561: a first game lost to a restart is assigned again (re-anchored below), not left
      // waiting for the outer deadline.
      if (this._isAutoQueue(tournament) && pairing.games.length === 0) pairing.startedAt = null;
      mutated = true;
    }
    // #561: check-ins are not persisted and nobody was told during downtime: an auto-assigned
    // first game restarts its grace now, so a restart is never anyone's no-show.
    if (this._isAutoQueue(tournament) && pairing.state === 'Ready' && !pairing.startedAt && pairing.games.length === 0) {
      pairing.agreedTime = new Date().toISOString();
      mutated = true;
    }
    // #558: a restart restarts the between-games window for a Ready mid-series pairing.
    if (pairing.state === 'Ready' && pairing.games.length > 0 && !pairing.absenceUntil) {
      PairingLifecycle.reopenAbsenceWindow(pairing, config.TOURNAMENT_SERIES_ABSENCE_MS);
    }
    if (mutated) this._persistPairing(pairing);

    return pairing;
  }

  /**
   * `_deId(tournament, localMatchId)` is the pure function
   * `${tournamentId}:${localMatchId}` — so a Double Elimination pairing's
   * (never persisted) bracketMatchId is recoverable losslessly by stripping
   * the tournamentId prefix back off its (persisted) pairingId.
   */
  _bracketMatchIdFromPairingId(tournament, pairingId) {
    const prefix = `${tournament.tournamentId}:`;
    return pairingId.startsWith(prefix) ? pairingId.slice(prefix.length) : null;
  }

  /**
   * Recompute the per-format bookkeeping that's never persisted (Swiss
   * totalRounds, round-robin allRounds, DE bracket) via the same pure
   * generator functions startTournament() uses — deterministic given the
   * same (registration-ordered) entry ids, and only consulted going forward
   * for FUTURE mutations, never to fabricate history.
   */
  _hydrateFormatState(tournament, roundsById) {
    if (roundsById.size === 0) return; // started with <2 entries: nothing was ever materialized

    const maxRoundIndex = Math.max(...Array.from(roundsById.values(), (r) => r.roundIndex));
    const entryIds = Array.from(tournament.entries.keys());
    const tournamentPairings = () => Array.from(this.pairings.values()).filter((p) => p.tournamentId === tournament.tournamentId);

    if (tournament.format === 'swiss') {
      tournament.currentRoundIndex = maxRoundIndex;
      tournament.totalRounds = Math.max(1, Math.ceil(Math.log2(Math.max(entryIds.length, 2))));
      tournament.currentRoundPairingIds = new Set(
        tournamentPairings().filter((p) => p.roundIndex === maxRoundIndex).map((p) => p.pairingId)
      );
    } else if (this._isOpenRoundRobin(tournament)) {
      // #550: every pair lives under one round row; "the round" = all of them.
      tournament.currentRoundPairingIds = new Set(tournamentPairings().map((p) => p.pairingId));
    } else if (tournament.format === 'round_robin') {
      tournament.allRounds = roundRobinPairing.generateAllRounds(entryIds);
      tournament.currentRoundIndex = maxRoundIndex;
      tournament.currentRoundPairingIds = new Set(
        tournamentPairings().filter((p) => p.roundIndex === maxRoundIndex).map((p) => p.pairingId)
      );
    } else if (tournament.format === 'double_elim') {
      tournament.bracket = doubleElimPairing.generateBracket(entryIds);
      tournament.bracketResults = new Map();
      for (const p of tournamentPairings()) {
        if (p.player2EntryId === null) continue; // byes never enter bracketResults live either
        if (p.state === 'Completed' || p.state === 'Walkover') {
          tournament.bracketResults.set(p.bracketMatchId, p.result.winnerEntryId);
        }
      }
      tournament.bracketRoundId = roundsById.keys().next().value ?? null; // DE has exactly one round row
    } else if (tournament.format === 'team') {
      const orderedTeams = this._orderedTeams(tournament);
      tournament.totalRounds = tournament.ruleSet.teamRounds || 2;
      tournament.allRounds = orderedTeams.length === 2
        ? teamPairing.generateTeamRounds(orderedTeams[0].rosterEntryIds, orderedTeams[1].rosterEntryIds, tournament.totalRounds)
        : [];
      tournament.currentRoundIndex = maxRoundIndex;
      tournament.currentRoundPairingIds = new Set(
        tournamentPairings().filter((p) => p.roundIndex === maxRoundIndex).map((p) => p.pairingId)
      );
    }

    // Self-heal a crash that happened between "last pairing completed" and
    // "round materialized / tournament completed" — idempotent-safe, these
    // methods only look at current pairing states, not fragile counters.
    if (tournament.status === 'active') {
      if (tournament.format === 'double_elim') {
        this._checkDoubleElimComplete(tournament);
      } else {
        this._advanceIfRoundComplete(tournament);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Create
  // ---------------------------------------------------------------------------

  /**
   * Create a new tournament. The creator becomes the Organizer.
   *
   * @param {object} organizerInfo — { userId, displayName, isGuest }
   * @param {{ name?: string, format: string, ruleSet?: object }} options
   * @returns {{ tournament: object } | { error: string, code: string }}
   */
  createTournament(organizerInfo, { name, format, ruleSet, clubSlug } = {}) {
    if (!config.TOURNAMENT_FORMATS.includes(format)) {
      return { error: 'Thể thức giải đấu không hợp lệ.', code: 'INVALID_FORMAT' };
    }

    // Club-hosted (TODO.md #200 slice 4): only the club's owner/officer, never a guest.
    let clubId = null;
    if (clubSlug) {
      try {
        if (organizerInfo.isGuest) throw new Error('guest');
        clubId = clubService.staffClubId(organizerInfo.userId, clubSlug);
      } catch (_) {
        return { error: 'Chỉ chủ nhiệm hoặc phó nhóm mới tạo được giải của nhóm.', code: 'TOURNAMENT_CLUB_FORBIDDEN' };
      }
    }

    const tournamentId = uuidv4();
    const tournamentName = name ? String(name).slice(0, 60) : `Giải đấu của ${organizerInfo.displayName}`;
    const validatedRuleSet = this._validateRuleSet(ruleSet || {}, format);
    const createdAt = new Date().toISOString();

    const tournament = {
      tournamentId,
      name: tournamentName,
      format,
      organizerId: organizerInfo.userId,
      // Persisted to tournaments.organizer_name (TODO.md #77) — needed to
      // render the organizer's name after a loadTournamentsFromDb() reload,
      // when there's no live organizerInfo to fall back on.
      organizerName: organizerInfo.displayName,
      ruleSet: validatedRuleSet,
      status: 'draft',      // draft | active | completed | cancelled
      entries: new Map(),   // entryId → entry
      teams: new Map(),     // teamId → team (format === 'team')
      createdAt,
      startedAt: null,
      completedAt: null,
      cancelledAt: null,
      cancelReason: null,
    };

    this.tournaments.set(tournamentId, tournament);
    const startsAtMs = this._parseStartsAtMs(validatedRuleSet.startsAt);
    if (startsAtMs !== null) tournamentState.trackScheduledStart(tournamentId, startsAtMs);

    database.createTournament({
      id: tournamentId,
      name: tournamentName,
      format,
      organizerId: organizerInfo.isGuest ? null : organizerInfo.userId,
      organizerName: organizerInfo.displayName,
      ruleSet: validatedRuleSet,
      createdAt,
      clubId,
    });

    logger.info(`[TournamentManager] Tournament ${tournamentId} (${format}) created by ${organizerInfo.displayName}`);
    return { tournament };
  }

  // ---------------------------------------------------------------------------
  // Register / Unregister
  // ---------------------------------------------------------------------------

  /**
   * Why a draft tournament can't take another entry right now, or null if it
   * can (#246). Cap first, then the registration-close day / end day (UTC;
   * the named day itself is still open). Nothing here starts or ends a
   * tournament — dates only gate registration.
   * @returns {{ error: string, code: string } | null}
   */
  _registrationBlock(tournament, nowMs = Date.now(), { ignoreCapacity = false } = {}) {
    const rs = tournament.ruleSet || {};
    if (!ignoreCapacity) {
      if (tournament.format === 'team') {
        if (tournament.teams.size >= 2) {
          return { error: 'Giải đồng đội chỉ dành cho 2 hội nhóm.', code: 'TOURNAMENT_FULL' };
        }
      } else if (rs.maxPlayers && tournament.entries.size >= rs.maxPlayers) {
        return { error: 'Giải đấu đã đủ người chơi.', code: 'TOURNAMENT_FULL' };
      }
    }
    const today = new Date(nowMs).toISOString().slice(0, 10);
    const lastDay = [rs.registrationClosesAt, rs.endsAt].filter(Boolean).sort()[0];
    if (lastDay && today > lastDay) {
      return { error: 'Đã hết hạn đăng ký giải đấu này.', code: 'REGISTRATION_CLOSED' };
    }
    return null;
  }

  _orderedTeams(tournament) {
    return Array.from(tournament.teams.values()).sort((a, b) => a.teamOrder - b.teamOrder);
  }

  /**
   * Register a player (or the organizer themselves — not forbidden by the
   * user story) into a tournament. Only valid while status is 'draft'.
   *
   * @param {object} userInfo — { userId, displayName, isGuest }
   * @param {string} tournamentId
   * @returns {{ tournament: object, entryId: string } | { error: string, code: string }}
   */
  registerPlayer(userInfo, tournamentId) {
    // #632: guests play neither rated nor tournament games; server enforces, UI only reflects.
    if (isGuestUser(userInfo)) {
      return { error: 'Khách không đăng ký được giải đấu. Hãy đăng nhập.', code: 'GUEST_FORBIDDEN' };
    }
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) {
      return { error: 'Giải đấu không tồn tại.', code: 'TOURNAMENT_NOT_FOUND' };
    }
    if (tournament.format === 'team') {
      return { error: 'Giải đồng đội chỉ nhận đăng ký đội hình từ ban quản trị hội nhóm.', code: 'TEAM_CAPTAIN_ONLY' };
    }

    if (tournament.status !== 'draft') {
      return { error: 'Giải đấu đã bắt đầu, không thể đăng ký thêm.', code: 'TOURNAMENT_ALREADY_STARTED' };
    }

    for (const [, entry] of tournament.entries) {
      if (entry.userId === userInfo.userId) {
        return { error: 'Bạn đã đăng ký giải đấu này rồi.', code: 'ALREADY_REGISTERED' };
      }
    }

    const blocked = this._registrationBlock(tournament);
    if (blocked) return blocked;

    const entryId = uuidv4();
    const registeredAt = new Date().toISOString();
    const entry = {
      entryId,
      userId: userInfo.userId,
      displayName: userInfo.displayName,
      isGuest: userInfo.isGuest,
      seed: null,
      finalRank: null,
      withdrawn: false,
      hadBye: false, // Swiss: at most one bye per player across the tournament
    };

    tournament.entries.set(entryId, entry);

    if (!this.userTournamentMap.has(userInfo.userId)) {
      this.userTournamentMap.set(userInfo.userId, new Set());
    }
    this.userTournamentMap.get(userInfo.userId).add(tournamentId);

    database.saveTournamentPlayer({
      entryId,
      tournamentId,
      playerId: userInfo.isGuest ? null : userInfo.userId,
      guestId: userInfo.isGuest ? userInfo.userId : null,
      displayName: userInfo.displayName,
      registeredAt,
    });

    logger.info(`[TournamentManager] ${userInfo.displayName} registered for tournament ${tournamentId}`);
    return { tournament, entryId };
  }

  /**
   * Unregister a player from a tournament. Only valid while status is 'draft'.
   *
   * @param {string} userId
   * @param {string} tournamentId
   * @returns {{ tournament: object } | { error: string, code: string }}
   */
  unregisterPlayer(userId, tournamentId) {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) {
      return { error: 'Giải đấu không tồn tại.', code: 'TOURNAMENT_NOT_FOUND' };
    }
    if (tournament.format === 'team') {
      return { error: 'Giải đồng đội chỉ nhận đăng ký đội hình từ ban quản trị hội nhóm.', code: 'TEAM_CAPTAIN_ONLY' };
    }

    if (tournament.status !== 'draft') {
      return { error: 'Giải đấu đã bắt đầu, không thể huỷ đăng ký.', code: 'TOURNAMENT_ALREADY_STARTED' };
    }

    let foundEntryId = null;
    for (const [entryId, entry] of tournament.entries) {
      if (entry.userId === userId) { foundEntryId = entryId; break; }
    }

    if (!foundEntryId) {
      return { error: 'Bạn chưa đăng ký giải đấu này.', code: 'NOT_REGISTERED' };
    }

    tournament.entries.delete(foundEntryId);
    database.deleteTournamentPlayer(foundEntryId);

    const userTournaments = this.userTournamentMap.get(userId);
    if (userTournaments) {
      userTournaments.delete(tournamentId);
      if (userTournaments.size === 0) this.userTournamentMap.delete(userId);
    }

    logger.info(`[TournamentManager] User ${userId} unregistered from tournament ${tournamentId}`);
    return { tournament };
  }

  /**
   * Register or update a club's roster in a draft team tournament (B236).
   * Captain must be owner/officer of the club; roster length must match ruleSet.boardCount;
   * boards are ordered by category rating DESC then username ASC.
   */
  registerTeam(userInfo, tournamentId, { clubSlug, usernames } = {}) {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) {
      return { error: 'Giải đấu không tồn tại.', code: 'TOURNAMENT_NOT_FOUND' };
    }
    if (tournament.format !== 'team') {
      return { error: 'Giải đấu này không phải thể thức đồng đội.', code: 'INVALID_FORMAT' };
    }
    if (tournament.status !== 'draft') {
      return { error: 'Giải đấu đã bắt đầu, đội hình đã được khóa.', code: 'TOURNAMENT_ALREADY_STARTED' };
    }
    if (!userInfo || userInfo.isGuest || !userInfo.userId) {
      return { error: 'Khách không thể đăng ký đội hình hội nhóm.', code: 'GUEST_FORBIDDEN' };
    }
    if (typeof clubSlug !== 'string' || !clubSlug.trim()) {
      return { error: 'Thiếu mã hội nhóm.', code: 'CLUB_REQUIRED' };
    }

    let validated;
    try {
      validated = clubService.clubRosterForTournament(
        userInfo.userId,
        clubSlug.trim(),
        usernames,
        tournament.ruleSet.winningRule
      );
    } catch (err) {
      return { error: err.message || 'Không thể chọn đội hình hội nhóm.', code: err.code || 'TOURNAMENT_CLUB_FORBIDDEN' };
    }

    const { club, roster } = validated;
    const boardCount = tournament.ruleSet.boardCount || 3;
    if (roster.length !== boardCount) {
      return { error: `Đội hình cần đúng ${boardCount} thành viên chính thức.`, code: 'INVALID_ROSTER_SIZE' };
    }

    let existingTeam = null;
    for (const t of tournament.teams.values()) {
      if (t.clubId === club.id) { existingTeam = t; break; }
    }

    const blocked = this._registrationBlock(tournament, Date.now(), { ignoreCapacity: !!existingTeam });
    if (blocked) return blocked;

    // A dual-club member cannot play on both clubs' rosters in the same tournament.
    for (const [entryId, entry] of tournament.entries) {
      if (existingTeam && entry.teamId === existingTeam.teamId) void entryId;
      else if (roster.some((r) => r.userId === entry.userId)) {
        return { error: 'Thành viên đã nằm trong đội hình nhóm đối thủ.', code: 'PLAYER_IN_OTHER_TEAM' };
      }
    }

    const nowIso = new Date().toISOString();
    const usedOrders = new Set(Array.from(tournament.teams.values()).map((t) => t.teamOrder));
    const teamId = existingTeam ? existingTeam.teamId : uuidv4();
    const teamOrder = existingTeam ? existingTeam.teamOrder : ([1, 2].find((o) => !usedOrders.has(o)) || 1);

    const newEntries = roster.map((r) => ({
      entryId: uuidv4(),
      userId: r.userId,
      displayName: r.displayName,
      isGuest: false,
      seed: null,
      finalRank: null,
      withdrawn: false,
      hadBye: false,
      teamId,
      boardNumber: r.boardNumber,
      ratingAtReg: r.ratingAtReg,
      registeredAt: nowIso,
    }));

    const teamObj = {
      teamId,
      tournamentId,
      clubId: club.id,
      clubSlug: club.slug,
      clubName: club.name,
      clubTag: club.tag || '',
      clubColor: club.color || 'blue',
      captainId: userInfo.userId,
      captainName: userInfo.displayName,
      teamOrder,
      finalRank: null,
      createdAt: existingTeam ? existingTeam.createdAt : nowIso,
      rosterEntryIds: newEntries.map((e) => e.entryId),
    };

    database.saveTournamentTeamRoster({
      team: teamObj,
      entries: newEntries,
      previousTeamId: existingTeam ? existingTeam.teamId : null,
    });

    if (existingTeam) {
      for (const oldEntryId of existingTeam.rosterEntryIds) {
        const old = tournament.entries.get(oldEntryId);
        tournament.entries.delete(oldEntryId);
        if (old && old.userId) {
          const set = this.userTournamentMap.get(old.userId);
          if (set) {
            set.delete(tournamentId);
            if (set.size === 0) this.userTournamentMap.delete(old.userId);
          }
        }
      }
    }

    for (const e of newEntries) {
      tournament.entries.set(e.entryId, e);
      if (!this.userTournamentMap.has(e.userId)) this.userTournamentMap.set(e.userId, new Set());
      this.userTournamentMap.get(e.userId).add(tournamentId);
    }
    tournament.teams.set(teamId, teamObj);

    logger.info(`[TournamentManager] Club ${club.slug} registered roster (${newEntries.length}) in tournament ${tournamentId}`);
    return { tournament, teamId };
  }

  /**
   * Remove a club's team from a draft team tournament (captain of that club or tournament organizer).
   */
  unregisterTeam(userId, tournamentId, clubSlug) {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) {
      return { error: 'Giải đấu không tồn tại.', code: 'TOURNAMENT_NOT_FOUND' };
    }
    if (tournament.format !== 'team') {
      return { error: 'Giải đấu này không phải thể thức đồng đội.', code: 'INVALID_FORMAT' };
    }
    if (tournament.status !== 'draft') {
      return { error: 'Giải đấu đã bắt đầu, không thể rút đội hình.', code: 'TOURNAMENT_ALREADY_STARTED' };
    }
    const slugNorm = typeof clubSlug === 'string' ? clubSlug.trim().toLowerCase() : '';
    let targetTeam = null;
    for (const t of tournament.teams.values()) {
      if (t.clubSlug === slugNorm) { targetTeam = t; break; }
    }
    if (!targetTeam) {
      return { error: 'Hội nhóm chưa đăng ký giải đấu này.', code: 'NOT_REGISTERED' };
    }

    if (userId !== tournament.organizerId) {
      try {
        if (!userId) throw new Error('unauth');
        clubService.staffClubId(userId, targetTeam.clubSlug);
      } catch (_) {
        return { error: 'Chỉ ban quản trị hội nhóm hoặc người tổ chức mới rút được đội hình.', code: 'TOURNAMENT_CLUB_FORBIDDEN' };
      }
    }

    database.deleteTournamentTeam(targetTeam.teamId);
    for (const entryId of targetTeam.rosterEntryIds) {
      const entry = tournament.entries.get(entryId);
      tournament.entries.delete(entryId);
      if (entry && entry.userId) {
        const set = this.userTournamentMap.get(entry.userId);
        if (set) {
          set.delete(tournamentId);
          if (set.size === 0) this.userTournamentMap.delete(entry.userId);
        }
      }
    }
    tournament.teams.delete(targetTeam.teamId);

    logger.info(`[TournamentManager] Club ${targetTeam.clubSlug} unregistered from tournament ${tournamentId}`);
    return { tournament };
  }

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------

  /**
   * Organizer starts the tournament: flips status to 'active' and generates
   * round 1 (or the initial bracket, for double_elim) via the Phase 2 format
   * engines. A tournament with fewer than 2 entries still starts (no
   * pairings are generated — matches the Phase 1 contract that this never
   * throws), it just never has anything to advance.
   *
   * @param {string} organizerId
   * @param {string} tournamentId
   * @returns {{ tournament: object } | { error: string, code: string }}
   */
  startTournament(organizerId, tournamentId) {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) {
      return { error: 'Giải đấu không tồn tại.', code: 'TOURNAMENT_NOT_FOUND' };
    }

    if (tournament.organizerId !== organizerId) {
      return { error: 'Chỉ người tổ chức mới có thể bắt đầu giải đấu.', code: 'ORGANIZER_ONLY' };
    }

    if (tournament.status !== 'draft') {
      return { error: 'Giải đấu đã bắt đầu hoặc đã kết thúc.', code: 'TOURNAMENT_ALREADY_STARTED' };
    }

    // startsAt (UTC day or ISO timestamp) gates manual Start; an ISO timestamp also auto-starts.
    const startsAt = tournament.ruleSet?.startsAt;
    if (this._isBeforeStart(startsAt)) {
      return { error: `Chưa đến thời gian bắt đầu giải đấu (${startsAt}).`, code: 'TOURNAMENT_NOT_YET' };
    }

    if (tournament.format === 'team') {
      const orderedTeams = this._orderedTeams(tournament);
      const boardCount = tournament.ruleSet.boardCount || 3;
      if (orderedTeams.length !== 2 || orderedTeams.some((t) => t.rosterEntryIds.length !== boardCount)) {
        return { error: `Cần đủ 2 hội nhóm với ${boardCount} bàn mỗi đội để bắt đầu giải.`, code: 'NOT_ENOUGH_TEAMS' };
      }
    } else if (tournament.entries.size < 2) {
      return { error: 'Cần ít nhất 2 người chơi để bắt đầu giải đấu.', code: 'NOT_ENOUGH_PLAYERS' };
    }

    // #550: an open round robin's end day is every pair's deadline; a past day
    // would expire them all at once (mass no-shows).
    const endsAt = tournament.ruleSet?.endsAt;
    if (tournament.format === 'round_robin' && endsAt && new Date().toISOString().slice(0, 10) > endsAt) {
      return { error: `Ngày kết thúc giải (${endsAt}) đã qua.`, code: 'TOURNAMENT_END_PASSED' };
    }

    tournament.status = 'active';
    tournament.startedAt = new Date().toISOString();
    tournamentState.untrackScheduledStart(tournamentId);
    database.updateTournamentStatus(tournamentId, 'active', { startedAt: tournament.startedAt });

    tournament.completedPairings = []; // for standings.js (Swiss/Round robin/Team)
    if (tournament.format === 'team') {
      const [team1, team2] = this._orderedTeams(tournament);
      let seed = 0;
      for (const entryId of [...team1.rosterEntryIds, ...team2.rosterEntryIds]) {
        const entry = tournament.entries.get(entryId);
        if (entry) {
          entry.seed = ++seed;
          database.updateTournamentPlayerSeed(entry.entryId, entry.seed);
        }
      }
      tournament.totalRounds = tournament.ruleSet.teamRounds || 2;
      tournament.allRounds = teamPairing.generateTeamRounds(team1.rosterEntryIds, team2.rosterEntryIds, tournament.totalRounds);
      tournament.currentRoundIndex = 1;
      this._materializeRound(tournament, tournament.allRounds[0] || []);
      this.emit('tournament_started', tournamentId);
      logger.info(`[TournamentManager] Team tournament ${tournamentId} started`);
      return { tournament };
    }

    // Seeds = registration order, fixed and persisted now so a reload rebuilds
    // the identical bracket (#242); hydrate orders entries by seed.
    let seed = 0;
    for (const entry of tournament.entries.values()) {
      entry.seed = ++seed;
      database.updateTournamentPlayerSeed(entry.entryId, entry.seed);
    }
    const entryIds = Array.from(tournament.entries.keys());

    if (entryIds.length >= 2) {
      if (tournament.format === 'swiss') {
        tournament.currentRoundIndex = 1;
        tournament.totalRounds = Math.max(1, Math.ceil(Math.log2(Math.max(entryIds.length, 2))));
        const standings = entryIds.map((id) => ({ id, score: 0, opponents: new Set(), hadBye: false }));
        const pairingsSpec = swissPairing.generateNextRound(standings);
        this._materializeRound(tournament, pairingsSpec);
      } else if (tournament.format === 'round_robin' && tournament.ruleSet.scheduleMode !== 'rounds') {
        // #550: every round robin started from now on is an open schedule. The
        // mode is persisted so a restart keeps it; a started ruleSet without it
        // is a round-mode tournament from before #550. _validateRuleSet never
        // passes scheduleMode through, so 'rounds' here is set only by tests
        // exercising that legacy path.
        tournament.ruleSet.scheduleMode = 'open';
        database.updateTournamentRuleSet(tournamentId, tournament.ruleSet);
        this._startOpenRoundRobin(tournament, entryIds);
      } else if (tournament.format === 'round_robin') {
        tournament.allRounds = roundRobinPairing.generateAllRounds(entryIds);
        tournament.currentRoundIndex = 0;
        this._materializeRound(tournament, tournament.allRounds[0] || []);
      } else if (tournament.format === 'double_elim') {
        tournament.bracket = doubleElimPairing.generateBracket(entryIds);
        tournament.bracketResults = new Map();
        // One synthetic round row for the whole bracket — DE's rounds don't
        // map to discrete tournament_rounds the way Swiss/Round robin's do
        // (bracket matches are created lazily, round-by-round-of-the-tree,
        // not batched per round), but tournament_pairings.round_id is a
        // NOT NULL FK, so this row still has to exist before any pairing
        // referencing it can be inserted.
        tournament.bracketRoundId = uuidv4();
        database.createTournamentRound({
          id: tournament.bracketRoundId,
          tournamentId: tournament.tournamentId,
          roundIndex: 1,
          bracketSide: null,
        });
        this._syncDoubleElimPairings(tournament);
      }
    }

    this.emit('tournament_started', tournamentId);
    this._assignFree(tournament); // #561: open RR and DE start never pass through _advanceIfRoundComplete
    logger.info(`[TournamentManager] Tournament ${tournamentId} started`);
    return { tournament };
  }

  /**
   * Organizer-only cancel, reachable from 'draft' or 'active' at any point
   * before natural completion (TODO.md #59) — never from 'completed' (a
   * finished tournament can't retroactively be cancelled) or 'cancelled'
   * itself (one-way terminal action, not a re-entrant no-op).
   *
   * Force-terminates every non-terminal pairing via
   * PairingLifecycle.cancelForTournament (no winner recorded). Partial
   * standings need no extra computation here — tournament-detail.js's
   * standings table is already computed purely from each pairing's own
   * state/result (not from tournament.status), so pairings left `Completed`
   * before the cancel keep counting once the client sees status='cancelled'
   * and labels the table as partial (see instruction.md B59 for why this
   * deviates from the originally-sketched "reuse _completeTournament's
   * standings helper" approach).
   *
   * TournamentManager never touches io (see class header) — an `InProgress`
   * pairing's TimerManager is torn down here (tournamentState, not io), but
   * its actual socket-room teardown/broadcast is the caller's job, using the
   * pairingIds returned in `cancelledLivePairingIds`.
   *
   * @param {string} organizerId
   * @param {string} tournamentId
   * @param {string} [reason] optional freeform note, shown to players/visitors
   * @returns {{ tournament: object, cancelledLivePairingIds: string[] } | { error: string, code: string }}
   */
  cancelTournament(organizerId, tournamentId, reason) {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) {
      return { error: 'Giải đấu không tồn tại.', code: 'TOURNAMENT_NOT_FOUND' };
    }
    if (tournament.organizerId !== organizerId) {
      return { error: 'Chỉ người tổ chức mới có thể huỷ giải đấu.', code: 'ORGANIZER_ONLY' };
    }
    if (tournament.status !== 'draft' && tournament.status !== 'active') {
      return { error: 'Giải đấu đã kết thúc hoặc đã bị huỷ.', code: 'TOURNAMENT_NOT_CANCELLABLE' };
    }

    const cancelledLivePairingIds = [];
    for (const pairing of this.listPairings(tournamentId)) {
      if (PairingLifecycle.TERMINAL_STATES.has(pairing.state)) continue;
      if (pairing.state === 'InProgress') {
        this._teardownPairingTimer(pairing.pairingId);
        cancelledLivePairingIds.push(pairing.pairingId);
      }
      tournamentState.untrackDeadline(pairing.pairingId);
      PairingLifecycle.cancelForTournament(pairing, reason);
      this._persistPairing(pairing);
      this._emitPairingChanged(tournamentId, pairing.pairingId);
    }

    tournament.status = 'cancelled';
    tournament.cancelledAt = new Date().toISOString();
    tournament.cancelReason = reason || null;
    tournamentState.untrackScheduledStart(tournamentId);
    database.updateTournamentStatus(tournamentId, 'cancelled', {
      cancelledAt: tournament.cancelledAt,
      cancelReason: tournament.cancelReason,
    });

    this.emit('tournament_cancelled', { tournamentId, cancelledLivePairingIds });
    logger.info(`[TournamentManager] Tournament ${tournamentId} cancelled by ${organizerId}`);
    return { tournament, cancelledLivePairingIds };
  }

  /**
   * Sweep callback: auto-start a draft tournament when its scheduled timestamp arrives.
   * Auto-cancels if there are not enough players/teams (or the end date already passed).
   */
  _handleScheduledStart(tournamentId) {
    tournamentState.untrackScheduledStart(tournamentId);
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament || tournament.status !== 'draft') return;

    const startsAtMs = this._parseStartsAtMs(tournament.ruleSet?.startsAt);
    if (startsAtMs === null) return;
    if (Date.now() < startsAtMs) {
      tournamentState.trackScheduledStart(tournamentId, startsAtMs);
      return;
    }

    const res = this.startTournament(tournament.organizerId, tournamentId);
    if (res && res.error) {
      if (res.code === 'NOT_ENOUGH_PLAYERS' || res.code === 'NOT_ENOUGH_TEAMS' || res.code === 'TOURNAMENT_END_PASSED') {
        const reason = res.code === 'NOT_ENOUGH_TEAMS'
          ? 'Không đủ đội khi tới giờ bắt đầu.'
          : res.code === 'TOURNAMENT_END_PASSED'
            ? 'Đã quá ngày kết thúc giải đấu.'
            : 'Không đủ người chơi khi tới giờ bắt đầu.';
        logger.info(`[TournamentManager] Auto-cancelling tournament ${tournamentId} (${res.code})`);
        this.cancelTournament(tournament.organizerId, tournamentId, reason);
      } else {
        logger.warn(`[TournamentManager] Scheduled start failed for ${tournamentId}: ${res.code} — ${res.error}`);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Pairing lifecycle wrappers — resolve userId -> entryId / organizerId,
  // delegate to PairingLifecycle, persist, and handle the tournamentState
  // (deadline tracking, timers) side effects each transition implies.
  // ---------------------------------------------------------------------------

  /** @returns {string|null} */
  _findEntryIdByUserId(tournament, userId) {
    for (const [entryId, entry] of tournament.entries) {
      if (entry.userId === userId) return entryId;
    }
    return null;
  }

  /** Shared lookup + not-found handling for every pairing-action wrapper below. */
  _resolvePairingContext(tournamentId, pairingId) {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) return { error: 'Giải đấu không tồn tại.', code: 'TOURNAMENT_NOT_FOUND' };
    const pairing = this.pairings.get(pairingId);
    if (!pairing || pairing.tournamentId !== tournamentId) {
      return { error: 'Cặp đấu không tồn tại.', code: 'PAIRING_NOT_FOUND' };
    }
    return { tournament, pairing };
  }

  getPairing(pairingId) {
    return this.pairings.get(pairingId) || null;
  }

  /** All pairings for a tournament, most recently paired first. */
  listPairings(tournamentId) {
    return Array.from(this.pairings.values())
      .filter((p) => p.tournamentId === tournamentId)
      .sort((a, b) => (a.pairedAt < b.pairedAt ? 1 : -1));
  }

  reportPairingTime(userId, tournamentId, pairingId, proposedTime) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    if (this._isAutoQueue(ctx.tournament)) return this._autoQueueRefusal();
    const entryId = this._findEntryIdByUserId(ctx.tournament, userId);
    if (!entryId) return { error: 'Bạn không tham gia giải đấu này.', code: 'NOT_A_PARTICIPANT' };
    if (ctx.pairing.state === 'Negotiating') {
      const clash = this._scheduleConflict(ctx.tournament, ctx.pairing, proposedTime);
      if (clash) return clash;
    }
    const result = PairingLifecycle.reportTime(ctx.pairing, entryId, proposedTime);
    if (!result.error) { this._persistPairing(ctx.pairing); this._emitPairingChanged(tournamentId, pairingId); }
    return result;
  }

  confirmPairingTime(userId, tournamentId, pairingId) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    const entryId = this._findEntryIdByUserId(ctx.tournament, userId);
    if (!entryId) return { error: 'Bạn không tham gia giải đấu này.', code: 'NOT_A_PARTICIPANT' };
    if (ctx.pairing.state === 'Reported' && !ctx.pairing.disputed && entryId !== ctx.pairing.reportedBy) {
      const clash = this._scheduleConflict(ctx.tournament, ctx.pairing, ctx.pairing.proposedTime);
      if (clash) return clash;
    }
    const result = PairingLifecycle.confirmTime(ctx.pairing, entryId);
    if (!result.error) {
      this._persistPairing(ctx.pairing);
      this._trackPairingDeadline(ctx.tournament, ctx.pairing); // #554: agreed time now set
      this._emitPairingChanged(tournamentId, pairingId);
    }
    return result;
  }

  disputePairingTime(userId, tournamentId, pairingId) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    const entryId = this._findEntryIdByUserId(ctx.tournament, userId);
    if (!entryId) return { error: 'Bạn không tham gia giải đấu này.', code: 'NOT_A_PARTICIPANT' };
    const result = PairingLifecycle.disputeTime(ctx.pairing, entryId);
    if (!result.error) { this._persistPairing(ctx.pairing); this._emitPairingChanged(tournamentId, pairingId); }
    return result;
  }

  organizerResolvePairing(userId, tournamentId, pairingId, finalTime) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    const result = PairingLifecycle.organizerResolve(
      ctx.pairing, userId, ctx.tournament.organizerId, finalTime, ctx.tournament.ruleSet.schedulingWindowMs
    );
    if (result.error) return result;
    this._persistPairing(ctx.pairing);
    // A fresh window if it was overdue; #554: the resolved agreed time either way.
    this._trackPairingDeadline(ctx.tournament, ctx.pairing);
    this._emitPairingChanged(tournamentId, pairingId);
    return result;
  }

  organizerAdjustPairing(userId, tournamentId, pairingId, reason) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    const result = PairingLifecycle.organizerAdjust(ctx.pairing, userId, ctx.tournament.organizerId, reason);
    if (result.error) return result;
    this._persistPairing(ctx.pairing);
    tournamentState.untrackDeadline(pairingId);
    if (ctx.tournament.format === 'double_elim') {
      // A bracket match has no "released" outcome: _advanceIfRoundComplete is a
      // no-op for DE and nothing records a winner, so the next match would never
      // be created. Reset the match in place instead (same as void/replay).
      this._createReplayPairing(ctx.tournament, ctx.pairing);
      return result;
    }
    this._advanceIfRoundComplete(ctx.tournament);
    this._emitPairingChanged(tournamentId, pairingId);
    return result;
  }

  requestPairingReschedule(userId, tournamentId, pairingId, newProposedTime) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    if (this._isAutoQueue(ctx.tournament)) return this._autoQueueRefusal();
    const entryId = this._findEntryIdByUserId(ctx.tournament, userId);
    if (!entryId) return { error: 'Bạn không tham gia giải đấu này.', code: 'NOT_A_PARTICIPANT' };
    const result = PairingLifecycle.requestReschedule(ctx.pairing, entryId, newProposedTime);
    if (!result.error) { this._persistPairing(ctx.pairing); this._emitPairingChanged(tournamentId, pairingId); }
    return result;
  }

  approvePairingReschedule(userId, tournamentId, pairingId) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    const result = PairingLifecycle.approveReschedule(ctx.pairing, userId, ctx.tournament.organizerId);
    if (!result.error) {
      this._persistPairing(ctx.pairing);
      this._trackPairingDeadline(ctx.tournament, ctx.pairing); // #554: re-track the new agreed time
      this._emitPairingChanged(tournamentId, pairingId);
    }
    return result;
  }

  denyPairingReschedule(userId, tournamentId, pairingId) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    const result = PairingLifecycle.denyReschedule(ctx.pairing, userId, ctx.tournament.organizerId);
    if (!result.error) { this._persistPairing(ctx.pairing); this._emitPairingChanged(tournamentId, pairingId); }
    return result;
  }

  /**
   * A player checks in. On the Ready -> InProgress transition (both
   * checked in), starts a fresh TimerManager for the match (decision 7).
   */
  markPairingReady(userId, tournamentId, pairingId) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    const entryId = this._findEntryIdByUserId(ctx.tournament, userId);
    if (!entryId) return { error: 'Bạn không tham gia giải đấu này.', code: 'NOT_A_PARTICIPANT' };

    // #555: a lapsed check-in must not count — neither for the clash check nor to start the game.
    const now = Date.now();
    if (ctx.pairing.state === 'Ready'
      && PairingLifecycle.pruneExpiredCheckIns(ctx.pairing, now, config.TOURNAMENT_CHECKIN_TTL_MS)) {
      this._emitPairingChanged(tournamentId, pairingId);
    }
    const liveClash = this._liveGameConflict(ctx.tournament, ctx.pairing, entryId);
    if (liveClash) return liveClash;

    const result = PairingLifecycle.markReady(ctx.pairing, entryId, {
      timerMode: ctx.tournament.ruleSet.timerMode,
      timerSeconds: ctx.tournament.ruleSet.timerSeconds,
      timerIncrementSeconds: ctx.tournament.ruleSet.timerIncrementSeconds,
    }, { now, ttlMs: config.TOURNAMENT_CHECKIN_TTL_MS, claimWindow: this._checkInClaimWindow(ctx.tournament, ctx.pairing) });
    if (result.error) return result;
    if (ctx.pairing.leftWaiting) ctx.pairing.leftWaiting.delete(entryId); // F642: back on the waiting page
    this._persistPairing(ctx.pairing);

    if (!result.bothReady) {
      this._trackPairingDeadline(ctx.tournament, ctx.pairing); // #555: wake when this check-in lapses
    } else {
      tournamentState.untrackDeadline(pairingId);
      tournamentState.tournamentTimerMap.set(pairingId, result.timer);
      result.timer.start();
      // Tells the socket layer (TournamentMatchHandler) to instantiate a
      // GameEngine and join both participants' sockets into the match room —
      // TournamentManager itself never touches io (see class header).
      this.emit('pairing_ready', { tournamentId, pairingId });
    }
    this._emitPairingChanged(tournamentId, pairingId);
    return { pairing: ctx.pairing, bothReady: result.bothReady };
  }

  /** #559: withdraw a live check-in (only while the opponent has not checked in). */
  unmarkPairingReady(userId, tournamentId, pairingId) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    const entryId = this._findEntryIdByUserId(ctx.tournament, userId);
    if (!entryId) return { error: 'Bạn không tham gia giải đấu này.', code: 'NOT_A_PARTICIPANT' };
    if (ctx.pairing.state === 'Ready') {
      PairingLifecycle.pruneExpiredCheckIns(ctx.pairing, Date.now(), config.TOURNAMENT_CHECKIN_TTL_MS);
    }
    const result = PairingLifecycle.unmarkReady(ctx.pairing, entryId);
    if (result.error) return result;
    this._persistPairing(ctx.pairing);
    this._trackPairingDeadline(ctx.tournament, ctx.pairing);
    this._emitPairingChanged(tournamentId, pairingId);
    return { pairing: ctx.pairing };
  }

  /**
   * F642: the player's last tab left an auto-queue waiting page. The check-in is withdrawn (user decision
   * 2026-12-13) and the entry is remembered as gone, so a player who stayed beats it at the no-show
   * (see _resolveAgreedTimeNoShow). In memory only, like readyPlayers.
   */
  leaveWaitingPairing(userId, tournamentId, pairingId) {
    const res = this.unmarkPairingReady(userId, tournamentId, pairingId);
    if (res.error) return res;
    const entryId = this._findEntryIdByUserId(this.tournaments.get(tournamentId), userId);
    if (!res.pairing.leftWaiting) res.pairing.leftWaiting = new Set();
    res.pairing.leftWaiting.add(entryId);
    return res;
  }

  /**
   * Record one finished GAME's result within a pairing (TODO.md #50 — a
   * pairing may be a multi-game series, not just one game). Normal
   * completion only — walkover/void-replay for a no-show come from the
   * deadline sweep instead, see _handlePairingDeadline.
   *
   * Pushes the game into pairing.games[], re-evaluates whether the SERIES
   * (not just this game) is decided via series.js#evaluateSeries, and only
   * then does one of:
   *   - series not decided: loop back to Ready for the next game
   *     (PairingLifecycle.startNextGame — fresh check-in/deadline window,
   *     see that function's doc comment for why) instead of completing.
   *   - series decided: complete the pairing exactly as before. In 'single'
   *     mode this is unconditionally true after the first game, so behavior
   *     for existing (non-series) tournaments is byte-for-byte unchanged.
   *
   * @param {string} tournamentId
   * @param {string} pairingId
   * @param {string} outcome — the winning entryId, or the literal string
   *   'draw', for the game that just ended (not necessarily the pairing).
   *   Double Elimination brackets have no slot for an undecided match — if
   *   the SERIES itself ends tied (fixedCount only; raceToMargin can never
   *   tie), it's treated like DoubleNoShow (void + fresh replay pairing,
   *   reusing the existing decision-5 mechanism) rather than silently
   *   picking a winner or leaving the bracket stuck. A single game within
   *   an ongoing series ending in a draw does NOT trigger this — draws
   *   count immediately toward the running score and play continues
   *   (planning.md decision 2).
   */
  recordPairingResult(tournamentId, pairingId, outcome) {
    const ctx = this._resolvePairingContext(tournamentId, pairingId);
    if (ctx.error) return ctx;
    if (ctx.pairing.state !== 'InProgress') {
      return { error: 'Ván đấu chưa bắt đầu hoặc đã kết thúc.', code: 'PAIRING_NOT_IN_PROGRESS' };
    }

    return this._applyGameResult(ctx.tournament, ctx.pairing, outcome);
  }

  /**
   * Shared tail of recordPairingResult and the #558 absence forfeit: push one game, then
   * continue the series or complete the pairing. `forfeit` games keep the pairing's 2-day
   * `deadline` and open a new absence window instead of a fresh scheduling window.
   */
  _applyGameResult(tournament, pairing, outcome, { forfeit = false } = {}) {
    const ctx = { tournament };
    const tournamentId = pairing.tournamentId;
    const pairingId = pairing.pairingId;
    const ruleSet = tournament.ruleSet;
    const isDraw = outcome === 'draw';
    const now = new Date().toISOString();

    pairing.games.push({
      index: pairing.games.length, winnerEntryId: isDraw ? null : outcome, endedAt: now, ...(forfeit ? { forfeit: true } : {}),
    });
    pairing.seriesScore = seriesModule.computeSeriesScore(pairing.games, pairing.player1EntryId, pairing.player2EntryId);

    const evalResult = seriesModule.evaluateSeries(pairing.games, ruleSet, pairing.player1EntryId, pairing.player2EntryId);

    if (!evalResult.seriesComplete) {
      if (forfeit) PairingLifecycle.reopenAbsenceWindow(pairing, config.TOURNAMENT_SERIES_ABSENCE_MS);
      else PairingLifecycle.startNextGame(pairing, ruleSet.schedulingWindowMs, config.TOURNAMENT_SERIES_ABSENCE_MS);
      this._persistPairing(pairing);
      this._teardownPairingTimer(pairingId);
      this._trackPairingDeadline(tournament, pairing);
      this._emitPairingChanged(tournamentId, pairingId);
      return { tournament: ctx.tournament, pairing, seriesComplete: false };
    }

    tournamentState.untrackDeadline(pairingId); // #558: a forfeit can complete the series while still tracked
    const seriesWinnerEntryId = evalResult.winnerEntryId;
    const seriesIsDraw = seriesWinnerEntryId === null;

    if (seriesIsDraw && ctx.tournament.format === 'double_elim') {
      pairing.state = 'DoubleNoShow';
      pairing.result = { winnerEntryId: null, reason: 'draw_replay' };
      pairing.endedAt = now;
      this._persistPairing(pairing);
      this._teardownPairingTimer(pairingId);
      const replay = this._createReplayPairing(ctx.tournament, pairing);
      this._emitPairingChanged(tournamentId, pairingId);
      return { tournament: ctx.tournament, pairing, replay };
    }

    pairing.state = 'Completed';
    pairing.result = {
      winnerEntryId: seriesWinnerEntryId,
      reason: seriesIsDraw ? 'draw' : ((ruleSet.seriesMode || 'single') === 'single' ? 'normal' : 'series_decided'),
    };
    pairing.endedAt = now;
    this._persistPairing(pairing);
    this._teardownPairingTimer(pairingId);

    this._recordCompletion(ctx.tournament, pairing, seriesIsDraw ? 'draw' : seriesWinnerEntryId);
    this._advanceIfRoundComplete(ctx.tournament);
    this._emitPairingChanged(tournamentId, pairingId);

    return { tournament: ctx.tournament, pairing };
  }

  // ---------------------------------------------------------------------------
  // Deadline sweep callback (installed on tournamentState in the constructor)
  // ---------------------------------------------------------------------------

  _handlePairingDeadline(pairingId, tournamentId) {
    const tournament = this.tournaments.get(tournamentId);
    const pairing = this.pairings.get(pairingId);
    if (!tournament || !pairing) return;

    const now = Date.now();
    const lapsed = pairing.state === 'Ready'
      && PairingLifecycle.pruneExpiredCheckIns(pairing, now, config.TOURNAMENT_CHECKIN_TTL_MS);
    const noShowAt = this._agreedTimeNoShowAt(tournament, pairing);
    if (noShowAt !== null && now >= noShowAt) {
      this._resolveAgreedTimeNoShow(tournament, pairing);
      return;
    }
    // #558: a between-games absence window ended before the pairing's own deadline.
    if (pairing.state === 'Ready' && pairing.absenceUntil && now >= pairing.absenceUntil
      && now < new Date(pairing.deadline).getTime()) {
      this._resolveSeriesAbsence(tournament, pairing);
      return;
    }
    // #555: woken only because a check-in lapsed — show it, watch the next trigger.
    if (lapsed && now < new Date(pairing.deadline).getTime()) {
      this._trackPairingDeadline(tournament, pairing);
      this._emitPairingChanged(tournamentId, pairingId);
      return;
    }

    const outcome = PairingLifecycle.resolveDeadline(pairing);
    tournamentState.untrackDeadline(pairingId);

    // B241: the replay loop is capped — past the cap the higher seed advances
    // (walkover) instead of voiding again, so absent players can't stall forever.
    if (outcome.action === 'void_replay') {
      if (this._isOpenRoundRobin(tournament)
        && Date.now() >= new Date(this._openRoundRobinDeadline(tournament)).getTime()) {
        // #553: at/after the open round robin's end a double no-show is void
        // 0-0 (no replay, no completedPairings entry), so it ends on time.
        outcome.action = 'double_noshow_cap';
        pairing.result = { winnerEntryId: null, reason: 'end_date' };
      } else if (this._isAutoQueue(tournament) && tournament.format === 'double_elim') {
        // #561: no replay in auto mode; a bracket needs a winner -> the higher seed advances.
        outcome.action = 'walkover';
        outcome.winnerEntryId = this._higherSeedEntryId(tournament, pairing.player1EntryId, pairing.player2EntryId);
        pairing.state = 'Walkover';
        pairing.result = { winnerEntryId: outcome.winnerEntryId, reason: 'noshow_cap' };
      } else if (this._isAutoQueue(tournament)) {
        // #561: never a replay in auto mode (the queue would hand the same absent pair the
        // same match again and again): void 0-0, like the agreed-time no-show.
        outcome.action = 'double_noshow_cap';
        pairing.result = { winnerEntryId: null, reason: pairing.agreedTime ? 'noshow_agreed_time' : 'end_date' };
      } else if ((pairing.noShowCount || 0) >= NO_SHOW_REPLAY_CAP) {
        if (tournament.format === 'team') {
          outcome.action = 'double_noshow_cap';
          pairing.state = 'DoubleNoShow';
          pairing.result = { winnerEntryId: null, reason: 'noshow_cap' };
        } else {
          outcome.action = 'walkover';
          outcome.winnerEntryId = this._higherSeedEntryId(tournament, pairing.player1EntryId, pairing.player2EntryId);
          pairing.state = 'Walkover';
          pairing.result = { winnerEntryId: outcome.winnerEntryId, reason: 'noshow_cap' };
        }
      } else {
        pairing.noShowCount = (pairing.noShowCount || 0) + 1;
      }
    }
    this._persistPairing(pairing);

    if (outcome.action === 'walkover') {
      this._recordCompletion(tournament, pairing, outcome.winnerEntryId);
      this._advanceIfRoundComplete(tournament);
    } else if (outcome.action === 'double_noshow_cap') {
      this._advanceIfRoundComplete(tournament);
    } else if (outcome.action === 'void_replay') {
      this._createReplayPairing(tournament, pairing);
    }
    // 'forced_organizer_resolution_needed': pairing.overdue=true, nothing
    // further automatic — awaits organizerResolvePairing().
    this._emitPairingChanged(tournamentId, pairingId);
  }

  /**
   * #558 (user 2026-12-06): the between-games window ended. Exactly one player present ->
   * a forfeit game for them (counts toward the series); otherwise the window is void (nothing
   * recorded). Either way a new window opens unless the series just completed.
   */
  _resolveSeriesAbsence(tournament, pairing) {
    const claimants = PairingLifecycle.walkoverClaimants(pairing);
    if (claimants.size === 1) {
      this._applyGameResult(tournament, pairing, [...claimants][0], { forfeit: true });
      return;
    }
    PairingLifecycle.reopenAbsenceWindow(pairing, config.TOURNAMENT_SERIES_ABSENCE_MS);
    this._persistPairing(pairing);
    this._trackPairingDeadline(tournament, pairing);
    this._emitPairingChanged(tournament.tournamentId, pairing.pairingId);
  }

  /**
   * Notify the socket layer that a pairing's state changed — covers both
   * player/organizer-initiated actions AND automatic ones (deadline sweep,
   * bracket auto-sync) that have no socket call site of their own to
   * broadcast from. TournamentHandler.js is the sole listener that turns
   * this into a (batched) `tournament:pairings_patch` room broadcast, so every
   * mutation path funnels through here instead of each call site knowing
   * about io.
   */
  _emitPairingChanged(tournamentId, pairingId) {
    this.emit('pairing_changed', { tournamentId, pairingId });
  }

  // ---------------------------------------------------------------------------
  // Round/bracket advancement
  // ---------------------------------------------------------------------------

  /**
   * Double Elimination bracket match ids ('W1M1', 'GF', ...) come from the
   * Phase 2 engine's own local namespace, shared by EVERY tournament using
   * that format — not globally unique. Every id that becomes a real
   * `pairingId` (the key into `this.pairings`, tournamentState's maps, and
   * the DB's `tournament_pairings.id` PRIMARY KEY) must be scoped per
   * tournament, or two concurrent double_elim tournaments collide on
   * 'W1M1' and silently overwrite each other's rows. `tournament.bracketResults`
   * and calls into resolveBracket/needsBracketReset stay in the LOCAL
   * (unscoped) namespace, since that's what the pure Phase 2 functions
   * expect — only the pairing's own id crosses into global scope.
   */
  _deId(tournament, localMatchId) {
    return `${tournament.tournamentId}:${localMatchId}`;
  }

  /**
   * Persist + bump score bookkeeping for a just-terminal pairing with a
   * winner. For double_elim this also re-syncs the bracket — deliberately
   * unconditional on bye-vs-real (a bye's cascading effect can make a
   * losers-bracket match ITSELF resolve to a bye — see resolveBracket's
   * loser-slot-resolves-to-null case — so skipping sync for byes would miss
   * that cascade).
   */
  _recordCompletion(tournament, pairing, winnerEntryId) {
    tournament.completedPairings.push({
      player1: pairing.player1EntryId,
      player2: pairing.player2EntryId,
      winner: winnerEntryId,
    });

    if (tournament.format === 'double_elim') {
      if (pairing.player2EntryId !== null) {
        tournament.bracketResults.set(pairing.bracketMatchId, winnerEntryId);
      }
      this._syncDoubleElimPairings(tournament);
      this._checkDoubleElimComplete(tournament);
    }
  }

  /** Create every newly-resolvable Double Elimination match as a real pairing. */
  _syncDoubleElimPairings(tournament) {
    const resolved = doubleElimPairing.resolveBracket(tournament.bracket, tournament.bracketResults);
    const roundId = tournament.bracketRoundId;

    for (const [matchId, m] of Object.entries(resolved)) {
      const globalId = this._deId(tournament, matchId);
      if (this.pairings.has(globalId)) continue;
      if (m.player1 === undefined || m.player2 === undefined) continue;
      if (m.player1 === null && m.player2 === null) continue;
      this._createAndRegisterPairing(
        tournament,
        { pairingId: globalId, bracketMatchId: matchId, player1: m.player1, player2: m.player2 },
        roundId
      );
    }

    const gfResetId = this._deId(tournament, 'GF_RESET');
    if (tournament.bracket.grandFinal && tournament.bracketResults.has('GF') && !this.pairings.has(gfResetId)) {
      if (doubleElimPairing.needsBracketReset(tournament.bracket, tournament.bracketResults)) {
        const gf = resolved.GF;
        this._createAndRegisterPairing(
          tournament,
          { pairingId: gfResetId, bracketMatchId: 'GF_RESET', player1: gf.player1, player2: gf.player2 },
          roundId
        );
      }
    }
    this._assignFree(tournament); // #561: a match is assigned as soon as both players are known
  }

  _checkDoubleElimComplete(tournament) {
    const gfResetId = this._deId(tournament, 'GF_RESET');
    const finalLocalId = tournament.bracket.grandFinal ? 'GF' : tournament.bracket.winners[0][0].id;
    const finalId = this.pairings.has(gfResetId) ? gfResetId : this._deId(tournament, finalLocalId);
    const finalPairing = this.pairings.get(finalId);
    if (finalPairing && (finalPairing.state === 'Completed' || finalPairing.state === 'Walkover')) {
      this._completeTournament(tournament);
    }
  }

  /**
   * Every terminal transition ends here (Swiss round start too, via _materializeRound), so it is
   * also where auto-queue mode (#561) hands the freed players their next match.
   */
  _advanceIfRoundComplete(tournament) {
    this._advanceRound(tournament);
    this._assignFree(tournament);
  }

  /** Check whether the round currently in flight (Swiss/Round robin only) is fully terminal, and advance if so. */
  _advanceRound(tournament) {
    if (tournament.format === 'double_elim') return; // advances via _syncDoubleElimPairings instead
    if (!tournament.currentRoundPairingIds || tournament.currentRoundPairingIds.size === 0) return;

    const allTerminal = [...tournament.currentRoundPairingIds].every((id) => {
      const p = this.pairings.get(id);
      return p && PairingLifecycle.TERMINAL_STATES.has(p.state);
    });
    if (!allTerminal) return;

    if (this._isOpenRoundRobin(tournament)) {
      this._completeTournament(tournament); // #550: no next round, every pair was there from the start
      return;
    }
    if (tournament.format === 'swiss') {
      if (tournament.currentRoundIndex >= tournament.totalRounds) {
        this._completeTournament(tournament);
        return;
      }
      const standings = this._computeSwissStandings(tournament);
      const nextPairings = swissPairing.generateNextRound(standings);
      tournament.currentRoundIndex += 1;
      this._materializeRound(tournament, nextPairings);
    } else if (tournament.format === 'round_robin') {
      const nextIndex = tournament.currentRoundIndex + 1;
      if (nextIndex >= tournament.allRounds.length) {
        this._completeTournament(tournament);
        return;
      }
      tournament.currentRoundIndex = nextIndex;
      this._materializeRound(tournament, tournament.allRounds[nextIndex]);
    } else if (tournament.format === 'team') {
      if (tournament.currentRoundIndex >= tournament.totalRounds) {
        this._completeTournament(tournament);
        return;
      }
      tournament.currentRoundIndex += 1;
      this._materializeRound(tournament, tournament.allRounds[tournament.currentRoundIndex - 1] || []);
    }
  }

  // ---------------------------------------------------------------------------
  // Open round robin (#550) — every pair at start, no rounds
  // ---------------------------------------------------------------------------

  /** A round robin started under #550's open schedule (a ruleSet without scheduleMode = round mode). */
  _isOpenRoundRobin(tournament) {
    return tournament.format === 'round_robin' && tournament.ruleSet?.scheduleMode === 'open';
  }

  /** 'open' | 'rounds' for round robin, null otherwise. A draft will start open. */
  _scheduleModeOf(tournament) {
    if (tournament.format !== 'round_robin') return null;
    return tournament.ruleSet?.scheduleMode || (tournament.status === 'draft' ? 'open' : 'rounds');
  }

  /**
   * Every open pair's deadline: the end of the organizer's end day (UTC, same
   * day convention as registration). No end day: start + window per opponent,
   * so N-1 matches never share one short window.
   */
  _openRoundRobinDeadline(tournament) {
    const endsAt = tournament.ruleSet?.endsAt;
    if (endsAt) return `${endsAt}T23:59:59.999Z`;
    const opponents = Math.max(1, tournament.entries.size - 1);
    const start = Date.parse(tournament.startedAt) || Date.now();
    return new Date(start + tournament.ruleSet.schedulingWindowMs * opponents).toISOString();
  }

  /**
   * #554: epoch ms at which an open round robin pair that missed its agreed time is
   * decided (agreedTime + RR_OPEN_AGREED_TIME_GRACE_MS), or null when the rule does not
   * apply: other formats/modes, not Ready, no agreed time, or a started pairing (mid-series
   * Ready keeps the old agreedTime; a game interrupted by a restart is Ready with startedAt).
   */
  _agreedTimeNoShowAt(tournament, pairing) {
    if (!(this._isOpenRoundRobin(tournament) || this._isAutoQueue(tournament))) return null;
    if (pairing.state !== 'Ready' || !pairing.agreedTime) return null;
    if (pairing.startedAt || (pairing.games && pairing.games.length > 0)) return null;
    const t = Date.parse(pairing.agreedTime);
    return Number.isFinite(t) ? t + this._noShowGraceMs(tournament) : null;
  }

  /** #561: auto-queue grace after assignment; else the #554 agreed-time grace. */
  _noShowGraceMs(tournament) {
    return this._isAutoQueue(tournament) ? config.AUTO_QUEUE_GRACE_MS : config.RR_OPEN_AGREED_TIME_GRACE_MS;
  }

  /** Watch the earlier of the pair deadline and the #554 agreed-time trigger. */
  _trackPairingDeadline(tournament, pairing) {
    const deadline = new Date(pairing.deadline).getTime();
    const noShowAt = this._agreedTimeNoShowAt(tournament, pairing);
    const lapseAt = pairing.state === 'Ready'
      ? PairingLifecycle.nextCheckInExpiry(pairing, config.TOURNAMENT_CHECKIN_TTL_MS) : null; // #555
    const absenceAt = pairing.state === 'Ready' && pairing.absenceUntil ? pairing.absenceUntil : null; // #558
    const at = [deadline, noShowAt, lapseAt, absenceAt].filter((t) => t !== null);
    tournamentState.trackDeadline(pairing.pairingId, tournament.tournamentId, Math.min(...at));
  }

  /**
   * #555 (user 2026-12-06): a check-in made in [anchor - TTL, anchor + grace] keeps the
   * walkover claim after it lapses. Anchor = agreedTime for the first game; for a
   * mid-series game (or one interrupted by a restart) the agreedTime is stale, so the
   * anchor is when the pairing re-entered Ready. No anchor -> no claim (a lapsed
   * check-in is as if never made). Grace = the #554 agreed-time grace.
   */
  _checkInClaimWindow(tournament, pairing) {
    const midSeries = !!pairing.startedAt || (pairing.games && pairing.games.length > 0);
    const anchor = midSeries ? pairing.readySince : (pairing.agreedTime ? Date.parse(pairing.agreedTime) : null);
    if (!Number.isFinite(anchor)) return null;
    return [anchor - config.TOURNAMENT_CHECKIN_TTL_MS, anchor + this._noShowGraceMs(tournament)];
  }

  /**
   * #554 (user 2026-12-05): at agreedTime + grace, one checked in -> walkover; nobody ->
   * void 0-0 at once (no replay, nothing recorded, like #553's end-date void).
   */
  _resolveAgreedTimeNoShow(tournament, pairing) {
    let claimants = PairingLifecycle.walkoverClaimants(pairing); // #555: live or present in window
    // F642: on an auto-queue waiting page, someone who stayed beats someone who came and left. Only when
    // everyone present also left does the visit itself still count (one visitor -> walkover, two -> double).
    if (pairing.leftWaiting && pairing.leftWaiting.size && this._isAutoQueue(tournament)) {
      const stayed = [...claimants].filter((e) => !pairing.leftWaiting.has(e));
      if (stayed.length) claimants = new Set(stayed);
    }
    if (claimants.size === 1) {
      this._forfeitPairing(tournament, pairing, [...claimants][0], 'walkover');
      return;
    }
    // #561: a bracket match needs a winner and an auto-queue replay would hand the same absent
    // pair the same match forever: the higher seed advances at once (the B241 replay-cap rule).
    if (tournament.format === 'double_elim') {
      this._forfeitPairing(tournament, pairing,
        this._higherSeedEntryId(tournament, pairing.player1EntryId, pairing.player2EntryId), 'noshow_cap');
      return;
    }
    tournamentState.untrackDeadline(pairing.pairingId);
    pairing.state = 'DoubleNoShow';
    pairing.result = { winnerEntryId: null, reason: 'noshow_agreed_time' };
    pairing.endedAt = new Date().toISOString();
    this._persistPairing(pairing);
    this._advanceIfRoundComplete(tournament);
    this._emitPairingChanged(tournament.tournamentId, pairing.pairingId);
  }

  /**
   * Create every pair at once under one synthetic round row (tournament_pairings.round_id
   * is a NOT NULL FK, same reason as Double Elimination's). roundIndex stays null.
   */
  _startOpenRoundRobin(tournament, entryIds) {
    const roundId = uuidv4();
    database.createTournamentRound({ id: roundId, tournamentId: tournament.tournamentId, roundIndex: 1, bracketSide: null });
    const deadline = this._openRoundRobinDeadline(tournament);
    tournament.currentRoundPairingIds = new Set();
    for (const spec of roundRobinPairing.generateAllPairs(entryIds)) {
      const pairing = this._createAndRegisterPairing(tournament, spec, roundId, null, { deadline });
      tournament.currentRoundPairingIds.add(pairing.pairingId);
    }
  }

  /**
   * Refuse a time that overlaps another Reported/Ready match of either player
   * (#550, locked 2026-12-05): two matches clash when [t, t + estimated length]
   * intervals overlap. Open round robin only.
   * @returns {{ error, code, windowMinutes, conflictPairingId, conflictTime } | null}
   */
  _scheduleConflict(tournament, pairing, timeIso) {
    if (!this._isOpenRoundRobin(tournament)) return null;
    const t = Date.parse(timeIso);
    const lengthMs = roundRobinPairing.estimateMatchMs(tournament.ruleSet);
    if (Number.isNaN(t) || lengthMs <= 0) return null;
    const sides = [pairing.player1EntryId, pairing.player2EntryId];
    for (const other of this.listPairings(tournament.tournamentId)) {
      if (other.pairingId === pairing.pairingId) continue;
      if (!sides.includes(other.player1EntryId) && !sides.includes(other.player2EntryId)) continue;
      const otherTime = other.state === 'Ready' ? other.agreedTime : (other.state === 'Reported' ? other.proposedTime : null);
      const ot = Date.parse(otherTime);
      if (Number.isNaN(ot) || Math.abs(ot - t) >= lengthMs) continue;
      const windowMinutes = Math.ceil(lengthMs / 60000);
      const name = (id) => tournament.entries.get(id)?.displayName || '?';
      return {
        error: `Giờ này trùng với trận ${name(other.player1EntryId)} – ${name(other.player2EntryId)} (mỗi trận ước tính ${windowMinutes} phút). Hãy hẹn giờ khác.`,
        code: 'SCHEDULE_CONFLICT',
        windowMinutes,
        conflictPairingId: other.pairingId,
        conflictTime: new Date(ot).toISOString(),
      };
    }
    return null;
  }

  /**
   * A player is never in two live games (#550): refuse a check-in while the
   * caller has another InProgress pairing, or when it would start this game
   * while the already-checked-in opponent is playing elsewhere.
   */
  _liveGameConflict(tournament, pairing, entryId) {
    if (!(this._isOpenRoundRobin(tournament) || this._isAutoQueue(tournament)) || pairing.state !== 'Ready') return null;
    const busy = (id) => this.listPairings(tournament.tournamentId).some((o) => o.pairingId !== pairing.pairingId
      && o.state === 'InProgress' && (o.player1EntryId === id || o.player2EntryId === id));
    if (busy(entryId)) {
      return { error: 'Bạn đang có một trận khác đang diễn ra trong giải này.', code: 'LIVE_GAME_CONFLICT' };
    }
    const opponentId = entryId === pairing.player1EntryId ? pairing.player2EntryId : pairing.player1EntryId;
    if (pairing.readyPlayers.has(opponentId) && busy(opponentId)) {
      return { error: 'Đối thủ đang đánh một trận khác; hãy check-in lại khi trận đó kết thúc.', code: 'OPPONENT_IN_GAME' };
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Auto-queue mode (#561) — the server assigns matches to free players
  // ---------------------------------------------------------------------------

  /** Organizer chose 'autoQueue' (never for team, see _validateRuleSet). */
  _isAutoQueue(tournament) {
    return !!tournament && tournament.format !== 'team' && tournament.ruleSet?.playMode === 'autoQueue';
  }

  /**
   * F642: an auto-queue match assigned but not started (first game only): its players wait on the
   * match page, which checks them in. Mid-series games keep the explicit Ready button.
   */
  isAutoQueueWaiting(pairing) {
    const tournament = pairing && this.tournaments.get(pairing.tournamentId);
    return !!tournament && tournament.status === 'active' && this._isAutoQueue(tournament)
      && pairing.state === 'Ready' && !pairing.startedAt && !(pairing.games && pairing.games.length);
  }

  _autoQueueRefusal() {
    return { error: 'Giải tự xếp trận: máy chủ sẽ xếp giờ đấu, không cần hẹn giờ.', code: 'AUTO_QUEUE_NO_SCHEDULING' };
  }

  /**
   * Consecutive no-shows of an entry, newest first, from persisted pairing rows only: an
   * assigned match it lost by walkover, or one nobody showed up for. Anything else ends the run.
   */
  _noShowStreak(tournament, entryId) {
    const mine = this.listPairings(tournament.tournamentId)
      .filter((p) => (p.player1EntryId === entryId || p.player2EntryId === entryId)
        && p.player2EntryId !== null && p.endedAt && PairingLifecycle.TERMINAL_STATES.has(p.state))
      .sort((a, b) => (a.endedAt === b.endedAt ? (a.pairingId < b.pairingId ? 1 : -1) : (a.endedAt < b.endedAt ? 1 : -1)));
    let streak = 0;
    for (const p of mine) {
      const reason = p.result?.reason;
      const lostWalkover = p.state === 'Walkover' && reason === 'walkover' && p.result.winnerEntryId !== entryId;
      const bothAbsent = (p.state === 'DoubleNoShow' && reason === 'noshow_agreed_time')
        || (p.state === 'Walkover' && reason === 'noshow_cap');
      if (!p.agreedTime || !(lostWalkover || bothAbsent)) break;
      streak++;
    }
    return streak;
  }

  /**
   * One synchronous assignment pass (single process: no race). Re-entrant calls (a withdrawal or
   * completion triggered inside the pass) ask for one more pass instead of nesting.
   */
  _assignFree(tournament) {
    if (!this._isAutoQueue(tournament) || tournament.status !== 'active') return;
    const id = tournament.tournamentId;
    if (this._assigning.has(id)) { this._assignAgain.add(id); return; }
    this._assigning.add(id);
    try {
      do {
        this._assignAgain.delete(id);
        this._assignPass(tournament);
      } while (this._assignAgain.has(id) && tournament.status === 'active');
    } finally {
      this._assigning.delete(id);
      this._assignAgain.delete(id);
    }
  }

  _assignPass(tournament) {
    // Decision 2: two no-shows in a row -> withdrawn (B241) before anyone is handed a match with them.
    const bySeed = Array.from(tournament.entries.values()).sort((a, b) => (a.seed ?? Infinity) - (b.seed ?? Infinity));
    for (const e of bySeed) {
      if (e.withdrawn || this._noShowStreak(tournament, e.entryId) < 2) continue;
      this._withdrawEntry(tournament, e.entryId, 'auto-queue no-shows');
      if (tournament.status !== 'active') return;
    }

    const pairings = this.listPairings(tournament.tournamentId);
    const busy = new Set();
    const lastEnded = new Map();
    const played = new Map();
    for (const p of pairings) {
      const sides = [p.player1EntryId, p.player2EntryId];
      if (p.state === 'Ready' || p.state === 'InProgress' || p.state === 'Reported') sides.forEach((s) => busy.add(s));
      if (p.player2EntryId === null || !p.endedAt || !PairingLifecycle.TERMINAL_STATES.has(p.state)) continue;
      for (const s of sides) {
        if (!lastEnded.has(s) || p.endedAt > lastEnded.get(s)) lastEnded.set(s, p.endedAt);
        if (p.state === 'Completed' || p.state === 'Walkover') played.set(s, (played.get(s) || 0) + 1);
      }
    }
    // Waited longest first (never played = first), then fewest games, then seed. Persisted fields
    // only, so a restart rebuilds the same order.
    const free = bySeed.filter((e) => !e.withdrawn && !busy.has(e.entryId)).sort((a, b) => {
      const la = lastEnded.get(a.entryId) || '';
      const lb = lastEnded.get(b.entryId) || '';
      if (la !== lb) return la < lb ? -1 : 1;
      const d = (played.get(a.entryId) || 0) - (played.get(b.entryId) || 0);
      return d || (a.seed ?? Infinity) - (b.seed ?? Infinity);
    });
    const rank = new Map(free.map((e, i) => [e.entryId, i]));
    const open = pairings.filter((p) => p.state === 'Negotiating' && p.player2EntryId !== null);

    for (const e of free) {
      if (busy.has(e.entryId)) continue;
      const other = (p) => (p.player1EntryId === e.entryId ? p.player2EntryId : p.player1EntryId);
      const match = open
        .filter((p) => (p.player1EntryId === e.entryId || p.player2EntryId === e.entryId)
          && p.state === 'Negotiating' && rank.has(other(p)) && !busy.has(other(p)))
        .sort((a, b) => rank.get(other(a)) - rank.get(other(b)))[0];
      if (!match) continue;
      PairingLifecycle.autoAssign(match, Date.now());
      busy.add(e.entryId);
      busy.add(other(match));
      this._persistPairing(match);
      this._trackPairingDeadline(tournament, match);
      this.emit('pairing_assigned', { tournamentId: tournament.tournamentId, pairingId: match.pairingId });
      this._emitPairingChanged(tournament.tournamentId, match.pairingId);
    }
  }

  /**
   * What to tell one player about an assigned match (`tournament:match_assigned`); also re-sent on
   * connect for a match assigned while they were away (restart, reload).
   */
  assignmentPayload(pairing, entryId) {
    const tournament = this.tournaments.get(pairing.tournamentId);
    if (!tournament) return null;
    const opponentId = pairing.player1EntryId === entryId ? pairing.player2EntryId : pairing.player1EntryId;
    return {
      tournamentId: tournament.tournamentId,
      tournamentName: tournament.name,
      pairingId: pairing.pairingId,
      opponentName: tournament.entries.get(opponentId)?.displayName || null,
      noShowAt: this._agreedTimeNoShowAt(tournament, pairing),
    };
  }

  /** userIds of a pairing's two players (guest entries included, by guest id). */
  pairingUserIds(pairing) {
    const tournament = this.tournaments.get(pairing.tournamentId);
    if (!tournament) return [];
    return [pairing.player1EntryId, pairing.player2EntryId]
      .map((e) => ({ entryId: e, userId: tournament.entries.get(e)?.userId }))
      .filter((x) => x.userId);
  }

  /** Auto-assigned matches still waiting for this user to check in (Ready, active auto tournaments). */
  pendingAssignmentsFor(userId) {
    const out = [];
    for (const tid of this.userTournamentMap.get(userId) || []) {
      const tournament = this.tournaments.get(tid);
      if (!this._isAutoQueue(tournament) || tournament.status !== 'active') continue;
      const entryId = this._findEntryIdByUserId(tournament, userId);
      if (!entryId || tournament.entries.get(entryId)?.withdrawn) continue;
      for (const p of this.listPairings(tid)) {
        if (p.state !== 'Ready' || (p.player1EntryId !== entryId && p.player2EntryId !== entryId)) continue;
        if (p.readyPlayers.has(entryId)) continue;
        const payload = this.assignmentPayload(p, entryId);
        if (payload) out.push(payload);
      }
    }
    return out;
  }

  _computeSwissStandings(tournament) {
    // B241: withdrawn players are not paired into later rounds (their points stay in the final table).
    const entries = Array.from(tournament.entries.values()).filter((e) => !e.withdrawn).map((e) => ({ id: e.entryId }));
    const raw = standingsModule.computeStandings(entries, tournament.completedPairings);
    return raw.map((s) => ({
      id: s.id,
      score: s.score,
      opponents: new Set(s.opponents),
      hadBye: !!tournament.entries.get(s.id)?.hadBye,
    }));
  }

  /** Create a new round's rows: a tournament_rounds record + one pairing per spec entry. */
  _materializeRound(tournament, pairingsSpec) {
    const roundId = uuidv4();
    database.createTournamentRound({
      id: roundId,
      tournamentId: tournament.tournamentId,
      roundIndex: tournament.currentRoundIndex,
      bracketSide: null,
    });

    tournament.currentRoundPairingIds = new Set();
    for (const spec of pairingsSpec) {
      const pairing = this._createAndRegisterPairing(tournament, spec, roundId, tournament.currentRoundIndex);
      tournament.currentRoundPairingIds.add(pairing.pairingId);
    }

    // Covers the degenerate "round is a single bye" case (only 1 active
    // player left) — otherwise a no-op since real matches stay Negotiating.
    this._advanceIfRoundComplete(tournament);
  }

  /**
   * Create one pairing (real match or bye) and wire up its persistence +
   * deadline tracking. `spec.pairingId` lets Double Elimination reuse its
   * bracket match ids directly instead of minting a new uuid.
   *
   * @param {number|null} roundIndex — Swiss/Round robin's 1-based round
   *   number, for the client to group pairings by round (Phase 6). Double
   *   Elimination has no discrete rounds in this sense (one synthetic DB row
   *   for the whole bracket) — left null; the client renders those as a
   *   flat, unsectioned list instead of grouping.
   */
  _createAndRegisterPairing(tournament, spec, roundId, roundIndex = null, { deadline: fixedDeadline = null } = {}) {
    const pairingId = spec.pairingId || uuidv4();
    const now = new Date();
    const deadline = fixedDeadline || new Date(now.getTime() + tournament.ruleSet.schedulingWindowMs).toISOString();

    const pairing = PairingLifecycle.createPairing({
      pairingId,
      tournamentId: tournament.tournamentId,
      roundId,
      player1EntryId: spec.player1,
      player2EntryId: spec.player2 ?? null,
      deadline,
      pairedAt: now.toISOString(),
    });

    if (pairing.state === 'Paired') PairingLifecycle.announcePairing(pairing);

    // Not persisted to SQLite — pure in-memory bookkeeping/display fields.
    // bracketMatchId: the LOCAL (unscoped) Double Elimination match id this
    // globally-scoped pairingId corresponds to — see _deId's doc comment.
    pairing.bracketMatchId = spec.bracketMatchId || null;
    pairing.roundIndex = roundIndex;

    this.pairings.set(pairingId, pairing);
    this._persistPairing(pairing);

    if (pairing.state === 'Completed') {
      // Bye.
      const entry = tournament.entries.get(spec.player1);
      if (entry) entry.hadBye = true;
      this._recordCompletion(tournament, pairing, pairing.result.winnerEntryId);
    } else {
      tournamentState.trackDeadline(pairingId, tournament.tournamentId, new Date(deadline).getTime());
      // B241: a match involving a withdrawn player is decided at once. Round
      // formats advance after _materializeRound has registered the whole round.
      const e1 = tournament.entries.get(pairing.player1EntryId);
      const e2 = tournament.entries.get(pairing.player2EntryId);
      if (e1?.withdrawn || e2?.withdrawn) {
        if (tournament.format === 'team' && e1?.withdrawn && e2?.withdrawn) {
          tournamentState.untrackDeadline(pairingId);
          pairing.state = 'DoubleNoShow';
          pairing.result = { winnerEntryId: null, reason: 'withdrawn' };
          pairing.endedAt = now.toISOString();
          this._persistPairing(pairing);
        } else {
          this._forfeitPairing(tournament, pairing, this._forfeitWinner(tournament, pairing), 'withdrawn', { deferAdvance: true });
        }
      }
    }

    this._emitPairingChanged(tournament.tournamentId, pairingId);
    return pairing;
  }

  /**
   * Void/replay (decision 5): Round robin/Swiss get a brand-new pairing
   * (their formats have no fixed slot-graph referencing the old id). Double
   * Elimination MUST reuse the same pairingId — other bracket matches
   * reference it by id — so it's reset in place instead.
   */
  _createReplayPairing(tournament, oldPairing) {
    const schedulingWindowMs = tournament.ruleSet.schedulingWindowMs;
    const now = new Date();
    let deadline = new Date(now.getTime() + schedulingWindowMs).toISOString();
    // #550: a replay before the open round robin's end keeps the end as its
    // deadline (a double no-show at/after the end is void instead, #553).
    if (this._isOpenRoundRobin(tournament)) {
      const end = this._openRoundRobinDeadline(tournament);
      if (new Date(end).getTime() > now.getTime()) deadline = end;
    }

    if (tournament.format === 'double_elim') {
      Object.assign(oldPairing, {
        state: 'Negotiating',
        proposedTime: null,
        reportedBy: null,
        disputed: false,
        overdue: false,
        agreedTime: null,
        rescheduleRequest: null,
        readyPlayers: new Set(),
        ...PairingLifecycle.freshCheckInState(),
        pairedAt: now.toISOString(),
        deadline,
        result: null,
        // A void/replay (whether from a mid-series double-no-show or the
        // whole series ending tied) restarts the series from scratch — the
        // old games[]/seriesScore must not leak into the replay.
        games: [],
        seriesScore: null,
        startedAt: null,
        endedAt: null,
      });
      this._persistPairing(oldPairing);
      tournamentState.trackDeadline(oldPairing.pairingId, tournament.tournamentId, new Date(deadline).getTime());
      this._emitPairingChanged(tournament.tournamentId, oldPairing.pairingId);
      this._assignFree(tournament);
      return oldPairing;
    }

    const replay = PairingLifecycle.createPairing({
      pairingId: uuidv4(),
      tournamentId: tournament.tournamentId,
      roundId: oldPairing.roundId,
      player1EntryId: oldPairing.player1EntryId,
      player2EntryId: oldPairing.player2EntryId,
      deadline,
      pairedAt: now.toISOString(),
    });
    PairingLifecycle.announcePairing(replay);
    replay.roundIndex = oldPairing.roundIndex;
    replay.noShowCount = oldPairing.noShowCount || 0;

    this.pairings.set(replay.pairingId, replay);
    this._persistPairing(replay);
    tournamentState.trackDeadline(replay.pairingId, tournament.tournamentId, new Date(deadline).getTime());

    if (tournament.currentRoundPairingIds) {
      tournament.currentRoundPairingIds.delete(oldPairing.pairingId);
      tournament.currentRoundPairingIds.add(replay.pairingId);
    }
    this._emitPairingChanged(tournament.tournamentId, replay.pairingId);
    this._assignFree(tournament);
    return replay;
  }

  /** Lower seed number = higher seed; unseeded entries lose ties to seeded ones. */
  _higherSeedEntryId(tournament, a, b) {
    const sa = tournament.entries.get(a)?.seed ?? Infinity;
    const sb = tournament.entries.get(b)?.seed ?? Infinity;
    return sb < sa ? b : a;
  }

  /** Winner of a forfeited pairing: the non-withdrawn side, else (both gone) the higher seed. */
  _forfeitWinner(tournament, pairing) {
    const { player1EntryId: p1, player2EntryId: p2 } = pairing;
    const w1 = !!tournament.entries.get(p1)?.withdrawn;
    const w2 = !!tournament.entries.get(p2)?.withdrawn;
    if (w1 && !w2) return p2;
    if (w2 && !w1) return p1;
    return this._higherSeedEntryId(tournament, p1, p2);
  }

  /** Decide a non-terminal pairing without play (B241): walkover for winnerEntryId. */
  _forfeitPairing(tournament, pairing, winnerEntryId, reason, { deferAdvance = false } = {}) {
    this._teardownPairingTimer(pairing.pairingId);
    tournamentState.untrackDeadline(pairing.pairingId);
    pairing.state = 'Walkover';
    pairing.result = { winnerEntryId, reason };
    pairing.endedAt = new Date().toISOString();
    this._persistPairing(pairing);
    this._recordCompletion(tournament, pairing, winnerEntryId);
    if (!deferAdvance) this._advanceIfRoundComplete(tournament);
    this._emitPairingChanged(tournament.tournamentId, pairing.pairingId);
  }

  /**
   * Drop a player from an ACTIVE tournament (B241). The organizer may drop
   * anyone; a player may withdraw themselves. Every pending match of the
   * entry is forfeited to the opponent, and later matches auto-forfeit as
   * they are created. Points already earned stay in the standings.
   *
   * @param {string} userId — acting user
   * @param {string} tournamentId
   * @param {string} [entryId] — omit to withdraw yourself
   * @returns {{ tournament: object, cancelledLivePairingIds: string[] } | { error: string, code: string }}
   */
  withdrawPlayer(userId, tournamentId, entryId) {
    const tournament = this.tournaments.get(tournamentId);
    if (!tournament) return { error: 'Giải đấu không tồn tại.', code: 'TOURNAMENT_NOT_FOUND' };
    if (tournament.status !== 'active') {
      return { error: 'Chỉ có thể rút khỏi giải đấu đang diễn ra.', code: 'TOURNAMENT_NOT_ACTIVE' };
    }
    const isOrganizer = tournament.organizerId === userId;
    const selfEntryId = this._findEntryIdByUserId(tournament, userId);
    const targetId = entryId || selfEntryId;
    const entry = targetId ? tournament.entries.get(targetId) : null;
    if (!entry) return { error: 'Người chơi không tham gia giải đấu này.', code: 'NOT_A_PARTICIPANT' };
    if (!isOrganizer && targetId !== selfEntryId) {
      return { error: 'Chỉ người tổ chức mới có thể loại người chơi khác.', code: 'ORGANIZER_ONLY' };
    }
    if (entry.withdrawn) return { error: 'Người chơi đã rút khỏi giải đấu.', code: 'ALREADY_WITHDRAWN' };
    const { cancelledLivePairingIds } = this._withdrawEntry(tournament, targetId, userId);
    return { tournament, cancelledLivePairingIds };
  }

  /** B241 core, shared with the #561 auto-withdraw: forfeit the entry's pending matches. */
  _withdrawEntry(tournament, targetId, by) {
    const tournamentId = tournament.tournamentId;
    const entry = tournament.entries.get(targetId);
    entry.withdrawn = true;
    database.setTournamentPlayerWithdrawn(targetId);

    const cancelledLivePairingIds = [];
    for (const pairing of this.listPairings(tournamentId)) {
      if (tournament.status !== 'active') break; // a cascade may have completed the tournament
      if (PairingLifecycle.TERMINAL_STATES.has(pairing.state)) continue;
      if (pairing.player1EntryId !== targetId && pairing.player2EntryId !== targetId) continue;
      if (pairing.state === 'InProgress') cancelledLivePairingIds.push(pairing.pairingId);
      this._forfeitPairing(tournament, pairing, this._forfeitWinner(tournament, pairing), 'withdrawn', { deferAdvance: true });
    }
    this._advanceIfRoundComplete(tournament);

    this.emit('player_withdrawn', { tournamentId, entryId: targetId, cancelledLivePairingIds });
    logger.info(`[TournamentManager] Entry ${targetId} withdrawn from tournament ${tournamentId} by ${by}`);
    return { cancelledLivePairingIds };
  }

  _teardownPairingTimer(pairingId) {
    const timer = tournamentState.tournamentTimerMap.get(pairingId);
    if (timer) {
      timer.destroy();
      tournamentState.tournamentTimerMap.delete(pairingId);
    }
  }

  _persistPairing(pairing) {
    database.savePairing(pairing);
  }

  _completeTournament(tournament) {
    tournament.status = 'completed';
    tournament.completedAt = new Date().toISOString();
    database.updateTournamentStatus(tournament.tournamentId, 'completed', { completedAt: tournament.completedAt });

    if (tournament.format === 'double_elim') {
      this._assignDoubleElimFinalRanks(tournament);
    } else if (tournament.format === 'team') {
      const orderedTeams = this._orderedTeams(tournament);
      const { teams: rankedTeams, entryStats } = teamPairing.computeTeamStandings(orderedTeams, tournament.completedPairings || []);
      for (const rt of rankedTeams) {
        const tObj = tournament.teams.get(rt.teamId);
        if (tObj) {
          tObj.finalRank = rt.rank;
          database.updateTournamentTeamRank(tObj.teamId, rt.rank);
        }
      }
      const entryScores = Array.from(tournament.entries.values())
        .map((e) => ({ entry: e, score: entryStats.get(e.entryId)?.score || 0 }))
        .sort((a, b) => b.score - a.score || (a.entry.seed || 0) - (b.entry.seed || 0));
      let rank = 1;
      entryScores.forEach((item, idx) => {
        if (idx > 0 && entryScores[idx - 1].score !== item.score) rank = idx + 1;
        item.entry.finalRank = rank;
        database.updateTournamentPlayerRank(item.entry.entryId, rank);
      });
    } else {
      const entries = Array.from(tournament.entries.values()).map((e) => ({ id: e.entryId }));
      const standings = standingsModule.computeStandings(entries, tournament.completedPairings);
      const tiebreaks = standingsModule.computeTiebreaks(standings, tournament.completedPairings);
      const ranked = tournament.format === 'round_robin'
        ? standingsModule.rankRoundRobinStandings(tiebreaks, tournament.completedPairings)
        : standingsModule.rankStandings(tiebreaks);
      for (const row of ranked) {
        const entry = tournament.entries.get(row.id);
        if (entry) {
          entry.finalRank = row.rank;
          database.updateTournamentPlayerRank(entry.entryId, row.rank);
        }
      }
    }

    this.emit('tournament_completed', tournament.tournamentId);
    logger.info(`[TournamentManager] Tournament ${tournament.tournamentId} completed`);
  }

  /**
   * Double Elimination final placement: champion (1st) and runner-up (2nd)
   * come from the grand final / bracket-reset match; everyone else is ranked
   * by the losers-bracket round they were eliminated in (later exit = better,
   * same round = tie, sharing the rank like standings.js: 1+players ahead).
   * Win count is deliberately not used — it isn't a meaningful DE signal.
   */
  _assignDoubleElimFinalRanks(tournament) {
    const gfResetId = this._deId(tournament, 'GF_RESET');
    const finalLocalId = tournament.bracket.grandFinal ? 'GF' : tournament.bracket.winners[0][0].id;
    const finalId = this.pairings.has(gfResetId) ? gfResetId : this._deId(tournament, finalLocalId);
    const finalPairing = this.pairings.get(finalId);
    if (!finalPairing || !finalPairing.result) return;

    const championId = finalPairing.result.winnerEntryId;
    const runnerUpId = championId === finalPairing.player1EntryId ? finalPairing.player2EntryId : finalPairing.player1EntryId;
    const championEntry = tournament.entries.get(championId);
    const runnerUpEntry = tournament.entries.get(runnerUpId);
    if (championEntry) {
      championEntry.finalRank = 1;
      database.updateTournamentPlayerRank(championEntry.entryId, 1);
    }
    if (runnerUpEntry) {
      runnerUpEntry.finalRank = 2;
      database.updateTournamentPlayerRank(runnerUpEntry.entryId, 2);
    }

    let nextRank = 3;
    for (const group of doubleElimPairing.computeEliminationGroups(tournament.bracket, tournament.bracketResults)) {
      const ids = group.filter((id) => id !== championId && id !== runnerUpId);
      for (const id of ids) {
        const entry = tournament.entries.get(id);
        if (!entry) continue;
        entry.finalRank = nextRank;
        database.updateTournamentPlayerRank(entry.entryId, nextRank);
      }
      nextRank += ids.length;
    }
  }

  // ---------------------------------------------------------------------------
  // List / Get
  // ---------------------------------------------------------------------------

  /**
   * Returns a summary array of all tournaments for the lobby display.
   * @returns {Array<object>}
   */
  listTournaments() {
    const list = [];
    const clubs = clubService.tournamentClubs();
    for (const [, tournament] of this.tournaments) {
      const club = clubs.get(tournament.tournamentId) || null;
      const isTeam = tournament.format === 'team';
      const rs = tournament.ruleSet || {};
      list.push({
        tournamentId: tournament.tournamentId,
        name: tournament.name,
        format: tournament.format,
        organizerId: tournament.organizerId,
        organizerName: tournament.organizerName,
        playerCount: tournament.entries.size,
        maxPlayers: isTeam ? 2 * (tournament.ruleSet?.boardCount || 3) : (tournament.ruleSet?.maxPlayers ?? null),
        registrationOpen: tournament.status === 'draft' && !this._registrationBlock(tournament),
        status: tournament.status,
        // Club-hosted (#200): lets the lobby's "Của CLB" tab filter by the viewer's clubs (B210).
        clubSlug: club ? club.slug : null,
        clubName: club ? club.name : null,
        ...(isTeam ? {
          teamCount: tournament.teams.size,
          boardCount: tournament.ruleSet?.boardCount || 3,
          clubSlugs: club ? club.slugs : [],
        } : {}),
        // Lets the lobby card show "you're registered"/"you organize this"
        // without a round-trip per card — the list summary otherwise has no
        // per-entry detail at all.
        entryUserIds: Array.from(tournament.entries.values()).map((e) => e.userId),
        // #538: schedule + time control + rule for the day-grouped list. ruleSet-only values
        // (never Date.now()-derived) so _diffTournamentList's JSON compare stays stable.
        startsAt: rs.startsAt ?? null,
        registrationClosesAt: rs.registrationClosesAt ?? null,
        endsAt: rs.endsAt ?? null,
        timerMode: rs.timerMode ?? null,
        timerSeconds: rs.timerSeconds ?? null,
        timerIncrementSeconds: rs.timerIncrementSeconds ?? null,
        winningRule: rs.winningRule ?? null,
        boardSize: rs.boardSize ?? null,
        playMode: this._isAutoQueue(tournament) ? 'autoQueue' : 'scheduled', // #561: list register confirm
        champion: this._listChampion(tournament),
      });
    }
    return list;
  }

  /**
   * Champion of a completed tournament for the list summary (#538): the single
   * finalRank 1 entry (team format: the single finalRank 1 team, named by club).
   * A shared first place (team draw, tied standings) has no single champion → null.
   */
  _listChampion(tournament) {
    if (tournament.status !== 'completed') return null;
    if (tournament.format === 'team') {
      const firsts = Array.from(tournament.teams.values()).filter((t) => t.finalRank === 1);
      return firsts.length === 1 ? { name: firsts[0].clubName, userId: null } : null;
    }
    const firsts = Array.from(tournament.entries.values()).filter((e) => e.finalRank === 1);
    return firsts.length === 1 ? { name: firsts[0].displayName, userId: firsts[0].userId } : null;
  }

  /** Get a tournament by ID. */
  getTournament(tournamentId) {
    return this.tournaments.get(tournamentId) || null;
  }

  // ---------------------------------------------------------------------------
  // Serialization helpers (for socket emit — used starting Phase 4)
  // ---------------------------------------------------------------------------

  /** Full snapshot, including ruleSet. */
  serializeTournament(tournament) {
    const isTeam = tournament.format === 'team';
    const entries = [];
    for (const [, e] of tournament.entries) {
      entries.push({
        entryId: e.entryId,
        userId: e.userId,
        displayName: e.displayName,
        isGuest: e.isGuest,
        seed: e.seed,
        finalRank: e.finalRank,
        withdrawn: e.withdrawn,
        ...(isTeam ? {
          teamId: e.teamId ?? null,
          boardNumber: e.boardNumber ?? null,
          ratingAtReg: e.ratingAtReg ?? null,
        } : {}),
      });
    }
    let teams = null;
    if (isTeam) {
      const ordered = this._orderedTeams(tournament);
      const { teams: ranked, entryStats } = teamPairing.computeTeamStandings(ordered, tournament.completedPairings || []);
      const statsByTeam = new Map(ranked.map((r) => [r.teamId, r]));
      teams = ordered.map((t) => {
        const st = statsByTeam.get(t.teamId) || { score: 0, wins: 0, draws: 0, losses: 0, rank: 1 };
        return {
          teamId: t.teamId,
          teamOrder: t.teamOrder,
          clubSlug: t.clubSlug,
          clubName: t.clubName,
          clubTag: t.clubTag,
          clubColor: t.clubColor,
          captainId: t.captainId,
          captainName: t.captainName,
          finalRank: t.finalRank,
          rank: t.finalRank ?? st.rank,
          score: st.score,
          wins: st.wins,
          draws: st.draws,
          losses: st.losses,
          roster: t.rosterEntryIds.map((entryId) => {
            const e = tournament.entries.get(entryId);
            const es = entryStats.get(entryId) || { score: 0, wins: 0, draws: 0, losses: 0 };
            return e ? {
              entryId: e.entryId,
              userId: e.userId,
              displayName: e.displayName,
              boardNumber: e.boardNumber,
              ratingAtReg: e.ratingAtReg ?? null,
              withdrawn: e.withdrawn,
              score: es.score,
              wins: es.wins,
              draws: es.draws,
              losses: es.losses,
            } : null;
          }).filter(Boolean),
        };
      });
    }
    return {
      tournamentId: tournament.tournamentId,
      name: tournament.name,
      format: tournament.format,
      organizerId: tournament.organizerId,
      organizerName: tournament.organizerName,
      ruleSet: { ...tournament.ruleSet },
      status: tournament.status,
      entries,
      ...(isTeam ? { teams } : {}),
      createdAt: tournament.createdAt,
      startedAt: tournament.startedAt,
      completedAt: tournament.completedAt,
      cancelledAt: tournament.cancelledAt ?? null,
      cancelReason: tournament.cancelReason ?? null,
      // Swiss/Round robin/Team — lets the client show "Round 2 / 4" and group
      // pairings by round. Double Elimination has no analogous single number
      // (a bracket has depth, not a round count), left null/undefined.
      currentRoundIndex: tournament.currentRoundIndex ?? null,
      // #550: 'open' | 'rounds' for round robin (draft = open, it will start open), null otherwise.
      scheduleMode: this._scheduleModeOf(tournament),
      totalRounds: tournament.format === 'swiss'
        ? (tournament.totalRounds ?? null)
        : (tournament.format === 'round_robin'
            ? (tournament.allRounds ? tournament.allRounds.length : null)
            : (isTeam ? (tournament.totalRounds ?? tournament.ruleSet?.teamRounds ?? null) : null)),
      // Double Elimination only — the bracket skeleton (match ids + slot sources) so the client can draw
      // the full tree, including matches not yet created as pairings.
      bracket: tournament.format === 'double_elim' && tournament.bracket ? tournament.bracket : null,
    };
  }

  /**
   * Broadcast shape for `tournament:updated` — everything serializeTournament
   * sends except ruleSet. Still the FULL entries array; TournamentHandler.js's
   * broadcastTournamentDetail() is what diffs `entries` down to an
   * upserts/removed patch before emitting, same split as
   * listTournaments()/serializeTournamentUpdate() vs. state.js's
   * broadcastLobbyUpdate() diffing the room list one layer up.
   */
  serializeTournamentUpdate(tournament) {
    const payload = this.serializeTournament(tournament);
    delete payload.ruleSet;
    return payload;
  }

  /** Socket-safe pairing snapshot — readyPlayers (a Set) becomes a plain array. */
  serializePairing(pairing) {
    const tournament = this.tournaments.get(pairing.tournamentId);
    const boardNumber = tournament?.format === 'team'
      ? (tournament.entries.get(pairing.player1EntryId)?.boardNumber ?? null)
      : undefined;
    return {
      pairingId: pairing.pairingId,
      tournamentId: pairing.tournamentId,
      roundId: pairing.roundId,
      roundIndex: pairing.roundIndex ?? null,
      bracketMatchId: pairing.bracketMatchId ?? null,
      ...(boardNumber !== undefined ? { boardNumber } : {}),
      player1EntryId: pairing.player1EntryId,
      player2EntryId: pairing.player2EntryId,
      state: pairing.state,
      proposedTime: pairing.proposedTime,
      reportedBy: pairing.reportedBy,
      disputed: pairing.disputed,
      overdue: pairing.overdue,
      noShowCount: pairing.noShowCount || 0,
      agreedTime: pairing.agreedTime,
      rescheduleRequest: pairing.rescheduleRequest,
      readyPlayers: Array.from(pairing.readyPlayers),
      deadline: pairing.deadline,
      absenceUntil: pairing.state === 'Ready' ? (pairing.absenceUntil || null) : null,
      pairedAt: pairing.pairedAt,
      result: pairing.result,
      games: pairing.games,
      seriesScore: pairing.seriesScore,
      startedAt: pairing.startedAt,
      endedAt: pairing.endedAt,
    };
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  /**
   * Validate and merge a ruleSet with defaults. One shared schema across all
   * 3 formats (decision 4, features/tournament/planning.md) — board/timer
   * fields mirror RoomManager._validateSettings's validation exactly, plus
   * tournament-specific scheduling/tiebreak fields.
   */
  _validateRuleSet(ruleSet, format = null) {
    const r = {};

    r.boardSize = config.VALID_BOARD_SIZES.includes(ruleSet.boardSize)
      ? ruleSet.boardSize
      : config.DEFAULT_BOARD_SIZE;

    r.winningRule = WINNING_RULES.includes(ruleSet.winningRule) ? ruleSet.winningRule : 'freestyle';

    r.ruleWall   = ruleSet.ruleWall === true;
    r.rulePortal = ruleSet.rulePortal === true;
    if (r.winningRule === 'renju') r.rulePortal = false; // see RoomManager._validateSettings (#425)
    r.ruleSwap2  = ruleSet.ruleSwap2 === true;
    if (r.ruleSwap2) { r.ruleWall = false; r.rulePortal = false; }
    applyOpeningRule(r, ruleSet); // #427

    r.timerMode = (ruleSet.timerMode === 'per_move' || ruleSet.timerMode === 'per_game' || ruleSet.timerMode === 'blitz')
      ? ruleSet.timerMode
      : config.DEFAULT_TIMER_MODE;

    r.timerSeconds = (typeof ruleSet.timerSeconds === 'number'
                      && ruleSet.timerSeconds >= 5
                      && ruleSet.timerSeconds <= 3600)
      ? Math.floor(ruleSet.timerSeconds)
      : config.DEFAULT_TIMER_SECONDS;

    r.timerIncrementSeconds = (typeof ruleSet.timerIncrementSeconds === 'number'
                               && ruleSet.timerIncrementSeconds >= 0
                               && ruleSet.timerIncrementSeconds <= 600)
      ? Math.floor(ruleSet.timerIncrementSeconds)
      : config.DEFAULT_TIMER_INCREMENT_SECONDS;

    // Per-match scheduling window (decision 2) — how long a pairing has, from
    // the moment it's announced, before an unresolved state resolves via
    // walkover/void-replay (Phase 3).
    r.schedulingWindowMs = (typeof ruleSet.schedulingWindowMs === 'number' && ruleSet.schedulingWindowMs > 0)
      ? Math.floor(ruleSet.schedulingWindowMs)
      : config.DEFAULT_SCHEDULING_WINDOW_MS;

    // Tournament period — optional calendar dates 'YYYY-MM-DD' or ISO-8601 UTC timestamp for startsAt
    // (an ISO timestamp enables scheduled auto-start). Malformed values or an end before the start
    // are dropped (null), never rejected.
    // Round-trip, not Date.parse: parse rolls 2026-02-31 over to Mar 3 instead of rejecting it.
    if (this._isValidDay(ruleSet.startsAt)) {
      r.startsAt = ruleSet.startsAt;
    } else if (this._isValidIsoDateTime(ruleSet.startsAt)) {
      r.startsAt = new Date(ruleSet.startsAt).toISOString();
    } else {
      r.startsAt = null;
    }
    const startsAtMs = this._parseStartsAtMs(r.startsAt);
    const endsAfterStart = !r.startsAt
      || (startsAtMs !== null
        ? Date.parse(`${ruleSet.endsAt}T23:59:59.999Z`) >= startsAtMs
        : ruleSet.endsAt >= r.startsAt);
    r.endsAt = this._isValidDay(ruleSet.endsAt) && endsAfterStart ? ruleSet.endsAt : null;

    // Registration limits (#246): both optional, dropped to null when malformed
    // (like the period above). maxPlayers caps entries; registrationClosesAt is
    // the last day (UTC) on which registering is still allowed.
    r.maxPlayers = Number.isInteger(ruleSet.maxPlayers) && ruleSet.maxPlayers >= 2 && ruleSet.maxPlayers <= 512
      ? ruleSet.maxPlayers
      : null;
    r.registrationClosesAt = this._isValidDay(ruleSet.registrationClosesAt) ? ruleSet.registrationClosesAt : null;

    // #561: 'scheduled' (players agree a time) | 'autoQueue' (server assigns matches). Team
    // tournaments are always scheduled. Auto mode has no end date: play runs until every match is done.
    r.playMode = ruleSet.playMode === 'autoQueue' && format !== 'team' ? 'autoQueue' : 'scheduled';
    if (r.playMode === 'autoQueue') r.endsAt = null;

    // Only one tiebreak method is implemented (decision 9) — validated
    // against a single-value allowlist so an invalid override can't silently
    // request a method Phase 2's standings.js doesn't know how to compute.
    r.tiebreakRule = ruleSet.tiebreakRule === config.DEFAULT_TIEBREAK_RULE
      ? ruleSet.tiebreakRule
      : config.DEFAULT_TIEBREAK_RULE;

    // Pairing game series (TODO.md #50) — 'single' is the required default,
    // reproducing today's one-game-per-pairing behavior exactly for every
    // tournament that doesn't opt in. An organizer-supplied 'fixedCount'/
    // 'raceToMargin' with an invalid or missing companion field (game count,
    // or target+margin) falls back to 'single' rather than risking a
    // pairing stuck mid-series with a nonsensical config (e.g. an uncapped
    // race with target=0 would "complete" after the very first game).
    let seriesMode = seriesModule.VALID_SERIES_MODES.includes(ruleSet.seriesMode) ? ruleSet.seriesMode : 'single';
    let seriesGameCount = null;
    let seriesTargetScore = null;
    let seriesMargin = null;

    if (seriesMode === 'fixedCount') {
      const n = ruleSet.seriesGameCount;
      if (typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 99) {
        seriesGameCount = n;
      } else {
        seriesMode = 'single';
      }
    } else if (seriesMode === 'raceToMargin') {
      const target = ruleSet.seriesTargetScore;
      const margin = ruleSet.seriesMargin;
      if (typeof target === 'number' && target > 0 && typeof margin === 'number' && margin > 0) {
        seriesTargetScore = target;
        seriesMargin = margin;
      } else {
        seriesMode = 'single';
      }
    }

    r.seriesMode = seriesMode;
    r.seriesGameCount = seriesGameCount;
    r.seriesTargetScore = seriesTargetScore;
    r.seriesMargin = seriesMargin;

    if (format === 'team') {
      r.boardCount = Number.isInteger(ruleSet.boardCount) && ruleSet.boardCount >= 1 && ruleSet.boardCount <= 30
        ? ruleSet.boardCount
        : 3;
      r.teamRounds = Number.isInteger(ruleSet.teamRounds) && ruleSet.teamRounds >= 1 && ruleSet.teamRounds <= 10
        ? ruleSet.teamRounds
        : 2;
      // Each completed board in a team round is scored once (1 / 0.5 / 0).
      r.seriesMode = 'single';
      r.seriesGameCount = null;
      r.seriesTargetScore = null;
      r.seriesMargin = null;
    }

    return r;
  }

  _isValidDay(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
      && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
  }

  _isValidIsoDateTime(v) {
    if (typeof v !== 'string') return false;
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.exec(v);
    if (!m) return false;
    if (!this._isValidDay(m[1])) return false;
    const hh = +m[2], mm = +m[3], ss = m[4] ? +m[4] : 0;
    if (hh > 23 || mm > 59 || ss > 59) return false;
    return !Number.isNaN(Date.parse(v));
  }

  _parseStartsAtMs(startsAt) {
    if (typeof startsAt !== 'string' || !startsAt.includes('T')) return null;
    const ms = Date.parse(startsAt);
    return Number.isNaN(ms) ? null : ms;
  }

  _isBeforeStart(startsAt, nowMs = Date.now()) {
    if (!startsAt) return false;
    const ms = this._parseStartsAtMs(startsAt);
    if (ms !== null) return nowMs < ms;
    return new Date(nowMs).toISOString().slice(0, 10) < startsAt;
  }
}

// Export singleton instance — TournamentManager is the single source of truth
module.exports = new TournamentManager();
