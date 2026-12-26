'use strict';

// #726: delete-user failed on a foreign key for any account with a rating.
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gvn-del-'));
process.env.AVATAR_DIR = path.join(tmp, 'avatars');
process.env.CLUB_IMAGE_DIR = path.join(tmp, 'clubs');

const { db } = require('../db/connection');
const { deleteUser, previewDeletion, HANDLED_COLUMNS } = require('../db/delete-user');
const userSearch = require('../db/user-search');

const T = '2026-01-01T00:00:00.000Z';
const insert = (table, row) => db.prepare(
  `INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`,
).run(...Object.values(row));

const user = (id, name) => insert('users', { id, username: name, password_hash: 'h', display_name: name, created_at: T });
const club = (id, owner) => insert('clubs', { id, slug: id, name: id, owner_id: owner, created_at: T });
const member = (clubId, userId, role, at = T) => insert('club_members', { club_id: clubId, user_id: userId, role, joined_at: at });
const puzzle = (id, status, author) => insert('puzzles', {
  id, author_id: author, title: id, rule: 'freestyle', board_size: 15, stones: '[]', to_move: 'BLACK', mode: 'sequence',
  answers: '[]', level: 'easy', status, position_hash: id, created_at: T, updated_at: T, reviewed_by: author,
});

const userColumns = () => db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()
  .flatMap(({ name }) => db.pragma(`foreign_key_list(${name})`)
    .filter((fk) => fk.table === 'users').map((fk) => [name, fk.from]));
const rows = (table, col, id) => db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`).get(id).n;

function seed() {
  user('u', 'victim'); user('o', 'opponent'); user('m', 'member2');
  insert('sessions', { id: 's1', user_id: 'u', display_name: 'victim', created_at: T, last_seen_at: T, expires_at: T });
  insert('user_ip_history', { user_id: 'u', ip: '1.2.3.4', first_seen: T, last_seen: T, seen_count: 1 });
  insert('games', { id: 'g', room_id: 'r', black_player_id: 'u', white_player_id: 'o', black_player_name: 'victim', white_player_name: 'opponent', winner: 'u', board_size: 15, started_at: T });
  insert('games', { id: 'g2', room_id: 'r', black_player_id: 'o', white_player_id: 'u', black_player_name: 'opponent', white_player_name: 'victim', board_size: 15, started_at: T });
  insert('player_games', { player_id: 'u', game_id: 'g' });
  insert('ratings', { user_id: 'u', category: 'caro', rating: 1500, rd: 100, volatility: 0.06, updated_at: T });
  const history = { category: 'caro', game_id: 'g', score: 1, rating_before: 1500, rating_after: 1510, rd_before: 100, rd_after: 99, created_at: T };
  insert('rating_history', { ...history, user_id: 'u', opponent_id: 'o' });
  insert('rating_history', { ...history, user_id: 'o', opponent_id: 'u' });
  insert('elo_swaps', { category: 'caro', user_lo: 'o', user_hi: 'u', winner_id: 'u', loser_id: 'o', winner_before: 1, winner_after: 2, loser_before: 2, loser_after: 1, game_ids: '[]', created_at: T });
  insert('elo_swaps', { category: 'caro', user_lo: 'o', user_hi: 'u', winner_id: 'o', loser_id: 'u', winner_before: 1, winner_after: 2, loser_before: 2, loser_after: 1, game_ids: '[]', created_at: T });
  insert('friendships', { user_a: 'o', user_b: 'u', requested_by: 'u', created_at: T });
  user('v', 'other-v'); // sorts after 'u', for the *_lo / user_a side
  insert('friendships', { user_a: 'u', user_b: 'v', requested_by: 'u', created_at: T });
  insert('elo_swaps', { category: 'caro', user_lo: 'u', user_hi: 'v', winner_id: 'u', loser_id: 'v', winner_before: 1, winner_after: 2, loser_before: 2, loser_after: 1, game_ids: '[]', created_at: T });
  insert('direct_messages', { conv_key: 'o:u', sender_id: 'u', recipient_id: 'o', body: 'hi', created_at: T });
  insert('direct_messages', { conv_key: 'o:u', sender_id: 'o', recipient_id: 'u', body: 'yo', created_at: T });
  insert('notifications', { user_id: 'u', type: 't', created_at: T });
  insert('notifications', { user_id: 'o', actor_id: 'u', type: 't', created_at: T });

  club('shared', 'u'); club('solo', 'u'); club('other', 'o');
  member('shared', 'u', 'owner'); member('shared', 'm', 'member', '2025-01-01'); member('shared', 'o', 'officer');
  member('solo', 'u', 'owner'); member('other', 'o', 'owner');
  insert('club_invites', { club_id: 'other', user_id: 'u', invited_by: 'o', created_at: T });
  insert('club_invites', { club_id: 'other', user_id: 'm', invited_by: 'u', created_at: T });
  insert('club_log', { club_id: 'shared', type: 't', actor_id: 'u', target_id: 'u', created_at: T });
  insert('club_admin_log', { actor_id: 'u', action: 'a', detail: '{}', created_at: T });
  insert('club_messages', { id: 1, club_id: 'shared', sender_id: 'u', body: 'x', created_at: T, kind: 'poll' });
  insert('club_messages', { id: 2, club_id: 'shared', sender_id: 'o', body: 'y', created_at: T, kind: 'poll' });
  insert('club_polls', { message_id: 1, creator_id: 'u', options: '[]', closes_at: T });
  insert('club_polls', { message_id: 2, creator_id: 'o', options: '[]', closes_at: T });
  insert('club_poll_votes', { message_id: 2, user_id: 'u', option: 0, voted_at: T });
  insert('club_events', { id: 'e', club_id: 'shared', title: 'e', starts_at: T, created_by: 'u', created_at: T });
  insert('club_event_rsvps', { event_id: 'e', user_id: 'u', created_at: T });
  insert('club_sanctions', { club_id: 'other', user_id: 'u', kind: 'ban' });
  insert('club_reports', { club_id: 'other', message_id: 2, reporter_id: 'u', excerpt: 'y', reason: 'r', created_at: T });

  puzzle('approved', 'approved', 'u'); puzzle('pending', 'pending', 'u');
  insert('puzzle_progress', { user_id: 'o', puzzle_id: 'approved' });
  insert('puzzle_progress', { user_id: 'u', puzzle_id: 'approved' });
  insert('puzzle_attempts', { user_id: 'u', puzzle_id: 'approved', moves: '[]', created_at: T });
  insert('puzzle_renames', { puzzle_id: 'approved', user_id: 'u', old_title: 'a', new_title: 'b', created_at: T });
  insert('puzzle_reports', { puzzle_id: 'approved', reporter_id: 'u', reason: 'duplicate', created_at: T, resolved_by: 'u' });
  insert('puzzle_reports', { puzzle_id: 'approved', reporter_id: 'o', reason: 'duplicate', created_at: T, resolved_by: 'u' });

  insert('game_presence', { game_id: 'g', user_id: 'u', disconnects: 0, disconnect_ms: 0, away_count: 0, away_ms: 0, away_ms_own_turn: 0, longest_away_ms: 0, game_ms: 0, created_at: 0 });
  insert('abandonment_events', { user_id: 'u', game_id: 'g', kind: 'abandon', at: 1 });
  const check = insert('accuracy_checks', { game_id: 'g', source: 'game', replay_id: 'g', created_at: T, updated_at: T }).lastInsertRowid;
  insert('accuracy_requests', { check_id: check, user_id: 'u', created_at: T });

  insert('tournaments', { id: 't', name: 't', format: 'team', organizer_id: 'u', rule_set: '{}', status: 'active', created_at: T });
  insert('tournament_players', { entry_id: 'en', tournament_id: 't', player_id: 'u', display_name: 'victim', registered_at: T });
  insert('tournament_teams', { id: 'tm', tournament_id: 't', club_id: 'solo', club_slug: 'solo', club_name: 'solo', captain_id: 'u', captain_name: 'victim', team_order: 1, created_at: T });
}

beforeAll(seed);
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('every column that references users(id) has a deletion policy and a fixture row', () => {
  for (const [table, col] of userColumns()) {
    expect(HANDLED_COLUMNS).toContain(`${table}.${col}`);
    expect([`${table}.${col}`, rows(table, col, 'u') > 0]).toEqual([`${table}.${col}`, true]);
  }
  expect(db.pragma('foreign_key_check')).toEqual([]);
});

test('deletes a rated account, keeps other people’s history, hands on owned clubs', () => {
  fs.mkdirSync(process.env.AVATAR_DIR, { recursive: true });
  fs.writeFileSync(path.join(process.env.AVATAR_DIR, 'u.webp'), 'x');
  expect(userSearch.matchUserIds('victim')).toContain('u');
  const plan = previewDeletion('u');
  expect(plan.clubs.map((c) => [c.id, c.heir?.username]).sort()).toEqual([['shared', 'opponent'], ['solo', undefined]]);
  expect(plan.unfinishedTournaments).toBe(1);
  expect(plan.tournamentNames).toBe(3);
  insert('tournament_players', { entry_id: 'en-o', tournament_id: 't', player_id: 'o', display_name: 'opponent', registered_at: T });

  deleteUser('u');

  expect(db.pragma('foreign_key_check')).toEqual([]);
  const tomb = db.prepare("SELECT * FROM users WHERE id = 'u'").get();
  expect(tomb).toMatchObject({ display_name: 'Đã xoá', password_hash: 'deleted', last_ip: null, role: 'member' });
  expect(tomb.username).toMatch(/^deleted_[0-9a-f]{12}$/);
  for (const [table, col] of [['sessions', 'user_id'], ['ratings', 'user_id'], ['rating_history', 'user_id'],
    ['direct_messages', 'recipient_id'], ['club_members', 'user_id'], ['club_messages', 'sender_id'],
    ['games', 'black_player_id'], ['games', 'white_player_id'], ['clubs', 'owner_id']]) {
    expect([table, col, rows(table, col, 'u')]).toEqual([table, col, 0]);
  }
  expect(db.prepare("SELECT winner FROM games WHERE id = 'g'").get().winner).toBe('BLACK');
  expect(rows('rating_history', 'user_id', 'o')).toBe(1);
  expect(rows('puzzle_progress', 'user_id', 'o')).toBe(1);
  expect(db.prepare('SELECT id FROM puzzles').all()).toEqual([{ id: 'approved' }]);
  expect(db.prepare("SELECT owner_id FROM clubs WHERE id = 'shared'").get().owner_id).toBe('o');
  expect(db.prepare("SELECT role FROM club_members WHERE club_id = 'shared' AND user_id = 'o'").get().role).toBe('owner');
  expect(rows('clubs', 'id', 'solo')).toBe(0);
  // #727: tournament name copies; other people’s are untouched.
  expect(db.prepare("SELECT organizer_name FROM tournaments WHERE id = 't'").get().organizer_name).toBe('Đã xoá');
  expect(db.prepare("SELECT captain_name FROM tournament_teams WHERE id = 'tm'").get().captain_name).toBe('Đã xoá');
  expect(db.prepare("SELECT display_name FROM tournament_players WHERE entry_id = 'en'").get().display_name).toBe('Đã xoá');
  expect(db.prepare("SELECT display_name FROM tournament_players WHERE entry_id = 'en-o'").get().display_name).toBe('opponent');
  expect(fs.existsSync(path.join(process.env.AVATAR_DIR, 'u.webp'))).toBe(false);
  expect(userSearch.matchUserIds('victim')).not.toContain('u');
});

// #727: a locked account must not inherit a club while an active member can.
describe('club heir and locked accounts', () => {
  const lock = (id) => db.prepare('UPDATE users SET locked_at = ? WHERE id = ?').run(T, id);
  const heirOf = (clubId) => previewDeletion('boss').clubs.find((c) => c.id === clubId).heir;

  beforeAll(() => {
    ['boss', 'locked-officer', 'locked-member', 'active-member'].forEach((id) => user(id, id));
    lock('locked-officer'); lock('locked-member');
    ['mixed', 'all-locked', 'pending-only'].forEach((id) => { club(id, 'boss'); member(id, 'boss', 'owner'); });
    member('mixed', 'locked-officer', 'officer', '2025-01-01');
    member('mixed', 'active-member', 'member');
    member('all-locked', 'locked-member', 'member', '2025-01-01');
    member('all-locked', 'locked-officer', 'officer');
    member('pending-only', 'active-member', 'pending');
  });

  test('preview: active member beats an older locked officer; locked heir is flagged; pending is nobody', () => {
    expect(heirOf('mixed')).toMatchObject({ user_id: 'active-member', locked: 0 });
    expect(heirOf('all-locked')).toMatchObject({ user_id: 'locked-officer', locked: 1 });
    expect(heirOf('pending-only')).toBeUndefined();
  });

  test('delete: a club with only locked members is kept', () => {
    deleteUser('boss');
    const owner = (id) => db.prepare('SELECT owner_id FROM clubs WHERE id = ?').get(id)?.owner_id;
    expect([owner('mixed'), owner('all-locked'), owner('pending-only')]).toEqual(['active-member', 'locked-officer', undefined]);
  });
});
