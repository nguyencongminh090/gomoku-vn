'use strict';

/**
 * RoomManager.js — Room CRUD, lifecycle, idle cleanup.
 *
 * Single source of truth for all room state (stored in RAM via Map objects).
 * Rooms are never persisted to SQLite — only completed games are.
 *
 * Room structure:
 *   { roomId, host, users: Map, joinOrder: [], settings, state, gameState,
 *     scoreTable: {}, lastActivity, createdAt }
 *
 * Manual test checklist:
 *   [ ] createRoom enforces MAX_ROOMS
 *   [ ] joinRoom enforces MAX_USERS_PER_ROOM
 *   [ ] leaveRoom auto-destroys empty rooms
 *   [ ] leaveRoom transfers host to next user in join-order
 *   [ ] listRooms returns correct summary for each room
 *   [ ] idleCleanup destroys rooms with no activity for IDLE_TIMEOUT_MS
 *
 * Start-modal ready window (see RoomHandler.js / state.js handleReadyClick,
 * instruction.md §B36):
 *   [ ] Both seated, neither has clicked Start → no countdown, waits forever
 *   [ ] One player clicks Start → 15s countdown opens for the other
 *   [ ] Countdown expires, miss count < 3 → both reset to not-ready, no kick
 *   [ ] Countdown expires at miss count 3 → only the non-clicking seat is
 *       vacated; the seat that clicked keeps it
 *   [ ] A seated player stands up / disconnects mid-window → countdown
 *       cancels and miss count resets to 0 (new seat pair)
 *   [ ] Host changes settings mid-window → countdown cancels (no auto-restart)
 *   [ ] Game end resets both seats to not-ready and miss count to 0, then
 *       re-runs the same flow from scratch (no separate rematch path)
 */

const { v4: uuidv4 } = require('uuid');
const config = require('../config');
const { WINNING_RULES, applyOpeningRule } = require('./rules');
const logger = require('../utils/logger');
const EventEmitter = require('events');
const ChallengeSeries = require('./ChallengeSeries');
const presenceCore = require('../presence/presence-core');

/** Shared empty Set — default for createRoom's optional graceRoomIds param. */
const EMPTY_SET = new Set();

// =============================================================================
// RoomManager — singleton
// =============================================================================

class RoomManager extends EventEmitter {
  constructor() {
    super();
    /** @type {Map<string, any>} roomId → room object */
    this.rooms = new Map();

    /** @type {Map<string, string>} userId → roomId (fast lookup) */
    this.userRoomMap = new Map();

    // Start idle room cleanup interval
    this._cleanupInterval = setInterval(
      () => this._idleCleanup(),
      config.IDLE_SCAN_INTERVAL_MS
    );
    // Housekeeping must never be what keeps the process alive: the HTTP server does that. Without
    // unref(), every module that merely require()s this singleton (tests, scripts) leaves an open handle.
    if (typeof this._cleanupInterval.unref === 'function') this._cleanupInterval.unref();

    logger.info('[RoomManager] Initialized');
  }

  // ---------------------------------------------------------------------------
  // Create
  // ---------------------------------------------------------------------------

  /**
   * Create a new room. The creator becomes the Host.
   *
   * @param {object} userInfo  — { userId, displayName, isGuest, ip }
   * @param {object} settings  — optional partial settings override
   * @param {Set<string>} [graceRoomIds] — roomIds currently sitting in
   *   DisconnectHandler's empty-room grace window (see state.js
   *   `emptyRoomGraceTimers`). Passed in by the caller rather than read from
   *   socket/state.js directly, since state.js already requires this module
   *   — importing it back here would be circular. Defaults to empty (no
   *   exemptions) so every other caller, including existing tests, keeps the
   *   old behavior unless it opts in.
   * @returns {{ room: object } | { error: string }}
   */
  createRoom(userInfo, settings = {}, graceRoomIds = EMPTY_SET) {
    // Enforce MAX_ROOMS cap
    if (this.rooms.size >= config.MAX_ROOMS) {
      return { error: 'Số phòng đã đạt giới hạn. Vui lòng thử lại sau.', code: 'ROOM_LIMIT_REACHED' };
    }

    // User can only be in one room at a time
    if (this.userRoomMap.has(userInfo.userId)) {
      return { error: 'Bạn đang ở trong một phòng khác.', code: 'ALREADY_IN_ANOTHER_ROOM' };
    }

    // Per-IP quota. Counted by scanning live rooms rather than kept in a
    // tally that create increments and teardown decrements: a tally has to be
    // decremented on every destruction path (explicit close, last user
    // leaving, idle cleanup, and any path added later) and leaks quota
    // permanently the first time one is missed. Deriving the count from
    // this.rooms cannot drift — a destroyed room is gone from the map by
    // definition. MAX_ROOMS stays small enough (config-driven, currently 50)
    // that this scan is trivially cheap regardless of its exact value.
    //
    // Split into two counts (TODO.md #43 / instruction.md §43): a room whose
    // sole occupant just disconnected sits alive in `this.rooms` for
    // EMPTY_ROOM_GRACE_MS so they can reconnect into it, but it's abandoned
    // in every practical sense — it shouldn't cost the IP a slot in the main
    // MAX_ROOMS_PER_IP quota. `graceRoomIds` are excluded from `activeCount`
    // for that reason. They're still counted separately against
    // MAX_GRACE_ROOMS_PER_IP so exemption can't become a bypass: an attacker
    // repeatedly creating a room and immediately disconnecting it (which
    // starts a fresh grace timer each time) is still capped by that second
    // scan, deliberately NOT folded into a single combined count.
    if (userInfo.ip) {
      let activeCount = 0;
      let graceCount = 0;
      for (const [roomId, existing] of this.rooms) {
        if (existing.creatorIp !== userInfo.ip) continue;
        if (graceRoomIds.has(roomId)) graceCount++;
        else activeCount++;
      }
      if (activeCount >= config.MAX_ROOMS_PER_IP) {
        return { error: 'Bạn đã tạo quá nhiều phòng. Hãy đóng bớt phòng cũ rồi thử lại.', code: 'ROOM_QUOTA_EXCEEDED' };
      }
      if (graceCount >= config.MAX_GRACE_ROOMS_PER_IP) {
        return { error: 'Bạn có quá nhiều phòng vừa bỏ đang chờ dọn dẹp. Vui lòng thử lại sau ít giây.', code: 'ROOM_CLEANUP_PENDING' };
      }
    }

    const roomId = this._generateRoomId();
    const roomName = settings.roomName ? settings.roomName.slice(0, 30) : roomId; // roomId already carries its '#' ("#A3F")
    const validatedSettings = this._validateSettings(settings);

    // F453 player scope, kept OUTSIDE settings so updateSettings can never change it. 'clubs' needs a
    // member with at least one club; anyone else (guest, clubless, no lookup wired) gets 'all'.
    const creatorClubIds = settings.playerScope === 'clubs' && !userInfo.isGuest ? this._clubIdsOf(userInfo.userId) : [];
    const playerScope = creatorClubIds.length ? 'clubs' : 'all';

    const room = {
      roomId,
      roomName,
      host: userInfo.userId,
      creatorId: userInfo.userId,       // F453: never changes (host does) — the creator may always sit
      playerScope,                      // F453: 'all' | 'clubs' — who may take a seat; fixed at creation
      clubIds: new Set(creatorClubIds), // F453: creator's clubs, snapshotted; membership is read at join
      invitedIds: new Set(),            // F453: accepted invites from an eligible inviter; kick removes
      creatorIp: userInfo.ip || null,   // Per-IP quota bookkeeping; never serialized to clients
      users: new Map(),
      joinOrder: [],                    // For host transfer queue
      memberIds: new Set(),             // #367: everyone ever admitted — gates the silent reconnect rejoin
      settings: validatedSettings,
      state: 'idle',                    // idle | playing | interrupted
      readyDeadline: null,              // epoch ms — Start-modal countdown deadline, or null
      readyMissCount: 0,                 // consecutive ready-window misses for the CURRENT seat pair (0-3)
      gameState: null,                  // Set in Phase 4 when game starts
      scoreTable: {},                   // Per-room cumulative scores
      scoreHistory: [],                 // earlier pairs: { key, players:[{userId,name,win,loss,draw}] }, newest last
      gameLog: [],                      // #368: one entry per scored game (GameHandler.handleGameEnd), capped
      lastActivity: Date.now(),
      createdAt: new Date().toISOString(),
    };

    // Add creator as first user (slot: null = spectator for now)
    const userEntry = {
      userId: userInfo.userId,
      displayName: userInfo.displayName,
      isGuest: userInfo.isGuest,
      slot: null,     // null = guest/spectator, 1 or 2 = player slot
      ready: false,
      presence: 'active',   // 'active' | 'away' | 'disconnected' — see setPresence()
      canSit: true,         // F453: the creator is always eligible
    };

    room.users.set(userInfo.userId, userEntry);
    room.joinOrder.push(userInfo.userId);
    room.memberIds.add(userInfo.userId);

    this.rooms.set(roomId, room);
    this.userRoomMap.set(userInfo.userId, roomId);

    logger.info(`[RoomManager] Room ${roomId} created by ${userInfo.displayName}`);
    return { room };
  }

  // ---------------------------------------------------------------------------
  // Join
  // ---------------------------------------------------------------------------

  /**
   * Join an existing room.
   *
   * @param {object} userInfo  — { userId, displayName, isGuest }
   * @param {string} roomId
   * @returns {{ room: object } | { error: string }}
   */
  joinRoom(userInfo, roomId) {
    const room = this.rooms.get(roomId);
    if (!room) {
      return { error: 'Phòng không tồn tại.', code: 'ROOM_NOT_FOUND' };
    }

    // Already in this room? (reconnect scenario)
    if (room.users.has(userInfo.userId)) {
      room.lastActivity = Date.now();
      return { room };
    }

    // Already in another room?
    if (this.userRoomMap.has(userInfo.userId)) {
      return { error: 'Bạn đang ở trong một phòng khác.', code: 'ALREADY_IN_ANOTHER_ROOM' };
    }

    // Enforce per-room user cap
    if (room.users.size >= config.MAX_USERS_PER_ROOM) {
      return { error: 'Phòng đã đầy.', code: 'ROOM_FULL' };
    }

    const userEntry = {
      userId: userInfo.userId,
      displayName: userInfo.displayName,
      isGuest: userInfo.isGuest,
      slot: null,
      ready: false,
      presence: 'active',
      // F453: decided once per join and cached (a reconnect into the same entry keeps it).
      canSit: this.isSeatEligible(room, userInfo.userId, userInfo.isGuest),
    };

    room.users.set(userInfo.userId, userEntry);
    room.joinOrder.push(userInfo.userId);
    room.memberIds.add(userInfo.userId);
    room.lastActivity = Date.now();

    this.userRoomMap.set(userInfo.userId, roomId);

    logger.info(`[RoomManager] ${userInfo.displayName} joined room ${roomId}`);
    return { room };
  }

  // ---------------------------------------------------------------------------
  // Leave
  // ---------------------------------------------------------------------------

  /**
   * Remove a user from their room. Handles:
   *   - Host transfer (queue-based)
   *   - Room destruction when last user leaves
   *
   * @param {string} userId
   * @returns {{ room: any, destroyed: boolean, hostTransferred: boolean }}
   */
  leaveRoom(userId) {
    const roomId = this.userRoomMap.get(userId);
    if (!roomId) {
      return { room: null, destroyed: false, hostTransferred: false };
    }

    const room = this.rooms.get(roomId);
    if (!room) {
      this.userRoomMap.delete(userId);
      return { room: null, destroyed: false, hostTransferred: false };
    }

    // Remove user
    const leavingUser = room.users.get(userId);
    const wasSeated = leavingUser.slot !== null;
    room.users.delete(userId);
    room.joinOrder = room.joinOrder.filter(id => id !== userId);
    this.userRoomMap.delete(userId);
    room.lastActivity = Date.now();

    // A series player walking out ends the friend-challenge series (#222).
    if (room.series && !room.series.done && room.series.players.includes(userId)) {
      this.emit('series_abandoned', room, userId);
    }

    // If room is now empty → destroy
    if (room.users.size === 0) {
      this._destroyRoom(roomId);
      logger.info(`[RoomManager] Room ${roomId} destroyed (empty)`);
      return { room, destroyed: true, hostTransferred: false };
    }

    // #365: a quick-match player walking out ends the session for the other seat too.
    if (room.matchmade && wasSeated) this.emit('match_abandoned', room, userId);

    if (wasSeated) this.resetReadyPair(room);

    // Host transfer if needed
    let hostTransferred = false;
    if (room.host === userId) {
      // Promote next user in join-order queue
      const newHost = room.joinOrder[0];
      room.host = newHost;
      hostTransferred = true;

      const newHostUser = room.users.get(newHost);
      logger.info(`[RoomManager] Host transferred to ${newHostUser.displayName} in room ${roomId}`);
    }

    return { room, destroyed: false, hostTransferred };
  }

  /**
   * A disconnected user's grace window ran out (#367): free their seat but keep
   * them in the room as a disconnected viewer, so the page's reconnect — however
   * late — lands back in the same room instead of on ROOM_GONE. Seat side
   * effects match leaveRoom (series/quick-match end, ready pair reset); host
   * moves to the first still-connected occupant, if any.
   *
   * @param {string} userId
   * @returns {{ room: object|null, wasSeated: boolean, hostTransferred: boolean }}
   */
  releaseSeat(userId) {
    const room = this._getUserRoom(userId);
    if (!room) return { room: null, wasSeated: false, hostTransferred: false };

    const user = room.users.get(userId);
    const wasSeated = user.slot !== null;
    user.slot = null;
    user.ready = false;
    user.presence = 'disconnected';
    room.lastActivity = Date.now();

    if (room.series && !room.series.done && room.series.players.includes(userId)) {
      this.emit('series_abandoned', room, userId);
    }
    if (room.matchmade && wasSeated) this.emit('match_abandoned', room, userId);
    if (wasSeated) this.resetReadyPair(room);

    let hostTransferred = false;
    if (room.host === userId) {
      const next = room.joinOrder.find(id => id !== userId && room.users.get(id) && presenceCore.isConnectedMember(room.users.get(id)));
      if (next) {
        room.host = next;
        hostTransferred = true;
        logger.info(`[RoomManager] Host transferred to ${room.users.get(next).displayName} in room ${room.roomId}`);
      }
    }

    logger.info(`[RoomManager] ${user.displayName} seat released (disconnected) in room ${room.roomId}`);
    return { room, wasSeated, hostTransferred };
  }

  // ---------------------------------------------------------------------------
  // Sit (occupy a player slot)
  // ---------------------------------------------------------------------------

  /**
   * User occupies a player slot (1 or 2). Only valid when room is NOT playing.
   *
   * @param {string} userId
   * @param {number} slot — 1 or 2
   * @returns {{ room?: any, error?: string, code?: string }}
   */
  sitDown(userId, slot) {
    const room = this._getUserRoom(userId);
    if (!room) return { error: 'Bạn chưa vào phòng nào.', code: 'NOT_IN_ROOM' };

    if (room.state === 'playing') {
      return { error: 'Không thể ngồi vào khi đang chơi.', code: 'CANNOT_SIT_WHILE_PLAYING' };
    }

    if (slot !== 1 && slot !== 2) {
      return { error: 'Vị trí không hợp lệ.', code: 'INVALID_SEAT' };
    }

    const user = room.users.get(userId);

    // #365: a quick-match room keeps its matched pair — no one else sits down.
    if (room.matchmade && Array.isArray(room.matchPlayers) && !room.matchPlayers.includes(userId)) {
      return { error: 'Trận chơi nhanh không cho đổi người chơi.', code: 'MATCH_SEAT_LOCKED' };
    }

    // F453: a "Club members" room seats only the creator's club mates and invitees.
    if (user.canSit === false) {
      return { error: 'Chỉ người trong nhóm của chủ phòng (hoặc được mời) mới được ngồi chơi.', code: 'SEAT_CLUB_ONLY' };
    }

    // Already in this slot?
    if (user.slot === slot) return { room };

    // Check if slot is occupied by another user
    for (const [, u] of room.users) {
      if (u.slot === slot && u.userId !== userId) {
        return { error: 'Vị trí này đã có người.', code: 'SEAT_TAKEN' };
      }
    }

    user.slot = slot;
    user.ready = false;
    room.lastActivity = Date.now();
    // A newly-occupied seat is a brand new pair for ready-window purposes —
    // see instruction.md §B36 ("cặp ghế mới hoàn toàn").
    this.resetReadyPair(room);

    logger.info(`[RoomManager] ${user.displayName} sat in slot ${slot} in room ${room.roomId}`);
    return { room };
  }

  // ---------------------------------------------------------------------------
  // Stand (vacate player slot, become guest)
  // ---------------------------------------------------------------------------

  /**
   * User vacates their player slot. Only valid when NOT playing.
   *
   * @param {string} userId
   * @returns {{ room?: any, error?: string, code?: string }}
   */
  standUp(userId) {
    const room = this._getUserRoom(userId);
    if (!room) return { error: 'Bạn chưa vào phòng nào.', code: 'NOT_IN_ROOM' };

    if (room.state === 'playing') {
      return { error: 'Không thể đứng dậy khi đang chơi.', code: 'CANNOT_STAND_WHILE_PLAYING' };
    }

    // #365: a quick-match player leaves via "Về trang chủ" (room:leave), never by standing up.
    if (room.matchmade) {
      return { error: 'Trận chơi nhanh không cho đổi người chơi.', code: 'MATCH_SEAT_LOCKED' };
    }

    const user = room.users.get(userId);
    if (user.slot === null) {
      return { error: 'Bạn chưa ngồi vào chỗ nào.', code: 'NOT_SEATED' };
    }

    user.slot = null;
    user.ready = false;
    room.lastActivity = Date.now();
    // Vacating a seat resets the pair even mid-countdown — see instruction.md
    // §B36 ("kể cả khi đang giữa chừng 1 vòng đếm 15s chưa hết hạn").
    this.resetReadyPair(room);

    logger.info(`[RoomManager] ${user.displayName} stood up in room ${room.roomId}`);
    return { room };
  }

  // ---------------------------------------------------------------------------
  // Presence (client-reported tab visibility)
  // ---------------------------------------------------------------------------

  /**
   * Update a user's client-reported presence ('active' | 'away'). Distinct
   * from 'disconnected', which is server-authoritative (set by the grace
   * period logic in DisconnectHandler.js when the socket itself drops) — a
   * stray/delayed client presence event must never overwrite that, so this
   * is a no-op while a disconnect grace is in effect. The grace logic clears
   * 'disconnected' back to 'active' itself once the socket reconnects.
   *
   * @param {string} userId
   * @param {'active'|'away'} presence
   * @returns {{ room: object } | { error: string }}
   */
  setPresence(userId, presence) {
    const room = this._getUserRoom(userId);
    if (!room) return { error: 'Bạn chưa vào phòng nào.', code: 'NOT_IN_ROOM' };

    const user = room.users.get(userId);
    if (user.presence === 'disconnected') return { room };

    const next = presence === 'away' ? 'away' : 'active';
    const changed = user.presence !== next;
    user.presence = next;
    return { room, changed };
  }

  // ---------------------------------------------------------------------------
  // Update Settings (Host only)
  // ---------------------------------------------------------------------------

  /**
   * Update room settings. Only the Host can do this, and only when NOT playing.
   *
   * @param {string} userId
   * @param {object} newSettings — partial settings object
   * @returns {{ room?: any, changes?: Array<{ k: string, v: any }>, error?: string, code?: string }}
   */
  updateSettings(userId, newSettings) {
    const room = this._getUserRoom(userId);
    if (!room) return { error: 'Bạn chưa vào phòng nào.', code: 'NOT_IN_ROOM' };

    if (room.host !== userId) {
      return { error: 'Chỉ chủ phòng mới có thể thay đổi cài đặt.', code: 'HOST_ONLY_SETTINGS' };
    }

    if (room.state === 'playing') {
      return { error: 'Không thể thay đổi cài đặt khi đang chơi.', code: 'CANNOT_CHANGE_SETTINGS_WHILE_PLAYING' };
    }

    // A friend-challenge series plays every game under the accepted terms (#222).
    if (room.series && !room.series.done) {
      return { error: 'Không thể đổi cài đặt giữa loạt thách đấu.', code: 'SERIES_SETTINGS_LOCKED' };
    }

    // Merge new settings with validation
    const prev = room.settings;
    const merged = this._validateSettings({ ...room.settings, ...newSettings });
    room.settings = merged;
    // What actually changed (after validation), for the room's chat notice (#286).
    const changes = Object.keys(merged)
      .filter(k => !prev || prev[k] !== merged[k])
      .map(k => ({ k, v: merged[k] }));
    room.lastActivity = Date.now();

    // Reset ready status for all seated players when settings change
    for (const [, u] of room.users) {
      if (u.slot !== null) u.ready = false;
    }

    logger.info(`[RoomManager] Settings updated in room ${room.roomId}`);
    return { room, changes };
  }

  // ---------------------------------------------------------------------------
  // Confirm Start (Start modal)
  // ---------------------------------------------------------------------------

  /**
   * Confirm "Start" for a seated player. One-directional (no un-ready) — the
   * only ways out of a pending ready state are standing up, being kicked, or
   * the 15s ready-window timing out (see state.js's handleReadyClick /
   * handleReadyWindowTimeout).
   *
   * @param {string} userId
   * @returns {{ room?: any, allReady?: boolean, error?: string, code?: string }}
   */
  confirmStart(userId) {
    const room = this._getUserRoom(userId);
    if (!room) return { error: 'Bạn chưa vào phòng nào.', code: 'NOT_IN_ROOM' };

    if (room.state === 'playing') {
      return { error: 'Ván đang diễn ra.', code: 'GAME_IN_PROGRESS' };
    }

    const user = room.users.get(userId);
    if (user.slot === null) {
      return { error: 'Bạn cần ngồi vào chỗ trước khi bắt đầu.', code: 'MUST_BE_SEATED_TO_START' };
    }

    // #365: a quick-match session stops at matchMax games.
    if (room.matchmade && (room.matchGames || 0) >= (room.matchMax || 1)) {
      return { error: 'Đã chơi đủ số ván của trận ghép.', code: 'MATCH_LIMIT_REACHED' };
    }

    if (!user.ready) {
      user.ready = true;
      room.lastActivity = Date.now();
    }

    return { room, allReady: this._areAllPlayersReady(room) };
  }

  // ---------------------------------------------------------------------------
  // Kick User (Host only)
  // ---------------------------------------------------------------------------

  /**
   * Host kicks a user from the room.
   *
   * @param {string} hostId — userId of the host performing the kick
   * @param {string} targetId — userId of the user to kick
   * @returns {{ room?: any, kicked?: boolean, error?: string, code?: string }}
   */
  kickUser(hostId, targetId) {
    const room = this._getUserRoom(hostId);
    if (!room) return { error: 'Bạn chưa vào phòng nào.', code: 'NOT_IN_ROOM' };

    if (room.host !== hostId) {
      return { error: 'Chỉ chủ phòng mới có thể mời người ra.', code: 'HOST_ONLY_KICK' };
    }

    if (hostId === targetId) {
      return { error: 'Bạn không thể mời chính mình ra.', code: 'CANNOT_KICK_SELF' };
    }

    if (!room.users.has(targetId)) {
      return { error: 'Người dùng không có trong phòng.', code: 'USER_NOT_IN_ROOM' };
    }

    if (room.state === 'playing' || room.state === 'interrupted') {
      return { error: 'Không thể mời người ra khi đang chơi.', code: 'CANNOT_KICK_WHILE_PLAYING' };
    }

    // Remove the user
    const wasSeated = room.users.get(targetId).slot !== null;
    room.users.delete(targetId);
    room.joinOrder = room.joinOrder.filter(id => id !== targetId);
    this.userRoomMap.delete(targetId);
    room.lastActivity = Date.now();
    if (wasSeated) this.resetReadyPair(room);
    // A kicked user's page that was offline at kick time must not auto-rejoin on reconnect (#367).
    if (room.memberIds) room.memberIds.delete(targetId);
    if (room.invitedIds) room.invitedIds.delete(targetId); // F453: a kick revokes an invite's seat grant

    return { room, kicked: true };
  }

  // ---------------------------------------------------------------------------
  // Player scope (F453)
  // ---------------------------------------------------------------------------

  /** Club ids of a member via the injected lookup; [] when it is not wired (tests, scripts). */
  _clubIdsOf(userId) {
    if (typeof this.clubIdsOf !== 'function') return [];
    try { return this.clubIdsOf(userId) || []; }
    catch (err) { logger.warn('[RoomManager] club lookup failed', { err: err.message }); return []; }
  }

  /**
   * May `userId` take a seat in `room`? Everyone in an 'all' room; in a 'clubs' room the creator,
   * a member of one of the creator's clubs (read now), or an invitee.
   */
  isSeatEligible(room, userId, isGuest) {
    if (room.playerScope !== 'clubs') return true;
    if (userId === room.creatorId) return true;
    if (room.invitedIds && room.invitedIds.has(userId)) return true;
    if (isGuest) return false;
    return this._clubIdsOf(userId).some((id) => room.clubIds.has(id));
  }

  /**
   * An invite from `inviterId` was accepted by `inviteeId` (RoomInviteService.accept). Grants a seat only
   * when the inviter may sit themselves — a host who got the room by transfer cannot widen access.
   * @returns {boolean} true if a viewer already in the room was unlocked (the caller broadcasts)
   */
  grantInvite(room, inviterId, inviteeId) {
    if (room.playerScope !== 'clubs') return false;
    const inviter = room.users.get(inviterId);
    if (!inviter || inviter.canSit === false) return false;
    room.invitedIds.add(inviteeId);
    const invitee = room.users.get(inviteeId);
    if (invitee && invitee.canSit === false) { invitee.canSit = true; return true; }
    return false;
  }

  // ---------------------------------------------------------------------------
  // Role helpers
  // ---------------------------------------------------------------------------

  /**
   * Determine a user's role in a room.
   * Role is computed from state, not stored — avoids sync issues.
   *
   * @param {object} room
   * @param {string} userId
   * @returns {'host'|'player'|'guest'|null}
   */
  getUserRole(room, userId) {
    if (!room.users.has(userId)) return null;
    if (room.host === userId) return 'host';
    const user = room.users.get(userId);
    if (user.slot !== null) return 'player';
    return 'guest';
  }

  /** Check if both player slots are filled and both players are ready. */
  _areAllPlayersReady(room) {
    let slot1 = null, slot2 = null;
    for (const [, u] of room.users) {
      if (u.slot === 1) slot1 = u;
      if (u.slot === 2) slot2 = u;
    }
    return slot1 && slot2 && slot1.ready && slot2.ready;
  }

  /** Check if both player slots (1 and 2) are currently occupied. */
  bothSeated(room) {
    let slot1 = null, slot2 = null;
    for (const [, u] of room.users) {
      if (u.slot === 1) slot1 = u;
      if (u.slot === 2) slot2 = u;
    }
    return !!(slot1 && slot2);
  }

  /**
   * Reset the current seat pair's ready-window bookkeeping: both slot-1 and
   * slot-2 occupants (if any) go back to not-ready, and the miss counter
   * clears. Called whenever the OCCUPANCY of either seat changes (sit,
   * stand, kick, leave) — see instruction.md §B36: any such change makes
   * this a "brand new pair", discarding whatever ready-click/miss history
   * belonged to the previous occupants of these two seats.
   *
   * @param {object} room
   */
  resetReadyPair(room) {
    for (const [, u] of room.users) {
      if (u.slot === 1 || u.slot === 2) u.ready = false;
    }
    room.readyMissCount = 0;
  }

  /**
   * Ready-window deadline reached with the two seats unchanged since the
   * countdown opened — record one "miss" for this seat pair (instruction.md
   * §B36's 3-strike rule).
   *
   * - Below 3 misses: both seats go back to not-ready (waiting for either to
   *   click Start again); nobody is removed from their seat.
   * - At the 3rd miss: whichever of the two seats still hasn't clicked Start
   *   is vacated (same effect as standUp); the seat that did click keeps it.
   *
   * @param {string} roomId
   * @returns {{ room: object|null, kicked: {userId: string, displayName: string}|null, missCount: number }}
   */
  registerReadyMiss(roomId) {
    const room = this.rooms.get(roomId);
    if (!room) return { room: null, kicked: null, missCount: 0 };

    let slot1 = null, slot2 = null;
    for (const [, u] of room.users) {
      if (u.slot === 1) slot1 = u;
      if (u.slot === 2) slot2 = u;
    }
    // Defensive: a countdown can only be running while both seats are filled.
    if (!slot1 || !slot2) return { room, kicked: null, missCount: room.readyMissCount || 0 };

    const notReadyUser = !slot1.ready ? slot1 : (!slot2.ready ? slot2 : null);

    room.readyMissCount = (room.readyMissCount || 0) + 1;
    room.lastActivity = Date.now();

    let kicked = null;
    if (room.readyMissCount >= 3 && notReadyUser) {
      kicked = { userId: notReadyUser.userId, displayName: notReadyUser.displayName };
      notReadyUser.slot = null;
      room.readyMissCount = 0;
      // #365: a quick-match pair can't be refilled, so losing a seat ends the session.
      if (room.matchmade) this.emit('match_abandoned', room, notReadyUser.userId);
    }

    slot1.ready = false;
    slot2.ready = false;

    return { room, kicked, missCount: room.readyMissCount };
  }

  /**
   * F525: put a room restored from the drain snapshot back. Refused when its id or any of its users is
   * already taken (never at boot in practice; a guard against applying a snapshot twice).
   * @returns {boolean}
   */
  adoptRoom(room) {
    if (!room || !room.roomId || this.rooms.has(room.roomId)) return false;
    for (const id of room.users.keys()) if (this.userRoomMap.has(id)) return false;
    this.rooms.set(room.roomId, room);
    for (const id of room.users.keys()) this.userRoomMap.set(id, room.roomId);
    return true;
  }

  /** Helper: get the room a user is in, or null. */
  _getUserRoom(userId) {
    const roomId = this.userRoomMap.get(userId);
    return roomId ? this.rooms.get(roomId) : null;
  }

  // ---------------------------------------------------------------------------
  // List
  // ---------------------------------------------------------------------------

  /**
   * Returns a summary array of all rooms for the lobby display.
   * Each entry includes: roomId, hostName, playerCount, userCount, state, rules.
   *
   * @returns {Array<object>}
   */
  listRooms() {
    const list = [];
    for (const room of this.rooms.values()) list.push(this.lobbyEntry(room));
    return list;
  }

  /**
   * The cheap part of a lobby entry — no DB lookup, no moves copy (#382: the lobby counts and ranks
   * every room, but builds full entries only for the page it mirrors). Same numbers as lobbyEntry().
   * #439: also what the lobby sorts on (rule tab, time bucket, seated members' Elo), so
   * state.js never reads room internals.
   * @returns {{ state: string, playerCount: number, userCount: number, rule: string, timerMode: string,
   *   timerSeconds: number, seatIds: string[] }}  seatIds = seated members (guests left out)
   */
  lobbyStat(room) {
    let playerCount = 0;
    let userCount = 0;
    const seatIds = [];
    for (const u of room.users.values()) {
      if (u.slot === 1 || u.slot === 2) {
        playerCount++;
        if (!u.isGuest) seatIds.push(u.userId);
      }
      if (presenceCore.isGhostViewer(u)) continue; // ghost viewer, see lobbyEntry
      userCount++;
    }
    const s = room.settings;
    return { state: room.state, playerCount, userCount, rule: s.winningRule, timerMode: s.timerMode, timerSeconds: s.timerSeconds, seatIds };
  }

  /**
   * One room's lobby-list entry (#380: the lobby flush builds this for changed rooms only —
   * it costs an avatar lookup per seated player; the rating comes from rank-cache, #439).
   */
  lobbyEntry(room) {
    const hostUser = room.users.get(room.host);
    const playerCount = this._countPlayers(room);

    // Ghost viewers: a spectator (slot === null) whose socket dropped has no
    // cleanup timeout (see TODO.md #115) — they linger in room.users forever
    // while any other occupant keeps the room alive. Exclude them from the
    // lobby head-count so the room-card number reflects who's actually there.
    // Seated players marked 'disconnected' during grace still count — they're
    // mid-reconnect, not gone (TODO.md #158).
    let userCount = 0;
    // Seated players by slot (index 0 = seat #1, 1 = seat #2; null = empty) for the ticket title.
    const players = [null, null];
    for (const [, u] of room.users) {
      if (u.slot === 1 || u.slot === 2) {
        players[u.slot - 1] = {
          displayName: u.displayName,
          avatarUrl: u.isGuest || !this.avatarLookup ? null : this.avatarLookup(u.userId),
          isGuest: !!u.isGuest,          // #440: card v3 reads "Khách" instead of "Mới"
        };
        // Rating in the room's rule pool (#364): { rating, provisional } from seat-rating.js; null for guests / unrated / no lookup wired.
        const r = u.isGuest || !this.ratingLookup ? null : this.ratingLookup(u.userId, room.settings.winningRule);
        players[u.slot - 1].rating = r ? r.rating : null;
        players[u.slot - 1].provisional = !!(r && r.provisional);
      }
      if (presenceCore.isGhostViewer(u)) continue;
      userCount++;
    }

    return {
      roomId: room.roomId,
      roomName: room.roomName,
      hostName: hostUser ? hostUser.displayName : '—',
      playerCount,                     // 0, 1, or 2 seated players
      players,                         // [seat1, seat2] → { displayName, avatarUrl } | null
      userCount,                       // People in room, minus ghost viewers
      state: room.state,
      boardSize: room.settings.boardSize,
      ruleWall: room.settings.ruleWall,
      rulePortal: room.settings.rulePortal,
      winningRule: room.settings.winningRule,
      ruleSwap2: room.settings.ruleSwap2,
      openingRule: room.settings.openingRule || null,
      timerMode: room.settings.timerMode,
      timerSeconds: room.settings.timerSeconds,
      timerIncrementSeconds: room.settings.timerIncrementSeconds,
      ranked: room.settings.ranked !== false,
      ...(room.playerScope === 'clubs' ? { scope: 'clubs' } : {}), // F453: card badge "Nhóm"
    };
  }

  // ---------------------------------------------------------------------------
  // Getters
  // ---------------------------------------------------------------------------

  /** Get a room by ID. */
  getRoom(roomId) {
    return this.rooms.get(roomId) || null;
  }

  /** Get the room a user is currently in. */
  getRoomByUser(userId) {
    const roomId = this.userRoomMap.get(userId);
    return roomId ? this.rooms.get(roomId) : null;
  }

  /** Get the roomId a user is currently in. */
  getRoomIdByUser(userId) {
    return this.userRoomMap.get(userId) || null;
  }

  // ---------------------------------------------------------------------------
  // Serialization helpers (for socket emit)
  // ---------------------------------------------------------------------------

  /**
   * Serialize a room for the `room:joined` payload — the full snapshot,
   * including `settings`.
   * Converts Map to arrays for JSON transport.
   */
  serializeRoom(room) {
    const users = [];
    for (const [, u] of room.users) {
      users.push({
        userId: u.userId,
        displayName: u.displayName,
        isGuest: u.isGuest,
        slot: u.slot,
        ready: u.ready,
        presence: u.presence || 'active',
        role: this.getUserRole(room, u.userId),
        avatarUrl: u.isGuest || !this.avatarLookup ? null : this.avatarLookup(u.userId),
      });
      // #488: a dropped member's grace deadline (server ms) for a countdown; absent otherwise, so the
      // room:updated diff (JSON per user) only changes when presence itself changes.
      if (u.presence === 'disconnected' && this.graceLookup) {
        const until = this.graceLookup(u.userId);
        if (typeof until === 'number') users[users.length - 1].graceUntil = until;
      }
      // F453: only "Club members" rooms carry it, so 'all' payloads stay as they were.
      if (room.playerScope === 'clubs') users[users.length - 1].canSit = u.canSit !== false;
    }

    const hostUser = room.users.get(room.host);
    return {
      roomId: room.roomId,
      roomName: room.roomName,
      hostId: room.host,
      hostName: hostUser ? hostUser.displayName : '—',
      users,
      state: room.state,
      readyDeadline: room.readyDeadline,
      // Server-clock stamp taken as this payload is built, so the client can
      // derive its clock offset during the ready phase — before the first
      // `timer:sync` (which only fires once a game is running) exists to set it.
      // Paired with `readyDeadline`, which is a bare server-clock epoch. See
      // docs/todo/B170-*.md.
      serverTime: Date.now(),
      readyMissCount: room.readyMissCount || 0,
      matchmade: !!room.matchmade,
      // #365: quick-match session = up to matchMax games; matchGames counts finished ones.
      matchGames: room.matchmade ? (room.matchGames || 0) : 0,
      matchMax: room.matchmade ? (room.matchMax || 0) : 0,
      series: ChallengeSeries.view(room.series),
      settings: { ...room.settings },
      scoreTable: { ...room.scoreTable },
      scoreHistory: (room.scoreHistory || []).slice(), // finished-pair tallies; scoreTable is the CURRENT pair
      gameLog: (room.gameLog || []).slice(), // #368 phone Tỉ số tab: big score, result dots, per-game rows
    };
  }

  /**
   * Serialize a room for the `room:updated` broadcast — everything
   * `serializeRoom` sends except `settings`.
   *
   * `room:updated` fires on sit/stand/ready/join/leave/kick/game-end, none of
   * which change settings, yet it re-sent the whole settings object to every
   * member of the room every time (measured: 163B of a 2073B payload at 16
   * users, and the payload is sent once per member, so the waste scales with
   * room size squared).
   *
   * The one broadcast that *does* follow a settings change — the `room:settings`
   * handler in RoomHandler.js — deliberately keeps using serializeRoom, since
   * that is the only moment the client needs the new values. Clients merge
   * `room:updated` into their existing room state rather than replacing it, so
   * the settings they already hold survive.
   */
  serializeRoomUpdate(room) {
    const payload = this.serializeRoom(room);
    delete payload.settings;
    return payload;
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  /** Count the number of seated players (slot !== null). */
  _countPlayers(room) {
    let count = 0;
    for (const [, u] of room.users) {
      if (u.slot === 1 || u.slot === 2) count++;
    }
    return count;
  }

  /** Generate a short, human-friendly room ID like "#A3F". */
  _generateRoomId() {
    // 3-char hex — 4096 possible values, enough for 20 concurrent rooms
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // No I,O,0,1 to avoid ambiguity
    let id;
    let attempts = 0;
    do {
      id = '#' + chars[Math.floor(Math.random() * chars.length)]
              + chars[Math.floor(Math.random() * chars.length)]
              + chars[Math.floor(Math.random() * chars.length)];
      attempts++;
    } while (this.rooms.has(id) && attempts < 100);
    return id;
  }

  /** Validate and merge room settings with defaults. */
  _validateSettings(settings) {
    const s = {};

    s.boardSize = config.VALID_BOARD_SIZES.includes(settings.boardSize)
      ? settings.boardSize
      : config.DEFAULT_BOARD_SIZE;

    // Winning rule (radio): freestyle (5+) | standard (exactly 5) | caro (5+, open ends).
    if (WINNING_RULES.includes(settings.winningRule)) s.winningRule = settings.winningRule;
    else if (settings.ruleDoubleOpen === true) s.winningRule = 'caro'; // backward-compat for old flag
    else s.winningRule = 'freestyle';

    // Board setup (checkboxes — may combine).
    s.ruleWall        = settings.ruleWall === true;
    s.rulePortal      = settings.rulePortal === true;
    if (s.winningRule === 'renju') s.rulePortal = false; // portal lines make forbidden-move detection ill-defined (#425)

    // Opening rule. Swap2 is played on a plain board, so it disables board setup.
    s.ruleSwap2       = settings.ruleSwap2 === true;
    if (s.ruleSwap2) { s.ruleWall = false; s.rulePortal = false; }
    applyOpeningRule(s, settings); // Renju Taraguchi-10 / Yamaguchi (#427)

    // Ranked toggle (TODO.md #175): default ON; only an explicit false makes it casual.
    s.ranked = settings.ranked !== false;

    s.timerMode = (settings.timerMode === 'per_move' || settings.timerMode === 'per_game' || settings.timerMode === 'blitz')
      ? settings.timerMode
      : config.DEFAULT_TIMER_MODE;

    s.timerSeconds = (typeof settings.timerSeconds === 'number'
                      && settings.timerSeconds >= 5
                      && settings.timerSeconds <= 3600)
      ? Math.floor(settings.timerSeconds)
      : config.DEFAULT_TIMER_SECONDS;

    s.timerIncrementSeconds = (typeof settings.timerIncrementSeconds === 'number'
                               && settings.timerIncrementSeconds >= 0
                               && settings.timerIncrementSeconds <= 600)
      ? Math.floor(settings.timerIncrementSeconds)
      : config.DEFAULT_TIMER_INCREMENT_SECONDS;

    return s;
  }

  /**
   * Destroy a room: clear references. Timers/listeners cleared by callers.
   * `reason` is 'idle' for the sweep only: that is the one teardown members are told about (#612).
   */
  _destroyRoom(roomId, reason) {
    const room = this.rooms.get(roomId);
    if (!room) return;

    // Remove all user→room mappings
    for (const [userId] of room.users) {
      this.userRoomMap.delete(userId);
    }

    // Null out internal data structures
    room.users.clear();
    room.joinOrder = [];
    room.gameState = null;
    room.scoreTable = null;
    room.gameLog = null;

    this.rooms.delete(roomId);
    this.emit('room_destroyed', roomId, reason);
  }

  /** Periodic cleanup: destroy rooms with no activity for IDLE_TIMEOUT_MS. */
  _idleCleanup() {
    const now = Date.now();
    for (const [roomId, room] of this.rooms) {
      // Never destroy rooms with an active or interrupted game
      if (room.state === 'playing' || room.state === 'interrupted') continue;
      if (now - room.lastActivity >= config.IDLE_TIMEOUT_MS) {
        logger.info(`[RoomManager] Idle cleanup: destroying room ${roomId} (idle ${Math.round((now - room.lastActivity) / 1000)}s)`);
        this._destroyRoom(roomId, 'idle');
      }
    }
  }

  /** Shutdown: clear the cleanup interval (for clean process exit). */
  shutdown() {
    if (this._cleanupInterval) {
      clearInterval(this._cleanupInterval);
      this._cleanupInterval = null;
    }
  }
}

// Export singleton instance — RoomManager is the single source of truth
module.exports = new RoomManager();
