'use strict';

/**
 * #558 — between games of a series a 15-min absence window: one player present -> forfeit game
 * to them (counts toward the series), both absent -> void window, new window each time; the
 * pairing's 2-day deadline stays the outer cap.
 */

jest.useFakeTimers();

jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() {
    return new Actual(':memory:');
  };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const tournamentManager = require('../managers/tournament/TournamentManager');
const tournamentState = require('../socket/tournamentState');
const database = require('../db/database');
const config = require('../config');

const NOW = new Date('2027-03-10T08:00:00Z');
const W = config.TOURNAMENT_SERIES_ABSENCE_MS;
const MIN = 60_000;

let seq = 0;
function user() {
  seq++;
  const u = { userId: `ab${seq}`, displayName: `A${seq}`, isGuest: false };
  database.createUser({ id: u.userId, username: `abuser${seq}`, passwordHash: 'x', displayName: u.displayName, createdAt: new Date().toISOString() });
  return u;
}

/** Open RR, 2 players, series ruleSet; first game played, player1 won -> pairing Ready mid-series. */
function midSeries(ruleSet) {
  const organizer = user();
  const t = tournamentManager.createTournament(organizer, {
    format: 'round_robin', ruleSet: { endsAt: '2027-03-30', ...ruleSet },
  }).tournament;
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
  tournamentManager.markPairingReady(userOf(p.player1EntryId).userId, tid, p.pairingId);
  tournamentManager.markPairingReady(userOf(p.player2EntryId).userId, tid, p.pairingId);
  tournamentManager.recordPairingResult(tid, p.pairingId, p.player1EntryId);
  return { tid, p, userOf, p1: p.player1EntryId, p2: p.player2EntryId, t0: Date.now() };
}

const fireAt = (ms) => { jest.setSystemTime(new Date(ms)); tournamentState._sweep(); };
const tracked = (p) => tournamentState.pendingDeadlines.get(p.pairingId)?.deadline;
const checkIn = (c, entryId, ms) => {
  jest.setSystemTime(new Date(ms));
  return tournamentManager.markPairingReady(c.userOf(entryId).userId, c.tid, c.p.pairingId);
};

beforeEach(() => {
  jest.setSystemTime(NOW);
  tournamentManager.tournaments.clear();
  tournamentManager.pairings.clear();
  tournamentManager.userTournamentMap.clear();
});
afterEach(() => {
  for (const id of [...tournamentManager.pairings.keys()]) tournamentManager._teardownPairingTimer(id);
});

describe('#558 between-games absence window', () => {
  test('window starts after a game, tracked, and not after the first-game flow', () => {
    const c = midSeries({ seriesMode: 'fixedCount', seriesGameCount: 5 });
    expect(c.p.state).toBe('Ready');
    expect(c.p.absenceUntil).toBe(c.t0 + W);
    expect(tracked(c.p)).toBe(c.t0 + W);
    expect(tournamentManager.serializePairing(c.p).absenceUntil).toBe(c.t0 + W);
  });

  test('both absent: void, no game recorded, new window', () => {
    const c = midSeries({ seriesMode: 'fixedCount', seriesGameCount: 5 });
    fireAt(c.t0 + W);
    expect(c.p.games).toHaveLength(1);
    expect(c.p.state).toBe('Ready');
    expect(c.p.absenceUntil).toBe(c.t0 + 2 * W);
    expect(tracked(c.p)).toBe(c.t0 + 2 * W);
  });

  test('one present: forfeit game to them, counted, new window; repeats', () => {
    const c = midSeries({ seriesMode: 'fixedCount', seriesGameCount: 9 });
    checkIn(c, c.p2, c.t0 + MIN);
    fireAt(c.t0 + W);
    expect(c.p.games).toHaveLength(2);
    expect(c.p.games[1]).toMatchObject({ winnerEntryId: c.p2, forfeit: true });
    expect(c.p.seriesScore).toEqual({ [c.p1]: 1, [c.p2]: 1 });
    expect(c.p.absenceUntil).toBe(c.t0 + 2 * W);
    expect(c.p.readyPlayers.size).toBe(0);
    // p2 stays present again -> another forfeit
    checkIn(c, c.p2, c.t0 + W + MIN);
    fireAt(c.t0 + 2 * W);
    expect(c.p.games).toHaveLength(3);
    expect(c.p.seriesScore[c.p2]).toBe(2);
  });

  test('present in a later window after a void: one-present rule applies from then', () => {
    const c = midSeries({ seriesMode: 'fixedCount', seriesGameCount: 9 });
    fireAt(c.t0 + W); // void
    checkIn(c, c.p1, c.t0 + W + MIN);
    fireAt(c.t0 + 2 * W);
    expect(c.p.games).toHaveLength(2);
    expect(c.p.games[1]).toMatchObject({ winnerEntryId: c.p1, forfeit: true });
  });

  test('boundary: nothing happens at W-1, resolves at W', () => {
    const c = midSeries({ seriesMode: 'fixedCount', seriesGameCount: 9 });
    checkIn(c, c.p2, c.t0 + MIN);
    fireAt(c.t0 + W - 1);
    expect(c.p.games).toHaveLength(1);
    fireAt(c.t0 + W);
    expect(c.p.games).toHaveLength(2);
  });

  test('both check in inside the window: game starts, no forfeit', () => {
    const c = midSeries({ seriesMode: 'fixedCount', seriesGameCount: 9 });
    checkIn(c, c.p1, c.t0 + MIN);
    checkIn(c, c.p2, c.t0 + 2 * MIN);
    expect(c.p.state).toBe('InProgress');
    fireAt(c.t0 + W + MIN);
    expect(c.p.games).toHaveLength(1);
  });

  test('a forfeit can finish the series (race to margin)', () => {
    const c = midSeries({ seriesMode: 'raceToMargin', seriesTargetScore: 2, seriesMargin: 1 });
    checkIn(c, c.p1, c.t0 + MIN);
    fireAt(c.t0 + W);
    expect(c.p.games).toHaveLength(2);
    expect(['Completed', 'Walkover']).toContain(c.p.state);
    expect(c.p.result.winnerEntryId).toBe(c.p1);
    expect(tracked(c.p)).toBeUndefined();
  });

  test('forfeit counts toward seriesGameCount (fixedCount completes)', () => {
    const c = midSeries({ seriesMode: 'fixedCount', seriesGameCount: 2 });
    checkIn(c, c.p1, c.t0 + MIN);
    fireAt(c.t0 + W);
    expect(c.p.state).toBe('Completed');
    expect(c.p.result.winnerEntryId).toBe(c.p1);
  });

  test('2-day pairing deadline stays the outer cap (not extended by windows)', () => {
    const c = midSeries({ seriesMode: 'fixedCount', seriesGameCount: 99 });
    const deadline = Date.parse(c.p.deadline);
    fireAt(c.t0 + W);
    expect(c.p.deadline).toBe(new Date(deadline).toISOString());
    const last = Math.floor((deadline - c.t0) / W) * W;
    fireAt(c.t0 + last);
    fireAt(deadline + 1);
    expect(['Walkover', 'DoubleNoShow', 'Ready']).toContain(c.p.state);
    expect(c.p.state === 'Ready' ? tracked(c.p) : undefined).toBeUndefined();
  });

  test('reload mid-series reopens a window', () => {
    const c = midSeries({ seriesMode: 'fixedCount', seriesGameCount: 5 });
    tournamentManager.tournaments.clear();
    tournamentManager.pairings.clear();
    tournamentManager.userTournamentMap.clear();
    tournamentManager.loadTournamentsFromDb();
    const p = tournamentManager.pairings.get(c.p.pairingId);
    expect(p.games).toHaveLength(1);
    expect(p.absenceUntil).toBeGreaterThan(Date.now());
  });
});
