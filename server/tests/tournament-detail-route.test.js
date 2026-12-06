'use strict';

/**
 * tournament-detail-route.test.js — #564: GET /api/tournaments/:id, the signed-in HTTP detail
 * snapshot fetched in parallel with the socket handshake + `tournament:get`.
 */

jest.mock('better-sqlite3', () => {
  const Actual = jest.requireActual('better-sqlite3');
  return function MockedDatabase() { return new Actual(':memory:'); };
});
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

const express = require('express');
const http = require('http');
const database = require('../db/database');
const sessionManager = require('../managers/SessionManager');
const tournamentManager = require('../managers/tournament/TournamentManager');
const { SESSION_COOKIE_NAME: COOKIE_NAME } = require('../config');
const router = require('../routes/tournamentGames');

database.db.pragma('foreign_keys = OFF');
const NOW = '2026-12-06T10:00:00.000Z';

function memTournament(id, extra = {}) {
  const entries = new Map([
    ['e1', { entryId: 'e1', userId: 'user-111', displayName: 'Ana', isGuest: false, seed: 1, finalRank: null, withdrawn: false }],
    ['e2', { entryId: 'e2', userId: 'guest_abc', displayName: 'Khách 1', isGuest: true, seed: 2, finalRank: null, withdrawn: false }],
  ]);
  return {
    tournamentId: id, name: `Cup-${id}`, format: 'swiss', organizerId: 'user-111', organizerName: 'Ana',
    ruleSet: { boardSize: 15 }, status: 'active', entries, teams: new Map(), createdAt: NOW, startedAt: NOW,
    completedAt: null, currentRoundIndex: 1, totalRounds: 3, ...extra,
  };
}

let server;
let base;
let memberCookie;
let guestCookie;

beforeAll(async () => {
  const mSess = sessionManager.createSession({ userId: 'user-111', displayName: 'Ana', isGuest: false });
  const gSess = sessionManager.createSession({ userId: 'guest_abc', displayName: 'Khách 1', isGuest: true });
  memberCookie = `${COOKIE_NAME}=${mSess.id}`;
  guestCookie = `${COOKIE_NAME}=${gSess.id}`;

  tournamentManager.tournaments.set('t-open', memTournament('t-open'));
  tournamentManager.tournaments.set('t-draft', memTournament('t-draft', { status: 'draft' }));
  tournamentManager.tournaments.set('t-club', memTournament('t-club'));
  tournamentManager.pairings.set('p1', {
    pairingId: 'p1', tournamentId: 't-open', roundId: 'r1', roundIndex: 1,
    player1EntryId: 'e1', player2EntryId: 'e2',
    state: 'Reported', reportedBy: 'e1', readyPlayers: new Set(['e1']),
    pairedAt: NOW, games: [], disputed: false,
  });

  const app = express();
  app.use('/api', router);
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/api/tournaments`;
});

afterAll(() => new Promise((r) => server.close(r)));

const get = (id, cookie) => fetch(`${base}/${encodeURIComponent(id)}`, {
  headers: cookie ? { cookie } : {},
});

describe('GET /api/tournaments/:id (#564 signed-in detail)', () => {
  test('unauthenticated or invalid cookie → 401 AUTH_REQUIRED, no data leaked', async () => {
    for (const cookie of [null, `${COOKIE_NAME}=invalid-session-id`]) {
      const r = await get('t-open', cookie);
      expect(r.status).toBe(401);
      const body = await r.json();
      expect(body.code).toBe('AUTH_REQUIRED');
      expect(JSON.stringify(body)).not.toContain('Cup-t-open');
    }
  });

  test('signed-in member gets full socket-shaped payload with userIds, pairings, snapshotSeq, and Cache-Control: no-store', async () => {
    const r = await get('t-open', memberCookie);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    const body = await r.json();
    expect(body.tournament).toMatchObject({
      tournamentId: 't-open',
      name: 'Cup-t-open',
      organizerId: 'user-111',
      status: 'active',
    });
    expect(body.tournament.entries.map((e) => [e.entryId, e.userId])).toEqual([
      ['e1', 'user-111'],
      ['e2', 'guest_abc'],
    ]);
    expect(body.pairings).toEqual([
      expect.objectContaining({ pairingId: 'p1', state: 'Reported', readyPlayers: ['e1'] }),
    ]);
    expect(typeof body.snapshotSeq).toBe('number');
    expect(body.snapshotSeq).toBeGreaterThan(0);
  });

  test('signed-in guest also gets 200 (matches socket tournament:get)', async () => {
    const r = await get('t-open', guestCookie);
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.tournament.tournamentId).toBe('t-open');
  });

  test('draft and club-hosted tournaments are accessible when signed in', async () => {
    expect((await get('t-draft', memberCookie)).status).toBe(200);
    expect((await get('t-club', memberCookie)).status).toBe(200);
  });

  test('unknown tournament → 404 TOURNAMENT_NOT_FOUND', async () => {
    const r = await get('nope', memberCookie);
    expect(r.status).toBe(404);
    expect((await r.json()).code).toBe('TOURNAMENT_NOT_FOUND');
  });

  test('snapshotSeq increases monotonically across consecutive snapshots', async () => {
    const a = await (await get('t-open', memberCookie)).json();
    const b = await (await get('t-open', memberCookie)).json();
    expect(b.snapshotSeq).toBeGreaterThan(a.snapshotSeq);
  });
});
