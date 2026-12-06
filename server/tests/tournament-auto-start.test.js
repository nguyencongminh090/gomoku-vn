'use strict';

/** Scheduled tournament start time: ISO timestamp validation, manual-start gate, auto-start & auto-cancel on sweep, reload. */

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

const T0 = new Date('2027-06-15T10:00:00.000Z').getTime();
const MIN = 60_000;
let seq = 0;
let clock = T0;

function user() {
  seq++;
  const u = { userId: `as${seq}`, displayName: `AS${seq}`, isGuest: false };
  database.createUser({ id: u.userId, username: `asuser${seq}`, passwordHash: 'x', displayName: u.displayName, createdAt: new Date(clock).toISOString() });
  return u;
}

function setNow(ms) {
  clock = ms;
  jest.setSystemTime(new Date(clock));
}

function advance(ms) {
  setNow(clock + ms);
  tournamentState._sweep();
}

function reload() {
  tournamentManager.tournaments.clear();
  tournamentManager.pairings.clear();
  tournamentManager.userTournamentMap.clear();
  tournamentState.pendingDeadlines.clear();
  tournamentState.pendingStarts.clear();
  tournamentManager.loadTournamentsFromDb();
}

beforeEach(() => {
  setNow(T0);
  tournamentManager.tournaments.clear();
  tournamentManager.pairings.clear();
  tournamentManager.userTournamentMap.clear();
  tournamentState.pendingDeadlines.clear();
  tournamentState.pendingStarts.clear();
});

afterAll(() => {
  tournamentState.shutdown();
  jest.useRealTimers();
});

describe('startsAt validation (ISO datetime + legacy day)', () => {
  test.each([
    [{ startsAt: '2027-06-15T12:30:00.000Z' }, '2027-06-15T12:30:00.000Z', null, true],
    [{ startsAt: '2027-06-15T19:30+07:00' }, '2027-06-15T12:30:00.000Z', null, true],
    [{ startsAt: '2027-06-15T12:30:00Z', endsAt: '2027-06-15' }, '2027-06-15T12:30:00.000Z', '2027-06-15', true],
    [{ startsAt: '2027-06-15T12:30:00Z', endsAt: '2027-06-14' }, '2027-06-15T12:30:00.000Z', null, true],
    [{ startsAt: '2027-06-15' }, '2027-06-15', null, false],
    [{ startsAt: '2027-06-15T12:30' }, null, null, false],           // missing timezone
    [{ startsAt: '2026-02-29T10:00:00Z' }, null, null, false],       // impossible date
    [{ startsAt: '2027-06-15T25:00:00Z' }, null, null, false],       // invalid hour
  ])('normalizes %j → startsAt=%s endsAt=%s tracked=%s', (ruleSet, expectedStartsAt, expectedEndsAt, tracked) => {
    const { tournament } = tournamentManager.createTournament(user(), { format: 'swiss', ruleSet });
    expect(tournament.ruleSet.startsAt).toBe(expectedStartsAt);
    expect(tournament.ruleSet.endsAt).toBe(expectedEndsAt);
    expect(tournamentState.pendingStarts.has(tournament.tournamentId)).toBe(tracked);
  });
});

describe('manual start gate & auto-start on sweep', () => {
  test('blocks manual start before startsAt timestamp and auto-starts when time arrives', () => {
    const org = user();
    const p1 = user();
    const p2 = user();
    const startsAt = new Date(T0 + 30 * MIN).toISOString();
    const { tournament } = tournamentManager.createTournament(org, { format: 'swiss', ruleSet: { startsAt } });
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);

    // 1 ms before start: manual start blocked, sweep does nothing
    setNow(T0 + 30 * MIN - 1);
    expect(tournamentManager.startTournament(org.userId, tournament.tournamentId).code).toBe('TOURNAMENT_NOT_YET');
    tournamentState._sweep();
    expect(tournament.status).toBe('draft');
    expect(tournamentState.pendingStarts.has(tournament.tournamentId)).toBe(true);

    // Exact start time: sweep auto-starts, creates pairings, emits tournament_started, untracks
    const started = jest.fn();
    tournamentManager.once('tournament_started', started);
    advance(1);

    expect(tournament.status).toBe('active');
    expect(started).toHaveBeenCalledWith(tournament.tournamentId);
    expect(tournamentManager.listPairings(tournament.tournamentId).length).toBe(1);
    expect(tournamentState.pendingStarts.has(tournament.tournamentId)).toBe(false);
    expect(database.getTournamentById(tournament.tournamentId).status).toBe('active');
  });

  test('auto-start in autoQueue mode assigns initial matches immediately', () => {
    const org = user();
    const p1 = user();
    const p2 = user();
    const startsAt = new Date(T0 + 10 * MIN).toISOString();
    const { tournament } = tournamentManager.createTournament(org, {
      format: 'round_robin',
      ruleSet: { playMode: 'autoQueue', startsAt },
    });
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);

    advance(10 * MIN);
    expect(tournament.status).toBe('active');
    const pairings = tournamentManager.listPairings(tournament.tournamentId);
    expect(pairings).toHaveLength(1);
    expect(pairings[0].state).toBe('Ready');
  });

  test('auto-cancels when time arrives with fewer than 2 players', () => {
    const org = user();
    const p1 = user();
    const startsAt = new Date(T0 + 5 * MIN).toISOString();
    const { tournament } = tournamentManager.createTournament(org, { format: 'swiss', ruleSet: { startsAt } });
    tournamentManager.registerPlayer(p1, tournament.tournamentId);

    const cancelled = jest.fn();
    tournamentManager.once('tournament_cancelled', cancelled);
    advance(5 * MIN);

    expect(tournament.status).toBe('cancelled');
    expect(tournament.cancelReason).toBe('Không đủ người chơi khi tới giờ bắt đầu.');
    expect(cancelled).toHaveBeenCalledWith({ tournamentId: tournament.tournamentId, cancelledLivePairingIds: [] });
    expect(tournamentState.pendingStarts.has(tournament.tournamentId)).toBe(false);
    const dbRow = database.getTournamentById(tournament.tournamentId);
    expect(dbRow.status).toBe('cancelled');
    expect(dbRow.cancel_reason).toBe('Không đủ người chơi khi tới giờ bắt đầu.');
  });

  test('auto-cancels team tournament when time arrives without 2 full teams', () => {
    const org = user();
    const startsAt = new Date(T0 + 5 * MIN).toISOString();
    const { tournament } = tournamentManager.createTournament(org, {
      format: 'team',
      ruleSet: { startsAt, boardCount: 3, teamRounds: 2 },
    });

    advance(5 * MIN);
    expect(tournament.status).toBe('cancelled');
    expect(tournament.cancelReason).toBe('Không đủ đội khi tới giờ bắt đầu.');
  });

  test('organizer cancelling before startsAt untracks scheduled start', () => {
    const org = user();
    const startsAt = new Date(T0 + 15 * MIN).toISOString();
    const { tournament } = tournamentManager.createTournament(org, { format: 'swiss', ruleSet: { startsAt } });
    expect(tournamentState.pendingStarts.has(tournament.tournamentId)).toBe(true);

    tournamentManager.cancelTournament(org.userId, tournament.tournamentId, 'manual');
    expect(tournamentState.pendingStarts.has(tournament.tournamentId)).toBe(false);

    advance(15 * MIN);
    expect(tournament.status).toBe('cancelled');
    expect(tournament.cancelReason).toBe('manual');
  });

  test('scheduled start survives server reload from DB and fires on next sweep', () => {
    const org = user();
    const p1 = user();
    const p2 = user();
    const startsAt = new Date(T0 + 20 * MIN).toISOString();
    const { tournament } = tournamentManager.createTournament(org, { format: 'swiss', ruleSet: { startsAt } });
    const dayOnly = tournamentManager.createTournament(org, { format: 'swiss', ruleSet: { startsAt: '2027-06-15' } }).tournament;
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);

    // Simulate server restart while offline past startsAt
    setNow(T0 + 25 * MIN);
    reload();

    expect(tournamentState.pendingStarts.has(tournament.tournamentId)).toBe(true);
    expect(tournamentState.pendingStarts.has(dayOnly.tournamentId)).toBe(false);

    tournamentState._sweep();
    expect(tournamentManager.getTournament(tournament.tournamentId).status).toBe('active');
    expect(tournamentManager.getTournament(dayOnly.tournamentId).status).toBe('draft');
  });
});
