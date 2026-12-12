'use strict';

/**
 * TournamentManager.test.js — Unit tests for TournamentManager (Phase 1:
 * CRUD + registration only, no pairing/round generation — see
 * docs/instruction/B48-tournament-tables-tournaments-tu-yeu-cau-nguoi-dung.md).
 *
 * better-sqlite3 is mocked to an in-memory database (same technique as
 * save-game.test.js) so the real schema.sql and the real INSERT/UPDATE/DELETE
 * statements in database.js run for real — mocking database.js itself would
 * assert nothing about the persistence side of this manager.
 *
 * Fake timers (also matching save-game.test.js) — database.js starts a real
 * hourly WAL-checkpoint setInterval as a require-time side effect; without
 * faking timers that handle keeps the Jest worker alive after the run.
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

let seq = 0;
/**
 * Fresh user each call, so registration-state from a prior test never leaks
 * in. Non-guest users are also inserted into the real `users` table —
 * tournaments.organizer_id / tournament_players.player_id are FK references
 * into `users(id)`, so a synthetic id that was never inserted would fail the
 * FK constraint the same way an un-inserted black_player_id does in
 * save-game.test.js.
 */
function user(overrides = {}) {
  seq++;
  const u = { userId: `u${seq}`, displayName: `User${seq}`, isGuest: false, ...overrides };
  database.createUser({
    id: u.userId,
    username: `user${seq}`,
    passwordHash: 'x',
    displayName: u.displayName,
    createdAt: new Date().toISOString(),
  });
  return u;
}
function guest(overrides = {}) {
  seq++;
  return { userId: `guest_${seq}`, displayName: `Khách${seq}`, isGuest: true, ...overrides };
}

beforeEach(() => {
  tournamentManager.tournaments.clear();
  tournamentManager.userTournamentMap.clear();
});

// ── Create ───────────────────────────────────────────────────────────────

describe('TournamentManager — createTournament', () => {
  test.each(config.TOURNAMENT_FORMATS)('creates a tournament with format=%s', (format) => {
    const organizer = user();
    const { tournament, error } = tournamentManager.createTournament(organizer, { format });
    expect(error).toBeUndefined();
    expect(tournament.format).toBe(format);
    expect(tournament.status).toBe('draft');
    expect(tournament.organizerId).toBe(organizer.userId);
    expect(tournament.entries.size).toBe(0);
  });

  test('rejects an invalid format', () => {
    const { tournament, error, code } = tournamentManager.createTournament(user(), { format: 'single_elim' });
    expect(tournament).toBeUndefined();
    expect(code).toBe('INVALID_FORMAT');
    expect(error).toBeTruthy();
  });

  describe('club-hosted (#200 slice 4)', () => {
    const clubService = require('../managers/ClubService');
    const clubIdOf = (tid) => database.db.prepare('SELECT club_id FROM tournaments WHERE id = ?').get(tid).club_id;
    const countRows = () => database.db.prepare('SELECT COUNT(*) n FROM tournaments').get().n;

    test('club owner and officer create one; club_id is stored', () => {
      const owner = user();
      const officer = user();
      const { slug } = clubService.createClub(owner.userId, { name: 'Tourney Club' });
      clubService.join(officer.userId, slug);
      clubService.setRole(owner.userId, slug, officer.userId, 'officer');
      const a = tournamentManager.createTournament(owner, { format: 'swiss', clubSlug: slug });
      const b = tournamentManager.createTournament(officer, { format: 'swiss', clubSlug: slug });
      expect(clubIdOf(a.tournament.tournamentId)).toBeTruthy();
      expect(clubIdOf(b.tournament.tournamentId)).toBe(clubIdOf(a.tournament.tournamentId));
    });

    test('plain member, outsider, guest, unknown club are refused and nothing is stored', () => {
      const owner = user();
      const { slug } = clubService.createClub(owner.userId, { name: 'Closed Tourney Club' });
      const member = user();
      clubService.join(member.userId, slug);
      const before = countRows();
      for (const who of [member, user(), guest()]) {
        expect(tournamentManager.createTournament(who, { format: 'swiss', clubSlug: slug }).code).toBe('TOURNAMENT_CLUB_FORBIDDEN');
      }
      expect(tournamentManager.createTournament(owner, { format: 'swiss', clubSlug: 'no-such-club' }).code).toBe('TOURNAMENT_CLUB_FORBIDDEN');
      expect(countRows()).toBe(before);
    });

    test('without clubSlug club_id is null; club detail lists its tournaments; deleting the club keeps them', () => {
      const owner = user();
      const { slug } = clubService.createClub(owner.userId, { name: 'Listing Club' });
      const plain = tournamentManager.createTournament(owner, { format: 'swiss' }).tournament;
      const hosted = tournamentManager.createTournament(owner, { format: 'round_robin', name: 'Cup', clubSlug: slug }).tournament;
      expect(clubIdOf(plain.tournamentId)).toBeNull();
      const list = clubService.getClubDetail(slug, null).tournaments;
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id: hosted.tournamentId, name: 'Cup', format: 'round_robin', status: 'draft', players: 0 });
      tournamentManager.registerPlayer(owner, hosted.tournamentId);
      expect(clubService.getClubDetail(slug, null).tournaments[0].players).toBe(1);
      clubService.deleteClub(owner.userId, slug);
      expect(clubIdOf(hosted.tournamentId)).toBeNull();
    });
  });

  test('rejects a missing format', () => {
    const { error, code } = tournamentManager.createTournament(user(), {});
    expect(code).toBe('INVALID_FORMAT');
    expect(error).toBeTruthy();
  });

  test('defaults name when omitted', () => {
    const organizer = user({ displayName: 'GrimLark' });
    const { tournament } = tournamentManager.createTournament(organizer, { format: 'swiss' });
    expect(tournament.name).toContain('GrimLark');
  });

  test('uses provided name, truncated to 60 chars', () => {
    const longName = 'A'.repeat(100);
    const { tournament } = tournamentManager.createTournament(user(), { format: 'swiss', name: longName });
    expect(tournament.name.length).toBe(60);
  });

  test('defaults ruleSet fields when omitted', () => {
    const { tournament } = tournamentManager.createTournament(user(), { format: 'round_robin' });
    expect(tournament.ruleSet).toEqual({
      boardSize: config.DEFAULT_BOARD_SIZE,
      winningRule: 'freestyle',
      ruleWall: false,
      rulePortal: false,
      ruleSwap2: false,
      openingRule: null, // #427
      timerMode: config.DEFAULT_TIMER_MODE,
      timerSeconds: config.DEFAULT_TIMER_SECONDS,
      timerIncrementSeconds: config.DEFAULT_TIMER_INCREMENT_SECONDS,
      schedulingWindowMs: config.DEFAULT_SCHEDULING_WINDOW_MS,
      startsAt: null,
      maxPlayers: null,
      registrationClosesAt: null,
      endsAt: null,
      playMode: 'scheduled', // #561
      tiebreakRule: config.DEFAULT_TIEBREAK_RULE,
      seriesMode: 'single',
      seriesGameCount: null,
      seriesTargetScore: null,
      seriesMargin: null,
    });
  });

  test.each([
    [{ startsAt: '2026-11-01', endsAt: '2026-11-30' }, '2026-11-01', '2026-11-30'],
    [{ startsAt: '2026-11-01', endsAt: '2026-11-01' }, '2026-11-01', '2026-11-01'],   // same day is valid
    [{ startsAt: '2026-11-30', endsAt: '2026-11-01' }, '2026-11-30', null],           // end before start dropped
    [{ endsAt: '2026-11-01' }, null, '2026-11-01'],                                   // end alone is fine
    [{ startsAt: 'tomorrow', endsAt: 20261101 }, null, null],                         // malformed dropped
    [{ startsAt: '2026-13-45' }, null, null],                                         // impossible date dropped
    [{ startsAt: '2026-02-31', endsAt: '2026-04-31' }, null, null],                   // #247 day rolls over the month
    [{ startsAt: '2026-02-29' }, null, null],                                         // #247 2026 is not a leap year
    [{ startsAt: '2028-02-29', endsAt: '2028-03-01' }, '2028-02-29', '2028-03-01'], // #247 leap day is valid
  ])('normalizes the tournament period %j', (rs, startsAt, endsAt) => {
    const { tournament } = tournamentManager.createTournament(user(), { format: 'swiss', ruleSet: rs });
    expect(tournament.ruleSet.startsAt).toBe(startsAt);
    expect(tournament.ruleSet.endsAt).toBe(endsAt);
  });

  test('persists the tournament to SQLite (readable back via database.getTournamentById)', () => {
    const organizer = user();
    const { tournament } = tournamentManager.createTournament(organizer, { format: 'double_elim', name: 'Cúp mùa hè' });
    const row = database.getTournamentById(tournament.tournamentId);
    expect(row).toBeDefined();
    expect(row.name).toBe('Cúp mùa hè');
    expect(row.format).toBe('double_elim');
    expect(row.status).toBe('draft');
    expect(row.rule_set.boardSize).toBe(config.DEFAULT_BOARD_SIZE);
  });

  test('a guest organizer is persisted with a null organizer_id (FK-safe, mirrors games.*_player_id)', () => {
    const organizer = guest();
    const { tournament } = tournamentManager.createTournament(organizer, { format: 'swiss' });
    const row = database.getTournamentById(tournament.tournamentId);
    expect(row.organizer_id).toBeNull();
    // In-memory object still tracks the real (guest) id, for auth checks.
    expect(tournament.organizerId).toBe(organizer.userId);
  });

  // ── ruleSet boundary values ───────────────────────────────────────────
  test.each([
    [4, config.DEFAULT_TIMER_SECONDS],   // below min (5) → default
    [5, 5],                              // exact min → kept
    [3600, 3600],                        // exact max → kept
    [3601, config.DEFAULT_TIMER_SECONDS],// above max → default
  ])('timerSeconds=%i normalizes to %i', (input, expected) => {
    const { tournament } = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: { timerSeconds: input },
    });
    expect(tournament.ruleSet.timerSeconds).toBe(expected);
  });

  test('ruleSwap2=true forces ruleWall/rulePortal off even if both requested true', () => {
    const { tournament } = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: { ruleSwap2: true, ruleWall: true, rulePortal: true },
    });
    expect(tournament.ruleSet.ruleSwap2).toBe(true);
    expect(tournament.ruleSet.ruleWall).toBe(false);
    expect(tournament.ruleSet.rulePortal).toBe(false);
  });

  test('an unrecognized tiebreakRule falls back to the default rather than being accepted', () => {
    const { tournament } = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: { tiebreakRule: 'elo_delta' },
    });
    expect(tournament.ruleSet.tiebreakRule).toBe(config.DEFAULT_TIEBREAK_RULE);
  });

  // ── seriesMode ruleSet fields (TODO.md #50) ─────────────────────────────

  test('an unrecognized seriesMode falls back to "single"', () => {
    const { tournament } = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: { seriesMode: 'best_of_bogus' },
    });
    expect(tournament.ruleSet.seriesMode).toBe('single');
    expect(tournament.ruleSet.seriesGameCount).toBeNull();
  });

  test('fixedCount with a valid seriesGameCount is accepted', () => {
    const { tournament } = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: { seriesMode: 'fixedCount', seriesGameCount: 10 },
    });
    expect(tournament.ruleSet.seriesMode).toBe('fixedCount');
    expect(tournament.ruleSet.seriesGameCount).toBe(10);
  });

  test.each([
    [0, false],   // below min (1) → rejected
    [1, true],    // exact min → kept
    [99, true],   // exact max → kept
    [100, false], // above max → rejected
    [3.5, false], // non-integer → rejected
    ['10', false], // non-number → rejected
  ])('fixedCount seriesGameCount=%p accepted=%p', (input, accepted) => {
    const { tournament } = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: { seriesMode: 'fixedCount', seriesGameCount: input },
    });
    if (accepted) {
      expect(tournament.ruleSet.seriesMode).toBe('fixedCount');
      expect(tournament.ruleSet.seriesGameCount).toBe(input);
    } else {
      // Invalid companion field -> whole seriesMode falls back to 'single'
      // rather than leaving a half-configured fixedCount pairing series.
      expect(tournament.ruleSet.seriesMode).toBe('single');
      expect(tournament.ruleSet.seriesGameCount).toBeNull();
    }
  });

  test('fixedCount with seriesGameCount missing entirely falls back to single', () => {
    const { tournament } = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: { seriesMode: 'fixedCount' },
    });
    expect(tournament.ruleSet.seriesMode).toBe('single');
  });

  test('raceToMargin with valid seriesTargetScore + seriesMargin is accepted', () => {
    const { tournament } = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: { seriesMode: 'raceToMargin', seriesTargetScore: 12, seriesMargin: 2 },
    });
    expect(tournament.ruleSet.seriesMode).toBe('raceToMargin');
    expect(tournament.ruleSet.seriesTargetScore).toBe(12);
    expect(tournament.ruleSet.seriesMargin).toBe(2);
  });

  test.each([
    [{ seriesTargetScore: 0, seriesMargin: 2 }],        // target not > 0
    [{ seriesTargetScore: 12, seriesMargin: 0 }],       // margin not > 0
    [{ seriesTargetScore: -5, seriesMargin: 2 }],       // negative target
    [{ seriesTargetScore: 12 }],                        // margin missing
    [{ seriesMargin: 2 }],                              // target missing
    [{}],                                                // both missing
  ])('raceToMargin with invalid config %p falls back to single (no uncapped-with-bogus-target series)', (partial) => {
    const { tournament } = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: { seriesMode: 'raceToMargin', ...partial },
    });
    expect(tournament.ruleSet.seriesMode).toBe('single');
    expect(tournament.ruleSet.seriesTargetScore).toBeNull();
    expect(tournament.ruleSet.seriesMargin).toBeNull();
  });

  test('a plain object literal is not accidentally coerced — string numbers for series fields are rejected', () => {
    const { tournament } = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: { seriesMode: 'raceToMargin', seriesTargetScore: '12', seriesMargin: '2' },
    });
    expect(tournament.ruleSet.seriesMode).toBe('single');
  });
});

// ── Register / Unregister ───────────────────────────────────────────────

describe('TournamentManager — registerPlayer / unregisterPlayer', () => {
  function draftTournament(organizer = user()) {
    return tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
  }

  test('registers a normal (non-guest) player', () => {
    const tournament = draftTournament();
    const player = user();
    const { entryId, error } = tournamentManager.registerPlayer(player, tournament.tournamentId);
    expect(error).toBeUndefined();
    expect(entryId).toBeTruthy();
    expect(tournament.entries.get(entryId).userId).toBe(player.userId);
  });

  test('#632: a guest is refused with GUEST_FORBIDDEN and nothing is stored', () => {
    const tournament = draftTournament();
    for (const g of [guest(), { userId: 'guest_x', displayName: 'X', isGuest: false }]) {
      const res = tournamentManager.registerPlayer(g, tournament.tournamentId);
      expect(res.code).toBe('GUEST_FORBIDDEN');
      expect(res.entryId).toBeUndefined();
    }
    expect(tournament.entries.size).toBe(0);
    expect(database.getTournamentPlayers(tournament.tournamentId)).toHaveLength(0);
  });

  test('an organizer may also register as a player in their own tournament', () => {
    const organizer = user();
    const tournament = draftTournament(organizer);
    const { error, entryId } = tournamentManager.registerPlayer(organizer, tournament.tournamentId);
    expect(error).toBeUndefined();
    expect(tournament.entries.get(entryId).userId).toBe(organizer.userId);
  });

  test('registering for a non-existent tournament fails with TOURNAMENT_NOT_FOUND', () => {
    const { error, code } = tournamentManager.registerPlayer(user(), 'nonexistent-id');
    expect(code).toBe('TOURNAMENT_NOT_FOUND');
    expect(error).toBeTruthy();
  });

  test('double-registration (same user, same tournament) is rejected, not silently duplicated', () => {
    const tournament = draftTournament();
    const player = user();
    tournamentManager.registerPlayer(player, tournament.tournamentId);
    const second = tournamentManager.registerPlayer(player, tournament.tournamentId);
    expect(second.code).toBe('ALREADY_REGISTERED');
    expect(tournament.entries.size).toBe(1);
  });

  test('registration is rejected once the tournament is no longer draft', () => {
    const organizer = user();
    const tournament = draftTournament(organizer);
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const { error, code } = tournamentManager.registerPlayer(user(), tournament.tournamentId);
    expect(code).toBe('TOURNAMENT_ALREADY_STARTED');
    expect(error).toBeTruthy();
  });

  test('unregisterPlayer removes a registered player before start', () => {
    const tournament = draftTournament();
    const player = user();
    const { entryId } = tournamentManager.registerPlayer(player, tournament.tournamentId);
    const { error } = tournamentManager.unregisterPlayer(player.userId, tournament.tournamentId);
    expect(error).toBeUndefined();
    expect(tournament.entries.has(entryId)).toBe(false);
    expect(database.getTournamentPlayers(tournament.tournamentId)).toHaveLength(0);
  });

  test('unregistering a never-registered user returns NOT_REGISTERED, does not throw', () => {
    const tournament = draftTournament();
    expect(() => {
      const { error, code } = tournamentManager.unregisterPlayer('never-registered', tournament.tournamentId);
      expect(code).toBe('NOT_REGISTERED');
      expect(error).toBeTruthy();
    }).not.toThrow();
  });

  test('unregistering from a non-existent tournament fails with TOURNAMENT_NOT_FOUND', () => {
    const { error, code } = tournamentManager.unregisterPlayer('u1', 'nonexistent-id');
    expect(code).toBe('TOURNAMENT_NOT_FOUND');
    expect(error).toBeTruthy();
  });

  test('unregistering is rejected once the tournament is no longer draft', () => {
    const organizer = user();
    const tournament = draftTournament(organizer);
    const player = user();
    tournamentManager.registerPlayer(player, tournament.tournamentId);
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const { code } = tournamentManager.unregisterPlayer(player.userId, tournament.tournamentId);
    expect(code).toBe('TOURNAMENT_ALREADY_STARTED');
  });
});

// ── Concurrency (decision 6: unrestricted) ──────────────────────────────

describe('TournamentManager — concurrent registration (decision 6)', () => {
  test('the same user can register in two different tournaments simultaneously', () => {
    const player = user();
    const t1 = tournamentManager.createTournament(user(), { format: 'swiss' }).tournament;
    const t2 = tournamentManager.createTournament(user(), { format: 'round_robin' }).tournament;

    const r1 = tournamentManager.registerPlayer(player, t1.tournamentId);
    const r2 = tournamentManager.registerPlayer(player, t2.tournamentId);

    expect(r1.error).toBeUndefined();
    expect(r2.error).toBeUndefined();
    expect(tournamentManager.userTournamentMap.get(player.userId).size).toBe(2);
  });

  test('unregistering from one tournament does not affect the other', () => {
    const player = user();
    const t1 = tournamentManager.createTournament(user(), { format: 'swiss' }).tournament;
    const t2 = tournamentManager.createTournament(user(), { format: 'round_robin' }).tournament;
    tournamentManager.registerPlayer(player, t1.tournamentId);
    tournamentManager.registerPlayer(player, t2.tournamentId);

    tournamentManager.unregisterPlayer(player.userId, t1.tournamentId);

    expect(t1.entries.size).toBe(0);
    expect(t2.entries.size).toBe(1);
    expect(tournamentManager.userTournamentMap.get(player.userId)).toEqual(new Set([t2.tournamentId]));
  });

  test('unregistering from the last remaining tournament removes the userTournamentMap entry entirely', () => {
    const player = user();
    const t1 = tournamentManager.createTournament(user(), { format: 'swiss' }).tournament;
    tournamentManager.registerPlayer(player, t1.tournamentId);
    tournamentManager.unregisterPlayer(player.userId, t1.tournamentId);
    expect(tournamentManager.userTournamentMap.has(player.userId)).toBe(false);
  });
});

// ── startTournament (Phase 1 stub) ──────────────────────────────────────

describe('TournamentManager — startTournament (Phase 1 stub)', () => {
  test.each([0, 1])('#238 start with %i player(s) is rejected with NOT_ENOUGH_PLAYERS and the tournament stays draft', (n) => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    for (let k = 0; k < n; k++) tournamentManager.registerPlayer(user(), tournament.tournamentId);
    const { error, code } = tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    expect(code).toBe('NOT_ENOUGH_PLAYERS');
    expect(error).toBeTruthy();
    expect(tournament.status).toBe('draft');
    expect(tournament.startedAt).toBeFalsy();
    expect(database.getTournamentById(tournament.tournamentId).status).toBe('draft');
  });

  test('#238 start with exactly 2 players succeeds', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    const { tournament: started, error } = tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    expect(error).toBeUndefined();
    expect(started.status).toBe('active');
    expect(started.startedAt).toBeTruthy();
  });

  test('a non-organizer cannot start the tournament', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const intruder = user();
    const { error, code } = tournamentManager.startTournament(intruder.userId, tournament.tournamentId);
    expect(code).toBe('ORGANIZER_ONLY');
    expect(error).toBeTruthy();
    expect(tournament.status).toBe('draft');
  });

  test('starting an already-active tournament is rejected (no double-start)', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const { code } = tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    expect(code).toBe('TOURNAMENT_ALREADY_STARTED');
  });

  test('starting a non-existent tournament fails with TOURNAMENT_NOT_FOUND', () => {
    const { error, code } = tournamentManager.startTournament('u1', 'nonexistent-id');
    expect(code).toBe('TOURNAMENT_NOT_FOUND');
    expect(error).toBeTruthy();
  });

  test('status flip is persisted to SQLite', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const row = database.getTournamentById(tournament.tournamentId);
    expect(row.status).toBe('active');
    expect(row.started_at).toBeTruthy();
  });

  test("emits 'tournament_started' with the tournamentId", () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    const listener = jest.fn();
    tournamentManager.once('tournament_started', listener);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    expect(listener).toHaveBeenCalledWith(tournament.tournamentId);
  });
});

// ── List / Serialize ─────────────────────────────────────────────────────

describe('TournamentManager — listTournaments / serialization', () => {
  test('listTournaments reflects player counts as players register', () => {
    const tournament = tournamentManager.createTournament(user(), { format: 'swiss', name: 'T1' }).tournament;
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.registerPlayer(user(), tournament.tournamentId);

    const summary = tournamentManager.listTournaments().find(t => t.tournamentId === tournament.tournamentId);
    expect(summary.playerCount).toBe(2);
    expect(summary.name).toBe('T1');
    expect(summary.status).toBe('draft');
  });

  test('listTournaments carries the hosting club (slug + name) for the lobby "Của CLB" tab; plain and deleted-club tournaments → null (B210)', () => {
    const clubService = require('../managers/ClubService');
    const owner = user();
    const { slug } = clubService.createClub(owner.userId, { name: 'Lobby Tab Club' });
    const hosted = tournamentManager.createTournament(owner, { format: 'swiss', clubSlug: slug }).tournament;
    const plain = tournamentManager.createTournament(owner, { format: 'swiss' }).tournament;
    const pick = (id) => tournamentManager.listTournaments().find((x) => x.tournamentId === id);
    expect(pick(hosted.tournamentId)).toMatchObject({ clubSlug: slug, clubName: 'Lobby Tab Club' });
    expect(pick(plain.tournamentId)).toMatchObject({ clubSlug: null, clubName: null });
    clubService.deleteClub(owner.userId, slug);
    expect(pick(hosted.tournamentId)).toMatchObject({ clubSlug: null, clubName: null });
  });

  test('listTournaments includes organizerName and entryUserIds — the client-side lobby has no other way to show "you organize this"/"you\'re registered" without one round-trip per card', () => {
    const organizer = user({ displayName: 'GrimLark' });
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const player = user({ displayName: 'SlimFish' });
    tournamentManager.registerPlayer(player, tournament.tournamentId);

    const summary = tournamentManager.listTournaments().find(t => t.tournamentId === tournament.tournamentId);
    expect(summary.organizerName).toBe('GrimLark');
    expect(summary.entryUserIds).toEqual([player.userId]);
  });

  test('listTournaments carries schedule, time control, rule and board size from the ruleSet (#538)', () => {
    const t = tournamentManager.createTournament(user(), {
      format: 'swiss',
      ruleSet: {
        startsAt: '2027-01-10', endsAt: '2027-01-12', registrationClosesAt: '2027-01-09',
        timerMode: 'per_game', timerSeconds: 300, timerIncrementSeconds: 5,
        winningRule: 'standard', boardSize: 15,
      },
    }).tournament;
    const row = tournamentManager.listTournaments().find((x) => x.tournamentId === t.tournamentId);
    expect(row).toMatchObject({
      startsAt: '2027-01-10', endsAt: '2027-01-12', registrationClosesAt: '2027-01-09',
      timerMode: 'per_game', timerSeconds: 300, timerIncrementSeconds: 5,
      winningRule: 'standard', boardSize: 15, champion: null,
    });
  });

  test('listTournaments is null-safe on an old ruleSet without dates/timer fields (#538)', () => {
    const t = tournamentManager.createTournament(user(), { format: 'swiss' }).tournament;
    t.ruleSet = { winningRule: 'freestyle' }; // pre-#246 row shape
    const row = tournamentManager.listTournaments().find((x) => x.tournamentId === t.tournamentId);
    expect(row).toMatchObject({
      startsAt: null, endsAt: null, registrationClosesAt: null,
      timerMode: null, timerSeconds: null, timerIncrementSeconds: null,
      winningRule: 'freestyle', boardSize: null, champion: null,
    });
    t.ruleSet = undefined;
    expect(() => tournamentManager.listTournaments()).not.toThrow();
  });

  test('listTournaments summary is stable between calls (no time-derived fields, _diffTournamentList trap) (#538)', () => {
    tournamentManager.createTournament(user(), { format: 'swiss', ruleSet: { startsAt: '2027-01-10' } });
    const a = JSON.stringify(tournamentManager.listTournaments());
    jest.advanceTimersByTime(60 * 60 * 1000);
    expect(JSON.stringify(tournamentManager.listTournaments())).toBe(a);
  });

  test('listTournaments champion: only for completed, unique rank 1; null on a shared rank 1 (#538)', () => {
    const organizer = user();
    const t = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user({ displayName: 'Winner' }); const p2 = user();
    const { entryId: e1 } = tournamentManager.registerPlayer(p1, t.tournamentId);
    const { entryId: e2 } = tournamentManager.registerPlayer(p2, t.tournamentId);
    const pick = () => tournamentManager.listTournaments().find((x) => x.tournamentId === t.tournamentId);

    t.entries.get(e1).finalRank = 1; // rank set but not completed → no champion
    expect(pick().champion).toBeNull();

    t.status = 'completed';
    t.entries.get(e2).finalRank = 2;
    expect(pick().champion).toEqual({ name: 'Winner', userId: p1.userId });

    t.entries.get(e2).finalRank = 1; // tie for first
    expect(pick().champion).toBeNull();

    t.status = 'cancelled';
    t.entries.get(e2).finalRank = 2;
    expect(pick().champion).toBeNull();
  });

  test('serializeTournament includes ruleSet, organizerName, and full entry list', () => {
    const organizer = user({ displayName: 'GrimLark' });
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const player = user();
    tournamentManager.registerPlayer(player, tournament.tournamentId);

    const payload = tournamentManager.serializeTournament(tournament);
    expect(payload.ruleSet).toBeDefined();
    expect(payload.organizerName).toBe('GrimLark');
    expect(payload.entries).toHaveLength(1);
    expect(payload.entries[0].userId).toBe(player.userId);
  });

  test('serializeTournament reports currentRoundIndex/totalRounds for Swiss, and serializePairing reports the pairing\'s round — so the client can render "Round X / Y" and group pairings without a separate round lookup', () => {
    const organizer = user();
    const p1 = user(), p2 = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);

    const payload = tournamentManager.serializeTournament(tournament);
    expect(payload.currentRoundIndex).toBe(1);
    expect(payload.totalRounds).toBeGreaterThanOrEqual(1);

    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);
    expect(tournamentManager.serializePairing(pairing).roundIndex).toBe(1);
  });

  test('#239: ruleSet.swissRounds is not an accepted field — Swiss round count is always ceil(log2 n)', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss', ruleSet: { swissRounds: 1 } }).tournament;
    expect(tournament.ruleSet.swissRounds).toBeUndefined();
    for (let i = 0; i < 5; i++) tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    expect(tournament.totalRounds).toBe(3); // ceil(log2 5)
  });

  test('Double Elimination has no round grouping — currentRoundIndex/totalRounds and each pairing\'s roundIndex are null', () => {
    const organizer = user();
    const p1 = user(), p2 = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'double_elim' }).tournament;
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);

    const payload = tournamentManager.serializeTournament(tournament);
    expect(payload.currentRoundIndex).toBeNull();
    expect(payload.totalRounds).toBeNull();

    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);
    expect(tournamentManager.serializePairing(pairing).roundIndex).toBeNull();
  });

  test('serializeTournamentUpdate omits ruleSet', () => {
    const tournament = tournamentManager.createTournament(user(), { format: 'swiss' }).tournament;
    const payload = tournamentManager.serializeTournamentUpdate(tournament);
    expect(payload.ruleSet).toBeUndefined();
    expect(payload.tournamentId).toBe(tournament.tournamentId);
  });
});

// ── Phase 3: pairing lifecycle integration ──────────────────────────────
// TournamentManager.startTournament() now generates real round-1 pairings
// via the Phase 2 format engines; these tests cover the integration glue
// (wrapper auth resolution, DB persistence, round/bracket advancement,
// TimerManager lifecycle, deadline-sweep-driven walkover/void-replay) —
// PairingLifecycle.test.js already covers per-transition correctness
// exhaustively, so these stay focused on what only TournamentManager adds.

/** Advance a real (non-bye) pairing from Negotiating to Ready via report+confirm. */
function advanceToReady(tournamentId, pairingId, reporterUserId, confirmerUserId, time = '2026-09-01T10:00:00Z') {
  tournamentManager.reportPairingTime(reporterUserId, tournamentId, pairingId, time);
  tournamentManager.confirmPairingTime(confirmerUserId, tournamentId, pairingId);
}

describe('TournamentManager — startTournament generates real round-1 pairings', () => {
  test('swiss, 4 players: 2 real pairings, no bye', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const players = [user(), user(), user(), user()];
    for (const p of players) tournamentManager.registerPlayer(p, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);

    const pairings = tournamentManager.listPairings(tournament.tournamentId);
    expect(pairings).toHaveLength(2);
    expect(pairings.every((p) => p.state === 'Negotiating')).toBe(true);
    expect(pairings.every((p) => p.player2EntryId !== null)).toBe(true);
  });

  test('round_robin, 3 players: 1 real pairing + 1 bye (already Completed)', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    tournament.ruleSet.scheduleMode = 'rounds'; // legacy round mode (pre-#550 tournament)
    const players = [user(), user(), user()];
    for (const p of players) tournamentManager.registerPlayer(p, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);

    const pairings = tournamentManager.listPairings(tournament.tournamentId);
    expect(pairings).toHaveLength(2);
    const byes = pairings.filter((p) => p.player2EntryId === null);
    const real = pairings.filter((p) => p.player2EntryId !== null);
    expect(byes).toHaveLength(1);
    expect(byes[0].state).toBe('Completed');
    expect(real).toHaveLength(1);
    expect(real[0].state).toBe('Negotiating');
  });

  test('double_elim, 4 players: 2 real winners-round-1 pairings', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'double_elim' }).tournament;
    const players = [user(), user(), user(), user()];
    for (const p of players) tournamentManager.registerPlayer(p, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);

    const pairings = tournamentManager.listPairings(tournament.tournamentId);
    expect(pairings).toHaveLength(2);
    expect(pairings.map((p) => p.bracketMatchId).sort()).toEqual(['W1M1', 'W1M2']);
    expect(pairings.every((p) => p.state === 'Negotiating')).toBe(true);
  });

  test('double_elim, 5 players (padded to 8): byes for the top 3 seeds are auto-Completed', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'double_elim' }).tournament;
    const players = [user(), user(), user(), user(), user()];
    for (const p of players) tournamentManager.registerPlayer(p, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);

    const pairings = tournamentManager.listPairings(tournament.tournamentId);
    const byes = pairings.filter((p) => p.player2EntryId === null);
    expect(byes).toHaveLength(3);
    expect(byes.every((p) => p.state === 'Completed')).toBe(true);
  });
});

describe('TournamentManager — pairing wrappers resolve identity correctly', () => {
  test('reportPairingTime rejects a user who never registered for this tournament', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user(); const p2 = user();
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);

    const stranger = user();
    const { error, code } = tournamentManager.reportPairingTime(stranger.userId, tournament.tournamentId, pairing.pairingId, 'x');
    expect(code).toBe('NOT_A_PARTICIPANT');
    expect(error).toBeTruthy();
  });

  test('organizerAdjustPairing rejects a non-organizer, even if they are a registered player', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user(); const p2 = user();
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);

    const { code } = tournamentManager.organizerAdjustPairing(p1.userId, tournament.tournamentId, pairing.pairingId, 'x');
    expect(code).toBe('ORGANIZER_ONLY');
  });

  test('#237 double_elim: organizerAdjustPairing resets the match in place so the bracket can continue', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'double_elim' }).tournament;
    const players = [user(), user(), user(), user()];
    const entries = players.map((p) => tournamentManager.registerPlayer(p, tournament.tournamentId).entryId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const id = `${tournament.tournamentId}:W1M1`;

    const { error } = tournamentManager.organizerAdjustPairing(organizer.userId, tournament.tournamentId, id, 'released');
    expect(error).toBeUndefined();
    const reset = tournamentManager.getPairing(id);
    expect(reset.state).toBe('Negotiating');
    expect(reset.result).toBeNull();

    // The replayed match can still be played and feeds the bracket.
    const [u1, u2] = [players[0], players[3]];
    advanceToReady(tournament.tournamentId, id, u1.userId, u2.userId);
    tournamentManager.markPairingReady(u1.userId, tournament.tournamentId, id);
    tournamentManager.markPairingReady(u2.userId, tournament.tournamentId, id);
    tournamentManager.recordPairingResult(tournament.tournamentId, id, entries[0]);
    expect(tournamentManager.getPairing(id).state).toBe('Completed');
    expect(tournamentManager.listPairings(tournament.tournamentId).some((p) => p.bracketMatchId === 'L1M1' || p.bracketMatchId === 'W2M1')).toBe(false); // needs W1M2 too
  });

  test('#237 swiss: organizerAdjustPairing still ends the pairing as OrganizerAdjusted and advances', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.registerPlayer(user(), tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);

    tournamentManager.organizerAdjustPairing(organizer.userId, tournament.tournamentId, pairing.pairingId, 'released');
    expect(tournamentManager.getPairing(pairing.pairingId).state).toBe('OrganizerAdjusted');
    expect(tournament.status).toBe('completed');
  });

  test('operations against an unknown pairingId fail with PAIRING_NOT_FOUND, not a throw', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    expect(() => {
      const { code } = tournamentManager.reportPairingTime(organizer.userId, tournament.tournamentId, 'nonexistent', 'x');
      expect(code).toBe('PAIRING_NOT_FOUND');
    }).not.toThrow();
  });
});

describe('TournamentManager — markPairingReady creates/tears down a TimerManager', () => {
  test('both players ready: a timer is created in tournamentState.tournamentTimerMap and started', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user(); const p2 = user();
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);

    advanceToReady(tournament.tournamentId, pairing.pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairing.pairingId);
    expect(tournamentState.tournamentTimerMap.has(pairing.pairingId)).toBe(false); // only 1 of 2 ready
    const { bothReady } = tournamentManager.markPairingReady(p2.userId, tournament.tournamentId, pairing.pairingId);

    expect(bothReady).toBe(true);
    expect(tournamentState.tournamentTimerMap.has(pairing.pairingId)).toBe(true);
    expect(tournamentState.pendingDeadlines.has(pairing.pairingId)).toBe(false); // untracked once InProgress
    expect(tournamentManager.getPairing(pairing.pairingId).state).toBe('InProgress');
  });

  test('recordPairingResult tears down the timer (no leaked interval)', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user(); const p2 = user();
    const { entryId: e1 } = tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);

    advanceToReady(tournament.tournamentId, pairing.pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairing.pairingId);
    tournamentManager.markPairingReady(p2.userId, tournament.tournamentId, pairing.pairingId);
    expect(tournamentState.tournamentTimerMap.has(pairing.pairingId)).toBe(true);

    tournamentManager.recordPairingResult(tournament.tournamentId, pairing.pairingId, e1);
    expect(tournamentState.tournamentTimerMap.has(pairing.pairingId)).toBe(false);
  });
});

describe('TournamentManager — round advancement (Swiss, 2 players -> 1 round)', () => {
  test('completing the only round completes the tournament and assigns final ranks', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user(); const p2 = user();
    const { entryId: e1 } = tournamentManager.registerPlayer(p1, tournament.tournamentId);
    const { entryId: e2 } = tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);

    advanceToReady(tournament.tournamentId, pairing.pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairing.pairingId);
    tournamentManager.markPairingReady(p2.userId, tournament.tournamentId, pairing.pairingId);
    tournamentManager.recordPairingResult(tournament.tournamentId, pairing.pairingId, e1);

    expect(tournament.status).toBe('completed');
    expect(tournament.entries.get(e1).finalRank).toBe(1);
    expect(tournament.entries.get(e2).finalRank).toBe(2);
  });
});

describe('TournamentManager — round advancement (Round robin, 3 players -> 3 rounds)', () => {
  test('a full round-robin schedule plays out and completes with 2 real games total', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    tournament.ruleSet.scheduleMode = 'rounds'; // legacy round mode (pre-#550 tournament)
    const p1 = user(); const p2 = user(); const p3 = user();
    const { entryId: e1 } = tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.registerPlayer(p3, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);

    const userById = { [e1]: p1 };
    // Play out real matches round by round until the tournament completes.
    // (3 players -> 3 rounds, 1 real match per round, 1 bye per round.)
    let guard = 0;
    while (tournament.status === 'active' && guard < 10) {
      guard++;
      const real = tournamentManager.listPairings(tournament.tournamentId)
        .find((p) => p.player2EntryId !== null && p.state !== 'Completed');
      if (!real) break;
      const entryToUser = (entryId) => [p1, p2, p3].find((u) => {
        const found = Array.from(tournament.entries.values()).find((e) => e.entryId === entryId);
        return found && found.userId === u.userId;
      });
      const u1 = entryToUser(real.player1EntryId);
      const u2 = entryToUser(real.player2EntryId);
      advanceToReady(tournament.tournamentId, real.pairingId, u1.userId, u2.userId);
      tournamentManager.markPairingReady(u1.userId, tournament.tournamentId, real.pairingId);
      tournamentManager.markPairingReady(u2.userId, tournament.tournamentId, real.pairingId);
      tournamentManager.recordPairingResult(tournament.tournamentId, real.pairingId, real.player1EntryId);
    }

    expect(tournament.status).toBe('completed');
    expect(tournament.completedPairings).toHaveLength(6); // 3 rounds x (1 real win + 1 bye)
    const realGames = tournament.completedPairings.filter((p) => p.player2 !== null);
    expect(realGames).toHaveLength(3);
  });
});

describe('TournamentManager — round robin final ranks (#245)', () => {
  test('_completeTournament ranks a score tie by head-to-head, not shared rank', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    const [a, b, c, d] = [user(), user(), user(), user()].map((p) => tournamentManager.registerPlayer(p, tournament.tournamentId).entryId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    // A=2 (B,C), B=2 (C,D), C=1 (D), D=1 (A): A and B tie on score; A beat B.
    tournament.completedPairings = [
      { player1: a, player2: b, winner: a }, { player1: a, player2: c, winner: a }, { player1: d, player2: a, winner: d },
      { player1: b, player2: c, winner: b }, { player1: b, player2: d, winner: b }, { player1: c, player2: d, winner: c },
    ];
    tournamentManager._completeTournament(tournament);
    expect([a, b, c, d].map((id) => tournament.entries.get(id).finalRank)).toEqual([1, 2, 3, 4]);
  });
});

describe('TournamentManager — round advancement (Double Elimination, 4 players)', () => {
  test('a full bracket plays out to a champion without a reset (winners finalist wins the grand final)', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'double_elim' }).tournament;
    const players = [user(), user(), user(), user()];
    const entries = players.map((p) => tournamentManager.registerPlayer(p, tournament.tournamentId).entryId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);

    const userByEntry = new Map(entries.map((e, i) => [e, players[i]]));

    function playPairing(localId, winnerEntryId) {
      const pairingId = `${tournament.tournamentId}:${localId}`;
      const pairing = tournamentManager.getPairing(pairingId);
      const u1 = userByEntry.get(pairing.player1EntryId);
      const u2 = userByEntry.get(pairing.player2EntryId);
      advanceToReady(tournament.tournamentId, pairingId, u1.userId, u2.userId);
      tournamentManager.markPairingReady(u1.userId, tournament.tournamentId, pairingId);
      tournamentManager.markPairingReady(u2.userId, tournament.tournamentId, pairingId);
      tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, winnerEntryId);
    }

    // W1M1: seed1(entries[0]) vs seed4(entries[3]) -> seed1 wins.
    // W1M2: seed2(entries[1]) vs seed3(entries[2]) -> seed2 wins.
    playPairing('W1M1', entries[0]);
    playPairing('W1M2', entries[1]);

    // Losers bracket: L1M1 = loser(W1M1)=entries[3] vs loser(W1M2)=entries[2].
    let pairings = tournamentManager.listPairings(tournament.tournamentId);
    expect(pairings.some((p) => p.bracketMatchId === 'L1M1')).toBe(true);
    playPairing('L1M1', entries[3]); // entries[3] (seed4) survives the losers bracket

    // Winners final: W2M1 = winner(W1M1) vs winner(W1M2) = entries[0] vs entries[1].
    playPairing('W2M1', entries[0]); // seed1 wins winners bracket

    // Losers final: L2M1 = winner(L1M1)=entries[3] vs loser(W2M1)=entries[1].
    playPairing('L2M1', entries[3]);

    // Grand final: winner(W2M1)=entries[0] vs winner(L2M1)=entries[3].
    playPairing('GF', entries[0]); // winners-bracket finalist wins -> champion, no reset

    expect(tournament.status).toBe('completed');
    expect(tournament.entries.get(entries[0]).finalRank).toBe(1);
    expect(tournament.entries.get(entries[3]).finalRank).toBe(2);
    // #243: the rest are ranked by losers-bracket exit round.
    expect(tournament.entries.get(entries[1]).finalRank).toBe(3); // lost the losers final
    expect(tournament.entries.get(entries[2]).finalRank).toBe(4); // lost losers round 1
    expect(tournamentManager.getPairing(`${tournament.tournamentId}:GF_RESET`)).toBeNull();
  });

  test('a bracket reset is played when the losers-bracket finalist wins the grand final', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'double_elim' }).tournament;
    const players = [user(), user(), user(), user()];
    const entries = players.map((p) => tournamentManager.registerPlayer(p, tournament.tournamentId).entryId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const userByEntry = new Map(entries.map((e, i) => [e, players[i]]));

    function playPairing(localId, winnerEntryId) {
      const pairingId = `${tournament.tournamentId}:${localId}`;
      const pairing = tournamentManager.getPairing(pairingId);
      const u1 = userByEntry.get(pairing.player1EntryId);
      const u2 = userByEntry.get(pairing.player2EntryId);
      advanceToReady(tournament.tournamentId, pairingId, u1.userId, u2.userId);
      tournamentManager.markPairingReady(u1.userId, tournament.tournamentId, pairingId);
      tournamentManager.markPairingReady(u2.userId, tournament.tournamentId, pairingId);
      tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, winnerEntryId);
    }

    playPairing('W1M1', entries[0]);
    playPairing('W1M2', entries[1]);
    playPairing('L1M1', entries[3]);
    playPairing('W2M1', entries[0]);
    playPairing('L2M1', entries[3]);
    playPairing('GF', entries[3]); // losers-bracket finalist wins -> reset required

    expect(tournament.status).toBe('active'); // not complete yet — reset match pending
    const resetPairing = tournamentManager.getPairing(`${tournament.tournamentId}:GF_RESET`);
    expect(resetPairing).not.toBeNull();
    expect(resetPairing.state).toBe('Negotiating');

    playPairing('GF_RESET', entries[3]); // entries[3] wins the reset too -> true champion
    expect(tournament.status).toBe('completed');
    expect(tournament.entries.get(entries[3]).finalRank).toBe(1);
    expect(tournament.entries.get(entries[0]).finalRank).toBe(2);
  });
});

describe('TournamentManager — deadline-sweep-driven walkover and void/replay', () => {
  function shortWindowTournament(format = 'swiss') {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, {
      format,
      ruleSet: { schedulingWindowMs: 5000 },
    }).tournament;
    return { organizer, tournament };
  }

  test('exactly one player ready when the deadline fires: Walkover, tournament completes (2-player swiss)', () => {
    const { organizer, tournament } = shortWindowTournament();
    const p1 = user(); const p2 = user();
    const { entryId: e1 } = tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);

    advanceToReady(tournament.tournamentId, pairing.pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairing.pairingId); // only e1 checks in

    jest.advanceTimersByTime(config.TOURNAMENT_DEADLINE_SCAN_INTERVAL_MS + 6000);

    const resolved = tournamentManager.getPairing(pairing.pairingId);
    expect(resolved.state).toBe('Walkover');
    expect(resolved.result.winnerEntryId).toBe(e1);
    expect(tournament.status).toBe('completed');
  });

  test('nobody negotiates before the deadline: DoubleNoShow -> a fresh replay pairing is created (swiss)', () => {
    const { organizer, tournament } = shortWindowTournament();
    const p1 = user(); const p2 = user();
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [original] = tournamentManager.listPairings(tournament.tournamentId);

    jest.advanceTimersByTime(config.TOURNAMENT_DEADLINE_SCAN_INTERVAL_MS + 6000);

    expect(tournamentManager.getPairing(original.pairingId).state).toBe('DoubleNoShow');
    const pairings = tournamentManager.listPairings(tournament.tournamentId);
    const replay = pairings.find((p) => p.pairingId !== original.pairingId);
    expect(replay).toBeDefined();
    expect(replay.state).toBe('Negotiating');
    expect(replay.player1EntryId).toBe(original.player1EntryId);
    expect(replay.player2EntryId).toBe(original.player2EntryId);
    expect(tournament.status).toBe('active'); // not completed — replay is still pending
  });

  test('double_elim void/replay resets the SAME pairingId in place (bracket references it by id)', () => {
    const { organizer, tournament } = shortWindowTournament('double_elim');
    const players = [user(), user(), user(), user()];
    for (const p of players) tournamentManager.registerPlayer(p, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);

    jest.advanceTimersByTime(config.TOURNAMENT_DEADLINE_SCAN_INTERVAL_MS + 6000);

    const w1m1Id = `${tournament.tournamentId}:W1M1`;
    const w1m1 = tournamentManager.getPairing(w1m1Id);
    expect(w1m1.state).toBe('Negotiating'); // reset in place, not DoubleNoShow
    expect(tournamentManager.listPairings(tournament.tournamentId).filter((p) => p.pairingId === w1m1Id)).toHaveLength(1);
  });
});

// ── recordPairingResult series loop (TODO.md #50) ───────────────────────

describe('TournamentManager — recordPairingResult series loop (TODO.md #50)', () => {
  function twoPlayerTournament(format, ruleSet) {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format, ruleSet }).tournament;
    const p1 = user(); const p2 = user();
    const { entryId: e1 } = tournamentManager.registerPlayer(p1, tournament.tournamentId);
    const { entryId: e2 } = tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);
    advanceToReady(tournament.tournamentId, pairing.pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairing.pairingId);
    tournamentManager.markPairingReady(p2.userId, tournament.tournamentId, pairing.pairingId);
    return { tournament, p1, p2, e1, e2, pairingId: pairing.pairingId };
  }

  /** Re-checks in both players for the next game — no renegotiation, per decision 2. */
  function checkInNextGame(tournamentId, pairingId, p1UserId, p2UserId) {
    tournamentManager.markPairingReady(p1UserId, tournamentId, pairingId);
    tournamentManager.markPairingReady(p2UserId, tournamentId, pairingId);
  }

  test('single mode (default): unaffected — completes after exactly 1 game with reason "normal", matching pre-B50 behavior', () => {
    const { tournament, e1, pairingId } = twoPlayerTournament('swiss', {}); // seriesMode defaults to 'single'
    const result = tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, e1);
    const pairing = tournamentManager.getPairing(pairingId);
    expect(result.seriesComplete).toBeUndefined(); // completion path doesn't set this flag
    expect(pairing.state).toBe('Completed');
    expect(pairing.games).toHaveLength(1);
    expect(pairing.games[0]).toMatchObject({ index: 0, winnerEntryId: e1 });
    expect(pairing.result).toEqual({ winnerEntryId: e1, reason: 'normal' });
  });

  test('single mode: a draw keeps reason "draw", exactly as before B50', () => {
    const { tournament, pairingId } = twoPlayerTournament('swiss', {});
    tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, 'draw');
    const pairing = tournamentManager.getPairing(pairingId);
    expect(pairing.state).toBe('Completed');
    expect(pairing.result).toEqual({ winnerEntryId: null, reason: 'draw' });
  });

  test('fixedCount: series loops back to Ready (not Completed) before the game count is reached', () => {
    const { tournament, e1, e2, pairingId } = twoPlayerTournament('swiss', { seriesMode: 'fixedCount', seriesGameCount: 3 });
    const result = tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, e1);
    expect(result.seriesComplete).toBe(false);

    const pairing = tournamentManager.getPairing(pairingId);
    expect(pairing.state).toBe('Ready');
    expect(pairing.games).toHaveLength(1);
    expect(pairing.seriesScore).toEqual({ [e1]: 1, [e2]: 0 });
    expect(tournamentState.tournamentTimerMap.has(pairingId)).toBe(false); // torn down between games
    expect(tournamentState.pendingDeadlines.has(pairingId)).toBe(true); // fresh check-in deadline tracked
  });

  test('fixedCount: reaching the count completes the pairing with the SERIES winner, reason "series_decided"', () => {
    const { tournament, p1, p2, e1, e2, pairingId } = twoPlayerTournament('swiss', { seriesMode: 'fixedCount', seriesGameCount: 3 });

    tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, e1); // game 1: e1
    checkInNextGame(tournament.tournamentId, pairingId, p1.userId, p2.userId);
    tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, e1); // game 2: e1
    checkInNextGame(tournament.tournamentId, pairingId, p1.userId, p2.userId);
    tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, e2); // game 3: e2

    const pairing = tournamentManager.getPairing(pairingId);
    expect(pairing.state).toBe('Completed');
    expect(pairing.games).toHaveLength(3);
    expect(pairing.games.map((g) => g.winnerEntryId)).toEqual([e1, e1, e2]);
    expect(pairing.seriesScore).toEqual({ [e1]: 2, [e2]: 1 });
    expect(pairing.result).toEqual({ winnerEntryId: e1, reason: 'series_decided' });
  });

  test('fixedCount: a series tied at the count completes with a null (draw) winner', () => {
    const { tournament, p1, p2, e1, e2, pairingId } = twoPlayerTournament('swiss', { seriesMode: 'fixedCount', seriesGameCount: 2 });
    tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, e1);
    checkInNextGame(tournament.tournamentId, pairingId, p1.userId, p2.userId);
    tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, e2);

    const pairing = tournamentManager.getPairing(pairingId);
    expect(pairing.state).toBe('Completed');
    expect(pairing.result).toEqual({ winnerEntryId: null, reason: 'draw' });
  });

  test('raceToMargin: uncapped — drawn games do not decide the series, decisive wins later do', () => {
    const { tournament, p1, p2, e1, e2, pairingId } = twoPlayerTournament('swiss', {
      seriesMode: 'raceToMargin', seriesTargetScore: 3, seriesMargin: 2,
    });

    tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, 'draw');
    expect(tournamentManager.getPairing(pairingId).state).toBe('Ready');
    checkInNextGame(tournament.tournamentId, pairingId, p1.userId, p2.userId);
    tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, 'draw');
    expect(tournamentManager.getPairing(pairingId).state).toBe('Ready'); // still 1-1, nowhere near target

    // e1 wins twice: e1 = 1(from draws) + 2 = 3, e2 = 1 -> target 3 met, margin 2 >= 2 -> complete
    // after only 2 more wins (not 3 — the series ends as soon as the condition
    // is satisfied, it doesn't wait for a pre-planned number of iterations).
    for (let i = 0; i < 2; i++) {
      checkInNextGame(tournament.tournamentId, pairingId, p1.userId, p2.userId);
      tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, e1);
    }

    const pairing = tournamentManager.getPairing(pairingId);
    expect(pairing.state).toBe('Completed');
    expect(pairing.games).toHaveLength(4);
    expect(pairing.seriesScore).toEqual({ [e1]: 3, [e2]: 1 });
    expect(pairing.result).toEqual({ winnerEntryId: e1, reason: 'series_decided' });
  });

  test('double_elim: a series that ends TIED (fixedCount) is void/replay in place, with fresh games[]/seriesScore', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, {
      format: 'double_elim',
      ruleSet: { seriesMode: 'fixedCount', seriesGameCount: 2 },
    }).tournament;
    const players = [user(), user(), user(), user()];
    const userByEntryId = new Map();
    for (const p of players) {
      const { entryId } = tournamentManager.registerPlayer(p, tournament.tournamentId);
      userByEntryId.set(entryId, p);
    }
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);
    const pairingId = pairing.pairingId;
    const p1 = userByEntryId.get(pairing.player1EntryId);
    const p2 = userByEntryId.get(pairing.player2EntryId);

    advanceToReady(tournament.tournamentId, pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairingId);
    tournamentManager.markPairingReady(p2.userId, tournament.tournamentId, pairingId);

    // Game 1: player1 wins. Game 2: player2 wins -> 1-1 tie at count=2.
    tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, pairing.player1EntryId);
    checkInNextGame(tournament.tournamentId, pairingId, p1.userId, p2.userId);
    const result = tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, pairing.player2EntryId);

    expect(result.replay).toBeDefined();
    const afterPairing = tournamentManager.getPairing(pairingId); // double_elim reuses the SAME pairingId
    expect(afterPairing.state).toBe('Negotiating');
    expect(afterPairing.games).toEqual([]); // stale series history does not leak into the replay
    expect(afterPairing.seriesScore).toBeNull();
  });
});

// ── Mid-series walkover forfeits the whole remaining series (TODO.md #50 decision 6) ──

describe('TournamentManager — mid-series no-show forfeits the whole remaining series', () => {
  test('a no-show for game 2 walks the ENTIRE pairing over, discarding the series in progress (not just that game)', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, {
      format: 'swiss',
      ruleSet: { schedulingWindowMs: 5000, seriesMode: 'fixedCount', seriesGameCount: 3 },
    }).tournament;
    const p1 = user(); const p2 = user();
    const { entryId: e1 } = tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);
    const pairingId = pairing.pairingId;

    advanceToReady(tournament.tournamentId, pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairingId);
    tournamentManager.markPairingReady(p2.userId, tournament.tournamentId, pairingId);

    tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, e1); // game 1 done, series continues
    expect(tournamentManager.getPairing(pairingId).state).toBe('Ready');

    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairingId); // only p1 shows up for game 2

    jest.advanceTimersByTime(config.TOURNAMENT_DEADLINE_SCAN_INTERVAL_MS + 6000);

    const resolved = tournamentManager.getPairing(pairingId);
    expect(resolved.state).toBe('Walkover');
    expect(resolved.result).toEqual({ winnerEntryId: e1, reason: 'walkover' });
    // Game 1's already-played result isn't erased, but doesn't change the outcome —
    // the whole remaining series is forfeited, not scored out.
    expect(resolved.games).toHaveLength(1);
    expect(tournament.status).toBe('completed');
  });
});

// ── cancelTournament (TODO.md #59 / docs/instruction/B59-*.md) ─────────────

describe('TournamentManager — cancelTournament', () => {
  test('cancel from draft: no pairings yet, tournament flips to cancelled and persists reason/timestamp', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user();
    tournamentManager.registerPlayer(p1, tournament.tournamentId);

    const { tournament: cancelled, cancelledLivePairingIds } =
      tournamentManager.cancelTournament(organizer.userId, tournament.tournamentId, 'changed my mind');

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelReason).toBe('changed my mind');
    expect(cancelled.cancelledAt).toBeTruthy();
    expect(cancelledLivePairingIds).toEqual([]);

    const row = database.getTournamentById(tournament.tournamentId);
    expect(row.status).toBe('cancelled');
    expect(row.cancel_reason).toBe('changed my mind');
  });

  test('cancel from active with a live InProgress pairing: pairing forced to Cancelled, timer torn down, pairingId reported as live', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user(); const p2 = user();
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);

    advanceToReady(tournament.tournamentId, pairing.pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairing.pairingId);
    tournamentManager.markPairingReady(p2.userId, tournament.tournamentId, pairing.pairingId);
    expect(tournamentState.tournamentTimerMap.has(pairing.pairingId)).toBe(true);

    const { cancelledLivePairingIds } = tournamentManager.cancelTournament(organizer.userId, tournament.tournamentId);

    expect(cancelledLivePairingIds).toEqual([pairing.pairingId]);
    expect(tournamentState.tournamentTimerMap.has(pairing.pairingId)).toBe(false);
    const resolved = tournamentManager.getPairing(pairing.pairingId);
    expect(resolved.state).toBe('Cancelled');
    expect(resolved.result.winnerEntryId).toBeNull();
    expect(tournament.status).toBe('cancelled');
  });

  test('cancel with pairings in every non-terminal state at once: all forced to Cancelled, only the InProgress one reported as live', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    tournament.ruleSet.scheduleMode = 'rounds'; // legacy round mode (pre-#550 tournament)
    const players = Array.from({ length: 8 }, () => user());
    for (const p of players) tournamentManager.registerPlayer(p, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const pairings = tournamentManager.listPairings(tournament.tournamentId);
    expect(pairings).toHaveLength(4);
    const userIdFor = (entryId) => tournament.entries.get(entryId).userId;
    const [pNegotiating, pReported, pReady, pInProgress] = pairings;

    // pNegotiating: left untouched.
    tournamentManager.reportPairingTime(
      userIdFor(pReported.player1EntryId), tournament.tournamentId, pReported.pairingId, '2026-09-01T10:00:00Z'
    ); // 'Reported', no confirm

    advanceToReady(tournament.tournamentId, pReady.pairingId, userIdFor(pReady.player1EntryId), userIdFor(pReady.player2EntryId));
    // 'Ready', no check-in

    advanceToReady(tournament.tournamentId, pInProgress.pairingId, userIdFor(pInProgress.player1EntryId), userIdFor(pInProgress.player2EntryId));
    tournamentManager.markPairingReady(userIdFor(pInProgress.player1EntryId), tournament.tournamentId, pInProgress.pairingId);
    tournamentManager.markPairingReady(userIdFor(pInProgress.player2EntryId), tournament.tournamentId, pInProgress.pairingId);
    expect(tournamentManager.getPairing(pInProgress.pairingId).state).toBe('InProgress');

    const { cancelledLivePairingIds } = tournamentManager.cancelTournament(organizer.userId, tournament.tournamentId, 'test');

    expect(cancelledLivePairingIds).toEqual([pInProgress.pairingId]);
    for (const p of [pNegotiating, pReported, pReady, pInProgress]) {
      const resolved = tournamentManager.getPairing(p.pairingId);
      expect(resolved.state).toBe('Cancelled');
      expect(resolved.result.winnerEntryId).toBeNull();
    }
    expect(tournament.status).toBe('cancelled');
  });

  test('does not touch pairings that are already terminal (e.g. Completed) — their result stands as history', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    tournament.ruleSet.scheduleMode = 'rounds'; // legacy round mode (pre-#550 tournament)
    const players = [user(), user(), user(), user()];
    for (const p of players) tournamentManager.registerPlayer(p, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const pairings = tournamentManager.listPairings(tournament.tournamentId);
    expect(pairings).toHaveLength(2);
    const userIdFor = (entryId) => tournament.entries.get(entryId).userId;
    const [pDone, pOpen] = pairings;

    advanceToReady(tournament.tournamentId, pDone.pairingId, userIdFor(pDone.player1EntryId), userIdFor(pDone.player2EntryId));
    tournamentManager.markPairingReady(userIdFor(pDone.player1EntryId), tournament.tournamentId, pDone.pairingId);
    tournamentManager.markPairingReady(userIdFor(pDone.player2EntryId), tournament.tournamentId, pDone.pairingId);
    tournamentManager.recordPairingResult(tournament.tournamentId, pDone.pairingId, pDone.player1EntryId);
    const doneResultBefore = tournamentManager.getPairing(pDone.pairingId).result;
    expect(tournamentManager.getPairing(pDone.pairingId).state).toBe('Completed');
    expect(tournament.status).toBe('active'); // round not fully complete — pOpen is still Negotiating

    tournamentManager.cancelTournament(organizer.userId, tournament.tournamentId);

    const doneAfter = tournamentManager.getPairing(pDone.pairingId);
    expect(doneAfter.state).toBe('Completed');
    expect(doneAfter.result).toEqual(doneResultBefore);
    expect(tournamentManager.getPairing(pOpen.pairingId).state).toBe('Cancelled');
  });

  test('rejects a non-organizer with ORGANIZER_ONLY, leaving the tournament untouched', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const intruder = user();

    const { error, code } = tournamentManager.cancelTournament(intruder.userId, tournament.tournamentId);
    expect(code).toBe('ORGANIZER_ONLY');
    expect(error).toBeTruthy();
    expect(tournament.status).toBe('draft');
  });

  test('cancelling twice: the second call fails with TOURNAMENT_NOT_CANCELLABLE, not a silent no-op or a crash', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;

    tournamentManager.cancelTournament(organizer.userId, tournament.tournamentId);
    expect(tournament.status).toBe('cancelled');

    expect(() => {
      const { error, code } = tournamentManager.cancelTournament(organizer.userId, tournament.tournamentId);
      expect(code).toBe('TOURNAMENT_NOT_CANCELLABLE');
      expect(error).toBeTruthy();
    }).not.toThrow();
  });

  test('cancelling an already-completed tournament fails with TOURNAMENT_NOT_CANCELLABLE', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user(); const p2 = user();
    const { entryId: e1 } = tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);
    advanceToReady(tournament.tournamentId, pairing.pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairing.pairingId);
    tournamentManager.markPairingReady(p2.userId, tournament.tournamentId, pairing.pairingId);
    tournamentManager.recordPairingResult(tournament.tournamentId, pairing.pairingId, e1);
    expect(tournament.status).toBe('completed');

    const { error, code } = tournamentManager.cancelTournament(organizer.userId, tournament.tournamentId);
    expect(code).toBe('TOURNAMENT_NOT_CANCELLABLE');
    expect(error).toBeTruthy();
  });

  test('unknown tournamentId fails with TOURNAMENT_NOT_FOUND, not a throw', () => {
    const organizer = user();
    expect(() => {
      const { code } = tournamentManager.cancelTournament(organizer.userId, 'nonexistent-id');
      expect(code).toBe('TOURNAMENT_NOT_FOUND');
    }).not.toThrow();
  });
});

// ── Registration limits (#246) ──────────────────────────────────────────

describe('TournamentManager — registration cap / close (#246)', () => {
  const make = (ruleSet) => tournamentManager.createTournament(user(), { format: 'swiss', ruleSet }).tournament;

  test('maxPlayers is validated: int 2..512, else dropped to null', () => {
    expect(make({ maxPlayers: 8 }).ruleSet.maxPlayers).toBe(8);
    for (const bad of [1, 0, -3, 513, 2.5, '8', null, NaN]) expect(make({ maxPlayers: bad }).ruleSet.maxPlayers).toBeNull();
    expect(make({}).ruleSet.maxPlayers).toBeNull();
  });

  test('registrationClosesAt keeps only real YYYY-MM-DD days', () => {
    expect(make({ registrationClosesAt: '2030-05-01' }).ruleSet.registrationClosesAt).toBe('2030-05-01');
    expect(make({ registrationClosesAt: '2026-02-31' }).ruleSet.registrationClosesAt).toBeNull();
    expect(make({ registrationClosesAt: 'soon' }).ruleSet.registrationClosesAt).toBeNull();
  });

  test('the cap rejects the entry past maxPlayers with TOURNAMENT_FULL; unregistering frees a seat', () => {
    const t = make({ maxPlayers: 2 });
    const [a, b, c] = [user(), user(), user()];
    expect(tournamentManager.registerPlayer(a, t.tournamentId).error).toBeUndefined();
    expect(tournamentManager.registerPlayer(b, t.tournamentId).error).toBeUndefined();
    expect(tournamentManager.registerPlayer(c, t.tournamentId).code).toBe('TOURNAMENT_FULL');
    expect(t.entries.size).toBe(2);
    tournamentManager.unregisterPlayer(a.userId, t.tournamentId);
    expect(tournamentManager.registerPlayer(c, t.tournamentId).error).toBeUndefined();
  });

  test('an already-registered player still gets ALREADY_REGISTERED (not FULL) when the cap is hit', () => {
    const t = make({ maxPlayers: 2 });
    const [a, b] = [user(), user()];
    tournamentManager.registerPlayer(a, t.tournamentId);
    tournamentManager.registerPlayer(b, t.tournamentId);
    expect(tournamentManager.registerPlayer(a, t.tournamentId).code).toBe('ALREADY_REGISTERED');
  });

  test('registrationClosesAt: open through that UTC day, REGISTRATION_CLOSED the day after; endsAt closes too', () => {
    const t = make({ registrationClosesAt: '2030-05-01' });
    const day = (iso) => Date.parse(iso);
    expect(tournamentManager._registrationBlock(t, day('2030-05-01T23:59:59Z'))).toBeNull();
    expect(tournamentManager._registrationBlock(t, day('2030-05-02T00:00:00Z')).code).toBe('REGISTRATION_CLOSED');
    const e = make({ endsAt: '2030-06-10' });
    expect(tournamentManager._registrationBlock(e, day('2030-06-10T12:00:00Z'))).toBeNull();
    expect(tournamentManager._registrationBlock(e, day('2030-06-11T00:00:00Z')).code).toBe('REGISTRATION_CLOSED');
    // earliest of the two wins
    const both = make({ registrationClosesAt: '2030-05-01', endsAt: '2030-06-10' });
    expect(tournamentManager._registrationBlock(both, day('2030-05-02T00:00:00Z')).code).toBe('REGISTRATION_CLOSED');
  });

  test('a past registrationClosesAt blocks registerPlayer for real', () => {
    const t = make({ registrationClosesAt: '2020-01-01' });
    expect(tournamentManager.registerPlayer(user(), t.tournamentId).code).toBe('REGISTRATION_CLOSED');
  });

  test('startsAt gates Start: future day → TOURNAMENT_NOT_YET (stays draft); past/none starts', () => {
    const org = user();
    const future = tournamentManager.createTournament(org, { format: 'swiss', ruleSet: { startsAt: '2099-01-01' } }).tournament;
    tournamentManager.registerPlayer(user(), future.tournamentId);
    tournamentManager.registerPlayer(user(), future.tournamentId);
    const res = tournamentManager.startTournament(org.userId, future.tournamentId);
    expect(res.code).toBe('TOURNAMENT_NOT_YET');
    expect(future.status).toBe('draft');

    const past = tournamentManager.createTournament(org, { format: 'swiss', ruleSet: { startsAt: '2020-01-01' } }).tournament;
    tournamentManager.registerPlayer(user(), past.tournamentId);
    tournamentManager.registerPlayer(user(), past.tournamentId);
    expect(tournamentManager.startTournament(org.userId, past.tournamentId).error).toBeUndefined();
  });

  test('listTournaments exposes maxPlayers + registrationOpen', () => {
    const t = make({ maxPlayers: 2 });
    tournamentManager.registerPlayer(user(), t.tournamentId);
    let row = tournamentManager.listTournaments().find((x) => x.tournamentId === t.tournamentId);
    expect(row).toMatchObject({ maxPlayers: 2, registrationOpen: true });
    tournamentManager.registerPlayer(user(), t.tournamentId);
    row = tournamentManager.listTournaments().find((x) => x.tournamentId === t.tournamentId);
    expect(row.registrationOpen).toBe(false);
  });

  test('limits survive a reload (ruleSet persisted)', () => {
    const t = make({ maxPlayers: 3, registrationClosesAt: '2030-05-01' });
    reload();
    const r = tournamentManager.getTournament(t.tournamentId).ruleSet;
    expect(r.maxPlayers).toBe(3);
    expect(r.registrationClosesAt).toBe('2030-05-01');
  });
});

// ── Reload from DB (TODO.md #77) ────────────────────────────────────────────

/** Wipe all three in-memory Maps and rebuild them purely from SQLite. */
function reload() {
  tournamentManager.tournaments.clear();
  tournamentManager.pairings.clear();
  tournamentManager.userTournamentMap.clear();
  tournamentManager.loadTournamentsFromDb();
}

describe('TournamentManager — loadTournamentsFromDb', () => {
  test('reload does not throw, and picks up exactly what is in the DB (this file shares one :memory: DB across tests, so "empty" isn\'t guaranteed here)', () => {
    const expectedCount = database.getAllTournaments().length;
    expect(() => reload()).not.toThrow();
    expect(tournamentManager.tournaments.size).toBe(expectedCount);
  });

  test('a draft tournament (never started) reloads with its entries, no pairings', () => {
    const organizer = user({ displayName: 'Người tổ chức' });
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss', name: 'Giải mùa xuân' }).tournament;
    const p1 = user();
    const { entryId } = tournamentManager.registerPlayer(p1, tournament.tournamentId);

    reload();

    const reloaded = tournamentManager.getTournament(tournament.tournamentId);
    expect(reloaded.status).toBe('draft');
    expect(reloaded.name).toBe('Giải mùa xuân');
    expect(reloaded.organizerName).toBe('Người tổ chức');
    expect(reloaded.entries.get(entryId).displayName).toBe(p1.displayName);
    expect(tournamentManager.listPairings(tournament.tournamentId)).toHaveLength(0);
    expect(tournamentManager.userTournamentMap.get(p1.userId).has(tournament.tournamentId)).toBe(true);
  });

  test('#240: a guest entry keeps its guest id across reload — still isGuest, still in userTournamentMap, still found by id', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const g = guest();
    // #632: guests can no longer register, so seed the legacy row the way old tournaments stored it.
    const entryId = 'legacy-guest-240';
    database.saveTournamentPlayer({ entryId, tournamentId: tournament.tournamentId, playerId: null, guestId: g.userId, displayName: g.displayName, registeredAt: new Date().toISOString() });
    tournamentManager.registerPlayer(user(), tournament.tournamentId);

    reload();

    const reloaded = tournamentManager.getTournament(tournament.tournamentId);
    const entry = reloaded.entries.get(entryId);
    expect(entry.userId).toBe(g.userId);
    expect(entry.isGuest).toBe(true);
    expect(tournamentManager.userTournamentMap.get(g.userId).has(tournament.tournamentId)).toBe(true);
    expect(tournamentManager._findEntryIdByUserId(reloaded, g.userId)).toBe(entryId);
  });

  test('#242: seeds are assigned + persisted at start, and a reload keeps the bracket even when registered_at would reorder (same-ms ties)', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'double_elim' }).tournament;
    const entryIds = [user(), user(), user(), user()].map((p) => tournamentManager.registerPlayer(p, tournament.tournamentId).entryId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    expect(entryIds.map((id) => tournament.entries.get(id).seed)).toEqual([1, 2, 3, 4]);
    const before = tournament.bracket.playersBySeed.slice();
    expect(before).toEqual(entryIds);

    // Simulate ms-tie / clock skew: the first registrant now sorts LAST by registered_at.
    database.db.prepare('UPDATE tournament_players SET registered_at = ? WHERE entry_id = ?').run('2999-01-01T00:00:00.000Z', entryIds[0]);
    reload();

    const reloaded = tournamentManager.getTournament(tournament.tournamentId);
    expect(reloaded.bracket.playersBySeed).toEqual(before);
    expect(entryIds.map((id) => reloaded.entries.get(id).seed)).toEqual([1, 2, 3, 4]);
  });

  test('organizer name round-trips for a guest organizer too', () => {
    const organizer = guest({ displayName: 'Khách tổ chức' });
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;

    reload();

    expect(tournamentManager.getTournament(tournament.tournamentId).organizerName).toBe('Khách tổ chức');
  });

  test('legacy guest rows (no guest_id) still reload unlinked — userId null, absent from userTournamentMap', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    database.saveTournamentPlayer({ entryId: 'legacy-guest-entry', tournamentId: tournament.tournamentId, playerId: null, displayName: 'Khách cũ', registeredAt: new Date().toISOString() });

    reload();

    const entry = tournamentManager.getTournament(tournament.tournamentId).entries.get('legacy-guest-entry');
    expect(entry.userId).toBeNull();
    expect(entry.isGuest).toBe(true);
    expect(entry.displayName).toBe('Khách cũ');
  });

  test('swiss: reloaded pairing/round/standings state matches pre-reload state, and play continues correctly after reload', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user(); const p2 = user();
    const { entryId: e1 } = tournamentManager.registerPlayer(p1, tournament.tournamentId);
    const { entryId: e2 } = tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);
    advanceToReady(tournament.tournamentId, pairing.pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairing.pairingId);
    tournamentManager.markPairingReady(p2.userId, tournament.tournamentId, pairing.pairingId);
    tournamentManager.recordPairingResult(tournament.tournamentId, pairing.pairingId, e1);
    expect(tournament.status).toBe('completed'); // 2 players, 1 round -> done

    reload();

    const reloaded = tournamentManager.getTournament(tournament.tournamentId);
    expect(reloaded.status).toBe('completed');
    expect(reloaded.entries.get(e1).finalRank).toBe(1);
    expect(reloaded.entries.get(e2).finalRank).toBe(2);
    const reloadedPairing = tournamentManager.getPairing(pairing.pairingId);
    expect(reloadedPairing.state).toBe('Completed');
    expect(reloadedPairing.result.winnerEntryId).toBe(e1);
    expect(reloadedPairing.roundIndex).toBe(1);
  });

  test('round robin: allRounds/currentRoundIndex regenerate correctly, and a post-reload result still advances the schedule', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    tournament.ruleSet.scheduleMode = 'rounds'; // legacy round mode (pre-#550 tournament)
    const p1 = user(); const p2 = user(); const p3 = user();
    const { entryId: e1 } = tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.registerPlayer(p3, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);

    reload();

    let reloaded = tournamentManager.getTournament(tournament.tournamentId);
    expect(reloaded.allRounds).toHaveLength(3);
    expect(reloaded.currentRoundIndex).toBe(0);
    expect(reloaded.status).toBe('active');

    // Play the reloaded tournament out to completion the same way the live
    // round-advancement test does — proves _advanceIfRoundComplete/
    // _materializeRound keep working against reconstructed state.
    const entryToUser = (entryId) => [p1, p2, p3].find((u) => {
      const found = Array.from(reloaded.entries.values()).find((e) => e.entryId === entryId);
      return found && found.userId === u.userId;
    });
    let guard = 0;
    while (reloaded.status === 'active' && guard < 10) {
      guard++;
      const real = tournamentManager.listPairings(tournament.tournamentId)
        .find((p) => p.player2EntryId !== null && p.state !== 'Completed');
      if (!real) break;
      const u1 = entryToUser(real.player1EntryId);
      const u2 = entryToUser(real.player2EntryId);
      advanceToReady(tournament.tournamentId, real.pairingId, u1.userId, u2.userId);
      tournamentManager.markPairingReady(u1.userId, tournament.tournamentId, real.pairingId);
      tournamentManager.markPairingReady(u2.userId, tournament.tournamentId, real.pairingId);
      tournamentManager.recordPairingResult(tournament.tournamentId, real.pairingId, real.player1EntryId);
    }

    expect(reloaded.status).toBe('completed');
    expect(reloaded.completedPairings).toHaveLength(6);
    expect(reloaded.entries.get(e1).finalRank).toBeTruthy();
  });

  test('double elim: bracket/bracketResults/bracketMatchId reconstruct, and a post-reload result still syncs the next bracket match', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'double_elim' }).tournament;
    const players = [user(), user(), user(), user()];
    const entries = players.map((p) => tournamentManager.registerPlayer(p, tournament.tournamentId).entryId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const userByEntry = new Map(entries.map((e, i) => [e, players[i]]));

    function playPairing(localId, winnerEntryId) {
      const pairingId = `${tournament.tournamentId}:${localId}`;
      const pairing = tournamentManager.getPairing(pairingId);
      const u1 = userByEntry.get(pairing.player1EntryId);
      const u2 = userByEntry.get(pairing.player2EntryId);
      advanceToReady(tournament.tournamentId, pairingId, u1.userId, u2.userId);
      tournamentManager.markPairingReady(u1.userId, tournament.tournamentId, pairingId);
      tournamentManager.markPairingReady(u2.userId, tournament.tournamentId, pairingId);
      tournamentManager.recordPairingResult(tournament.tournamentId, pairingId, winnerEntryId);
    }

    // Play only W1M1/W1M2 (winners round 1), then reload mid-tournament.
    playPairing('W1M1', entries[0]);
    playPairing('W1M2', entries[1]);

    reload();

    const reloaded = tournamentManager.getTournament(tournament.tournamentId);
    expect(reloaded.status).toBe('active');
    expect(reloaded.bracket).toBeTruthy();
    expect(reloaded.bracketResults.get('W1M1')).toBe(entries[0]);
    expect(reloaded.bracketResults.get('W1M2')).toBe(entries[1]);
    const l1m1 = tournamentManager.getPairing(`${tournament.tournamentId}:L1M1`);
    expect(l1m1.bracketMatchId).toBe('L1M1');

    // Finish the bracket post-reload the same way the live test does.
    playPairing('L1M1', entries[3]);
    playPairing('W2M1', entries[0]);
    playPairing('L2M1', entries[3]);
    playPairing('GF', entries[0]);

    expect(reloaded.status).toBe('completed');
    expect(reloaded.entries.get(entries[0]).finalRank).toBe(1);
    expect(reloaded.entries.get(entries[3]).finalRank).toBe(2);
  });

  test('a bye pairing reloads with entry.hadBye === true', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    tournament.ruleSet.scheduleMode = 'rounds'; // legacy round mode (pre-#550 tournament)
    const players = [user(), user(), user()];
    const entries = players.map((p) => tournamentManager.registerPlayer(p, tournament.tournamentId).entryId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const bye = tournamentManager.listPairings(tournament.tournamentId).find((p) => p.player2EntryId === null);
    expect(bye).toBeTruthy();

    reload();

    const reloaded = tournamentManager.getTournament(tournament.tournamentId);
    expect(reloaded.entries.get(bye.player1EntryId).hadBye).toBe(true);
    const noBye = entries.filter((e) => e !== bye.player1EntryId);
    for (const e of noBye) expect(reloaded.entries.get(e).hadBye).toBe(false);
  });

  test('a pairing frozen at InProgress reloads demoted to Ready, readyPlayers empty, deadline re-armed', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user(); const p2 = user();
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);
    advanceToReady(tournament.tournamentId, pairing.pairingId, p1.userId, p2.userId);
    tournamentManager.markPairingReady(p1.userId, tournament.tournamentId, pairing.pairingId);
    tournamentManager.markPairingReady(p2.userId, tournament.tournamentId, pairing.pairingId);
    expect(tournamentManager.getPairing(pairing.pairingId).state).toBe('InProgress');

    reload();

    const reloaded = tournamentManager.getPairing(pairing.pairingId);
    expect(reloaded.state).toBe('Ready');
    expect(reloaded.readyPlayers.size).toBe(0);
    expect(tournamentState.pendingDeadlines.has(pairing.pairingId)).toBe(true);

    // The demotion is persisted, not just in-memory — a second reload sees
    // 'Ready', not 'InProgress' again.
    const row = database.getPairingsByTournament(tournament.tournamentId).find((r) => r.id === pairing.pairingId);
    expect(row.state).toBe('Ready');
  });

  test('a pairing frozen at Reported reloads demoted to Negotiating, reportedBy/proposedTime reset', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const p1 = user(); const p2 = user();
    tournamentManager.registerPlayer(p1, tournament.tournamentId);
    tournamentManager.registerPlayer(p2, tournament.tournamentId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    const [pairing] = tournamentManager.listPairings(tournament.tournamentId);
    tournamentManager.reportPairingTime(p1.userId, tournament.tournamentId, pairing.pairingId, '2026-09-01T10:00:00Z');
    expect(tournamentManager.getPairing(pairing.pairingId).state).toBe('Reported');

    reload();

    const reloaded = tournamentManager.getPairing(pairing.pairingId);
    expect(reloaded.state).toBe('Negotiating');
    expect(reloaded.reportedBy).toBeNull();
    expect(reloaded.proposedTime).toBeNull();
  });

  test('a cancelled tournament reloads with cancelledAt/cancelReason intact', () => {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    tournamentManager.cancelTournament(organizer.userId, tournament.tournamentId, 'lý do huỷ');

    reload();

    const reloaded = tournamentManager.getTournament(tournament.tournamentId);
    expect(reloaded.status).toBe('cancelled');
    expect(reloaded.cancelReason).toBe('lý do huỷ');
    expect(reloaded.cancelledAt).toBeTruthy();
  });

  test('userTournamentMap rebuilds correctly for a user registered in multiple tournaments', () => {
    const organizer = user();
    const p1 = user();
    const t1 = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    const t2 = tournamentManager.createTournament(organizer, { format: 'round_robin' }).tournament;
    tournamentManager.registerPlayer(p1, t1.tournamentId);
    tournamentManager.registerPlayer(p1, t2.tournamentId);

    reload();

    const set = tournamentManager.userTournamentMap.get(p1.userId);
    expect(set.has(t1.tournamentId)).toBe(true);
    expect(set.has(t2.tournamentId)).toBe(true);
  });
});

// ── B241: replay cap + drop/forfeit ──────────────────────────────────────

describe('TournamentManager — B241 replay cap and withdraw', () => {
  // One deadline firing for every pending pairing — deterministic, unlike
  // advancing fake timers (a long advance can fire several sweeps in a row).
  const SWEEP = (tid) => {
    for (const p of [...tournamentManager.pairings.values()]) {
      if (p.tournamentId !== tid) continue;
      if (!['Paired', 'Negotiating', 'Reported', 'Ready'].includes(p.state)) continue;
      tournamentManager._handlePairingDeadline(p.pairingId, p.tournamentId);
    }
  };

  function started(format, n, ruleSet = { schedulingWindowMs: 5000 }) {
    const organizer = user();
    const tournament = tournamentManager.createTournament(organizer, { format, ruleSet }).tournament;
    const players = Array.from({ length: n }, () => user());
    const entryIds = players.map((p) => tournamentManager.registerPlayer(p, tournament.tournamentId).entryId);
    tournamentManager.startTournament(organizer.userId, tournament.tournamentId);
    return { organizer, tournament, players, entryIds };
  }

  test('two absent players terminate: 2 replays, then the higher seed advances (swiss)', () => {
    const { tournament } = started('swiss', 2);
    for (let i = 0; i < 2; i++) SWEEP(tournament.tournamentId); // 2 voids -> replays
    expect(tournament.status).toBe('active');
    SWEEP(tournament.tournamentId); // 3rd double no-show hits the cap
    expect(tournament.status).toBe('completed');
    const walkovers = tournamentManager.listPairings(tournament.tournamentId).filter((p) => p.state === 'Walkover');
    expect(walkovers).toHaveLength(1);
    expect(walkovers[0].result.reason).toBe('noshow_cap');
    const winner = tournament.entries.get(walkovers[0].result.winnerEntryId);
    expect(winner.seed).toBe(Math.min(...[...tournament.entries.values()].map((e) => e.seed)));
  });

  test('double_elim in-place reset also hits the cap and advances a player', () => {
    const { tournament } = started('double_elim', 2);
    for (let i = 0; i < 3; i++) SWEEP(tournament.tournamentId);
    const matches = tournamentManager.listPairings(tournament.tournamentId);
    expect(matches.some((p) => p.result && p.result.reason === 'noshow_cap')).toBe(true);
  });

  test('noShowCount survives a reload', () => {
    const { tournament } = started('swiss', 2);
    SWEEP(tournament.tournamentId);
    const live = tournamentManager.listPairings(tournament.tournamentId).find((p) => p.state === 'Negotiating');
    expect(live.noShowCount).toBe(1);
    const row = database.getPairingsByTournament(tournament.tournamentId).find((r) => r.id === live.pairingId);
    expect(row.noshow_count).toBe(1);
  });

  test('swiss: withdrawing forfeits the pending match to the opponent and persists the flag', () => {
    const { tournament, players, entryIds } = started('swiss', 4);
    const res = tournamentManager.withdrawPlayer(players[0].userId, tournament.tournamentId);
    expect(res.error).toBeUndefined();
    expect(tournament.entries.get(entryIds[0]).withdrawn).toBe(true);
    const mine = tournamentManager.listPairings(tournament.tournamentId)
      .find((p) => (p.player1EntryId === entryIds[0] || p.player2EntryId === entryIds[0]));
    expect(mine.state).toBe('Walkover');
    expect(mine.result.reason).toBe('withdrawn');
    expect(mine.result.winnerEntryId).not.toBe(entryIds[0]);
    expect(database.getTournamentPlayers(tournament.tournamentId).find((r) => r.entry_id === entryIds[0]).withdrawn).toBe(1);
  });

  test('swiss: a withdrawn player is not paired in the next round', () => {
    const { tournament, players, entryIds } = started('swiss', 4);
    tournamentManager.withdrawPlayer(players[0].userId, tournament.tournamentId);
    // finish the other match via organizer-free walkover (deadline sweep, one ready)
    for (const p of tournamentManager.listPairings(tournament.tournamentId)) {
      if (p.state === 'Negotiating') {
        advanceToReady(tournament.tournamentId, p.pairingId,
          players[entryIds.indexOf(p.player1EntryId)].userId, players[entryIds.indexOf(p.player2EntryId)].userId);
        tournamentManager.markPairingReady(players[entryIds.indexOf(p.player1EntryId)].userId, tournament.tournamentId, p.pairingId);
      }
    }
    SWEEP(tournament.tournamentId);
    const round2 = tournamentManager.listPairings(tournament.tournamentId).filter((p) => p.roundIndex === 2);
    expect(round2.length).toBeGreaterThan(0);
    expect(round2.some((p) => p.player1EntryId === entryIds[0] || p.player2EntryId === entryIds[0])).toBe(false);
  });

  test('round_robin: every remaining game of a dropped player is auto-forfeited, tournament finishes', () => {
    const { organizer, tournament, entryIds } = started('round_robin', 3);
    expect(tournamentManager.withdrawPlayer(organizer.userId, tournament.tournamentId, entryIds[2]).error).toBeUndefined();
    // the other two still have to play each other; absent => cap -> terminates
    for (let i = 0; i < 4; i++) SWEEP(tournament.tournamentId);
    expect(tournament.status).toBe('completed');
    const forfeits = tournamentManager.listPairings(tournament.tournamentId).filter((p) => p.result && p.result.reason === 'withdrawn');
    expect(forfeits.length).toBe(2);
    expect(tournament.entries.get(entryIds[2]).finalRank).toBeDefined();
  });

  test('double_elim: dropped player\'s opponent advances and later matches auto-forfeit', () => {
    const { organizer, tournament, entryIds } = started('double_elim', 4);
    const res = tournamentManager.withdrawPlayer(organizer.userId, tournament.tournamentId, entryIds[0]);
    expect(res.error).toBeUndefined();
    const all = tournamentManager.listPairings(tournament.tournamentId);
    const forfeited = all.filter((p) => p.result && p.result.reason === 'withdrawn');
    expect(forfeited.length).toBeGreaterThanOrEqual(1);
    for (const p of forfeited) expect(p.result.winnerEntryId).not.toBe(entryIds[0]);
    // dropped player never sits in a live (non-terminal) match
    expect(all.filter((p) => !['Walkover', 'Completed', 'DoubleNoShow'].includes(p.state))
      .some((p) => p.player1EntryId === entryIds[0] || p.player2EntryId === entryIds[0])).toBe(false);
  });

  test('double_elim: dropping all but one player completes the tournament', () => {
    const { organizer, tournament, entryIds } = started('double_elim', 4);
    for (const id of entryIds.slice(1)) tournamentManager.withdrawPlayer(organizer.userId, tournament.tournamentId, id);
    expect(tournament.status).toBe('completed');
  });

  test('authorization and state guards', () => {
    const { organizer, tournament, players, entryIds } = started('swiss', 4);
    expect(tournamentManager.withdrawPlayer(players[0].userId, tournament.tournamentId, entryIds[1]).code).toBe('ORGANIZER_ONLY');
    expect(tournamentManager.withdrawPlayer(user().userId, tournament.tournamentId).code).toBe('NOT_A_PARTICIPANT');
    expect(tournamentManager.withdrawPlayer(players[0].userId, tournament.tournamentId).error).toBeUndefined();
    expect(tournamentManager.withdrawPlayer(players[0].userId, tournament.tournamentId).code).toBe('ALREADY_WITHDRAWN');
    const draft = tournamentManager.createTournament(organizer, { format: 'swiss' }).tournament;
    expect(tournamentManager.withdrawPlayer(organizer.userId, draft.tournamentId, 'x').code).toBe('TOURNAMENT_NOT_ACTIVE');
  });

  test('withdrawn flag survives reload', () => {
    const { tournament, players, entryIds } = started('swiss', 4);
    tournamentManager.withdrawPlayer(players[0].userId, tournament.tournamentId);
    const row = database.getTournamentPlayers(tournament.tournamentId).find((r) => r.entry_id === entryIds[0]);
    expect(!!row.withdrawn).toBe(true);
  });
});
