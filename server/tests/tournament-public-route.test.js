'use strict';

/**
 * tournament-public-route.test.js — #547: GET /api/tournaments/:id/public, the logged-out read of one
 * tournament. Same payload as the `tournament:detail` socket event, minus every user / guest id;
 * club-hosted and draft tournaments are 404 (gated on the DB row, not the in-memory object).
 */

jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() { return new Actual(':memory:'); };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const express = require('express');
const http = require('http');
const database = require('../db/database');
const tournamentManager = require('../managers/tournament/TournamentManager');
const router = require('../routes/tournamentGames');

database.db.pragma('foreign_keys = OFF');
const NOW = '2026-12-05T10:00:00.000Z';

function memTournament(id, extra = {}) {
  const entries = new Map([
    ['e1', { entryId: 'e1', userId: 'user-111', displayName: 'Ana', isGuest: false, seed: 1, finalRank: null, withdrawn: false }],
    ['e2', { entryId: 'e2', userId: 'guest_abc', displayName: 'Khách 1', isGuest: true, seed: 2, finalRank: null, withdrawn: false }],
  ]);
  return {
    tournamentId: id, name: `N-${id}`, format: 'swiss', organizerId: 'user-111', organizerName: 'Ana',
    ruleSet: { boardSize: 15 }, status: 'active', entries, teams: new Map(), createdAt: NOW, startedAt: NOW,
    completedAt: null, currentRoundIndex: 1, totalRounds: 3, ...extra,
  };
}

let server;
let base;
beforeAll(async () => {
  const ins = database.db.prepare(`INSERT INTO tournaments (id, name, format, organizer_name, rule_set, status, created_at, club_id)
    VALUES (?, 'x', 'swiss', 'Ana', '{}', ?, ?, ?)`);
  ins.run('t-open', 'active', NOW, null);
  ins.run('t-done', 'completed', NOW, null);
  ins.run('t-draft', 'draft', NOW, null);
  ins.run('t-club', 'active', NOW, 'club-1');
  // t-club's in-memory copy has no clubId, as after a server restart (_hydrateTournament).
  for (const id of ['t-open', 't-done', 't-draft', 't-club']) tournamentManager.tournaments.set(id, memTournament(id));
  tournamentManager.tournaments.set('t-mem-only', memTournament('t-mem-only'));
  tournamentManager.pairings.set('p1', {
    pairingId: 'p1', tournamentId: 't-open', roundId: 'r1', roundIndex: 1, player1EntryId: 'e1', player2EntryId: 'e2',
    state: 'Reported', reportedBy: 'e1', readyPlayers: new Set(['e1']), pairedAt: NOW, games: [], disputed: false,
  });

  const app = express();
  app.use('/api', router);
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/api/tournaments`;
});
afterAll(() => new Promise((r) => server.close(r)));

const get = (id) => fetch(`${base}/${encodeURIComponent(id)}/public`);

describe('GET /api/tournaments/:id/public', () => {
  test('public tournament: detail + pairings, no user or guest ids anywhere', async () => {
    const r = await get('t-open');
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.tournament).toMatchObject({ tournamentId: 't-open', name: 'N-t-open', status: 'active', organizerId: null, organizerName: 'Ana' });
    expect(body.tournament.entries.map((e) => [e.entryId, e.displayName, e.userId])).toEqual([['e1', 'Ana', null], ['e2', 'Khách 1', null]]);
    expect(body.pairings).toEqual([expect.objectContaining({ pairingId: 'p1', reportedBy: 'e1', readyPlayers: ['e1'] })]);
    const raw = JSON.stringify(body);
    expect(raw).not.toContain('user-111');
    expect(raw).not.toContain('guest_abc');
  });

  test('completed tournament is public too', async () => {
    expect((await get('t-done')).status).toBe(200);
  });

  test.each([
    ['draft', 't-draft'],
    ['club-hosted (DB club_id, memory has none)', 't-club'],
    ['in memory but no DB row', 't-mem-only'],
    ['unknown', 'nope'],
  ])('%s → 404, name not leaked', async (_, id) => {
    const r = await get(id);
    expect(r.status).toBe(404);
    const body = await r.json();
    expect(body.code).toBe('TOURNAMENT_NOT_FOUND');
    expect(JSON.stringify(body)).not.toContain('N-');
  });

  test('team tournament strips captain and roster ids', async () => {
    database.db.prepare(`INSERT INTO tournaments (id, name, format, organizer_name, rule_set, status, created_at, club_id)
      VALUES ('t-team', 'x', 'team', 'Ana', '{}', 'active', ?, NULL)`).run(NOW);
    const t = memTournament('t-team', { format: 'team', completedPairings: [] });
    t.entries.get('e1').teamId = 'tm1'; t.entries.get('e1').boardNumber = 1;
    t.teams.set('tm1', { teamId: 'tm1', teamOrder: 1, clubSlug: 'c', clubName: 'C', clubTag: 'C', clubColor: 'blue',
      captainId: 'user-111', captainName: 'Ana', finalRank: null, rosterEntryIds: ['e1'] });
    tournamentManager.tournaments.set('t-team', t);
    const body = await (await get('t-team')).json();
    expect(body.tournament.teams[0]).toMatchObject({ teamId: 'tm1', captainId: null, captainName: 'Ana' });
    expect(body.tournament.teams[0].roster[0]).toMatchObject({ entryId: 'e1', userId: null });
    expect(JSON.stringify(body)).not.toContain('user-111');
  });
});
