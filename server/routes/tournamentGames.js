// @ts-check
'use strict';

/**
 * tournamentGames.js — REST API routes for tournament games history
 * (TODO.md #78), separate from routes/games.js's casual-game history.
 *
 * GET /api/tournaments/:tournamentId/games — list every individual game
 *   played in a tournament (lightweight, no move data)
 * GET /api/tournament-games/:id — full single game with move data, for
 *   replay — same response shape as GET /api/games/:id so the client's
 *   existing replay viewer (history.js) needs no rendering changes.
 */

const express  = require('express');
// The module is callable at runtime (and tests mock it as a function); the typings only expose the named export.
const rateLimit = /** @type {typeof import('express-rate-limit').rateLimit} */ (/** @type {any} */ (require('express-rate-limit')));
const { ipKeyGenerator } = require('express-rate-limit');
const { getClientIpFromReq } = require('../utils/get-client-ip');
const database = require('../db/database');
const { replayMetadata } = require('../managers/opening-record');
const { replaySeats } = require('../managers/replay-seats');
const { stmt } = require('../db/connection');
const { verifyToken } = require('../middleware/auth');
const tournamentManager = require('../managers/tournament/TournamentManager');
const { buildTournamentDetail } = require('../managers/tournament/detail-payload');

const { validateQuery } = require('../contracts/http');
const { pageLimitQuerySchema } = require('../contracts/games');

const router = express.Router();

// Same shape as routes/games.js's gamesLimiter — public/unauthenticated,
// same rationale (spectators/history browsing legitimately means many
// requests).
// keyGenerator: default key is req.ip, which behind the Cloudflare Tunnel is the
// tunnel's loopback peer for every visitor (one shared budget) — same fix as
// auth.js's authLimiter (#92), see utils/get-client-ip.js.
const tournamentGamesLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyGenerator: (req) => ipKeyGenerator(getClientIpFromReq(req) || ''),
});
router.use(tournamentGamesLimiter);

// ---------------------------------------------------------------------------
// GET /api/tournaments/:tournamentId/games — list a tournament's games
// ---------------------------------------------------------------------------
router.get('/tournaments/:tournamentId/games', validateQuery(pageLimitQuerySchema), (req, res, next) => {
  try {
    /** @type {import('../contracts/games').PageLimitQuery} */
    const { page, limit } = /** @type {any} */ (req).validatedQuery;
    const offset = (page - 1) * limit;

    const games = database.getTournamentGames(req.params.tournamentId, limit, offset);
    const total = database.getTournamentGameCount(req.params.tournamentId);

    res.json({
      games,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /api/tournaments/:tournamentId/public — read-only detail for logged-out viewers (#547)
// ---------------------------------------------------------------------------

/**
 * The `tournament:detail` socket payload minus every user/guest id. Entries, pairings and
 * reports reference each other by entryId, so the page renders the same without them.
 */
function publicDetail(tournament) {
  const detail = buildTournamentDetail(tournamentManager, tournament);
  const t = detail.tournament;
  t.organizerId = null;
  t.entries = t.entries.map((e) => ({ ...e, userId: null }));
  if (Array.isArray(t.teams)) {
    t.teams = t.teams.map((team) => ({
      ...team, captainId: null, roster: team.roster.map((r) => ({ ...r, userId: null })),
    }));
  }
  return detail;
}

router.get('/tournaments/:tournamentId/public', (req, res, next) => {
  try {
    const id = String(req.params.tournamentId).slice(0, 64);
    // Gate on the DB row, not the in-memory object: a reloaded tournament carries no clubId
    // (_hydrateTournament), and `tournament:get` has no club gate at all (F547 trap).
    const row = stmt('SELECT club_id, status FROM tournaments WHERE id = ?').get(id);
    const tournament = row && !row.club_id && row.status !== 'draft' ? tournamentManager.getTournament(id) : null;
    if (!tournament) {
      return res.status(404).json({ error: 'Giải đấu không tồn tại.', code: 'TOURNAMENT_NOT_FOUND' });
    }
    res.json(publicDetail(tournament));
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /api/tournaments/:tournamentId — signed-in detail snapshot (#564)
// ---------------------------------------------------------------------------
// Same payload as the `tournament:detail` socket event, fetched in parallel
// with the socket handshake so the detail page paints on the first HTTP
// round trip instead of waiting for WebSocket CONNECT + `tournament:get`.
router.get('/tournaments/:tournamentId', verifyToken, (req, res, next) => {
  try {
    const id = String(req.params.tournamentId).slice(0, 64);
    const tournament = tournamentManager.getTournament(id);
    res.set('Cache-Control', 'no-store');
    if (!tournament) {
      return res.status(404).json({ error: 'Giải đấu không tồn tại.', code: 'TOURNAMENT_NOT_FOUND' });
    }
    res.json(buildTournamentDetail(tournamentManager, tournament));
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /api/tournament-games/:id — single game with full move data
// ---------------------------------------------------------------------------
router.get('/tournament-games/:id', (req, res, next) => {
  try {
    /** @type {any} */
    const game = database.getTournamentGameById(req.params.id);
    if (!game) {
      return res.status(404).json({ error: 'Không tìm thấy ván đấu.', code: 'GAME_NOT_FOUND' });
    }
    game.seats = replaySeats(game.id, database.getTournamentGameSeatUserIds(game.id)); // #500
    const metadata = replayMetadata(game, database);
    const { opening_record, black_entry_id, white_entry_id, ...replay } = game;
    res.json({ game: { ...replay, ...metadata } });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
