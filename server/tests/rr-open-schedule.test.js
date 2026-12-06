'use strict';

/**
 * #550 — Round robin open schedule: every pair at start, no rounds, any
 * number of matches scheduled at once, clash + live-game guards, restore of
 * both open and legacy round mode. Same in-memory SQLite technique as
 * TournamentManager.test.js.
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
const roundRobin = require('../managers/tournament/pairing/roundRobin');
const database = require('../db/database');

const NOW = new Date('2027-03-10T08:00:00Z');
const END = '2027-03-20';
const END_ISO = '2027-03-20T23:59:59.999Z';
const HOUR = 3_600_000;

let seq = 0;
function user() {
  seq++;
  const u = { userId: `rr${seq}`, displayName: `P${seq}`, isGuest: false };
  database.createUser({ id: u.userId, username: `rruser${seq}`, passwordHash: 'x', displayName: u.displayName, createdAt: new Date().toISOString() });
  return u;
}

function reload() {
  tournamentManager.tournaments.clear();
  tournamentManager.pairings.clear();
  tournamentManager.userTournamentMap.clear();
  tournamentManager.loadTournamentsFromDb();
}

/** Default per_move 60 s -> estimated match = 120 moves x 30 s = 60 min. */
function started(n, ruleSet = { endsAt: END }) {
  const organizer = user();
  const tournament = tournamentManager.createTournament(organizer, { format: 'round_robin', ruleSet }).tournament;
  const players = Array.from({ length: n }, () => user());
  const entryIds = players.map((p) => tournamentManager.registerPlayer(p, tournament.tournamentId).entryId);
  const res = tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
  expect(res.error).toBeUndefined();
  const tid = tournament.tournamentId;
  const userOf = (entryId) => players[entryIds.indexOf(entryId)];
  const pairOf = (a, b) => tournamentManager.listPairings(tid).find((p) => !['DoubleNoShow'].includes(p.state)
    && ((p.player1EntryId === entryIds[a] && p.player2EntryId === entryIds[b]) || (p.player1EntryId === entryIds[b] && p.player2EntryId === entryIds[a])));
  return { organizer, tournament, tid, players, entryIds, userOf, pairOf };
}

function at(hoursFromNow) {
  return new Date(NOW.getTime() + 24 * HOUR + hoursFromNow * HOUR).toISOString();
}

function toReady(ctx, pairing, time) {
  const u1 = ctx.userOf(pairing.player1EntryId);
  const u2 = ctx.userOf(pairing.player2EntryId);
  expect(tournamentManager.reportPairingTime(u1.userId, ctx.tid, pairing.pairingId, time).error).toBeUndefined();
  expect(tournamentManager.confirmPairingTime(u2.userId, ctx.tid, pairing.pairingId).error).toBeUndefined();
}

function play(ctx, pairing, winnerEntryId, time = at(0)) {
  if (pairing.state === 'Negotiating') toReady(ctx, pairing, time);
  tournamentManager.markPairingReady(ctx.userOf(pairing.player1EntryId).userId, ctx.tid, pairing.pairingId);
  tournamentManager.markPairingReady(ctx.userOf(pairing.player2EntryId).userId, ctx.tid, pairing.pairingId);
  expect(pairing.state).toBe('InProgress');
  tournamentManager.recordPairingResult(ctx.tid, pairing.pairingId, winnerEntryId);
}

beforeEach(() => {
  jest.setSystemTime(NOW);
  tournamentManager.tournaments.clear();
  tournamentManager.pairings.clear();
  tournamentManager.userTournamentMap.clear();
});

afterEach(() => {
  for (const id of [...tournamentManager.pairings.keys()]) tournamentManager._teardownPairingTimer(id);
});

describe('roundRobin.generateAllPairs / estimateMatchMs', () => {
  test.each([[2, 1], [3, 3], [4, 6], [5, 10], [6, 15]])('%i players -> %i pairs, each once, no byes', (n, pairs) => {
    const ids = Array.from({ length: n }, (_, i) => `e${i}`);
    const all = roundRobin.generateAllPairs(ids);
    expect(all).toHaveLength(pairs);
    expect(all.every((p) => p.player2 !== null)).toBe(true);
    expect(new Set(all.map((p) => [p.player1, p.player2].sort().join('|'))).size).toBe(pairs);
  });

  test.each([
    ['per_move 60s', { timerMode: 'per_move', timerSeconds: 60, timerIncrementSeconds: 0, seriesMode: 'single' }, 60],
    ['per_game 600s', { timerMode: 'per_game', timerSeconds: 600, timerIncrementSeconds: 5, seriesMode: 'single' }, 20],
    ['blitz 300s+2', { timerMode: 'blitz', timerSeconds: 300, timerIncrementSeconds: 2, seriesMode: 'single' }, 14],
    ['blitz fixedCount 3', { timerMode: 'blitz', timerSeconds: 300, timerIncrementSeconds: 2, seriesMode: 'fixedCount', seriesGameCount: 3 }, 42],
    ['per_game race 2+1', { timerMode: 'per_game', timerSeconds: 300, seriesMode: 'raceToMargin', seriesTargetScore: 2, seriesMargin: 1 }, 30],
  ])('%s', (_n, rs, minutes) => {
    expect(roundRobin.estimateMatchMs(rs)).toBe(minutes * 60000);
  });
});

describe('#550 open round robin — start', () => {
  test('creates every pair at once, roundIndex null, deadline = end of the end day, one round row', () => {
    const ctx = started(4);
    const pairings = tournamentManager.listPairings(ctx.tid);
    expect(pairings).toHaveLength(6);
    expect(pairings.every((p) => p.state === 'Negotiating' && p.roundIndex === null && p.deadline === END_ISO)).toBe(true);
    expect(new Set(pairings.map((p) => p.roundId)).size).toBe(1);
    expect(database.getTournamentRounds(ctx.tid)).toHaveLength(1);
    const s = tournamentManager.serializeTournament(ctx.tournament);
    expect(s.scheduleMode).toBe('open');
    expect(s.totalRounds).toBeNull();
    expect(s.currentRoundIndex).toBeNull();
    expect(database.getTournamentById(ctx.tid).rule_set.scheduleMode).toBe('open');
  });

  test('3 players: no bye pairing, nobody gets a free point', () => {
    const ctx = started(3);
    const pairings = tournamentManager.listPairings(ctx.tid);
    expect(pairings).toHaveLength(3);
    expect(pairings.some((p) => p.player2EntryId === null)).toBe(false);
    expect(ctx.tournament.completedPairings).toHaveLength(0);
  });

  test('draft serializes as open; Swiss has no scheduleMode', () => {
    const organizer = user();
    const rr = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    const sw = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    expect(tournamentManager.serializeTournament(rr).scheduleMode).toBe('open');
    expect(tournamentManager.serializeTournament(sw).scheduleMode).toBeNull();
  });

  test('no end day: deadline = start + window x (N-1), so matches never share one short window', () => {
    const ctx = started(4, { schedulingWindowMs: 10 * HOUR });
    const expected = new Date(NOW.getTime() + 30 * HOUR).toISOString();
    expect(tournamentManager.listPairings(ctx.tid).every((p) => p.deadline === expected)).toBe(true);
  });

  test('refuses to start after the end day has passed (would expire every pair at once)', () => {
    jest.setSystemTime(new Date('2027-03-08T08:00:00Z')); // registration closes after the end day too
    const organizer = user();
    const t = tournamentManager.createTournament(organizer, { format: 'round_robin', ruleSet: { endsAt: '2027-03-09' } }).tournament;
    tournamentManager.registerPlayer(user(), t.tournamentId);
    tournamentManager.registerPlayer(user(), t.tournamentId);
    jest.setSystemTime(NOW);
    const res = tournamentManager.startTournament(organizer.userId, t.tournamentId);
    expect(res.code).toBe('TOURNAMENT_END_PASSED');
    expect(t.status).toBe('draft');
    expect(tournamentManager.listPairings(t.tournamentId)).toHaveLength(0);
  });

  test('the end day itself still starts', () => {
    jest.setSystemTime(new Date(`${END}T20:00:00Z`));
    const ctx = started(2);
    expect(ctx.tournament.status).toBe('active');
  });
});

describe('#550 open round robin — play in any order', () => {
  test('completes only when the last pair is terminal; ranks assigned', () => {
    const ctx = started(4);
    const order = [[2, 3], [0, 3], [1, 2], [0, 1], [1, 3]];
    for (const [a, b] of order) {
      play(ctx, ctx.pairOf(a, b), ctx.entryIds[Math.min(a, b)]);
      expect(ctx.tournament.status).toBe('active');
    }
    play(ctx, ctx.pairOf(0, 2), ctx.entryIds[0]);
    expect(ctx.tournament.status).toBe('completed');
    expect(ctx.tournament.completedPairings).toHaveLength(6);
    expect(ctx.tournament.entries.get(ctx.entryIds[0]).finalRank).toBe(1);
  });

  test('a player can have several matches agreed at once (no limit) when times do not clash', () => {
    const ctx = started(4);
    toReady(ctx, ctx.pairOf(0, 1), at(0));
    toReady(ctx, ctx.pairOf(0, 2), at(1)); // exactly one estimated match length later: no overlap
    toReady(ctx, ctx.pairOf(0, 3), at(5));
    expect([ctx.pairOf(0, 1), ctx.pairOf(0, 2), ctx.pairOf(0, 3)].every((p) => p.state === 'Ready')).toBe(true);
  });
});

describe('#550 open round robin — SCHEDULE_CONFLICT', () => {
  test('report of a time overlapping the reporter\'s Ready match is refused, with the window in the error', () => {
    const ctx = started(3);
    toReady(ctx, ctx.pairOf(0, 1), at(0));
    const p02 = ctx.pairOf(0, 2);
    const res = tournamentManager.reportPairingTime(ctx.players[0].userId, ctx.tid, p02.pairingId, at(0.5));
    expect(res.code).toBe('SCHEDULE_CONFLICT');
    expect(res.windowMinutes).toBe(60);
    expect(res.error).toContain('60 phút');
    expect(res.conflictPairingId).toBe(ctx.pairOf(0, 1).pairingId);
    expect(p02.state).toBe('Negotiating');
  });

  test('the opponent\'s schedule counts too, before as well as after the other match', () => {
    const ctx = started(3);
    toReady(ctx, ctx.pairOf(0, 1), at(2));
    // player 2 proposes to player 1 a time 30 min before player 1's agreed match
    const p12 = ctx.pairOf(1, 2);
    const res = tournamentManager.reportPairingTime(ctx.players[2].userId, ctx.tid, p12.pairingId, at(1.5));
    expect(res.code).toBe('SCHEDULE_CONFLICT');
  });

  test('a pending (Reported) time also blocks; confirm is checked as well', () => {
    const ctx = started(3);
    const p01 = ctx.pairOf(0, 1);
    const p02 = ctx.pairOf(0, 2);
    // both reported by the opponents before player 0 confirms either
    expect(tournamentManager.reportPairingTime(ctx.players[1].userId, ctx.tid, p01.pairingId, at(0)).error).toBeUndefined();
    const second = tournamentManager.reportPairingTime(ctx.players[2].userId, ctx.tid, p02.pairingId, at(0.25));
    expect(second.code).toBe('SCHEDULE_CONFLICT');
    // move p01 to Ready, then a clashing p02 report by someone else is still refused on confirm path
    expect(tournamentManager.confirmPairingTime(ctx.players[0].userId, ctx.tid, p01.pairingId).error).toBeUndefined();
    p02.state = 'Reported'; p02.proposedTime = at(0.25); p02.reportedBy = ctx.entryIds[2]; // simulate a report made before p01 was agreed
    const conf = tournamentManager.confirmPairingTime(ctx.players[0].userId, ctx.tid, p02.pairingId);
    expect(conf.code).toBe('SCHEDULE_CONFLICT');
    expect(p02.state).toBe('Reported');
  });

  test('unrelated players at the same time do not clash', () => {
    const ctx = started(4);
    toReady(ctx, ctx.pairOf(0, 1), at(0));
    toReady(ctx, ctx.pairOf(2, 3), at(0));
    expect(ctx.pairOf(2, 3).state).toBe('Ready');
  });

  test('legacy round mode never checks clashes', () => {
    const organizer = user();
    const t = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    t.ruleSet.scheduleMode = 'rounds';
    expect(tournamentManager._scheduleConflict(t, { pairingId: 'x', player1EntryId: 'a', player2EntryId: 'b' }, at(0))).toBeNull();
  });
});

describe('#550 open round robin — never two live games', () => {
  test('check-in refused while the caller has another InProgress match', () => {
    const ctx = started(3);
    const p01 = ctx.pairOf(0, 1);
    const p02 = ctx.pairOf(0, 2);
    toReady(ctx, p01, at(0));
    toReady(ctx, p02, at(1));
    tournamentManager.markPairingReady(ctx.players[0].userId, ctx.tid, p01.pairingId);
    tournamentManager.markPairingReady(ctx.players[1].userId, ctx.tid, p01.pairingId);
    expect(p01.state).toBe('InProgress');
    const res = tournamentManager.markPairingReady(ctx.players[0].userId, ctx.tid, p02.pairingId);
    expect(res.code).toBe('LIVE_GAME_CONFLICT');
    expect(p02.readyPlayers.size).toBe(0);
  });

  test('the second check-in is refused when the already-ready opponent is playing elsewhere', () => {
    const ctx = started(3);
    const p01 = ctx.pairOf(0, 1);
    const p02 = ctx.pairOf(0, 2);
    toReady(ctx, p01, at(0));
    toReady(ctx, p02, at(1));
    tournamentManager.markPairingReady(ctx.players[0].userId, ctx.tid, p01.pairingId); // 0 ready on 0-1 only
    tournamentManager.markPairingReady(ctx.players[0].userId, ctx.tid, p02.pairingId);
    tournamentManager.markPairingReady(ctx.players[2].userId, ctx.tid, p02.pairingId);
    expect(p02.state).toBe('InProgress');
    const res = tournamentManager.markPairingReady(ctx.players[1].userId, ctx.tid, p01.pairingId);
    expect(res.code).toBe('OPPONENT_IN_GAME');
    expect(p01.state).toBe('Ready');
    // once 0-2 ends, 1 can check in and the game starts
    tournamentManager.recordPairingResult(ctx.tid, p02.pairingId, ctx.entryIds[0]);
    expect(tournamentManager.markPairingReady(ctx.players[1].userId, ctx.tid, p01.pairingId).bothReady).toBe(true);
  });
});

describe('#550 open round robin — withdrawal, deadline, replay', () => {
  test('withdrawal decides every pending match of the entry at once; the rest go on', () => {
    const ctx = started(4);
    play(ctx, ctx.pairOf(0, 1), ctx.entryIds[0]);
    const res = tournamentManager.withdrawPlayer(ctx.players[0].userId, ctx.tid);
    expect(res.error).toBeUndefined();
    for (const b of [2, 3]) {
      const p = ctx.pairOf(0, b);
      expect(p.state).toBe('Walkover');
      expect(p.result).toMatchObject({ winnerEntryId: ctx.entryIds[b], reason: 'withdrawn' });
    }
    expect(ctx.pairOf(1, 2).state).toBe('Negotiating');
    expect(ctx.tournament.status).toBe('active');
  });

  test('at the end, unstarted pairs go through deadline resolution; a double no-show is void 0-0 (#553)', () => {
    const ctx = started(3);
    const p01 = ctx.pairOf(0, 1);
    const p02 = ctx.pairOf(0, 2);
    const p12 = ctx.pairOf(1, 2);
    toReady(ctx, p01, at(0));
    tournamentManager.markPairingReady(ctx.players[0].userId, ctx.tid, p01.pairingId);
    tournamentManager.markPairingReady(ctx.players[1].userId, ctx.tid, p01.pairingId); // live
    toReady(ctx, p02, at(2));
    jest.setSystemTime(new Date(at(2))); // #555: checks in at the agreed time -> keeps the walkover claim
    tournamentManager.markPairingReady(ctx.players[2].userId, ctx.tid, p02.pairingId); // only 2 shows up
    jest.setSystemTime(new Date('2027-03-21T00:00:01Z'));
    for (const p of [p01, p02, p12]) tournamentManager._handlePairingDeadline(p.pairingId, ctx.tid);
    expect(p01.state).toBe('InProgress');
    expect(p02.state).toBe('Walkover');
    expect(p02.result.winnerEntryId).toBe(ctx.entryIds[2]);
    // #553: at/after the end a double no-show is terminal — no replay, nobody scores
    expect(p12.state).toBe('DoubleNoShow');
    expect(p12.result).toEqual({ winnerEntryId: null, reason: 'end_date' });
    expect(tournamentManager.listPairings(ctx.tid).filter((p) => p.state === 'Negotiating')).toHaveLength(0);
    expect(ctx.tournament.completedPairings.some((c) => [c.player1, c.player2].sort().join() === [ctx.entryIds[1], ctx.entryIds[2]].sort().join())).toBe(false);
    tournamentManager.recordPairingResult(ctx.tid, p01.pairingId, ctx.entryIds[1]);
    expect(ctx.tournament.status).toBe('completed'); // finishes on time
    // standings: 0 beat by 1, 2 won by walkover; the void pair gives nobody points
    const rank = (k) => ctx.tournament.entries.get(ctx.entryIds[k]).finalRank;
    expect(rank(0)).toBeGreaterThan(rank(1));
    expect(rank(0)).toBeGreaterThan(rank(2));
  });

  test('a replay still open at the end is void 0-0 there too, not replayed again (#553)', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    tournamentManager._handlePairingDeadline(p.pairingId, ctx.tid); // early double no-show -> replay
    const replay = tournamentManager.listPairings(ctx.tid).find((x) => x.state === 'Negotiating');
    expect(replay.noShowCount).toBe(1);
    jest.setSystemTime(new Date(Date.parse(END_ISO) + 1));
    tournamentManager._handlePairingDeadline(replay.pairingId, ctx.tid);
    expect(replay.state).toBe('DoubleNoShow');
    expect(replay.result.reason).toBe('end_date');
    expect(tournamentManager.listPairings(ctx.tid).filter((x) => x.state === 'Negotiating')).toHaveLength(0);
    expect(ctx.tournament.status).toBe('completed');
  });

  test('no end day: the computed open deadline is the end for the #553 rule', () => {
    const ctx = started(2, {});
    const p = ctx.pairOf(0, 1);
    jest.setSystemTime(new Date(Date.parse(p.deadline) + 1));
    tournamentManager._handlePairingDeadline(p.pairingId, ctx.tid);
    expect(p.result.reason).toBe('end_date');
    expect(ctx.tournament.status).toBe('completed');
  });

  test('a replay before the end keeps the end day as its deadline', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    tournamentManager._handlePairingDeadline(p.pairingId, ctx.tid); // early double no-show (e.g. organizer test)
    const replay = tournamentManager.listPairings(ctx.tid).find((x) => x.state === 'Negotiating');
    expect(replay.deadline).toBe(END_ISO);
  });
});

describe('#550 restore', () => {
  test('open RR reloads open: no round numbers, no round count, and still completes on the last pair', () => {
    const ctx = started(3);
    play(ctx, ctx.pairOf(0, 1), ctx.entryIds[0]);
    reload();
    const t = tournamentManager.getTournament(ctx.tid);
    expect(t.ruleSet.scheduleMode).toBe('open');
    const pairings = tournamentManager.listPairings(ctx.tid);
    expect(pairings.every((p) => p.roundIndex === null)).toBe(true);
    const s = tournamentManager.serializeTournament(t);
    expect(s.scheduleMode).toBe('open');
    expect(s.totalRounds).toBeNull();
    const rctx = { ...ctx, tournament: t, pairOf: (a, b) => tournamentManager.listPairings(ctx.tid).find((p) => [p.player1EntryId, p.player2EntryId].sort().join() === [ctx.entryIds[a], ctx.entryIds[b]].sort().join()) };
    play(rctx, rctx.pairOf(1, 2), ctx.entryIds[1]);
    expect(t.status).toBe('active');
    play(rctx, rctx.pairOf(0, 2), ctx.entryIds[0]);
    expect(t.status).toBe('completed');
  });

  test('a started round robin without scheduleMode (pre-#550) reloads in round mode', () => {
    const organizer = user();
    const t = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    t.ruleSet.scheduleMode = 'rounds'; // in memory only, like a pre-#550 start: DB rule_set has no field
    const ps = [user(), user(), user(), user()];
    for (const p of ps) tournamentManager.registerPlayer(p, t.tournamentId);
    tournamentManager.startTournament(organizer.userId, t.tournamentId);
    expect(database.getTournamentById(t.tournamentId).rule_set.scheduleMode).toBeUndefined();
    reload();
    const r = tournamentManager.getTournament(t.tournamentId);
    const s = tournamentManager.serializeTournament(r);
    expect(s.scheduleMode).toBe('rounds');
    expect(s.totalRounds).toBe(3);
    expect(tournamentManager.listPairings(t.tournamentId)).toHaveLength(2); // round 1 only
  });

  test('a draft made before #550 (no scheduleMode) starts open after reload', () => {
    const organizer = user();
    const t = tournamentManager.createTournament(organizer, { format: 'round_robin', ruleSet: { endsAt: END } }).tournament;
    tournamentManager.registerPlayer(user(), t.tournamentId);
    tournamentManager.registerPlayer(user(), t.tournamentId);
    tournamentManager.registerPlayer(user(), t.tournamentId);
    reload();
    tournamentManager.startTournament(organizer.userId, t.tournamentId);
    expect(tournamentManager.listPairings(t.tournamentId)).toHaveLength(3);
    reload();
    expect(tournamentManager.getTournament(t.tournamentId).ruleSet.scheduleMode).toBe('open');
  });
});

describe('#554 open round robin — no-show at the agreed time + 30 min grace', () => {
  const tournamentState = require('../socket/tournamentState');
  const GRACE = 30 * 60_000;
  const tracked = (p) => tournamentState.pendingDeadlines.get(p.pairingId)?.deadline;
  const fireAt = (ms) => { jest.setSystemTime(new Date(ms)); tournamentState._sweep(); };

  test('confirming a time tracks agreed time + grace, not the end date', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    expect(tracked(p)).toBe(Date.parse(END_ISO));
    toReady(ctx, p, at(0));
    expect(tracked(p)).toBe(Date.parse(at(0)) + GRACE);
  });

  test('one checked in: nothing before grace ends, walkover right after', () => {
    const ctx = started(3);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    const ready = ctx.userOf(p.player1EntryId);
    jest.setSystemTime(new Date(at(0))); // #555: a check-in at the agreed time claims the walkover
    tournamentManager.markPairingReady(ready.userId, ctx.tid, p.pairingId);
    fireAt(Date.parse(at(0)) + GRACE - 1);
    expect(p.state).toBe('Ready');
    fireAt(Date.parse(at(0)) + GRACE);
    expect(p.state).toBe('Walkover');
    expect(p.result).toEqual({ winnerEntryId: p.player1EntryId, reason: 'walkover' });
    expect(ctx.tournament.completedPairings).toHaveLength(1);
    expect(ctx.tournament.status).toBe('active');
    expect(tracked(p)).toBeUndefined();
  });

  test('nobody checked in: void 0-0 at once, no replay, nobody scores', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    fireAt(Date.parse(at(0)) + GRACE);
    expect(p.state).toBe('DoubleNoShow');
    expect(p.result).toEqual({ winnerEntryId: null, reason: 'noshow_agreed_time' });
    expect(tournamentManager.listPairings(ctx.tid).filter((x) => x.state === 'Negotiating')).toHaveLength(0);
    expect(ctx.tournament.completedPairings).toHaveLength(0);
    expect(ctx.tournament.status).toBe('completed');
  });

  test('approved reschedule re-tracks the new time; the old time does not fire', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    const u1 = ctx.userOf(p.player1EntryId);
    expect(tournamentManager.requestPairingReschedule(u1.userId, ctx.tid, p.pairingId, at(5)).error).toBeUndefined();
    expect(tournamentManager.approvePairingReschedule(ctx.organizer.userId, ctx.tid, p.pairingId).error).toBeUndefined();
    expect(tracked(p)).toBe(Date.parse(at(5)) + GRACE);
    fireAt(Date.parse(at(0)) + GRACE);
    expect(p.state).toBe('Ready');
  });

  test('organizer-resolved dispute tracks the resolved time', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    const u1 = ctx.userOf(p.player1EntryId);
    const u2 = ctx.userOf(p.player2EntryId);
    tournamentManager.reportPairingTime(u1.userId, ctx.tid, p.pairingId, at(0));
    tournamentManager.disputePairingTime(u2.userId, ctx.tid, p.pairingId);
    expect(tournamentManager.organizerResolvePairing(ctx.organizer.userId, ctx.tid, p.pairingId, at(3)).error).toBeUndefined();
    expect(tracked(p)).toBe(Date.parse(at(3)) + GRACE);
  });

  test('mid-series Ready (old agreed time) is untouched by the rule', () => {
    const ctx = started(2, { endsAt: END, seriesMode: 'fixedCount', seriesGameCount: 3 });
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    jest.setSystemTime(new Date(Date.parse(at(0))));
    tournamentManager.markPairingReady(ctx.userOf(p.player1EntryId).userId, ctx.tid, p.pairingId);
    tournamentManager.markPairingReady(ctx.userOf(p.player2EntryId).userId, ctx.tid, p.pairingId);
    tournamentManager.recordPairingResult(ctx.tid, p.pairingId, p.player1EntryId);
    expect(p.state).toBe('Ready');
    expect(tracked(p)).toBe(p.absenceUntil); // #558: the between-games window is the earliest trigger
    fireAt(Date.parse(at(0)) + GRACE + 1);
    expect(p.state).toBe('Ready');
  });

  test('reload keeps the agreed-time trigger', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    tournamentState.pendingDeadlines.clear();
    reload();
    const r = tournamentManager.getPairing(p.pairingId);
    expect(tracked(r)).toBe(Date.parse(at(0)) + GRACE);
    fireAt(Date.parse(at(0)) + GRACE);
    expect(r.state).toBe('DoubleNoShow');
  });

  test('legacy round-mode round robin keeps the plain deadline', () => {
    const organizer = user();
    const t = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    t.ruleSet.scheduleMode = 'rounds';
    const ps = [user(), user()];
    for (const pl of ps) tournamentManager.registerPlayer(pl, t.tournamentId);
    tournamentManager.startTournament(organizer.userId, t.tournamentId);
    const p = tournamentManager.listPairings(t.tournamentId)[0];
    tournamentManager.reportPairingTime(ps[0].userId, t.tournamentId, p.pairingId, at(0));
    tournamentManager.confirmPairingTime(ps[1].userId, t.tournamentId, p.pairingId);
    expect(tracked(p)).toBe(Date.parse(p.deadline));
  });
});

describe('#555 a check-in lapses after 10 min; a check-in around the appointment keeps the walkover claim', () => {
  const tournamentState = require('../socket/tournamentState');
  const TTL = 10 * 60_000;
  const GRACE = 30 * 60_000;
  const tracked = (p) => tournamentState.pendingDeadlines.get(p.pairingId)?.deadline;
  const fireAt = (ms) => { jest.setSystemTime(new Date(ms)); tournamentState._sweep(); };
  const checkIn = (ctx, p, entryId, ms) => {
    jest.setSystemTime(new Date(ms));
    return tournamentManager.markPairingReady(ctx.userOf(entryId).userId, ctx.tid, p.pairingId);
  };

  test.each([
    ['lapsed (exactly TTL later): stays Ready, only the fresh one counts', TTL, 'Ready'],
    ['fresh (TTL - 1 ms later): game starts', TTL - 1, 'InProgress'],
  ])('%s', (_name, gap, state) => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    const t0 = Date.parse(at(0));
    checkIn(ctx, p, p.player1EntryId, t0);
    checkIn(ctx, p, p.player2EntryId, t0 + gap);
    expect(p.state).toBe(state);
    if (state === 'Ready') expect([...p.readyPlayers]).toEqual([p.player2EntryId]);
  });

  test('a stale check-in from days ago does not start a game', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    checkIn(ctx, p, p.player1EntryId, NOW.getTime());
    checkIn(ctx, p, p.player2EntryId, NOW.getTime() + 3 * 24 * HOUR);
    expect(p.state).toBe('Ready');
    expect(p.startedAt).toBeNull();
  });

  test('checking in again refreshes the TTL', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    const t0 = Date.parse(at(0));
    checkIn(ctx, p, p.player1EntryId, t0);
    checkIn(ctx, p, p.player1EntryId, t0 + 9 * 60_000);
    checkIn(ctx, p, p.player2EntryId, t0 + 15 * 60_000);
    expect(p.state).toBe('InProgress');
  });

  test('the sweep wakes at the lapse: drops the check-in, emits pairing_changed, does not decide the pair', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    checkIn(ctx, p, p.player1EntryId, NOW.getTime());
    expect(tracked(p)).toBe(NOW.getTime() + TTL);
    const changed = jest.fn();
    tournamentManager.on('pairing_changed', changed);
    try {
      fireAt(NOW.getTime() + TTL);
    } finally {
      tournamentManager.off('pairing_changed', changed);
    }
    expect(p.state).toBe('Ready');
    expect(p.readyPlayers.size).toBe(0);
    expect(changed).toHaveBeenCalledWith({ tournamentId: ctx.tid, pairingId: p.pairingId });
    expect(tracked(p)).toBe(Date.parse(at(0)) + GRACE);
  });

  test('a lapsed check-in made long before the appointment has no walkover claim', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    checkIn(ctx, p, p.player1EntryId, NOW.getTime());
    fireAt(Date.parse(at(0)) + GRACE);
    expect(p.state).toBe('DoubleNoShow');
    expect(p.result).toEqual({ winnerEntryId: null, reason: 'noshow_agreed_time' });
  });

  test('a check-in up to TTL before the appointment still claims', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    checkIn(ctx, p, p.player1EntryId, Date.parse(at(0)) - TTL);
    fireAt(Date.parse(at(0)) + GRACE);
    expect(p.state).toBe('Walkover');
    expect(p.result.winnerEntryId).toBe(p.player1EntryId);
  });

  test('both present in the window but never overlapping: double no-show, nobody wins', () => {
    const ctx = started(2);
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    const t0 = Date.parse(at(0));
    checkIn(ctx, p, p.player1EntryId, t0);
    checkIn(ctx, p, p.player2EntryId, t0 + 20 * 60_000);
    expect(p.state).toBe('Ready');
    fireAt(t0 + GRACE);
    expect(p.state).toBe('DoubleNoShow');
  });

  describe('#556 an approved reschedule drops claims made for the old time', () => {
    const rescheduled = (ctx, p) => {
      const t1 = Date.parse(at(0));
      checkIn(ctx, p, p.player1EntryId, t1); // A claims at the old time T1
      expect(p.presentInWindow.has(p.player1EntryId)).toBe(true);
      jest.setSystemTime(new Date(t1 + 60_000));
      expect(tournamentManager.requestPairingReschedule(ctx.userOf(p.player2EntryId).userId, ctx.tid, p.pairingId, at(5)).error).toBeUndefined();
      expect(tournamentManager.approvePairingReschedule(ctx.organizer.userId, ctx.tid, p.pairingId).error).toBeUndefined();
      return Date.parse(at(5));
    };

    test('only B checks in at the new time: walkover B', () => {
      const ctx = started(2);
      const p = ctx.pairOf(0, 1);
      toReady(ctx, p, at(0));
      const t2 = rescheduled(ctx, p);
      checkIn(ctx, p, p.player2EntryId, t2);
      fireAt(t2 + GRACE);
      expect(p.state).toBe('Walkover');
      expect(p.result.winnerEntryId).toBe(p.player2EntryId);
    });

    test('nobody checks in at the new time: double no-show, A gets nothing', () => {
      const ctx = started(2);
      const p = ctx.pairOf(0, 1);
      toReady(ctx, p, at(0));
      const t2 = rescheduled(ctx, p);
      fireAt(t2 + GRACE);
      expect(p.state).toBe('DoubleNoShow');
      expect(p.result.winnerEntryId).toBeNull();
    });
  });

  test('legacy round mode: a lapsed early check-in loses the deadline walkover', () => {
    const organizer = user();
    const t = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    t.ruleSet.scheduleMode = 'rounds';
    const ps = [user(), user()];
    for (const pl of ps) tournamentManager.registerPlayer(pl, t.tournamentId);
    tournamentManager.startTournament(organizer.userId, t.tournamentId);
    const p = tournamentManager.listPairings(t.tournamentId)[0];
    tournamentManager.reportPairingTime(ps[0].userId, t.tournamentId, p.pairingId, at(0));
    tournamentManager.confirmPairingTime(ps[1].userId, t.tournamentId, p.pairingId);
    tournamentManager.markPairingReady(ps[0].userId, t.tournamentId, p.pairingId); // 24 h early
    jest.setSystemTime(new Date(Date.parse(p.deadline)));
    tournamentManager._handlePairingDeadline(p.pairingId, t.tournamentId);
    expect(p.state).toBe('DoubleNoShow');
    expect(p.result.reason).toBe('void_replay');
  });

  test('mid-series: anchored at re-entering Ready — present then lapsed still wins the series walkover', () => {
    const ctx = started(2, { endsAt: END, seriesMode: 'fixedCount', seriesGameCount: 3 });
    const p = ctx.pairOf(0, 1);
    toReady(ctx, p, at(0));
    const t0 = Date.parse(at(0));
    checkIn(ctx, p, p.player1EntryId, t0);
    checkIn(ctx, p, p.player2EntryId, t0);
    jest.setSystemTime(new Date(t0 + HOUR));
    tournamentManager.recordPairingResult(ctx.tid, p.pairingId, p.player1EntryId);
    expect(p.state).toBe('Ready');
    checkIn(ctx, p, p.player2EntryId, t0 + HOUR + 60_000);
    fireAt(t0 + HOUR + 60_000 + TTL); // B's check-in lapses
    expect(p.state).toBe('Ready');
    expect(p.readyPlayers.size).toBe(0);
    fireAt(Date.parse(p.deadline));
    expect(p.state).toBe('Walkover');
    expect(p.result.winnerEntryId).toBe(p.player2EntryId);
  });
});
