'use strict';

/** Read-only ladder views. See docs/knowledge/ladder-placement.md. */

const { db, stmt } = require('./connection');
const userSearch = require('./user-search');


// ---------------------------------------------------------------------------
// Rankings (#176) — read-only views over `ratings` + `users`
// ---------------------------------------------------------------------------

/** Min rated games before a player appears on a leaderboard (was 20; 1 = anyone with a rating shows, user request 2026-10-12). */
const RANKING_MIN_GAMES = 1;

// Preserve the category/rating index scan. Only ties need sorting in SQLite.
// The lobby also uses this partition, including its unranked (zero-game) rows.
const { PROVISIONAL_RD } = require('../managers/RatingService');
function settledFirst(rows) {
  const settled = [], placement = [];
  for (const row of rows) (row.rd > PROVISIONAL_RD ? placement : settled).push(row);
  return settled.concat(placement);
}

const CLUB_CIRCLE_SQL = `SELECT m2.user_id FROM club_members m1 JOIN club_members m2 ON m2.club_id = m1.club_id
  WHERE m1.user_id = ? AND m1.role != 'pending' AND m2.role != 'pending'`;

function rankingSource(category, scope = {}) {
  let filter = '';
  const args = [category, RANKING_MIN_GAMES];
  if (scope.userIds) {
    filter = 'AND user_id IN (SELECT value FROM json_each(?))';
    args.push(JSON.stringify(scope.userIds));
  } else if (scope.clubViewer) {
    filter = `AND user_id IN (${CLUB_CIRCLE_SQL})`;
    args.push(scope.clubViewer);
  } else if (scope.country) {
    filter = 'AND user_id IN (SELECT id FROM users WHERE country = ?)';
    args.push(scope.country);
  }
  const from = `FROM ratings WHERE category = ? AND games >= ? ${filter}`;
  return { from, args };
}

function countScoped(category, scope) {
  const { from, args } = rankingSource(category, scope);
  return stmt(`SELECT COUNT(*) AS n ${from}`).get(...args).n;
}

function rankingIds(category, scope) {
  const { from, args } = rankingSource(category, scope);
  const rows = stmt(`SELECT user_id, rd ${from} ORDER BY rating DESC, user_id`).all(...args);
  return settledFirst(rows).map(r => r.user_id);
}

// Filter after assigning positions. Search, the viewer and movers share the same scoped order.
function rankingPage(category, scope, q, limit, offset, viewerId, changes) {
  const ids = rankingIds(category, scope);
  const matches = q ? new Set(userSearch.matchUserIds(q)) : null;
  const page = [], leaders = [];
  let total = 0;
  const self = viewerId ? ids.indexOf(viewerId) : -1;
  const nearby = self < 0 ? [] : ids.slice(Math.max(0, self - 1), self + 2);
  const deltas = changes?.(ids);
  const ranks = new Map();
  ids.forEach((id, i) => {
    if (nearby.includes(id)) ranks.set(id, i + 1);
    const gain = deltas?.get(id) || 0;
    if (gain >= 0.5 && (leaders.length < 3 || gain > deltas.get(leaders[2]))) {
      leaders.push(id);
      leaders.sort((a, b) => deltas.get(b) - deltas.get(a));
      if (leaders.length > 3) leaders.pop();
      ranks.set(id, i + 1);
    }
    if (matches && !matches.has(id)) return;
    if (total >= offset && page.length < limit) {
      page.push(id);
      ranks.set(id, i + 1);
    }
    total++;
  });
  const selected = [...new Set([...page, ...nearby, ...leaders])];
  const rows = stmt(`SELECT r.user_id, u.username, u.display_name, u.avatar_v, u.country, u.city, u.who_can_challenge,
      r.rating, r.rd, r.games FROM ratings r JOIN users u ON u.id = r.user_id
    WHERE r.category = ? AND r.user_id IN (SELECT value FROM json_each(?))`)
    .all(category, JSON.stringify(selected));
  const byId = new Map(rows.map(r => [r.user_id, { ...r, rank: ranks.get(r.user_id) }]));
  const resolve = id => byId.get(id);
  return { total, deltas, rows: page.map(resolve), nearby: nearby.map(resolve), movers: leaders.map(resolve) };
}

function getRankings(category, limit, offset) {
  return rankingPage(category, {}, '', limit, offset).rows;
}
function getRankingsAmong(category, userIds, limit, offset) {
  return rankingPage(category, { userIds }, '', limit, offset).rows;
}
function getRankingsInMyClubs(category, clubViewer, limit, offset) {
  return rankingPage(category, { clubViewer }, '', limit, offset).rows;
}
function getRankingsByCountry(category, country, limit, offset) {
  return rankingPage(category, { country }, '', limit, offset).rows;
}
function searchRankings(category, q, limit, offset) {
  return rankingPage(category, {}, q, limit, offset).rows;
}
function countRankingsAmong(category, userIds) {
  return countScoped(category, { userIds });
}
function countRankingsInMyClubs(category, clubViewer) {
  return countScoped(category, { clubViewer });
}
function countRankingsByCountry(category, country) {
  return countScoped(category, { country });
}

function getRankingCount(category) {
  return stmt('SELECT COUNT(*) AS count FROM ratings WHERE category = ? AND games >= ?')
    .get(category, RANKING_MIN_GAMES).count;
}

/**
 * A user's own standing in a category: their row plus 1-based rank (null while
 * under RANKING_MIN_GAMES), or null if they have no rating there.
 */
function getUserRanking(userId, category, scope) {
  const row = stmt('SELECT rating, rd, games FROM ratings WHERE user_id = ? AND category = ?')
    .get(userId, category);
  if (!row) return null;
  let rank = null;
  if (scope) {
    const ids = rankingIds(category, scope);
    return { ...row, rank: ids.indexOf(userId) + 1 || null, total: ids.length };
  }
  if (row.games >= RANKING_MIN_GAMES) {
    const placement = Number(row.rd > PROVISIONAL_RD);
    rank = 1 + stmt(`
      SELECT COUNT(*) AS n FROM ratings
      WHERE category = ? AND games >= ? AND (
        (rd > ?) < ? OR ((rd > ?) = ? AND (rating > ? OR (rating = ? AND user_id < ?)))
      )
    `).get(category, RANKING_MIN_GAMES, PROVISIONAL_RD, placement, PROVISIONAL_RD, placement, row.rating, row.rating, userId).n;
  }
  return { ...row, rank };
}

/** Rated games a user has played in a category (0 if unrated there). */
function getRatedGames(userId, category) {
  const row = stmt('SELECT games FROM ratings WHERE user_id = ? AND category = ?').get(userId, category);
  return row ? row.games : 0;
}

/** ISO time of the pair's last applied Elo swap (#222), any category, or null. */
function lastEloSwapAt(a, b) {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  const row = stmt('SELECT created_at FROM elo_swaps WHERE user_lo = ? AND user_hi = ? ORDER BY created_at DESC LIMIT 1').get(lo, hi);
  return row ? row.created_at : null;
}


// ---------------------------------------------------------------------------
// Rankings phase 2 (#190): 7-day change, name search, primary club, rating series
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

/** Net rating change over the last 7 days per user (users with no games are absent). @returns {Map<string, number>} */
function getRatingDeltas7(category, userIds) {
  const out = new Map();
  if (!userIds.length) return out;
  const since = new Date(Date.now() - 7 * DAY_MS).toISOString();
  const rows = stmt(`
    SELECT user_id, SUM(rating_after - rating_before) AS d FROM rating_history
    WHERE category = ? AND created_at >= ? AND user_id IN (SELECT value FROM json_each(?))
    GROUP BY user_id`).all(category, since, JSON.stringify(userIds));
  for (const r of rows) out.set(r.user_id, r.d);
  return out;
}

/** Each user's earliest-joined confirmed club. @returns {Map<string, {slug:string, name:string}>} */
function getPrimaryClubs(userIds) {
  const out = new Map();
  if (!userIds.length) return out;
  const rows = db.prepare(`
    SELECT m.user_id, c.slug, c.name FROM club_members m JOIN clubs c ON c.id = m.club_id
    WHERE c.hidden=0 AND m.role != 'pending' AND m.user_id IN (${userIds.map(() => '?').join(',')})
    ORDER BY m.joined_at, c.slug`).all(...userIds);
  for (const r of rows) if (!out.has(r.user_id)) out.set(r.user_id, { slug: r.slug, name: r.name });
  return out;
}

function countSearchRankings(category, q) {
  return stmt(`
    SELECT COUNT(*) AS n FROM ratings r JOIN users u ON u.id = r.user_id
    WHERE r.category = ? AND r.games >= ? AND u.id IN (SELECT value FROM json_each(?))`)
    .get(category, RANKING_MIN_GAMES, JSON.stringify(userSearch.matchUserIds(q))).n;
}

/**
 * A user's rating after each game over the last `days` days, oldest first,
 * thinned to ≤ maxPoints, plus the all-time peak. The first point is the rating
 * *before* the first game in the window so a one-game history still draws a line.
 */
function getRatingSeries(userId, category, days, maxPoints = 120) {
  const since = new Date(Date.now() - days * DAY_MS).toISOString();
  const rows = stmt(`
    SELECT created_at AS t, rating_before AS b, rating_after AS a FROM rating_history
    WHERE user_id = ? AND category = ? AND created_at >= ? ORDER BY id`).all(userId, category, since);
  let points = rows.length ? [{ t: rows[0].t, rating: Math.round(rows[0].b) }, ...rows.map((r) => ({ t: r.t, rating: Math.round(r.a) }))] : [];
  if (points.length > maxPoints) {
    const step = (points.length - 1) / (maxPoints - 1);
    points = Array.from({ length: maxPoints }, (_, i) => points[Math.round(i * step)]);
  }
  const peak = stmt('SELECT MAX(rating_after) AS m FROM rating_history WHERE user_id = ? AND category = ?').get(userId, category).m;
  return { points, peak: peak == null ? null : Math.round(peak) };
}

module.exports = { settledFirst, rankingPage, RANKING_MIN_GAMES, getRankings, getRankingCount, getRankingsAmong, getRankingsByCountry, getRankingsInMyClubs, countRankingsInMyClubs, countRankingsByCountry, countRankingsAmong, getUserRanking, getRatingDeltas7, getPrimaryClubs, searchRankings, countSearchRankings, getRatingSeries, getRatedGames, lastEloSwapAt };
