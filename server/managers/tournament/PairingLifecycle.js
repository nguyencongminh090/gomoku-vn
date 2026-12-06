'use strict';

/**
 * PairingLifecycle.js — the match-scheduling state machine, operating on a
 * single pairing object at a time (see
 * features/tournament/diagram/uml_diagram/state-diagram-match-lifecycle.md).
 *
 * States: Paired -> Negotiating -> Reported -> Ready -> InProgress -> Completed
 *   Reported -> Reported (dispute, needs organizer)
 *   Reported/Negotiating -> OrganizerAdjusted (organizer rearranges/releases)
 *   Ready -> Walkover | DoubleNoShow (deadline fires — see resolveDeadline)
 *
 * Two documented interpretations (see docs/instruction/B48-*.md "Cập nhật
 * 2026-08-05"):
 *   1. Reported -> Ready is automatic once both sides agree on a time
 *      (report + confirm) — the diagram's "Organizer confirms" label only
 *      applies to the dispute branch, per the sequence diagram's happy path.
 *   2. One deadline field per pairing; resolveDeadline() branches on
 *      whichever sub-state is actually reached when it fires.
 *
 * Functions here don't hold any state themselves and don't look anything up
 * by id — callers (TournamentManager) own the pairing objects and pass in
 * whatever privileged-id context is needed for an authorization check, so
 * this module stays testable without a TournamentManager/tournaments Map in
 * scope.
 */

const TimerManager = require('../TimerManager');
const logger = require('../../utils/logger');

const TERMINAL_STATES = new Set(['Completed', 'Walkover', 'DoubleNoShow', 'OrganizerAdjusted', 'Cancelled']);

/**
 * Create a new pairing in its initial state. Byes (player2EntryId === null)
 * are immediately resolved to Completed — they reuse the lifecycle's
 * terminal state rather than a bye-specific status (Phase 2 convention).
 *
 * @param {{pairingId: string, tournamentId: string, roundId: string,
 *   player1EntryId: string, player2EntryId: string|null,
 *   deadline: string, pairedAt: string}} init
 * @returns {object} pairing
 */
function createPairing(init) {
  const pairing = {
    pairingId: init.pairingId,
    tournamentId: init.tournamentId,
    roundId: init.roundId,
    player1EntryId: init.player1EntryId,
    player2EntryId: init.player2EntryId,
    state: 'Paired',
    noShowCount: 0,
    proposedTime: null,
    reportedBy: null,
    disputed: false,
    overdue: false,
    agreedTime: null,
    rescheduleRequest: null,
    readyPlayers: new Set(),
    ...freshCheckInState(),
    deadline: init.deadline,
    pairedAt: init.pairedAt,
    result: null,
    // Per-game history for the pairing's series (TODO.md #50): one entry per
    // game played so far — {index, winnerEntryId|null (draw), endedAt}.
    // Always present (even for a 1-game 'single'-mode pairing, and even for
    // a bye) so every pairing object has the same key set regardless of
    // seriesMode — see PairingLifecycle.test.js's walkover key-set assertion.
    games: [],
    // Derived from `games` (see series.js#computeSeriesScore) — null until
    // the first game is recorded, since it needs both entry ids as keys and
    // a bye has no player2EntryId to key by.
    seriesScore: null,
    absenceUntil: null, // #558: ms the current between-games absence window ends
    startedAt: null,
    endedAt: null,
  };

  if (pairing.player2EntryId === null) {
    pairing.state = 'Completed';
    pairing.result = { winnerEntryId: pairing.player1EntryId, reason: 'bye' };
    pairing.endedAt = init.pairedAt;
    return pairing;
  }

  return pairing;
}

/** Paired -> Negotiating. Called immediately after creation (no user action). */
function announcePairing(pairing) {
  if (pairing.state !== 'Paired') {
    return { error: 'Cặp đấu đã được thông báo rồi.', code: 'ALREADY_ANNOUNCED' };
  }
  pairing.state = 'Negotiating';
  return { pairing };
}

/**
 * #561 auto-queue: the server assigns the match now. Negotiating -> Ready with
 * agreedTime = now, so the #555 check-in / #554 no-show machinery runs unchanged.
 */
function autoAssign(pairing, now = Date.now()) {
  if (pairing.state !== 'Negotiating') {
    return { error: 'Chỉ có thể xếp trận cho cặp đang chờ.', code: 'INVALID_STATE' };
  }
  pairing.state = 'Ready';
  pairing.agreedTime = new Date(now).toISOString();
  pairing.proposedTime = null;
  pairing.reportedBy = null;
  pairing.readyPlayers = new Set();
  Object.assign(pairing, freshCheckInState());
  return { pairing };
}

/**
 * #555: in-memory (never persisted, like readyPlayers) check-in bookkeeping.
 * readyAt: entryId -> ms of the latest check-in (TTL expiry).
 * presentInWindow: entries that checked in around the appointment — they keep the
 * walkover claim after their check-in lapses (see checkInClaimWindow in TournamentManager).
 * readySince: ms the pairing (re-)entered Ready for a mid-series game.
 */
function freshCheckInState(readySince = null) {
  return { readyAt: new Map(), presentInWindow: new Set(), readySince };
}

/** Drop check-ins older than ttlMs. @returns {boolean} whether any was dropped. */
function pruneExpiredCheckIns(pairing, now, ttlMs) {
  if (!pairing.readyAt) return false;
  let dropped = false;
  for (const entryId of [...pairing.readyPlayers]) {
    const at = pairing.readyAt.get(entryId);
    if (at !== undefined && now - at >= ttlMs) {
      pairing.readyPlayers.delete(entryId);
      pairing.readyAt.delete(entryId);
      dropped = true;
    }
  }
  return dropped;
}

/** Earliest ms a live check-in lapses, or null. */
function nextCheckInExpiry(pairing, ttlMs) {
  if (!pairing.readyAt) return null;
  let min = null;
  for (const entryId of pairing.readyPlayers) {
    const at = pairing.readyAt.get(entryId);
    if (at !== undefined && (min === null || at + ttlMs < min)) min = at + ttlMs;
  }
  return min;
}

/** Who may win a walkover: live check-ins plus anyone present in the appointment window (#555). */
function walkoverClaimants(pairing) {
  return new Set([...pairing.readyPlayers, ...(pairing.presentInWindow || [])]);
}

function isParticipant(pairing, entryId) {
  return entryId === pairing.player1EntryId || entryId === pairing.player2EntryId;
}

/** Negotiating -> Reported. Either player may report the time they agreed on with their opponent. */
function reportTime(pairing, entryId, proposedTime) {
  if (!isParticipant(pairing, entryId)) {
    return { error: 'Bạn không phải người chơi trong cặp đấu này.', code: 'NOT_A_PARTICIPANT' };
  }
  if (pairing.state !== 'Negotiating') {
    return { error: 'Không thể báo giờ ở trạng thái hiện tại.', code: 'INVALID_STATE' };
  }
  pairing.proposedTime = proposedTime;
  pairing.reportedBy = entryId;
  pairing.state = 'Reported';
  return { pairing };
}

/**
 * Reported -> Ready. The OTHER participant confirms the reported time —
 * mutual agreement, no organizer involved (documented interpretation 1).
 */
function confirmTime(pairing, entryId) {
  if (!isParticipant(pairing, entryId)) {
    return { error: 'Bạn không phải người chơi trong cặp đấu này.', code: 'NOT_A_PARTICIPANT' };
  }
  if (pairing.state !== 'Reported' || pairing.disputed) {
    return { error: 'Không có giờ nào đang chờ xác nhận.', code: 'INVALID_STATE' };
  }
  if (entryId === pairing.reportedBy) {
    return { error: 'Người báo giờ không thể tự xác nhận — cần đối thủ xác nhận.', code: 'CANNOT_CONFIRM_OWN_REPORT' };
  }
  pairing.agreedTime = pairing.proposedTime;
  pairing.state = 'Ready';
  return { pairing };
}

/** Reported -> Reported (disputed=true). Routes to the organizer — no further self-service negotiation. */
function disputeTime(pairing, entryId) {
  if (!isParticipant(pairing, entryId)) {
    return { error: 'Bạn không phải người chơi trong cặp đấu này.', code: 'NOT_A_PARTICIPANT' };
  }
  if (pairing.state !== 'Reported') {
    return { error: 'Không có giờ nào đang chờ để tranh chấp.', code: 'INVALID_STATE' };
  }
  if (entryId === pairing.reportedBy) {
    return { error: 'Người báo giờ không thể tự tranh chấp giờ của chính mình.', code: 'CANNOT_DISPUTE_OWN_REPORT' };
  }
  pairing.disputed = true;
  return { pairing };
}

/**
 * Organizer resolves a dispute (or is asked to set the time directly):
 * Reported -> Ready. If the pairing had gone `overdue` (deadline already
 * fired while stuck in dispute — see resolveDeadline), a fresh scheduling
 * window is granted from now; otherwise the original deadline is untouched.
 *
 * @param {object} pairing
 * @param {string} requestingUserId
 * @param {string} organizerId — the tournament's real organizerId, resolved by the caller
 * @param {string} finalTime
 * @param {number} [schedulingWindowMs] — required only if pairing.overdue is true
 */
function organizerResolve(pairing, requestingUserId, organizerId, finalTime, schedulingWindowMs) {
  if (requestingUserId !== organizerId) {
    return { error: 'Chỉ người tổ chức mới có thể giải quyết tranh chấp.', code: 'ORGANIZER_ONLY' };
  }
  if (pairing.state !== 'Reported') {
    return { error: 'Không có tranh chấp nào để giải quyết.', code: 'INVALID_STATE' };
  }
  pairing.agreedTime = finalTime;
  pairing.disputed = false;
  pairing.state = 'Ready';
  if (pairing.overdue) {
    pairing.overdue = false;
    pairing.deadline = new Date(Date.now() + (schedulingWindowMs || 0)).toISOString();
  }
  return { pairing };
}

/** Negotiating/Reported -> OrganizerAdjusted. Organizer manually rearranges or releases the pairing. */
function organizerAdjust(pairing, requestingUserId, organizerId, reason) {
  if (requestingUserId !== organizerId) {
    return { error: 'Chỉ người tổ chức mới có thể điều chỉnh cặp đấu.', code: 'ORGANIZER_ONLY' };
  }
  if (pairing.state !== 'Negotiating' && pairing.state !== 'Reported') {
    return { error: 'Không thể điều chỉnh cặp đấu ở trạng thái hiện tại.', code: 'INVALID_STATE' };
  }
  pairing.state = 'OrganizerAdjusted';
  pairing.result = { winnerEntryId: null, reason: reason || 'organizer_adjusted' };
  pairing.endedAt = new Date().toISOString();
  return { pairing };
}

/**
 * Any non-terminal state -> Cancelled. Force-terminates a single pairing as
 * part of TournamentManager.cancelTournament() (TODO.md #59) — no per-pairing
 * ORGANIZER_ONLY check here, since the whole tournament is already being
 * cancelled by the time this runs (checked once, at the tournament level).
 * No winner is ever recorded, including for a pairing that was `InProgress`
 * (the live game itself is torn down separately by the socket layer).
 */
function cancelForTournament(pairing, reason) {
  pairing.state = 'Cancelled';
  pairing.result = { winnerEntryId: null, reason: reason || 'tournament_cancelled' };
  pairing.endedAt = new Date().toISOString();
  return { pairing };
}

/**
 * A player requests a different time than the already-agreed one (decision
 * 3: organizer approval required, no unilateral change by either player).
 * Stays in 'Ready' — the request is a pending flag, not a state transition.
 */
function requestReschedule(pairing, entryId, newProposedTime) {
  if (!isParticipant(pairing, entryId)) {
    return { error: 'Bạn không phải người chơi trong cặp đấu này.', code: 'NOT_A_PARTICIPANT' };
  }
  if (pairing.state !== 'Ready') {
    return { error: 'Chỉ có thể xin đổi lịch khi đã có giờ thống nhất.', code: 'INVALID_STATE' };
  }
  pairing.rescheduleRequest = { requestedBy: entryId, newTime: newProposedTime };
  return { pairing };
}

/**
 * Organizer approves a pending reschedule request: agreedTime changes to
 * the requested time, but — per the minor implementation call documented in
 * docs/instruction/B48-*.md — the original `deadline` is NOT reset. It stays
 * anchored to `pairedAt` (decision 2: "per-match window from pairing").
 */
function approveReschedule(pairing, requestingUserId, organizerId) {
  if (requestingUserId !== organizerId) {
    return { error: 'Chỉ người tổ chức mới có thể duyệt đổi lịch.', code: 'ORGANIZER_ONLY' };
  }
  if (!pairing.rescheduleRequest) {
    return { error: 'Không có yêu cầu đổi lịch nào đang chờ.', code: 'NO_PENDING_REQUEST' };
  }
  pairing.agreedTime = pairing.rescheduleRequest.newTime;
  pairing.rescheduleRequest = null;
  // #556: walkover claims belong to the old appointment. Live check-ins lapse on their own TTL.
  if (pairing.presentInWindow) pairing.presentInWindow.clear();
  return { pairing };
}

/** Organizer denies a pending reschedule request: agreedTime/deadline unchanged. */
function denyReschedule(pairing, requestingUserId, organizerId) {
  if (requestingUserId !== organizerId) {
    return { error: 'Chỉ người tổ chức mới có thể từ chối đổi lịch.', code: 'ORGANIZER_ONLY' };
  }
  if (!pairing.rescheduleRequest) {
    return { error: 'Không có yêu cầu đổi lịch nào đang chờ.', code: 'NO_PENDING_REQUEST' };
  }
  pairing.rescheduleRequest = null;
  return { pairing };
}

/**
 * #559: a player withdraws their live check-in while the opponent has not checked in.
 * presentInWindow is kept on purpose (same as a TTL lapse, #555): the walkover claim
 * earned by showing up is not lost by cancelling, and cancelling never creates one.
 */
function unmarkReady(pairing, entryId) {
  if (!isParticipant(pairing, entryId)) {
    return { error: 'Bạn không phải người chơi trong cặp đấu này.', code: 'NOT_A_PARTICIPANT' };
  }
  if (pairing.state !== 'Ready') {
    return { error: 'Không thể huỷ sẵn sàng ở trạng thái hiện tại.', code: 'INVALID_STATE' };
  }
  if (!pairing.readyPlayers.has(entryId)) {
    return { error: 'Bạn chưa sẵn sàng.', code: 'NOT_CHECKED_IN' };
  }
  pairing.readyPlayers.delete(entryId);
  if (pairing.readyAt) pairing.readyAt.delete(entryId);
  return { pairing };
}

/**
 * A player checks in. Ready -> InProgress once both have checked in — at
 * that point a TimerManager instance is created (decision 7: reuse the
 * class, but a new per-pairing instance, stored by the caller in a Map
 * separate from casual games' timerMap).
 *
 * @param {object} pairing
 * @param {string} entryId
 * @param {{timerMode: string, timerSeconds: number, timerIncrementSeconds: number}} timeControl
 * @param {{now?: number, ttlMs?: number, claimWindow?: [number, number]|null}} [checkIn]
 *   #555: with ttlMs, a check-in older than ttlMs no longer counts (pruned first); a
 *   check-in made inside claimWindow is also recorded as a walkover claim.
 * @returns {{pairing: object, bothReady: boolean, timer?: TimerManager} | {error, code}}
 */
function markReady(pairing, entryId, timeControl, checkIn = {}) {
  if (!isParticipant(pairing, entryId)) {
    return { error: 'Bạn không phải người chơi trong cặp đấu này.', code: 'NOT_A_PARTICIPANT' };
  }
  if (pairing.state !== 'Ready') {
    return { error: 'Chưa thể check-in ở trạng thái hiện tại.', code: 'INVALID_STATE' };
  }
  const now = checkIn.now ?? Date.now();
  if (checkIn.ttlMs) pruneExpiredCheckIns(pairing, now, checkIn.ttlMs);
  pairing.readyPlayers.add(entryId);
  if (!pairing.readyAt) Object.assign(pairing, freshCheckInState(pairing.readySince ?? null));
  pairing.readyAt.set(entryId, now); // a repeat check-in refreshes the TTL
  const w = checkIn.claimWindow;
  if (w && now >= w[0] && now <= w[1]) pairing.presentInWindow.add(entryId);

  const bothReady = pairing.readyPlayers.has(pairing.player1EntryId) && pairing.readyPlayers.has(pairing.player2EntryId);
  if (!bothReady) {
    return { pairing, bothReady: false };
  }

  pairing.state = 'InProgress';
  pairing.startedAt = new Date().toISOString();

  // Placeholder black/white assignment (player1=black, player2=white) —
  // real seat/color assignment (e.g. via the Swap2 opening rule) is decided
  // when GameEngine is created in a later phase; TimerManager only needs two
  // distinct labels to track separately until then.
  const timer = new TimerManager({
    roomId: pairing.pairingId,
    mode: timeControl.timerMode,
    seconds: timeControl.timerSeconds,
    incrementSeconds: timeControl.timerIncrementSeconds,
    blackPlayerId: pairing.player1EntryId,
    whitePlayerId: pairing.player2EntryId,
  });

  logger.info(`[PairingLifecycle] Pairing ${pairing.pairingId} InProgress — timer created`);
  return { pairing, bothReady: true, timer };
}

/**
 * InProgress -> Ready, for a pairing whose series (TODO.md #50) isn't
 * decided yet after the game that just ended — the pairing loops back to
 * Ready for the next game instead of completing (see
 * features/tournament-match-series/diagram/state-diagram-pairing-series.md).
 *
 * Deliberately reuses the SAME Ready-state check-in/deadline machinery as
 * the pairing's initial scheduling, rather than a new mechanism: this is
 * what lets a mid-series no-show fall through the EXISTING resolveDeadline()
 * walkover branch below and forfeit the whole remaining series (planning.md
 * decision 3 / instruction.md B50's "don't write a new walkover mechanism").
 * `agreedTime` is untouched — negotiation itself isn't repeated (decision 2),
 * only the ready check-in is.
 *
 * @param {object} pairing
 * @param {number} schedulingWindowMs — fresh check-in deadline, same field
 *   used for the pairing's original scheduling window.
 * @returns {{pairing: object} | {error: string, code: string}}
 */
function startNextGame(pairing, schedulingWindowMs, absenceMs = 0) {
  if (pairing.state !== 'InProgress') {
    return { error: 'Chỉ có thể chuyển ván kế tiếp khi ván hiện tại đang diễn ra.', code: 'INVALID_STATE' };
  }
  pairing.state = 'Ready';
  pairing.readyPlayers = new Set();
  Object.assign(pairing, freshCheckInState(Date.now()));
  pairing.deadline = new Date(Date.now() + schedulingWindowMs).toISOString();
  // #558: only between games of a series (the first game's scheduling flow is untouched).
  pairing.absenceUntil = absenceMs > 0 && pairing.games.length > 0 ? Date.now() + absenceMs : null;
  return { pairing };
}

/**
 * #558: start a fresh absence window for a Ready mid-series pairing. Clears check-ins but keeps
 * `deadline` (the outer pairing cap).
 */
function reopenAbsenceWindow(pairing, absenceMs, now = Date.now()) {
  pairing.readyPlayers = new Set();
  Object.assign(pairing, freshCheckInState(now));
  pairing.absenceUntil = now + absenceMs;
}

/**
 * Deadline sweep callback (design answer (b) — see tournamentState.js for
 * the interval that calls this). Branches on the pairing's actual sub-state
 * when the single per-match deadline fires:
 *   - Reported + disputed, unresolved: flagged `overdue`, awaits forced
 *     organizer resolution (no automatic outcome — nobody has agreed a time).
 *   - Exactly one walkover claimant (live check-in or #555 window claim): Walkover (decision 1 — round loss
 *     only, no further penalty; the present player wins, absent scores 0).
 *   - Zero players ready (never negotiated, or negotiated but nobody
 *     checked in): DoubleNoShow, resolved as void/replay (decision 5).
 *
 * Never called for a pairing already InProgress or terminal — the caller
 * (tournamentState's sweep) only holds pending deadlines for pairings still
 * short of InProgress.
 *
 * @param {object} pairing
 * @returns {{pairing: object, action: 'forced_organizer_resolution_needed'|'walkover'|'void_replay', winnerEntryId?: string, absentEntryId?: string}}
 */
function resolveDeadline(pairing) {
  if (TERMINAL_STATES.has(pairing.state) || pairing.state === 'InProgress') {
    return { pairing, action: 'none' };
  }

  if (pairing.state === 'Reported' && pairing.disputed) {
    pairing.overdue = true;
    return { pairing, action: 'forced_organizer_resolution_needed' };
  }

  // #555: the caller prunes lapsed check-ins first; a lapsed one made in the
  // appointment window still claims. Two claimants who never overlapped -> double no-show.
  const claimants = walkoverClaimants(pairing);
  if (claimants.size === 1) {
    const readyEntryId = [...claimants][0];
    const absentEntryId = readyEntryId === pairing.player1EntryId ? pairing.player2EntryId : pairing.player1EntryId;
    pairing.state = 'Walkover';
    pairing.result = { winnerEntryId: readyEntryId, reason: 'walkover' };
    pairing.endedAt = new Date().toISOString();
    return { pairing, action: 'walkover', winnerEntryId: readyEntryId, absentEntryId };
  }

  pairing.state = 'DoubleNoShow';
  pairing.result = { winnerEntryId: null, reason: 'void_replay' };
  pairing.endedAt = new Date().toISOString();
  return { pairing, action: 'void_replay' };
}

module.exports = {
  TERMINAL_STATES,
  createPairing,
  announcePairing,
  autoAssign,
  reportTime,
  confirmTime,
  disputeTime,
  organizerResolve,
  organizerAdjust,
  cancelForTournament,
  requestReschedule,
  approveReschedule,
  denyReschedule,
  markReady,
  unmarkReady,
  startNextGame,
  reopenAbsenceWindow,
  freshCheckInState,
  pruneExpiredCheckIns,
  nextCheckInExpiry,
  walkoverClaimants,
  resolveDeadline,
};
