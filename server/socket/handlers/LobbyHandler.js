// @ts-check
'use strict';

/**
 * LobbyHandler.js — Socket events for the lobby domain.
 *
 * Events handled:
 *   lobby:subscribe   — {rule?}: join the lobby and that rule tab's channel (#439), receive its state
 *   lobby:unsubscribe — leave the lobby and its channel
 *   room:create       — create a new room and join it
 *   room:join         — join an existing room by ID; also how a detached page enters it again (F572)
 */

const logger      = require('../../utils/logger');
const roomManager = require('../../managers/RoomManager');
const database    = require('../../db/database');
const attachments = require('../attachments');
const gameControl = require('../game-control');
const {
  timerMap,
  emptyRoomGraceTimers,
  broadcastLobbyUpdate,
  broadcastRoomUpdate,
  sendLobbySnapshot,
  sendOnlineSnapshot,
  queryOnlineUsers,
  queryLobbyRooms,
  getClientIp,
  LOBBY_ROOM,
  lobbyChannelOf,
  lobbyRoomOf,
  leaveLobby,
} = require('../state');

const { onValidated } = require('../../contracts/socket');
const {
  lobbySubscribeSchema,
  lobbyUnsubscribeSchema,
  lobbyOnlineQuerySchema,
  lobbyRoomsQuerySchema,
  roomCreateSchema,
  roomJoinSchema,
} = require('../../contracts/lobby');

const ONLINE_SEARCH_MIN_INTERVAL_MS = 200; // #381

// F573: throttle search / rooms paging per userId (not per socket) so multiple tabs don't multiply scans.
const _lastOnlineSearch = new Map();
const _lastRoomsQuery = new Map();
function cleanupUser(userId) {
  _lastOnlineSearch.delete(userId);
  _lastRoomsQuery.delete(userId);
}

/**
 * Register lobby-domain event listeners on a socket.
 *
 * @param {import('socket.io').Server} io
 * @param {import('../../contracts/socket').AuthedSocket} socket
 */
function register(io, socket) {
  const user = socket.user;
  const rateKey = (user && user.userId) || socket.id;

  onValidated(socket, 'lobby:subscribe', lobbySubscribeSchema, (payload) => {
    // #439: one room page per rule tab; a tab switch re-subscribes. No / unknown rule = every rule.
    const channel = lobbyChannelOf(payload.rule);
    leaveLobby(socket);
    socket.join(LOBBY_ROOM);
    socket.join(lobbyRoomOf(channel));
    // Full snapshot first — every later broadcast is only a delta against it,
    // so a client that joins mid-stream has nothing to apply patches to
    // until it has received this.
    sendLobbySnapshot(io, socket, channel);
    sendOnlineSnapshot(io, socket); // #230: then lobby:online_patch deltas
  });

  // #381: the snapshot carries one page of the online list; search / "is this user online" is on demand.
  onValidated(socket, 'lobby:online_query', lobbyOnlineQuerySchema, (query, ack) => {
    if (typeof ack !== 'function') return;
    // A name search walks the whole online list; the client debounces at 250 ms, so anything
    // faster than this is not typing. The id lookup is O(ids) and is not throttled.
    if (!Array.isArray(query.ids)) {
      const now = Date.now();
      const last = _lastOnlineSearch.get(rateKey) || 0;
      if (now >= last && now - last < ONLINE_SEARCH_MIN_INTERVAL_MS) { ack({ error: 'RATE_LIMITED' }); return; }
      _lastOnlineSearch.set(rateKey, now);
    }
    /** @type {any} */
    const out = queryOnlineUsers(query);
    // #497: a DM window with a FRIEND speaks the friend audience (planning §2d) — e.g. "Đang chơi, tạm rời trang"
    // instead of offline. Pull-only (the window asks), one friendship query per call; guests have no friends.
    if (Array.isArray(query.ids) && user && !user.isGuest) {
      try {
        const friends = require('../../managers/FriendService').friendIdsAmong(user.userId, query.ids);
        if (friends.size) {
          const presence = require('../../presence');
          out.st = {};
          for (const id of friends) out.st[id] = presence.statusOf(id, 'friend');
        }
      } catch (err) { logger.warn('[Lobby] friend status lookup failed', { err: err.message }); }
    }
    ack(out);
  });

  // #382: the lobby mirrors one page of rooms; "show more" fetches the next page of the ranking.
  // #439: per rule, optionally sorted ({rule, offset, sort}).
  onValidated(socket, 'lobby:rooms_query', lobbyRoomsQuerySchema, (payload, ack) => {
    if (typeof ack !== 'function') return;
    const now = Date.now();
    // Ranks every room: same throttle as the name search above (a click, not a stream).
    const last = _lastRoomsQuery.get(rateKey) || 0;
    if (now >= last && now - last < ONLINE_SEARCH_MIN_INTERVAL_MS) { ack({ error: 'RATE_LIMITED' }); return; }
    _lastRoomsQuery.set(rateKey, now);
    ack(queryLobbyRooms(payload));
  });

  onValidated(socket, 'lobby:unsubscribe', lobbyUnsubscribeSchema, () => {
    leaveLobby(socket);
  });

  onValidated(socket, 'room:create', roomCreateSchema, (payload) => {
    // roomIds currently sitting in DisconnectHandler's empty-room grace
    // window (state.js `emptyRoomGraceTimers` is keyed by userId, not
    // roomId, so collect the `.roomId` off each pending entry) — passed
    // through so RoomManager.createRoom can exempt them from the main
    // MAX_ROOMS_PER_IP quota while still bounding them separately. See
    // TODO.md #43 / instruction.md §43.
    const graceRoomIds = new Set();
    for (const { roomId } of emptyRoomGraceTimers.values()) graceRoomIds.add(roomId);

    /** @type {any} */
    const result = roomManager.createRoom(
      {
        userId: user.userId,
        displayName: user.displayName,
        isGuest: user.isGuest,
        // See getClientIp() in state.js: resolves the real client address
        // even behind a same-host proxy (e.g. cloudflared), instead of the
        // raw socket address, which would collapse every real user behind
        // that proxy into one shared IP for quota purposes.
        ip: getClientIp(socket),
      },
      payload.settings,
      graceRoomIds
    );

    if (result.error) {
      socket.emit('room:error', { message: result.error, code: result.code });
      return;
    }

    const room = result.room;
    // F402: the create-room modal pre-fills with these next time. Members only (guests have no
    // users row); best-effort — a failed write must never fail the room that was just created.
    if (!user.isGuest) {
      try { database.setLastRoomSettings(user.userId, { ...room.settings, playerScope: room.playerScope }); } // F453: post-downgrade scope
      catch (err) { logger.warn('[Lobby] could not remember room settings', { err: err.message }); }
    }
    leaveLobby(socket);
    socket.join(room.roomId);
    attachments.attachRoom(socket, room.roomId); // #373/F572: this socket is the room page
    const controlling = gameControl.ensureController(gameControl.roomKey(room.roomId), user.userId, socket);
    socket.emit('room:joined', roomManager.serializeRoom(room));
    gameControl.emitRoomControl(socket, room.roomId, controlling);
    broadcastLobbyUpdate(io, room.roomId);
  });

  onValidated(socket, 'room:join', roomJoinSchema, (payload) => {
    if (!payload.roomId) {
      socket.emit('room:error', { message: 'Thiếu mã phòng.', code: 'MISSING_ROOM_ID' });
      return;
    }

    /** @type {any} */
    const result = roomManager.joinRoom(
      { userId: user.userId, displayName: user.displayName, isGuest: user.isGuest },
      /** @type {any} */ (payload.roomId) // truthy, any type: RoomManager decides (ROOM_NOT_FOUND)
    );

    if (result.error) {
      socket.emit('room:error', { message: result.error, code: result.code });
      return;
    }

    const room = result.room;
    leaveLobby(socket);
    socket.join(room.roomId);
    // #373: the room page itself asked — a returning member (reload, back from another page) is watching
    // again, even if a non-room page had marked them away or their old socket left them 'disconnected'.
    // F572: room:join is also how a detached page enters again, so it ends a grace and resumes the game here
    // (before the payload below is built). A fresh page load already did both at connect: no-op.
    require('./DisconnectHandler').enterRoom(io, socket, room.roomId);
    const me = room.users && room.users.get(user.userId);
    if (me) me.presence = 'active';

    const joinPayload = roomManager.serializeRoom(room);
    // If a game is active, include game state so joining spectators can catch up
    if (room.gameState) {
      joinPayload.gameState = room.gameState.serialize();
      const timer = timerMap.get(room.roomId);
      if (timer) {
        joinPayload.timer = timer.getTimers();
        joinPayload.timerSync = timer.getSync();
      }
    }
    const controlling = gameControl.ensureController(gameControl.roomKey(room.roomId), user.userId, socket);
    socket.emit('room:joined', joinPayload);
    gameControl.emitRoomControl(socket, room.roomId, controlling);
    broadcastRoomUpdate(io, room);
    broadcastLobbyUpdate(io, room.roomId);

    io.to(room.roomId).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} đã vào phòng.`,
      code: 'ROOM_PLAYER_JOINED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
  });
}

module.exports = { register, cleanupUser };
