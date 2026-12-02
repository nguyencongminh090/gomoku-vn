'use strict';

/** db/users.js — split out of database.js (#258); code moved verbatim. */

const { stmt } = require('./connection');


// ---------------------------------------------------------------------------
// User helpers
// ---------------------------------------------------------------------------

function normalizeIp(ip) {
  if (typeof ip !== 'string') return null;
  const s = ip.trim();
  return s && s !== '-' ? s.slice(0, 64) : null;
}

function normalizeGeo(geo) {
  if (typeof geo !== 'string') return null;
  const s = geo.trim();
  return s && s !== '-' ? s.slice(0, 100) : null;
}

/**
 * Insert a new user.
 * @param {{ id, username, passwordHash, displayName, createdAt, oauthProvider?, oauthId?, lastIp?, lastIpGeo? }} user
 */
function createUser({
  id, username, passwordHash, displayName, createdAt,
  oauthProvider = null, oauthId = null, lastIp = null, lastIpGeo = null,
}) {
  const cleanIp = normalizeIp(lastIp);
  const cleanGeo = cleanIp ? normalizeGeo(lastIpGeo) : null;
  const insert = stmt(
    `INSERT INTO users (id, username, password_hash, display_name, created_at, oauth_provider, oauth_id, last_ip, last_ip_geo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  return insert.run(id, username, passwordHash, displayName, createdAt, oauthProvider, oauthId, cleanIp, cleanGeo);
}

/**
 * Look up a user by username.
 * @param {string} username
 * @returns {{ id, username, password_hash, display_name, created_at } | undefined}
 */
function getUserByUsername(username) {
  return stmt('SELECT * FROM users WHERE username = ?').get(username);
}

/**
 * Look up a user by OAuth provider + subject id (TODO.md #91).
 * @param {string} provider e.g. 'google'
 * @param {string} oauthId provider's stable subject id
 * @returns {{ id, username, password_hash, display_name, created_at, oauth_provider, oauth_id } | undefined}
 */
function getUserByOAuthId(provider, oauthId) {
  return stmt('SELECT * FROM users WHERE oauth_provider = ? AND oauth_id = ?').get(provider, oauthId);
}

/**
 * Look up a user by ID.
 * @param {string} id
 * @returns {{ id, username, password_hash, display_name, created_at } | undefined}
 */
function getUserById(id) {
  return stmt('SELECT * FROM users WHERE id = ?').get(id);
}

/**
 * Stamp a user's last_login_at on successful authentication.
 * @param {string} id
 * @param {string} loggedInAt  ISO 8601 timestamp
 */
function updateLastLogin(id, loggedInAt) {
  stmt('UPDATE users SET last_login_at = ? WHERE id = ?').run(loggedInAt, id);
}

/**
 * Record a user's last seen IP and Cloudflare-derived geo label (e.g. 'VN/Hanoi').
 * Skips the write when neither changed, and avoids downgrading a city-level geo
 * (e.g. 'VN/Hanoi' -> 'VN' or null) when the IP itself did not change.
 * @param {string} id
 * @param {string|null} ip
 * @param {string|null} [geo]
 */
function updateUserLastIp(id, ip, geo = null) {
  const cleanIp = normalizeIp(ip);
  if (!id || !cleanIp) return { changes: 0 };
  const cleanGeo = normalizeGeo(geo);
  return stmt(
    `UPDATE users
     SET last_ip = @ip,
         last_ip_geo = CASE
           WHEN last_ip IS NOT @ip THEN @geo
           WHEN @geo IS NULL THEN last_ip_geo
           WHEN substr(COALESCE(last_ip_geo, ''), 1, length(@geo) + 1) = @geo || '/' THEN last_ip_geo
           ELSE @geo
         END
     WHERE id = @id
       AND (
         last_ip IS NOT @ip
         OR (
           @geo IS NOT NULL
           AND last_ip_geo IS NOT @geo
           AND substr(COALESCE(last_ip_geo, ''), 1, length(@geo) + 1) != @geo || '/'
         )
       )`
  ).run({ id, ip: cleanIp, geo: cleanGeo });
}

// ---------------------------------------------------------------------------
// Session helpers (TODO.md #68 — server-side sessions)
//
// These are the persistence half of managers/SessionManager.js; all policy
// (id generation, expiry/revocation checks) lives there, not here. Nothing in
// this section validates a session — getSessionById returns the raw row,
// including expired and revoked ones, precisely so the caller can tell those
// two cases apart from "no such session".
// ---------------------------------------------------------------------------

/**
 * Insert a new session row.
 * @param {{ id, userId, displayName, isGuest, createdAt, expiresAt }} session
 */
function createSession({ id, userId, displayName, isGuest, createdAt, expiresAt }) {
  return stmt(
    `INSERT INTO sessions (id, user_id, display_name, is_guest, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId || null, displayName, isGuest ? 1 : 0, createdAt, createdAt, expiresAt);
}

/**
 * Fetch a session row by id — raw, WITHOUT any expiry/revocation filtering.
 * @returns {{ id, user_id, display_name, is_guest, created_at, last_seen_at, expires_at, revoked_at } | undefined}
 */
function getSessionById(id) {
  return stmt('SELECT * FROM sessions WHERE id = ?').get(id);
}

/**
 * Is there a live (not revoked, not expired) GUEST session already using this
 * display name? Used to keep the `guestNNNN` names handed out to guests
 * distinct among guests currently around (TODO.md #163). Guest-only on purpose:
 * a registered user may legitimately have picked "guest1234" as their display
 * name, and that must not block the generator forever.
 * @param {string} displayName
 * @param {string} now ISO timestamp to compare expiry against
 * @returns {boolean}
 */
function hasLiveGuestSessionWithDisplayName(displayName, now) {
  return !!stmt(
    `SELECT 1 FROM sessions
     WHERE display_name = ? AND is_guest = 1 AND revoked_at IS NULL AND expires_at > ?
     LIMIT 1`
  ).get(displayName, now);
}

/**
 * Mark one session revoked. Idempotent: an already-revoked session keeps its
 * ORIGINAL revoked_at, so re-revoking never rewrites when it first happened.
 */
function revokeSession(id, revokedAt) {
  return stmt('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .run(revokedAt, id);
}

/**
 * Revoke every live session belonging to one user. This is what makes
 * session:kicked an actual eviction rather than a disconnect, and what a
 * future "log out everywhere" / "password changed" flow would call.
 *
 * Guests are excluded by construction: their user_id is null, and `= ?` never
 * matches null in SQL — so this can never mass-revoke unrelated guests.
 *
 * @param {string} [exceptId] session to spare (the one just created)
 */
function revokeSessionsForUser(userId, revokedAt, exceptId) {
  if (!userId) return { changes: 0 };
  return exceptId
    ? stmt('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL')
      .run(revokedAt, userId, exceptId)
    : stmt('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
      .run(revokedAt, userId);
}

/** Refresh last_seen_at (observability only — never affects validity). */
function touchSession(id, seenAt) {
  return stmt('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(seenAt, id);
}

/**
 * Delete sessions that expired before `before`. Revoked-but-unexpired rows are
 * deliberately KEPT until their natural expiry — deleting a revoked session
 * early would make its id look merely "unknown" again, which is the same
 * outcome but loses the audit trail of why it stopped working.
 */
function deleteExpiredSessions(before) {
  return stmt('DELETE FROM sessions WHERE expires_at < ?').run(before);
}


module.exports = { createUser, getUserByUsername, getUserByOAuthId, getUserById, updateLastLogin, updateUserLastIp, createSession, getSessionById, hasLiveGuestSessionWithDisplayName, revokeSession, revokeSessionsForUser, touchSession, deleteExpiredSessions };
