'use strict';

/** #559 — a player may withdraw a live check-in while the opponent has not checked in. */

jest.useFakeTimers();

jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() {
    return new Actual(':memory:');
  };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const tournamentManager = require('../managers/tournament/TournamentManager');
const database = require('../db/database');

const NOW = new Date('2027-03-10T08:00:00Z');
const MIN = 60_000;
let seq = 0;
function user() {
  seq++;
  const u = { userId: `ur${seq}`, displayName: `U${seq}`, isGuest: false };
  database.createUser({ id: u.userId, username: `uruser${seq}`, passwordHash: 'x', displayName: u.displayName, createdAt: new Date().toISOString() });
  return u;
}

function readyPairing() {
  jest.setSystemTime(NOW);
  const organizer = user();
  const t = tournamentManager.createTournament(organizer, { format: 'round_robin', ruleSet: { endsAt: '2027-03-30' } }).tournament;
  const players = [user(), user()];
  const ids = players.map((p) => tournamentManager.registerPlayer(p, t.tournamentId).entryId);
  tournamentManager.startTournament(organizer.userId, t.tournamentId);
  const tid = t.tournamentId;
  const p = tournamentManager.listPairings(tid)[0];
  const userOf = (e) => players[ids.indexOf(e)];
  const at = new Date(NOW.getTime() + MIN).toISOString();
  tournamentManager.reportPairingTime(userOf(p.player1EntryId).userId, tid, p.pairingId, at);
  tournamentManager.confirmPairingTime(userOf(p.player2EntryId).userId, tid, p.pairingId);
  jest.setSystemTime(new Date(at));
  return { tid, p, u1: userOf(p.player1EntryId), u2: userOf(p.player2EntryId), e1: p.player1EntryId };
}

describe('#559 unmarkPairingReady', () => {
  test('withdraws own check-in; opponent can still check in', () => {
    const { tid, p, u1, u2, e1 } = readyPairing();
    tournamentManager.markPairingReady(u1.userId, tid, p.pairingId);
    const r = tournamentManager.unmarkPairingReady(u1.userId, tid, p.pairingId);
    expect(r.error).toBeUndefined();
    expect(tournamentManager.getPairing(p.pairingId).readyPlayers).not.toContain(e1);
    // opponent checking in alone must not start the game now
    const r2 = tournamentManager.markPairingReady(u2.userId, tid, p.pairingId);
    expect(r2.bothReady).toBe(false);
  });

  test('errors when not checked in', () => {
    const { tid, p, u1 } = readyPairing();
    expect(tournamentManager.unmarkPairingReady(u1.userId, tid, p.pairingId).code).toBe('NOT_CHECKED_IN');
  });

  test('not possible once both are ready (InProgress)', () => {
    const { tid, p, u1, u2 } = readyPairing();
    tournamentManager.markPairingReady(u1.userId, tid, p.pairingId);
    tournamentManager.markPairingReady(u2.userId, tid, p.pairingId);
    expect(tournamentManager.unmarkPairingReady(u1.userId, tid, p.pairingId).code).toBe('INVALID_STATE');
  });

  test('non-participant is rejected', () => {
    const { tid, p } = readyPairing();
    expect(tournamentManager.unmarkPairingReady(user().userId, tid, p.pairingId).error).toBeTruthy();
  });
});
