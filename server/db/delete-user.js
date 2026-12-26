'use strict';

/**
 * db/delete-user.js — account deletion (#726). The `users` row stays as an anonymous tombstone: many NOT NULL
 * references (an opponent's rating_history, approved puzzles, team captains) are other people's history.
 * A new table that references users(id) must be listed here; admin-delete-user.test.js fails until it is.
 */

const crypto = require('crypto');
const { db } = require('./connection');
const avatarStore = require('../utils/avatar-store');
const clubImages = require('../utils/club-image-store');

/** Not a bcrypt hash, so no password ever matches it. */
const DELETED_HASH = 'deleted';
const DELETED_NAME = 'Đã xoá';

// Rows that are only about this user. Order matters only where a cascade overlaps (none that fails).
const PERSONAL = [
  ['sessions', 'user_id'], ['user_ip_history', 'user_id'],
  ['ratings', 'user_id'], ['rating_history', 'user_id'], ['player_games', 'player_id'],
  ['friendships', 'user_a', 'user_b', 'requested_by'],
  ['direct_messages', 'sender_id', 'recipient_id'],
  ['notifications', 'user_id', 'actor_id'],
  ['club_members', 'user_id'], ['club_invites', 'user_id', 'invited_by'],
  ['club_messages', 'sender_id'], ['club_polls', 'creator_id'], ['club_poll_votes', 'user_id'],
  ['club_event_rsvps', 'user_id'], ['club_sanctions', 'user_id'], ['club_reports', 'reporter_id'],
  ['puzzle_attempts', 'user_id'], ['puzzle_progress', 'user_id'], ['puzzle_reports', 'reporter_id'],
  ['game_presence', 'user_id'], ['abandonment_events', 'user_id'], ['accuracy_requests', 'user_id'],
];

// Columns that keep pointing at the tombstone. So do the id columns with no foreign key (game_reports, admin_edges,
// news.author_id): moderation and site history.
const KEPT = [
  'elo_swaps.user_lo', 'elo_swaps.user_hi', 'elo_swaps.winner_id', 'elo_swaps.loser_id',
  'rating_history.opponent_id', 'puzzles.author_id', 'puzzles.reviewed_by', 'puzzle_renames.user_id',
  'puzzle_reports.resolved_by', 'club_events.created_by', 'club_log.actor_id', 'club_log.target_id',
  'club_admin_log.actor_id', 'tournaments.organizer_id', 'tournament_players.player_id', 'tournament_teams.captain_id',
];
// Handled by their own statements below.
const DETACHED = ['games.black_player_id', 'games.white_player_id', 'clubs.owner_id'];

// Name copies beside a KEPT id: [table, id column, name column].
const TOURNAMENT_NAMES = [
  ['tournaments', 'organizer_id', 'organizer_name'],
  ['tournament_teams', 'captain_id', 'captain_name'],
  ['tournament_players', 'player_id', 'display_name'],
];

const HANDLED_COLUMNS = new Set([
  ...PERSONAL.flatMap(([table, ...cols]) => cols.map((col) => `${table}.${col}`)), ...KEPT, ...DETACHED,
]);

const isDeleted = (user) => user.password_hash === DELETED_HASH;
const count = (sql, ...args) => db.prepare(sql).get(...args).n;

/** Each owned club goes to the oldest officer, else the oldest member, locked accounts last; `heir` undefined = nobody left. */
function ownedClubs(userId) {
  const heir = db.prepare(`SELECT m.user_id, u.username, u.locked_at IS NOT NULL AS locked FROM club_members m JOIN users u ON u.id = m.user_id
    WHERE m.club_id = ? AND m.user_id <> ? AND m.role <> 'pending'
    ORDER BY locked, (m.role = 'officer') DESC, m.joined_at, m.user_id LIMIT 1`);
  return db.prepare('SELECT id, name FROM clubs WHERE owner_id = ?').all(userId)
    .map((club) => ({ ...club, heir: heir.get(club.id, userId) }));
}

/** What deleteUser would do, for the confirm prompt. */
function previewDeletion(userId) {
  return {
    games: count('SELECT COUNT(*) AS n FROM games WHERE black_player_id = ? OR white_player_id = ?', userId, userId),
    rows: PERSONAL.reduce((total, [table, ...cols]) => total + count(
      `SELECT COUNT(*) AS n FROM ${table} WHERE ${cols.map((c) => `${c} = ?`).join(' OR ')}`, ...cols.map(() => userId),
    ), 0),
    clubs: ownedClubs(userId),
    tournamentNames: TOURNAMENT_NAMES.reduce((total, [table, id]) => total + count(
      `SELECT COUNT(*) AS n FROM ${table} WHERE ${id} = ?`, userId,
    ), 0),
    unfinishedTournaments: count(`SELECT COUNT(*) AS n FROM tournaments t WHERE t.status IN ('draft', 'active')
      AND (t.organizer_id = ? OR EXISTS (SELECT 1 FROM tournament_players p WHERE p.tournament_id = t.id AND p.player_id = ?))`,
    userId, userId),
  };
}

function deleteUser(userId) {
  const dropped = []; // clubs whose image files go once the rows are committed
  db.transaction(() => {
    for (const club of ownedClubs(userId)) {
      if (club.heir) {
        db.prepare('UPDATE clubs SET owner_id = ? WHERE id = ?').run(club.heir.user_id, club.id);
        db.prepare("UPDATE club_members SET role = 'owner' WHERE club_id = ? AND user_id = ?").run(club.id, club.heir.user_id);
      } else {
        db.prepare('DELETE FROM clubs WHERE id = ?').run(club.id);
        dropped.push(club.id);
      }
    }

    // Old rows may hold the raw id as `winner`: turn it into the seat colour while the seat is still known.
    for (const [seat, colour] of [['black_player_id', 'BLACK'], ['white_player_id', 'WHITE']]) {
      db.prepare(`UPDATE games SET winner = ? WHERE ${seat} = ? AND winner = ?`).run(colour, userId, userId);
      db.prepare(`UPDATE games SET ${seat} = NULL WHERE ${seat} = ?`).run(userId);
    }

    for (const [table, id, name] of TOURNAMENT_NAMES) {
      db.prepare(`UPDATE ${table} SET ${name} = ? WHERE ${id} = ?`).run(DELETED_NAME, userId);
    }

    // Unreviewed puzzles go; approved ones stay, other people have solve history on them.
    db.prepare("DELETE FROM puzzles WHERE author_id = ? AND status <> 'approved'").run(userId);
    for (const [table, ...cols] of PERSONAL) {
      db.prepare(`DELETE FROM ${table} WHERE ${cols.map((c) => `${c} = ?`).join(' OR ')}`).run(...cols.map(() => userId));
    }

    db.prepare(`UPDATE users SET
        username = @username, display_name = @name, password_hash = @hash, locked_at = @now, role = 'member',
        oauth_provider = NULL, oauth_id = NULL, friend_tag = NULL, last_login_at = NULL, last_ip = NULL, last_ip_geo = NULL,
        last_room_settings = NULL, bio = '', country = '', city = '', ui_skin = 'arena', avatar_v = 0,
        hide_history = 1, hide_bio = 1, hide_online = 1,
        who_can_dm = 'nobody', who_can_challenge = 'nobody', who_can_friend = 'nobody'
      WHERE id = @id`).run({
      id: userId, username: `deleted_${crypto.randomBytes(6).toString('hex')}`, name: DELETED_NAME,
      hash: DELETED_HASH, now: new Date().toISOString(),
    });
  })();

  avatarStore.removeFile(userId);
  for (const clubId of dropped) {
    for (const kind of Object.keys(clubImages.KINDS)) clubImages.removeImage(clubId, kind);
  }
}

module.exports = { deleteUser, previewDeletion, isDeleted, HANDLED_COLUMNS };
