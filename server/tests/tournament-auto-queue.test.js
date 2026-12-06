'use strict';

/** #561 — auto-queue mode: the server assigns matches to free players (no appointment). */

jest.useFakeTimers();

jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() {
    return new Actual(':memory:');
  };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const config = require('../config');
const tournamentManager = require('../managers/tournament/TournamentManager');
const tournamentState = require('../socket/tournamentState');
const database = require('../db/database');

const NOW = new Date('2027-04-10T08:00:00Z');
const MIN = 60_000;
const GRACE = config.AUTO_QUEUE_GRACE_MS;
let seq = 0;
let clock = NOW.getTime();

function user() {
  seq++;
  const u = { userId: `aq${seq}`, displayName: `AQ${seq}`, isGuest: false };
  database.createUser({ id: u.userId, username: `aquser${seq}`, passwordHash: 'x', displayName: u.displayName, createdAt: new Date().toISOString() });
  return u;
}

/** Advance the fake clock (1 ms minimum, so endedAt values are ordered) and run the deadline sweep. */
function advance(ms = 1) {
  clock += ms;
  jest.setSystemTime(new Date(clock));
  tournamentState._sweep();
}

/** Move the clock without running the sweep (server down). */
function jump(ms) {
  clock += ms;
  jest.setSystemTime(new Date(clock));
}

function reload() {
  tournamentManager.tournaments.clear();
  tournamentManager.pairings.clear();
  tournamentManager.userTournamentMap.clear();
  tournamentState.pendingDeadlines.clear();
  tournamentManager.loadTournamentsFromDb();
}

/** Create + register n players + start. Returns helpers keyed by seed (1-based). */
function startAuto(format, n, ruleSet = {}) {
  clock = NOW.getTime();
  jest.setSystemTime(NOW);
  const organizer = user();
  const t = tournamentManager.createTournament(organizer, { format, ruleSet: { playMode: 'autoQueue', ...ruleSet } }).tournament;
  const players = Array.from({ length: n }, () => user());
  const entryIds = players.map((p) => tournamentManager.registerPlayer(p, t.tournamentId).entryId);
  const assigned = [];
  const onAssigned = (e) => { if (e.tournamentId === t.tournamentId) assigned.push(e.pairingId); };
  tournamentManager.on('pairing_assigned', onAssigned);
  const r = tournamentManager.startTournament(organizer.userId, t.tournamentId);
  expect(r.error).toBeUndefined();
  const tid = t.tournamentId;
  const seedOf = (entryId) => entryIds.indexOf(entryId) + 1;
  const userOf = (entryId) => players[entryIds.indexOf(entryId)];
  const pairings = () => tournamentManager.listPairings(tid);
  const ready = () => pairings().filter((p) => p.state === 'Ready');
  /** Ready pairings as sorted "a-b" seed strings. */
  const readyPairs = () => ready().map((p) => [seedOf(p.player1EntryId), seedOf(p.player2EntryId)].sort((a, b) => a - b).join('-')).sort();
  const pairingOf = (a, b) => ready().find((p) => {
    const s = [seedOf(p.player1EntryId), seedOf(p.player2EntryId)];
    return s.includes(a) && s.includes(b);
  });
  const checkIn = (seed, p) => tournamentManager.markPairingReady(players[seed - 1].userId, tid, p.pairingId);
  /** Both check in, then `winnerSeed` wins (or 'draw'). */
  const play = (a, b, winnerSeed = a) => {
    const p = pairingOf(a, b);
    expect(p).toBeDefined();
    checkIn(a, p);
    expect(checkIn(b, p).bothReady).toBe(true);
    advance();
    const r2 = tournamentManager.recordPairingResult(tid, p.pairingId, winnerSeed === 'draw' ? 'draw' : entryIds[winnerSeed - 1]);
    expect(r2.error).toBeUndefined();
    return p;
  };
  const cleanup = () => tournamentManager.off('pairing_assigned', onAssigned);
  return { organizer, tid, players, entryIds, seedOf, userOf, pairings, ready, readyPairs, pairingOf, checkIn, play, assigned, cleanup, t: () => tournamentManager.getTournament(tid) };
}

/** Invariant: nobody holds two Ready/InProgress matches at once. */
function expectOneLiveMatchPerPlayer(ctx) {
  const seen = new Map();
  for (const p of ctx.pairings()) {
    if (p.state !== 'Ready' && p.state !== 'InProgress') continue;
    for (const e of [p.player1EntryId, p.player2EntryId]) {
      expect(seen.has(e)).toBe(false);
      seen.set(e, p.pairingId);
    }
  }
}

let ctx;
afterEach(() => {
  if (ctx) ctx.cleanup();
  ctx = null;
  // Shared singleton: drop this test's tournaments so a later sweep never fires their deadlines.
  tournamentManager.tournaments.clear();
  tournamentManager.pairings.clear();
  tournamentManager.userTournamentMap.clear();
  tournamentState.pendingDeadlines.clear();
});

describe('#561 ruleSet.playMode', () => {
  const v = (rs, format = 'round_robin') => tournamentManager._validateRuleSet(rs, format);

  test('allowlisted: autoQueue kept, anything else -> scheduled', () => {
    expect(v({ playMode: 'autoQueue' }).playMode).toBe('autoQueue');
    expect(v({ playMode: 'autoQueue' }, 'swiss').playMode).toBe('autoQueue');
    expect(v({ playMode: 'autoQueue' }, 'double_elim').playMode).toBe('autoQueue');
    expect(v({}).playMode).toBe('scheduled');
    expect(v({ playMode: 'open' }).playMode).toBe('scheduled');
    expect(v({ playMode: 'AUTOQUEUE' }).playMode).toBe('scheduled');
  });

  test('team is always scheduled', () => {
    expect(v({ playMode: 'autoQueue' }, 'team').playMode).toBe('scheduled');
  });

  test('auto mode drops the end date; scheduled keeps it', () => {
    expect(v({ playMode: 'autoQueue', endsAt: '2027-05-01' }).endsAt).toBeNull();
    expect(v({ playMode: 'scheduled', endsAt: '2027-05-01' }).endsAt).toBe('2027-05-01');
  });

  test('the list summary carries the play mode (list register confirm)', () => {
    ctx = startAuto('round_robin', 2);
    expect(tournamentManager.listTournaments().find((x) => x.tournamentId === ctx.tid).playMode).toBe('autoQueue');
  });

  test('persisted: survives a reload', () => {
    ctx = startAuto('round_robin', 2);
    reload();
    expect(tournamentManager.getTournament(ctx.tid).ruleSet.playMode).toBe('autoQueue');
  });
});

describe('#561 round robin auto-queue', () => {
  test('start assigns every free pair at once, by seed', () => {
    ctx = startAuto('round_robin', 4);
    expect(ctx.readyPairs()).toEqual(['1-2', '3-4']);
    expect(ctx.assigned).toHaveLength(2);
    for (const p of ctx.ready()) expect(p.agreedTime).toBe(NOW.toISOString());
    expect(ctx.pairings().filter((p) => p.state === 'Negotiating')).toHaveLength(4);
    expectOneLiveMatchPerPlayer(ctx);
  });

  test('chains: a finished pair is re-assigned as soon as both sides are free', () => {
    ctx = startAuto('round_robin', 4);
    ctx.play(1, 2);
    // 1 and 2 are free, but their only unplayed opponents (3, 4) are still busy.
    expect(ctx.readyPairs()).toEqual(['3-4']);
    ctx.play(3, 4);
    // 1/2 waited longest -> served first; 1 takes the first free opponent in the same order.
    expect(ctx.readyPairs()).toEqual(['1-3', '2-4']);
    expectOneLiveMatchPerPlayer(ctx);
    ctx.play(1, 3);
    ctx.play(2, 4);
    expect(ctx.readyPairs()).toEqual(['1-4', '2-3']);
    ctx.play(1, 4);
    ctx.play(2, 3);
    expect(ctx.t().status).toBe('completed');
  });

  test('odd count: no bye, the player without a free opponent waits', () => {
    ctx = startAuto('round_robin', 3);
    expect(ctx.readyPairs()).toEqual(['1-2']);
    ctx.play(1, 2);
    // 3 never played -> first; first free opponent in order is 1 (seed tie-break).
    expect(ctx.readyPairs()).toEqual(['1-3']);
    ctx.play(1, 3);
    expect(ctx.readyPairs()).toEqual(['2-3']);
  });

  test('report time and reschedule are refused', () => {
    ctx = startAuto('round_robin', 4);
    const neg = ctx.pairings().find((p) => p.state === 'Negotiating');
    const r = tournamentManager.reportPairingTime(ctx.userOf(neg.player1EntryId).userId, ctx.tid, neg.pairingId, new Date(clock + 60 * MIN).toISOString());
    expect(r.code).toBe('AUTO_QUEUE_NO_SCHEDULING');
    const rd = ctx.pairingOf(1, 2);
    const r2 = tournamentManager.requestPairingReschedule(ctx.players[0].userId, ctx.tid, rd.pairingId, new Date(clock + 60 * MIN).toISOString());
    expect(r2.code).toBe('AUTO_QUEUE_NO_SCHEDULING');
  });

  test('no-show: one checked in -> walkover at assignment + grace, then the queue moves on', () => {
    ctx = startAuto('round_robin', 4);
    const p12 = ctx.pairingOf(1, 2);
    ctx.checkIn(1, p12);
    ctx.play(3, 4);
    advance(GRACE - 2);
    expect(tournamentManager.getPairing(p12.pairingId).state).toBe('Ready');
    advance(1);
    const after = tournamentManager.getPairing(p12.pairingId);
    expect(after.state).toBe('Walkover');
    expect(after.result).toEqual({ winnerEntryId: ctx.entryIds[0], reason: 'walkover' });
    expect(ctx.readyPairs()).toEqual(['1-3', '2-4']);
  });

  test('double no-show -> void 0-0, never a replay (would loop)', () => {
    ctx = startAuto('round_robin', 4);
    const before = ctx.pairings().length;
    const p12 = ctx.pairingOf(1, 2);
    advance(GRACE);
    const after = tournamentManager.getPairing(p12.pairingId);
    expect(after.state).toBe('DoubleNoShow');
    expect(after.result.reason).toBe('noshow_agreed_time');
    expect(ctx.pairings()).toHaveLength(before);
    // Both pairs voided at once: everyone free, next pairs assigned.
    expect(ctx.readyPairs()).toEqual(['1-3', '2-4']);
  });

  test('a check-in lapsing at the TTL keeps the walkover claim made after assignment', () => {
    ctx = startAuto('round_robin', 2);
    const p = ctx.pairingOf(1, 2);
    ctx.checkIn(1, p);
    advance(GRACE);
    expect(tournamentManager.getPairing(p.pairingId).state).toBe('Walkover');
    expect(tournamentManager.getPairing(p.pairingId).result.winnerEntryId).toBe(ctx.entryIds[0]);
  });

  test('two consecutive no-shows -> auto-withdraw, remaining pairs forfeited', () => {
    ctx = startAuto('round_robin', 4);
    const withdrawn = [];
    const onW = (e) => withdrawn.push(e.entryId);
    tournamentManager.on('player_withdrawn', onW);
    try {
      ctx.checkIn(1, ctx.pairingOf(1, 2)); // 2 never shows
      ctx.play(3, 4);
      advance(GRACE); // 1-2 walkover to 1 (streak 1 for 2)
      expect(ctx.readyPairs()).toEqual(['1-3', '2-4']);
      expect(ctx.t().entries.get(ctx.entryIds[1]).withdrawn).toBe(false);
      ctx.play(1, 3);
      ctx.checkIn(4, ctx.pairingOf(2, 4)); // 2 absent again
      advance(GRACE);
      const e2 = ctx.entryIds[1];
      expect(ctx.t().entries.get(e2).withdrawn).toBe(true);
      expect(withdrawn).toEqual([e2]);
      const p23 = ctx.pairings().find((p) => [p.player1EntryId, p.player2EntryId].includes(e2) && [p.player1EntryId, p.player2EntryId].includes(ctx.entryIds[2]));
      expect(p23.state).toBe('Walkover');
      expect(p23.result.reason).toBe('withdrawn');
      // 2 is never handed another match.
      expect(ctx.ready().some((p) => p.player1EntryId === e2 || p.player2EntryId === e2)).toBe(false);
      expect(ctx.readyPairs()).toEqual(['1-4']);
    } finally {
      tournamentManager.off('player_withdrawn', onW);
    }
  });

  test('a no-show followed by a played match resets the streak', () => {
    ctx = startAuto('round_robin', 4);
    ctx.checkIn(1, ctx.pairingOf(1, 2));
    ctx.play(3, 4);
    advance(GRACE); // 2 absent once
    ctx.play(2, 4); // 2 plays
    ctx.play(1, 3);
    ctx.checkIn(3, ctx.pairingOf(2, 3)); // absent again: streak 1, not 2
    advance(GRACE);
    expect(ctx.t().entries.get(ctx.entryIds[1]).withdrawn).toBe(false);
  });

  test('withdrawal mid-assignment frees the opponent for the next match', () => {
    ctx = startAuto('round_robin', 4);
    ctx.play(3, 4);
    const r = tournamentManager.withdrawPlayer(ctx.players[1].userId, ctx.tid);
    expect(r.error).toBeUndefined();
    expect(tournamentManager.getPairing(ctx.pairings().find((p) => p.result?.reason === 'withdrawn').pairingId).state).toBe('Walkover');
    // 1 is free at once; 3 and 4 too: same last end time, 1 has played the fewest.
    expect(ctx.readyPairs()).toEqual(['1-3']);
    expectOneLiveMatchPerPlayer(ctx);
  });

  test('restart: same Ready pairs, grace re-anchored to the reload (downtime is no no-show)', () => {
    ctx = startAuto('round_robin', 4);
    const before = ctx.ready().map((p) => p.pairingId).sort();
    jump(GRACE + 5 * MIN); // server down through the whole grace: no sweep ran
    reload();
    const after = ctx.ready();
    expect(after.map((p) => p.pairingId).sort()).toEqual(before);
    for (const p of after) expect(p.agreedTime).toBe(new Date(clock).toISOString());
    advance(GRACE - 1);
    expect(ctx.readyPairs()).toEqual(['1-2', '3-4']);
    advance(1);
    expect(ctx.pairings().filter((p) => p.state === 'DoubleNoShow')).toHaveLength(2);
  });

  test('restart: the queue order is rebuilt from persisted rows only', () => {
    ctx = startAuto('round_robin', 4);
    ctx.play(1, 2);
    // Simulate a crash before the pass that would have assigned anything after 3-4 ends:
    // finish 3-4, then wipe 1-3/2-4's Ready state back to Negotiating in DB as if never assigned.
    ctx.play(3, 4);
    const expected = ctx.readyPairs();
    for (const p of ctx.ready()) {
      p.state = 'Negotiating';
      p.agreedTime = null;
      database.savePairing(p);
    }
    reload();
    expect(ctx.readyPairs()).toEqual(expected);
  });

  test('restart during a first game: assigned again with a fresh grace', () => {
    ctx = startAuto('round_robin', 2);
    const p = ctx.pairingOf(1, 2);
    ctx.checkIn(1, p);
    ctx.checkIn(2, p);
    expect(tournamentManager.getPairing(p.pairingId).state).toBe('InProgress');
    jump(30 * MIN);
    reload();
    const h = tournamentManager.getPairing(p.pairingId);
    expect(h.state).toBe('Ready');
    expect(h.startedAt).toBeNull();
    expect(h.agreedTime).toBe(new Date(clock).toISOString());
    expect(tournamentManager._agreedTimeNoShowAt(tournamentManager.getTournament(ctx.tid), h)).toBe(clock + GRACE);
  });

  test('pendingAssignmentsFor: the assigned match until the player checks in', () => {
    ctx = startAuto('round_robin', 2);
    const p = ctx.pairingOf(1, 2);
    const pend = tournamentManager.pendingAssignmentsFor(ctx.players[0].userId);
    expect(pend).toEqual([{
      tournamentId: ctx.tid,
      tournamentName: ctx.t().name,
      pairingId: p.pairingId,
      opponentName: ctx.players[1].displayName,
      noShowAt: clock + GRACE,
    }]);
    ctx.checkIn(1, p);
    expect(tournamentManager.pendingAssignmentsFor(ctx.players[0].userId)).toEqual([]);
    expect(tournamentManager.pendingAssignmentsFor(ctx.players[1].userId)).toHaveLength(1);
  });

  test('scheduled round robin is unchanged: nothing assigned at start', () => {
    clock = NOW.getTime();
    jest.setSystemTime(NOW);
    const organizer = user();
    const t = tournamentManager.createTournament(organizer, { format: 'round_robin', ruleSet: {} }).tournament;
    for (let i = 0; i < 4; i++) tournamentManager.registerPlayer(user(), t.tournamentId);
    tournamentManager.startTournament(organizer.userId, t.tournamentId);
    expect(tournamentManager.listPairings(t.tournamentId).every((p) => p.state === 'Negotiating')).toBe(true);
  });
});

describe('#561 swiss auto-queue', () => {
  const seedsOf = (c, p) => [c.seedOf(p.player1EntryId), c.seedOf(p.player2EntryId)];
  /** Play every Ready pairing of the current round; the lower seed wins. */
  const playRound = (c) => {
    for (const p of c.ready()) {
      const [a, b] = seedsOf(c, p);
      c.play(a, b, Math.min(a, b));
    }
  };

  test('round start assigns every non-bye pairing at once', () => {
    ctx = startAuto('swiss', 4);
    expect(ctx.ready()).toHaveLength(2);
    expect(ctx.pairings().filter((p) => p.state === 'Negotiating')).toHaveLength(0);
    for (const p of ctx.ready()) {
      expect(p.agreedTime).toBe(NOW.toISOString());
      expect(p.roundIndex).toBe(1);
    }
    expectOneLiveMatchPerPlayer(ctx);
  });

  test('odd count keeps the swiss bye', () => {
    ctx = startAuto('swiss', 5);
    const byes = ctx.pairings().filter((p) => p.player2EntryId === null);
    expect(byes).toHaveLength(1);
    expect(byes[0].state).toBe('Completed');
    expect(ctx.ready()).toHaveLength(2);
  });

  test('round gate unchanged: the next round is assigned only when the round is done', () => {
    ctx = startAuto('swiss', 4);
    const [first, second] = ctx.ready();
    const [a, b] = seedsOf(ctx, first);
    ctx.play(a, b, Math.min(a, b));
    // The finished pair waits for the other match: no round-2 pairing yet.
    expect(ctx.ready().map((p) => p.pairingId)).toEqual([second.pairingId]);
    expect(ctx.t().currentRoundIndex).toBe(1);
    const [c, d] = seedsOf(ctx, second);
    ctx.play(c, d, Math.min(c, d));
    expect(ctx.t().currentRoundIndex).toBe(2);
    const r2 = ctx.ready();
    expect(r2).toHaveLength(2);
    for (const p of r2) expect(p.roundIndex).toBe(2);
    playRound(ctx);
    expect(ctx.t().status).toBe('completed');
  });

  test('no-shows: walkover and double no-show both close the round, no replay', () => {
    ctx = startAuto('swiss', 4);
    const [p1, p2] = ctx.ready();
    ctx.checkIn(ctx.seedOf(p1.player1EntryId), p1);
    const count = ctx.pairings().length;
    advance(GRACE);
    expect(tournamentManager.getPairing(p1.pairingId).state).toBe('Walkover');
    expect(tournamentManager.getPairing(p2.pairingId).state).toBe('DoubleNoShow');
    expect(tournamentManager.getPairing(p2.pairingId).result.reason).toBe('noshow_agreed_time');
    // Round 2 created (2 new pairings), no replay of p2.
    expect(ctx.pairings()).toHaveLength(count + 2);
    expect(ctx.t().currentRoundIndex).toBe(2);
    expect(ctx.ready()).toHaveLength(2);
  });

  test('outer pairing deadline in auto mode voids instead of replaying', () => {
    ctx = startAuto('swiss', 2);
    const p = ctx.ready()[0];
    // A pairing that never got assigned (defensive path) reaching its outer deadline.
    p.state = 'Negotiating';
    p.agreedTime = null;
    jump(config.DEFAULT_SCHEDULING_WINDOW_MS + 1);
    const count = ctx.pairings().length;
    tournamentManager._handlePairingDeadline(p.pairingId, ctx.tid);
    expect(p.state).toBe('DoubleNoShow');
    expect(p.result.reason).toBe('end_date');
    expect(ctx.pairings()).toHaveLength(count);
    expect(ctx.t().status).toBe('completed');
  });
});

describe('#561 double elimination auto-queue', () => {
  const seedsOf = (c, p) => [c.seedOf(p.player1EntryId), c.seedOf(p.player2EntryId)];

  test('start assigns the first bracket matches; each player has at most one open match', () => {
    ctx = startAuto('double_elim', 4);
    const r = ctx.ready();
    expect(r).toHaveLength(2);
    for (const p of r) expect(p.bracketMatchId).toMatch(/^W/);
    expectOneLiveMatchPerPlayer(ctx);
  });

  test('every later match is assigned on bracket sync, incl. the grand-final reset', () => {
    ctx = startAuto('double_elim', 4);
    const seen = new Set();
    let guard = 0;
    while (ctx.t().status === 'active' && guard++ < 20) {
      const r = ctx.ready();
      expect(r.length).toBeGreaterThan(0); // never stalls: a known match is always assigned
      expect(ctx.pairings().filter((p) => p.state === 'Negotiating')).toHaveLength(0);
      const p = r[0];
      seen.add(p.bracketMatchId);
      const [a, b] = seedsOf(ctx, p);
      // Lower seed wins, except the grand final (the losers-bracket side wins -> reset).
      const winner = p.bracketMatchId === 'GF' ? Math.max(a, b) : Math.min(a, b);
      ctx.play(a, b, winner);
      expectOneLiveMatchPerPlayer(ctx);
    }
    expect(ctx.t().status).toBe('completed');
    expect(seen.has('GF')).toBe(true);
    expect(seen.has('GF_RESET')).toBe(true);
    expect(ctx.t().entries.get(ctx.entryIds[0]).finalRank).toBe(1);
  });

  test('double no-show at the grace: the higher seed advances (no replay)', () => {
    ctx = startAuto('double_elim', 4);
    const [p, q] = ctx.ready();
    const [qa, qb] = seedsOf(ctx, q);
    ctx.play(qa, qb, Math.min(qa, qb));
    advance(GRACE);
    const after = tournamentManager.getPairing(p.pairingId);
    expect(after.state).toBe('Walkover');
    expect(after.result.reason).toBe('noshow_cap');
    const [a, b] = seedsOf(ctx, p);
    expect(after.result.winnerEntryId).toBe(ctx.entryIds[Math.min(a, b) - 1]);
    // The bracket moved on: the next matches exist and are assigned.
    expect(ctx.ready().length).toBeGreaterThan(0);
  });

  test('one no-show: the present player advances by walkover', () => {
    ctx = startAuto('double_elim', 2);
    const p = ctx.ready()[0];
    ctx.checkIn(2, p);
    advance(GRACE);
    const after = tournamentManager.getPairing(p.pairingId);
    expect(after.result).toEqual({ winnerEntryId: ctx.entryIds[1], reason: 'walkover' });
  });

  test('outer deadline in auto mode: higher seed advances instead of a replay', () => {
    ctx = startAuto('double_elim', 2);
    const p = ctx.ready()[0];
    p.state = 'Negotiating';
    p.agreedTime = null;
    jump(config.DEFAULT_SCHEDULING_WINDOW_MS + 1);
    tournamentManager._handlePairingDeadline(p.pairingId, ctx.tid);
    expect(p.state).toBe('Walkover');
    expect(p.result).toEqual({ winnerEntryId: ctx.entryIds[0], reason: 'noshow_cap' });
    expect(ctx.t().status).toBe('completed');
  });

  test('restart: assigned bracket matches survive, re-anchored', () => {
    ctx = startAuto('double_elim', 4);
    const before = ctx.ready().map((p) => p.pairingId).sort();
    jump(GRACE * 2);
    reload();
    const after = ctx.ready();
    expect(after.map((p) => p.pairingId).sort()).toEqual(before);
    for (const p of after) expect(p.agreedTime).toBe(new Date(clock).toISOString());
  });
});
