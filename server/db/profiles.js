'use strict';

/** db/profiles.js — split out of database.js (#258); code moved verbatim. */

const { stmt } = require('./connection');


// ---------------------------------------------------------------------------
// Profiles (#177)
// ---------------------------------------------------------------------------

const PROFILE_COLS = 'id, username, display_name, created_at, bio, avatar_v, hide_history, hide_bio, country, city, who_can_dm, who_can_challenge, who_can_friend, hide_online';

function getUiSkin(userId) {
  const r = stmt('SELECT ui_skin FROM users WHERE id = ?').get(userId);
  return r ? r.ui_skin : null;
}

/** Settings the member used for their last created room (F402), or null. */
function getLastRoomSettings(userId) {
  const r = stmt('SELECT last_room_settings FROM users WHERE id = ?').get(userId);
  if (!r || !r.last_room_settings) return null;
  try { return JSON.parse(r.last_room_settings); } catch (_) { return null; }
}

/** @param {object} settings already validated by RoomManager._validateSettings */
function setLastRoomSettings(userId, settings) {
  stmt('UPDATE users SET last_room_settings = ? WHERE id = ?').run(JSON.stringify(settings), userId);
}

function getProfileById(id) {
  return stmt(`SELECT ${PROFILE_COLS} FROM users WHERE id = ?`).get(id);
}

function getProfileByUsername(username) {
  return stmt(`SELECT ${PROFILE_COLS} FROM users WHERE username = ? COLLATE NOCASE`).get(username);
}

/** @param {{bio?:string, hide_history?:boolean, hide_bio?:boolean, ui_skin?:string}} f */
function updateProfile(userId, f) {
  const sets = [], params = [];
  if (typeof f.ui_skin === 'string') { sets.push('ui_skin = ?'); params.push(f.ui_skin); }
  if (typeof f.bio === 'string') { sets.push('bio = ?'); params.push(f.bio); }
  if (typeof f.hide_history === 'boolean') { sets.push('hide_history = ?'); params.push(f.hide_history ? 1 : 0); }
  if (typeof f.hide_bio === 'boolean') { sets.push('hide_bio = ?'); params.push(f.hide_bio ? 1 : 0); }
  if (typeof f.country === 'string') { sets.push('country = ?'); params.push(f.country); }
  if (typeof f.city === 'string') { sets.push('city = ?'); params.push(f.city); }
  for (const k of ['who_can_dm', 'who_can_challenge', 'who_can_friend']) {
    if (typeof f[k] === 'string') { sets.push(`${k} = ?`); params.push(f[k]); }
  }
  if (typeof f.hide_online === 'boolean') { sets.push('hide_online = ?'); params.push(f.hide_online ? 1 : 0); }
  if (!sets.length) return;
  stmt(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...params, userId);
}

/** Set (bump) or clear (0) the avatar version; returns the new version. */
function setAvatarVersion(userId, clear) {
  stmt('UPDATE users SET avatar_v = ? WHERE id = ?')
    .run(clear ? 0 : Date.now() % 2147483647, userId);
  return stmt('SELECT avatar_v FROM users WHERE id = ?').get(userId).avatar_v;
}

/** Aggregate record for a user's finished games. */
function getUserGameStats(userId) {
  return stmt(`
    SELECT COUNT(*) AS games,
           SUM(CASE WHEN winner_color = 'DRAW' THEN 1 ELSE 0 END) AS draws,
           SUM(CASE WHEN (winner_color = 'BLACK' AND black_player_id = @id)
                      OR (winner_color = 'WHITE' AND white_player_id = @id) THEN 1 ELSE 0 END) AS wins
    FROM games
    WHERE (black_player_id = @id OR white_player_id = @id) AND ended_at IS NOT NULL
  `).get({ id: userId });
}

/** Newest-first outcomes ('win'|'loss'|'draw') of the user's finished RATED games with a decided result. */
function getUserRankedResults(userId, limit) {
  return stmt(`
    SELECT winner_color, black_player_id FROM games
    WHERE (black_player_id = @id OR white_player_id = @id) AND ranked = 1 AND ended_at IS NOT NULL AND winner_color IS NOT NULL
    ORDER BY ended_at DESC LIMIT @limit
  `).all({ id: userId, limit }).map((g) => {
    if (g.winner_color === 'DRAW') return 'draw';
    return (g.winner_color === 'BLACK') === (g.black_player_id === userId) ? 'win' : 'loss';
  });
}

function countUserRankedWins(userId) {
  return stmt(`
    SELECT COUNT(*) AS n FROM games
    WHERE ranked = 1 AND ended_at IS NOT NULL
      AND ((winner_color = 'BLACK' AND black_player_id = @id) OR (winner_color = 'WHITE' AND white_player_id = @id))
  `).get({ id: userId }).n;
}

function getUserRecentGames(userId, limit, offset = 0) {
  return stmt(`
    SELECT id, black_player_id, black_player_name, white_player_name, winner_color, ended_at
    FROM games
    WHERE (black_player_id = @id OR white_player_id = @id) AND ended_at IS NOT NULL
    ORDER BY ended_at DESC, id LIMIT @limit OFFSET @offset
  `).all({ id: userId, limit, offset });
}

// Head-to-head (#484). A game seen from @id's side; guest seats have a NULL id, so guests
// group by the name stored on the game while accounts group by id.
const OPPONENT_GAMES = `
  SELECT CASE WHEN black_player_id IS @id THEN white_player_id ELSE black_player_id END AS opp_id,
         CASE WHEN black_player_id IS @id THEN white_player_name ELSE black_player_name END AS opp_name,
         CASE WHEN black_player_id IS @id THEN 'BLACK' ELSE 'WHITE' END AS my_color,
         winner_color, ended_at
  FROM games
  WHERE (black_player_id = @id OR white_player_id = @id) AND ended_at IS NOT NULL
`;
const OPPONENT_KEY = "COALESCE(opp_id, 'guest:' || opp_name)";

/** Per-opponent record, most-played first (then latest). losses = games - wins - draws. */
function getUserOpponents(userId, limit, offset = 0) {
  return stmt(`
    SELECT u.username, COALESCE(u.display_name, opp_name) AS name,
           COUNT(*) AS games,
           SUM(CASE WHEN winner_color = 'DRAW' THEN 1 ELSE 0 END) AS draws,
           SUM(CASE WHEN winner_color = my_color THEN 1 ELSE 0 END) AS wins,
           MAX(ended_at) AS last_at
    FROM (${OPPONENT_GAMES}) LEFT JOIN users u ON u.id = opp_id
    GROUP BY ${OPPONENT_KEY}
    ORDER BY games DESC, last_at DESC, ${OPPONENT_KEY}
    LIMIT @limit OFFSET @offset
  `).all({ id: userId, limit, offset });
}

function countUserOpponents(userId) {
  return stmt(`SELECT COUNT(DISTINCT ${OPPONENT_KEY}) AS n FROM (${OPPONENT_GAMES})`).get({ id: userId }).n;
}

// One opponent: an account id (@opp) or, with @opp NULL, a guest's stored name (@name).
const VERSUS = `ended_at IS NOT NULL AND (
  (black_player_id = @id AND white_player_id IS @opp AND (@opp IS NOT NULL OR white_player_name = @name))
  OR (white_player_id = @id AND black_player_id IS @opp AND (@opp IS NOT NULL OR black_player_name = @name)))`;

/** @param {{id:string}|{guest:string}} opponent */
const versusParams = (userId, opponent) => ({ id: userId, opp: opponent.id || null, name: opponent.id ? null : opponent.guest });

/** SQLite date() modifier for a client timezone offset in minutes east of UTC (clamped to [-720, 840]). */
function tzModifier(offsetMin) {
  const n = Number.isFinite(offsetMin) ? Math.max(-720, Math.min(840, Math.trunc(offsetMin))) : 0;
  return `${n >= 0 ? '+' : ''}${n} minutes`;
}

/** Per-day head-to-head record against one opponent, newest day first. losses = games - wins - draws. */
function getUserOpponentDays(userId, opponent, limit, offset = 0, tzOffsetMin = 0) {
  return stmt(`
    SELECT date(ended_at, @tzMod) AS day,
           COUNT(*) AS games,
           SUM(CASE WHEN winner_color = 'DRAW' THEN 1 ELSE 0 END) AS draws,
           SUM(CASE WHEN (winner_color = 'BLACK' AND black_player_id = @id)
                      OR (winner_color = 'WHITE' AND white_player_id = @id) THEN 1 ELSE 0 END) AS wins
    FROM games
    WHERE ${VERSUS}
    GROUP BY day
    ORDER BY day DESC
    LIMIT @limit OFFSET @offset
  `).all({ ...versusParams(userId, opponent), tzMod: tzModifier(tzOffsetMin), limit, offset });
}

function countUserOpponentDays(userId, opponent, tzOffsetMin = 0) {
  return stmt(`SELECT COUNT(DISTINCT date(ended_at, @tzMod)) AS n FROM games WHERE ${VERSUS}`)
    .get({ ...versusParams(userId, opponent), tzMod: tzModifier(tzOffsetMin) }).n;
}

function getUserGamesVs(userId, opponent, limit, offset = 0, day = null, tzOffsetMin = 0) {
  const params = { ...versusParams(userId, opponent), limit, offset };
  if (day) {
    return stmt(`
      SELECT id, black_player_id, black_player_name, white_player_name, winner_color, ended_at
      FROM games WHERE ${VERSUS} AND date(ended_at, @tzMod) = @day
      ORDER BY ended_at DESC, id LIMIT @limit OFFSET @offset
    `).all({ ...params, day, tzMod: tzModifier(tzOffsetMin) });
  }
  return stmt(`
    SELECT id, black_player_id, black_player_name, white_player_name, winner_color, ended_at
    FROM games WHERE ${VERSUS}
    ORDER BY ended_at DESC, id LIMIT @limit OFFSET @offset
  `).all(params);
}

function countUserGamesVs(userId, opponent, day = null, tzOffsetMin = 0) {
  const params = versusParams(userId, opponent);
  if (day) {
    return stmt(`SELECT COUNT(*) AS n FROM games WHERE ${VERSUS} AND date(ended_at, @tzMod) = @day`)
      .get({ ...params, day, tzMod: tzModifier(tzOffsetMin) }).n;
  }
  return stmt(`SELECT COUNT(*) AS n FROM games WHERE ${VERSUS}`).get(params).n;
}

module.exports = { getUserOpponents, countUserOpponents, getUserOpponentDays, countUserOpponentDays, getUserGamesVs, countUserGamesVs, getLastRoomSettings, setLastRoomSettings, getProfileByUsername, getProfileById, getUiSkin, updateProfile, setAvatarVersion, getUserGameStats, getUserRecentGames, getUserRankedResults, countUserRankedWins };
