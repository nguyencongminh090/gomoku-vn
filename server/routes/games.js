// @ts-check
'use strict';

/**
 * games.js — REST API routes for game history.
 *
 * GET /api/games          — list recent games (paginated, filterable)
 * GET /api/games/stats    — aggregate counts (by date, by result) for the same filters
 * GET /api/games/:id      — get single game with full move data
 * POST /api/games/:id/report — member reports a seat for cheating {side: BLACK|WHITE, reason} (#208)
 */

const express  = require('express');
// The module is callable at runtime (and tests mock it as a function); the typings only expose the named export.
const rateLimit = /** @type {typeof import('express-rate-limit').rateLimit} */ (/** @type {any} */ (require('express-rate-limit')));
const { ipKeyGenerator } = require('express-rate-limit');
const { getClientIpFromReq } = require('../utils/get-client-ip');
const database = require('../db/database');
const { verifyToken } = require('../middleware/auth');
const { rejectGuests } = require('../middleware/guest-guard');
const cheat = require('../managers/CheatReportService');
const { replayMetadata } = require('../managers/opening-record');
const { replaySeats } = require('../managers/replay-seats');
const { validateBody, validateQuery } = require('../contracts/http');
const { gamesQuerySchema, gameReportBodySchema } = require('../contracts/games');

const router = express.Router();

// Both routes are unauthenticated and hit SQLite on every call, so they are
// the cheapest thing on the server to hammer. Same shape as auth.js's
// authLimiter, with a higher ceiling because browsing history legitimately
// means many more requests than logging in does (one per page + one per
// replay opened).
// keyGenerator: default key is req.ip, which behind the Cloudflare Tunnel is the
// tunnel's loopback peer for every visitor (one shared budget) — same fix as
// auth.js's authLimiter (#92), see utils/get-client-ip.js.
const gamesLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyGenerator: (req) => ipKeyGenerator(getClientIpFromReq(req) || ''),
});
router.use(gamesLimiter);

// ---------------------------------------------------------------------------
// GET /api/games — List recent games
// Note: Intentionally public to allow anyone to view the leaderboard/recent games.
// Supports optional filters: player (name substring), from/to (YYYY-MM-DD,
// inclusive), result ('win' | 'draw').
// ---------------------------------------------------------------------------
router.get('/', validateQuery(gamesQuerySchema), (req, res, next) => {
  try {
    /** @type {import('../contracts/games').GamesQuery} */
    const { page, limit, filters } = /** @type {any} */ (req).validatedQuery;
    const offset = (page - 1) * limit;

    const games = database.getRecentGames(limit, offset, filters);
    const total = database.getGameCount(filters);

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
// GET /api/games/stats — Aggregate counts for the same filters as GET /
// Mounted before /:id so the literal path "stats" isn't swallowed as an id.
// ---------------------------------------------------------------------------
router.get('/stats', validateQuery(gamesQuerySchema), (req, res, next) => {
  try {
    const { filters } = /** @type {any} */ (req).validatedQuery;
    const byDate = database.getGameStatsByDate(filters);
    const byResult = database.getGameStatsByResult(filters);

    res.json({ byDate, byResult });
  } catch (err) {
    return next(err);
  }
});

// ---------------------------------------------------------------------------
// GET /api/games/:id — Get single game with full details
// ---------------------------------------------------------------------------
router.get('/:id', (req, res, next) => {
  try {
    /** @type {any} */
    const game = database.getGameById(req.params.id);
    if (!game) {
      return res.status(404).json({ error: 'Không tìm thấy ván đấu.', code: 'GAME_NOT_FOUND' });
    }

    // Parse JSON fields
    game.moves   = JSON.parse(game.moves   || '[]');
    game.walls   = JSON.parse(game.walls   || '[]');
    game.portals = JSON.parse(game.portals || '[]');
    game.seats = replaySeats(game.id, database.getGameSeatUserIds(game.id)); // #500

    const metadata = replayMetadata(game, database);
    const { opening_record, ...replay } = game;
    res.json({ game: { ...replay, ...metadata } });
  } catch (err) {
    return next(err);
  }
});

const reportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => ipKeyGenerator(getClientIpFromReq(req) || ''),
});

router.post('/:id/report', verifyToken, rejectGuests(), reportLimiter, express.json({ limit: '4kb' }), validateBody(gameReportBodySchema), (req, res, next) => {
  try {
    res.json(cheat.report(req.user.userId, req.params.id, req.body));
  } catch (err) {
    if (err instanceof cheat.CheatReportError) return res.status(err.status).json({ error: err.message, code: err.code });
    next(err);
  }
});

module.exports = router;
