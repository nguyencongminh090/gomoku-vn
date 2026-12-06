'use strict';

/**
 * detail-payload.js — shared builder for the tournament detail snapshot (#564).
 *
 * Used by both `tournament:get` (socket) and `GET /api/tournaments/:id` (HTTP),
 * and stripped down for `GET /api/tournaments/:id/public` (#547).
 *
 * `snapshotSeq` is a process-wide monotonic counter bumped on every snapshot
 * build so the client can reject a delayed HTTP snapshot that was generated
 * before a newer socket `tournament:detail` snapshot.
 */

let _snapshotSeq = 0;

function nextSnapshotSeq() {
  return ++_snapshotSeq;
}

/**
 * Build the signed-in tournament detail payload.
 * @param {object} tm - TournamentManager (injected so mocked handler tests keep working)
 * @param {object} tournament - in-memory tournament record
 */
function buildTournamentDetail(tm, tournament) {
  return {
    tournament: tm.serializeTournament(tournament),
    pairings: tm.listPairings(tournament.tournamentId).map((p) => tm.serializePairing(p)),
    snapshotSeq: nextSnapshotSeq(),
  };
}

module.exports = { buildTournamentDetail, nextSnapshotSeq };
