// @ts-check
'use strict';

/**
 * GameHandler.js — Socket events for the game domain.
 *
 * Events handled:
 *   game:move          — place a stone
 *   game:swap2_place   — place an opening stone during Swap2
 *   game:swap2_choice  — resolve Swap2 color choice
 *   game:resign        — player resigns
 *   game:draw_offer    — offer a draw
 *   game:draw_accept   — accept a pending draw offer
 *   game:draw_decline  — decline a pending draw offer
 *   game:request_time  — request bonus seconds
 *   game:time_accept   — opponent accepts the time request
 *   game:time_decline  — opponent declines the time request
 *
 * No separate rematch event: game end resets both seats to not-ready (same
 * as a brand new seat pair) and the normal Start-modal flow (RoomHandler's
 * room:ready) runs again from scratch — see instruction.md §B36.
 *
 * Exported for use by RoomHandler (startGame / handleGameEnd on room:leave):
 *   startGame(io, room)
 *   handleGameEnd(io, room, opts)
 */

const logger          = require('../../utils/logger');
const { onValidated } = require('../../contracts/socket');
const { gameNoPayloadSchema, gameSwap2PlaceSchema, gameSwap2ChoiceSchema } = require('../../contracts/game');
/** @type {any} */
const roomManager     = require('../../managers/RoomManager');
const { GameEngine }  = require('../../managers/GameEngine');
const TimerManager    = require('../../managers/TimerManager');
const WallGenerator   = require('../../generators/WallGenerator');
const PortalGenerator = require('../../generators/PortalGenerator');
const database        = require('../../db/database');
const RatingService   = require('../../managers/RatingService');
const FairPlayPresence = require('../../managers/FairPlayPresence');
const ChallengeSeries = require('../../managers/ChallengeSeries');
const config          = require('../../config');
const movedEmit       = require('../moved-emit'); // #522
const { metrics }     = require('../../utils/metrics'); // #526
const MovedCodec      = require('../../../client/js/moved-codec');
const moveLag         = require('../../utils/move-lag'); // TEMP — TODO.md #167 measurement harness
const attachments     = require('../attachments');
const gameControl     = require('../game-control');
const FORBIDDEN_CODE = { overline: 'GAME_FORBIDDEN_OVERLINE', double_three: 'GAME_FORBIDDEN_DOUBLE_THREE', double_four: 'GAME_FORBIDDEN_DOUBLE_FOUR' }; // #425
const NOT_CTRL_MSG = 'Ván đấu đang được điều khiển ở tab khác.';
const {
  timerMap,
  broadcastLobbyUpdate,
  broadcastRoomUpdate,
  cleanupRoomTimer,
  cleanupReadyTimer,
  buildRoomStatePayload,
  openMatchDecision,
  getActiveSockets,
} = require('../state');

/**
 * Register game-domain event listeners on a socket.
 *
 * @param {import('socket.io').Server} io
 * @param {import('socket.io').Socket} socket
 */
function register(io, socket) {
  const user = socket.user;

  // TEMP (TODO.md #167): server-side half-RTT probe on this socket's engine.io
  // connection. No-op unless LOG_MOVE_LAG is set.
  moveLag.attachHalfRttProbe(socket);

  function requireControl(room, failFn) {
    if (gameControl.canAct(gameControl.roomKey(room.roomId), user.userId, socket, io)) return true;
    failFn(NOT_CTRL_MSG, 'NOT_CONTROLLING_TAB');
    return false;
  }

  // ── game:move ────────────────────────────────────────────────────────────

  // #522: `game:move2` is the positional twin ([x, y, moveId, crtt?]); old tabs keep sending `game:move`.
  socket.on('game:move2', (arr, ack) => onMove(MovedCodec.decodeMove(arr), ack));
  socket.on('game:move', (payload, ack) => onMove(payload, ack));

  function onMove(payload = {}, ack) {
    // TEMP (TODO.md #167): monotonic mark for when this move packet was
    // received, taken before any validation so it reflects arrival, not
    // processing.
    const moveRecvNs = process.hrtime.bigint();
    // `ack` is undefined for any client still running the pre-#152 bundle —
    // a bare `emit('game:move', {x,y})` passes no callback, and calling
    // undefined here would throw inside the handler and break that player's
    // game. That window stays open for as long as a stale `?v=` is cached,
    // so this guard is load-bearing, not defensive.
    const hasAck = typeof ack === 'function';
    // With an ack the rejection travels back on the ack itself; emitting
    // game:error too would show the same refusal twice in the chat log.
    const fail = (message, code) => {
      metrics.moveRejected();
      if (hasAck) ack({ error: message, code });
      else socket.emit('game:error', { message, code });
    };

    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState) {
      fail('Không có ván đấu đang diễn ra.', 'NO_ACTIVE_GAME');
      return;
    }
    if (!requireControl(room, fail)) return;

    // Idempotency key, client-generated (TODO.md #152). The dangerous case is
    // a move that *reached* the server and was applied, whose ack was lost on
    // the way back: the client times out and retries, and without this the
    // retry comes back as CELL_OCCUPIED — an error for a move that actually
    // succeeded. Keyed on the identity of the action rather than on matching
    // its content against the last move in history, because history position
    // shifts the moment the opponent slips a move in between.
    const moveId = typeof payload.moveId === 'string' && payload.moveId ? payload.moveId : null;
    if (moveId && room._moveAcks && room._moveAcks.has(moveId)) {
      const prev = room._moveAcks.get(moveId);
      // Replay to the retrying socket only. The opponent already received the
      // original broadcast; re-broadcasting would hand them a moveCount that
      // has gone backwards, which their gap check reads as a desync.
      movedEmit.emitMovedTo(socket, prev);
      if (hasAck) ack({ ok: true, moveCount: prev.moveCount, duplicate: true });
      return;
    }

    const x = parseInt(payload.x, 10);
    const y = parseInt(payload.y, 10);
    if (isNaN(x) || isNaN(y)) {
      fail('Toạ độ không hợp lệ.', 'INVALID_COORDS');
      return;
    }

    const engine = room.gameState;
    // Captured before makeMove(), which auto-cancels the mover's own
    // pending undo offer (GameEngine.js) — the client needs to know so it
    // can clear a stale accept/decline prompt (TODO.md #128).
    const hadOwnUndoOffer = !!(engine.undoOffer && engine.undoOffer.from === user.userId);
    const result = engine.makeMove(user.userId, x, y);
    if (result.error) {
      fail(result.error, result.code);
      return;
    }

    const timer = timerMap.get(room.roomId);

    // TEMP (TODO.md #167): log how long the mover's clock actually ran on the
    // server for this accepted move, vs. this socket's measured half-RTT.
    // Reads the turn-start mark set below (or at game start); no-op unless
    // LOG_MOVE_LAG is set.
    moveLag.logMove(socket, {
      roomId: room.roomId,
      userId: user.userId,
      mode: timer ? timer.mode : (room.settings && room.settings.timerMode),
      recvNs: moveRecvNs,
      clientHalfRttMs: payload.crtt, // #167 cross-check only — never a timeout input
    });

    // Delta only — the client applies {x,y,color} to its local board cell
    // (client/js/room-socket.js game:moved handler) rather than receiving a
    // full board resync on every move.
    const movePayload = {
      x, y,
      color: result.color,
      nextTurn: result.nextTurn,
      moveCount: engine.moveCount,
      timer: timer ? timer.getTimers() : null,
    };
    if (hadOwnUndoOffer) movePayload.undoCancelled = true;

    if (result.won || result.draw) {
      movePayload.gameOver = true;
      movePayload.result = engine.result;
    } else {
      if (timer) {
        const np = room.gameState.players.find(p => p.userId === result.nextTurn);
        const nextColor = np && np.color === 'BLACK' ? 'black' : 'white';
        timer.switchTurn(nextColor);
        moveLag.markTurnStart(room.roomId); // TEMP — TODO.md #167
        // Ride along on the move rather than sending a separate timer event:
        // the turn switch is exactly when the clock changes, so this costs no
        // extra packet per move. `timerSync` already carries both clocks, and
        // the client's applyTimerSync() rewrites both from it, so the plain
        // `timer` pair is dropped here (perf/play-lag: ~33 B of a ~277 B packet,
        // every move). Game-over moves keep `timer`: they carry no sync.
        movePayload.timerSync = timer.getSync();
        delete movePayload.timer;
      }
    }

    // Remember this move under its idempotency key before answering, so a
    // retry arriving while the ack is still in flight replays instead of
    // being treated as a new move. Only successful moves are recorded, which
    // bounds the map at one entry per move of the game; handleGameEnd() drops
    // it so a new game never inherits the previous game's ids.
    if (moveId) {
      if (!room._moveAcks) room._moveAcks = new Map();
      room._moveAcks.set(moveId, movePayload);
    }

    // Broadcast first, ack second: if the ack is the packet that gets lost,
    // the mover still has the game:moved path to learn its move landed. Two
    // independent routes, so losing one is survivable.
    movedEmit.emitMoved(io, room.roomId, movePayload);
    if (hasAck) ack({ ok: true, moveCount: movePayload.moveCount });
    metrics.recordMove(Number(process.hrtime.bigint() - moveRecvNs) / 1e6); // #526 SLO: arrival → broadcast+ack
    room.lastActivity = Date.now();

    if (engine.settings && engine.settings.winningRule === 'renju' && !engine.hasOpening() && engine.moveCount === 3) {
      emitOpeningName(io, room.roomId, engine);
    }

    if (result.won || result.draw) {
      const finalResult = engine.result;
      handleGameEnd(io, room);
      io.to(room.roomId).emit('game:ended', {
        result: finalResult,
        scoreTable: room.scoreTable,
        scoreHistory: room.scoreHistory || [],
      });
      // Board-full draw has no dedicated modal any more (instruction.md
      // §B36 removed #game-overlay) — this system-chat line is now the only
      // announcement of it, matching the wording already used for an agreed
      // draw (game:draw_accept below).
      if (result.forbidden) {
        io.to(room.roomId).emit('chat:message', {
          from: null, fromId: null,
          text: 'Đen đi nước cấm nên thua ván.',
          code: FORBIDDEN_CODE[result.forbidden] || 'GAME_FORBIDDEN_OVERLINE',
          timestamp: Date.now(), isSystem: true,
        });
      }
      if (result.draw) {
        io.to(room.roomId).emit('chat:message', {
          from: null, fromId: null,
          text: 'Ván đấu hoà do bàn cờ đã đầy.',
          code: 'GAME_DRAW_BOARD_FULL',
          timestamp: Date.now(), isSystem: true,
        });
      }
    }
  }

  // ── game:resync ──────────────────────────────────────────────────────────

  // Client-pull recovery (TODO.md #152). Every other resync path in the app
  // is server-push and only fires on a real disconnect→reconnect; selective
  // packet loss that drops a game:move or a game:moved without killing the
  // socket triggers none of them, and the board then sits frozen forever with
  // no way out but F5. This is the escape hatch: the client asks for the
  // authoritative state whenever it can tell it has fallen behind.
  //
  // Deliberately re-emits `room:joined` with the very same payload the
  // reconnect path builds (buildRoomStatePayload), so there is exactly one
  // state-rebuild path on the client instead of two that can drift.
  onValidated(socket, 'game:resync', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    // Not in a room: nothing to resync, and nothing to fail loudly about
    // either — a stale timer firing after the player left is expected.
    if (!room) return;
    socket.emit('room:joined', buildRoomStatePayload(room));
    if (attachments.atRoom(socket, room.roomId)) {
      const ctrl = gameControl.getController(gameControl.roomKey(room.roomId), user.userId, io);
      gameControl.emitRoomControl(socket, room.roomId, !ctrl || ctrl === socket);
    }
  });

  // ── game:swap2_place ─────────────────────────────────────────────────────

  onValidated(socket, 'game:swap2_place', gameSwap2PlaceSchema, (payload) => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState || !room.gameState.hasOpening()) {
      socket.emit('game:error', { message: 'Không có ván Swap2 đang diễn ra.', code: 'NO_ACTIVE_SWAP2' });
      return;
    }
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    const x = parseInt(payload.x, 10);
    const y = parseInt(payload.y, 10);
    if (isNaN(x) || isNaN(y)) {
      socket.emit('game:error', { message: 'Toạ độ không hợp lệ.', code: 'INVALID_COORDS' });
      return;
    }

    const engine = room.gameState;
    const hadOwnUndoOffer = !!(engine.undoOffer && engine.undoOffer.from === user.userId);
    const r = engine.placeOpeningStone(user.userId, x, y);
    if (r.error) {
      socket.emit('game:error', { message: r.error, code: r.code, vars: r.vars });
      return;
    }

    const refreshed = refreshOpeningClock(room, engine, user.userId);
    if (r.done) { // a Renju opening ends on the picked 5th move (#427)
      finishOpening(io, room, engine, { x: r.x, y: r.y, color: r.color }, hadOwnUndoOffer);
      room.lastActivity = Date.now();
      return;
    }
    const swap2State = buildSwap2State(engine, r.offered ? null : { x: r.x, y: r.y, color: r.color }, r.nextColor);
    if (hadOwnUndoOffer) swap2State.undoCancelled = true;
    io.to(room.roomId).emit('game:swap2_state', swap2State);
    if (r.openingNamed) emitOpeningName(io, room.roomId, engine);

    // Phase boundary (place3 → p2choice, or place2 → p1choice) hands the turn
    // to the other placeholder player — sync the timer to match.
    if (r.currentTurn !== user.userId) {
      const timer = timerMap.get(room.roomId);
      if (timer) {
        timer.switchTurn(r.currentTurn === engine.secondPlayerId ? 'white' : 'black');
        moveLag.markTurnStart(room.roomId); // TEMP — TODO.md #167
        io.to(room.roomId).emit('timer:sync', timer.getSync());
      }
    } else if (refreshed) {
      io.to(room.roomId).emit('timer:sync', timerMap.get(room.roomId).getSync());
    }

    room.lastActivity = Date.now();
  });

  // ── game:swap2_choice ────────────────────────────────────────────────────

  onValidated(socket, 'game:swap2_choice', gameSwap2ChoiceSchema, (payload) => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState || !room.gameState.hasOpening()) {
      socket.emit('game:error', { message: 'Không có ván Swap2 đang diễn ra.', code: 'NO_ACTIVE_SWAP2' });
      return;
    }
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    const engine = room.gameState;
    const hadOwnUndoOffer = !!(engine.undoOffer && engine.undoOffer.from === user.userId);
    const r = engine.swap2Choice(user.userId, payload.choice, payload.n);
    if (r.error) {
      socket.emit('game:error', { message: r.error, code: r.code });
      return;
    }

    const refreshed = refreshOpeningClock(room, engine, user.userId);
    if (r.done) {
      finishOpening(io, room, engine, null, hadOwnUndoOffer);
    } else {
      const swap2State = buildSwap2State(engine, null, r.nextColor);
      if (hadOwnUndoOffer) swap2State.undoCancelled = true;
      io.to(room.roomId).emit('game:swap2_state', swap2State);
      // A Renju swap / choice can hand the move to the other player (#427); Swap2's 'place' never does.
      if (r.currentTurn !== user.userId) {
        const timer = timerMap.get(room.roomId);
        if (timer) {
          timer.switchTurn(r.currentTurn === engine.secondPlayerId ? 'white' : 'black');
          moveLag.markTurnStart(room.roomId); // TEMP — TODO.md #167
          io.to(room.roomId).emit('timer:sync', timer.getSync());
        }
      } else if (refreshed) {
        io.to(room.roomId).emit('timer:sync', timerMap.get(room.roomId).getSync());
      }
    }

    room.lastActivity = Date.now();
  });

  // ── game:resign ──────────────────────────────────────────────────────────

  onValidated(socket, 'game:resign', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState) {
      socket.emit('game:error', { message: 'Không có ván đấu đang diễn ra.', code: 'NO_ACTIVE_GAME' });
      return;
    }
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    const result = room.gameState.resign(user.userId);
    if (result.error) {
      socket.emit('game:error', { message: result.error, code: result.code });
      return;
    }

    const gameResult = room.gameState.result;
    handleGameEnd(io, room);
    io.to(room.roomId).emit('game:ended', {
      result: gameResult,
      scoreTable: room.scoreTable,
      scoreHistory: room.scoreHistory || [],
    });
    io.to(room.roomId).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} đã đầu hàng.`,
      code: 'GAME_RESIGNED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
  });

  // ── game:draw_offer ──────────────────────────────────────────────────────

  onValidated(socket, 'game:draw_offer', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState) return;
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    const result = room.gameState.offerDraw(user.userId);
    if (result.error) {
      socket.emit('game:error', { message: result.error, code: result.code });
      return;
    }

    io.to(room.roomId).emit('game:draw_offered', { from: user.userId, fromName: user.displayName });
    io.to(room.roomId).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} đề nghị hoà.`,
      code: 'GAME_DRAW_OFFERED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
  });

  // ── game:draw_accept ─────────────────────────────────────────────────────

  onValidated(socket, 'game:draw_accept', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState) return;
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    const result = room.gameState.acceptDraw(user.userId);
    if (result.error) {
      socket.emit('game:error', { message: result.error, code: result.code });
      return;
    }

    const gameResult = room.gameState.result;
    handleGameEnd(io, room);
    io.to(room.roomId).emit('game:ended', {
      result: gameResult,
      scoreTable: room.scoreTable,
      scoreHistory: room.scoreHistory || [],
    });
    io.to(room.roomId).emit('chat:message', {
      from: null, fromId: null,
      text: 'Ván đấu hoà theo thoả thuận.',
      code: 'GAME_DRAW_AGREED',
      timestamp: Date.now(), isSystem: true,
    });
  });

  // ── game:draw_decline ────────────────────────────────────────────────────

  onValidated(socket, 'game:draw_decline', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState) return;
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    const result = room.gameState.declineDraw(user.userId);
    if (result.error) {
      socket.emit('game:error', { message: result.error, code: result.code });
      return;
    }

    io.to(room.roomId).emit('game:draw_declined', { by: user.userId });
    io.to(room.roomId).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} từ chối hoà.`,
      code: 'GAME_DRAW_DECLINED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
  });

  // ── game:undo_request ────────────────────────────────────────────────────
  // TODO.md #128 / docs/instruction/B128-*.md. Unlike draw offers, Undo
  // doesn't block gameplay — both players may keep moving while a request
  // is pending (GameEngine handles the non-blocking/auto-cancel rules).

  onValidated(socket, 'game:undo_request', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState) {
      socket.emit('game:error', { message: 'Không có ván đấu đang diễn ra.', code: 'NO_ACTIVE_GAME' });
      return;
    }
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;
    if (room.gameState.isRated()) {
      socket.emit('game:error', { message: 'Chỉ ván giao hữu (không tính điểm) mới được xin đi lại.', code: 'FRIENDLY_ONLY' });
      return;
    }

    const result = room.gameState.requestUndo(user.userId);
    if (result.error) {
      socket.emit('game:error', { message: result.error, code: result.code });
      return;
    }

    io.to(room.roomId).emit('game:undo_offered', { from: user.userId, fromName: user.displayName });
    io.to(room.roomId).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} xin đi lại.`,
      code: 'GAME_UNDO_REQUESTED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
  });

  // ── game:undo_accept ─────────────────────────────────────────────────────

  onValidated(socket, 'game:undo_accept', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState) return;
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    const engine = room.gameState;
    const requesterId = engine.undoOffer ? engine.undoOffer.from : null;
    const result = engine.acceptUndo(user.userId);
    if (result.error) {
      socket.emit('game:error', { message: result.error, code: result.code });
      return;
    }

    const timer = timerMap.get(room.roomId);

    if (result.mode === 'opening') {
      if (timer) {
        // Reversing the choice that assigned final colors — remap the
        // timer's black/white slots back to the firstPlayerId/secondPlayerId
        // placeholders used throughout the opening (mirrors the forward
        // remapForSwap2() call in the game:swap2_choice handler above).
        if (engine.colorsAssigned === false) {
          timer.remapForSwap2(engine.firstPlayerId, engine.secondPlayerId);
        }
        timer.switchTurn(result.currentTurn === engine.secondPlayerId ? 'white' : 'black');
        moveLag.markTurnStart(room.roomId); // TEMP — TODO.md #167
        io.to(room.roomId).emit('timer:sync', timer.getSync());
      }
      const swap2State = buildSwap2State(engine, null, result.nextColor);
      // Reuse the client's existing undoCancelled-clears-the-popup path
      // (room-socket.js game:swap2_state handler) — without this flag the
      // accepted offer never gets a signal to clear, and the undo popup
      // stays stuck forever even though the rollback itself applied
      // correctly (TODO.md #156).
      swap2State.undoCancelled = true;
      io.to(room.roomId).emit('game:swap2_state', swap2State);
    } else {
      if (timer) {
        const requesterPlayer = engine.players.find(p => p.userId === requesterId);
        const requesterColor = requesterPlayer && requesterPlayer.color === 'BLACK' ? 'black' : 'white';
        timer.switchTurn(requesterColor);
        moveLag.markTurnStart(room.roomId); // TEMP — TODO.md #167
        io.to(room.roomId).emit('timer:sync', timer.getSync());
      }
      io.to(room.roomId).emit('game:undo_applied', {
        cleared: result.cleared,
        currentTurn: result.currentTurn,
        moveCount: result.moveCount,
      });
    }

    io.to(room.roomId).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} đồng ý đi lại.`,
      code: 'GAME_UNDO_ACCEPTED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
    room.lastActivity = Date.now();
  });

  // ── game:undo_decline ────────────────────────────────────────────────────

  onValidated(socket, 'game:undo_decline', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState) return;
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    const result = room.gameState.declineUndo(user.userId);
    if (result.error) {
      socket.emit('game:error', { message: result.error, code: result.code });
      return;
    }

    io.to(room.roomId).emit('game:undo_declined', { by: user.userId });
    io.to(room.roomId).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} từ chối đi lại.`,
      code: 'GAME_UNDO_DECLINED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
  });

  // ── game:request_time ────────────────────────────────────────────────────

  onValidated(socket, 'game:request_time', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState || room.gameState.status !== 'ongoing') {
      socket.emit('game:error', { message: 'Không có ván đấu đang diễn ra.', code: 'NO_ACTIVE_GAME' });
      return;
    }
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    const engine = room.gameState;
    const player = engine.players.find(p => p.userId === user.userId);
    if (!player) {
      socket.emit('game:error', { message: 'Bạn không phải người chơi.', code: 'NOT_A_PLAYER' });
      return;
    }

    if (room.gameState.isRated()) {
      socket.emit('game:error', { message: 'Chỉ ván giao hữu (không tính điểm) mới được xin thêm thời gian.', code: 'FRIENDLY_ONLY' });
      return;
    }

    if (engine.currentTurn !== user.userId) {
      socket.emit('game:error', { message: 'Chỉ được xin thời gian trong lượt của bạn.', code: 'TIME_REQUEST_ONLY_ON_YOUR_TURN' });
      return;
    }

    if (room._timeRequestPending) {
      socket.emit('game:error', { message: 'Đang chờ đối thủ phản hồi yêu cầu xin thời gian.', code: 'TIME_REQUEST_PENDING' });
      return;
    }

    if (!room._timeRequestsUsed) room._timeRequestsUsed = {};
    const used = room._timeRequestsUsed[user.userId] || 0;

    if (used < config.TIME_REQUEST_FREE) {
      // Auto-grant free request
      room._timeRequestsUsed[user.userId] = used + 1;
      const remaining = config.TIME_REQUEST_FREE - room._timeRequestsUsed[user.userId];

      const timer = timerMap.get(room.roomId);
      if (timer) {
        const color = player.color === 'BLACK' ? 'black' : 'white';
        timer.addTime(color, config.TIME_REQUEST_BONUS);
        io.to(room.roomId).emit('timer:sync', timer.getSync());
        io.to(room.roomId).emit('chat:message', {
          from: null, fromId: null,
          text: `${user.displayName} đã dùng quyền thêm thời gian tự động (+${config.TIME_REQUEST_BONUS}s). Còn ${remaining} lần.`,
          code: 'GAME_TIME_AUTO_BONUS', vars: { name: user.displayName, bonus: config.TIME_REQUEST_BONUS, remaining },
          timestamp: Date.now(), isSystem: true,
        });
      }
      return;
    }

    // Out of free requests — require opponent permission
    room._timeRequestPending = { from: user.userId, fromName: user.displayName, bonus: config.TIME_REQUEST_BONUS };
    io.to(room.roomId).emit('game:time_offered', {
      from: user.userId,
      fromName: user.displayName,
      bonus: config.TIME_REQUEST_BONUS,
    });
    io.to(room.roomId).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} xin thêm ${config.TIME_REQUEST_BONUS} giây (đã hết lượt tự động).`,
      code: 'GAME_TIME_REQUESTED_MANUAL', vars: { name: user.displayName, bonus: config.TIME_REQUEST_BONUS },
      timestamp: Date.now(), isSystem: true,
    });
  });

  // ── game:time_accept ─────────────────────────────────────────────────────

  onValidated(socket, 'game:time_accept', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState || room.gameState.status !== 'ongoing') return;

    const player = room.gameState.players.find(p => p.userId === user.userId);
    if (!player) {
      socket.emit('game:error', { message: 'Bạn không phải người chơi.', code: 'NOT_A_PLAYER' });
      return;
    }
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    if (!room._timeRequestPending) {
      socket.emit('game:error', { message: 'Không có yêu cầu xin thời gian.', code: 'NO_TIME_REQUEST' });
      return;
    }
    if (room._timeRequestPending.from === user.userId) {
      socket.emit('game:error', { message: 'Bạn không thể tự chấp nhận.', code: 'CANNOT_SELF_ACCEPT' });
      return;
    }

    const requesterId = room._timeRequestPending.from;
    const requester = room.gameState.players.find(p => p.userId === requesterId);
    room._timeRequestPending = null;
    if (!requester) return;

    const timer = timerMap.get(room.roomId);
    if (timer) {
      const color = requester.color === 'BLACK' ? 'black' : 'white';
      timer.addTime(color, config.TIME_REQUEST_BONUS);
      io.to(room.roomId).emit('timer:sync', timer.getSync());
      io.to(room.roomId).emit('game:time_granted', {
        playerId: requesterId,
        bonus: config.TIME_REQUEST_BONUS,
      });
      io.to(room.roomId).emit('chat:message', {
        from: null, fromId: null,
        text: `${user.displayName} đồng ý cho thêm ${config.TIME_REQUEST_BONUS} giây.`,
        code: 'GAME_TIME_ACCEPTED', vars: { name: user.displayName, bonus: config.TIME_REQUEST_BONUS },
        timestamp: Date.now(), isSystem: true,
      });
    }
  });

  // ── game:time_decline ────────────────────────────────────────────────────

  onValidated(socket, 'game:time_decline', gameNoPayloadSchema, () => {
    const room = roomManager.getRoomByUser(user.userId);
    if (!room || !room.gameState || room.gameState.status !== 'ongoing') return;

    const player = room.gameState.players.find(p => p.userId === user.userId);
    if (!player) {
      socket.emit('game:error', { message: 'Bạn không phải người chơi.', code: 'NOT_A_PLAYER' });
      return;
    }
    if (!requireControl(room, (m, c) => socket.emit('game:error', { message: m, code: c }))) return;

    if (!room._timeRequestPending) {
      socket.emit('game:error', { message: 'Không có yêu cầu xin thời gian.', code: 'NO_TIME_REQUEST' });
      return;
    }
    if (room._timeRequestPending.from === user.userId) {
      socket.emit('game:error', { message: 'Bạn không thể tự từ chối.', code: 'CANNOT_SELF_DECLINE' });
      return;
    }

    room._timeRequestPending = null;
    io.to(room.roomId).emit('game:time_declined', { by: user.userId });
    io.to(room.roomId).emit('chat:message', {
      from: null, fromId: null,
      text: `${user.displayName} từ chối yêu cầu xin thời gian.`,
      code: 'GAME_TIME_DECLINED', vars: { name: user.displayName },
      timestamp: Date.now(), isSystem: true,
    });
  });

}

// =============================================================================
// Game Lifecycle (exported for use by RoomHandler and DisconnectHandler)
// =============================================================================

/**
 * Build and start the per-room timer using the engine's resolved player colors.
 * Shared by normal game start and Swap2 opening.
 *
 * @param {{blackPlayerId: any, whitePlayerId: any}} [idOverride] - use
 *   these ids instead of looking players up by `color`. Needed for Swap2,
 *   where `startGame()` must start the clock before colors are assigned
 *   (`player.color` is still `null`); see instruction.md §B37.
 * @param {{black: number, white: number, activeColor: string}} [restore] - F525: resume a saved clock.
 */
function startTimerForGame(io, room, engine, idOverride, restore) {
  const roomId = room.roomId;
  const settings = room.settings;

  const blackPlayerId = idOverride
    ? idOverride.blackPlayerId
    : engine.players.find(p => p.color === 'BLACK').userId;
  const whitePlayerId = idOverride
    ? idOverride.whitePlayerId
    : engine.players.find(p => p.color === 'WHITE').userId;

  const timer = new TimerManager({
    roomId,
    mode: settings.timerMode,
    seconds: settings.timerSeconds,
    incrementSeconds: settings.timerIncrementSeconds || 0,
    blackPlayerId,
    whitePlayerId,
    // No per-tick broadcast. The tick keeps the server's authoritative
    // clock (and fires onTimeout); clients run their own countdown from the
    // deadline in timer:sync. See review 4.3.
    onTick: () => {},
    onTimeout: (timedOutPlayerId) => {
      // #493 Q13: an absent player whose clock runs out during a site-wide outage is not charged with it.
      // Lazy require: DisconnectHandler requires this module at load time.
      if (engine.status === 'ongoing' && require('./DisconnectHandler').voidsClockTimeout(roomId, timedOutPlayerId)) {
        engine.status = 'finished';
        engine.result = { winner: null, reason: 'disconnect' };
        handleGameEnd(io, room, { noScore: true });
        io.to(roomId).emit('game:ended', { result: engine.result, scoreTable: room.scoreTable, scoreHistory: room.scoreHistory || [] });
        io.to(roomId).emit('chat:message', {
          from: null, fromId: null, text: 'Kết nối tới máy chủ gián đoạn. Ván đấu huỷ, không ghi điểm.',
          code: 'GAME_OUTAGE_VOID', vars: {}, timestamp: Date.now(), isSystem: true,
        });
        return;
      }
      engine.handleTimeout(timedOutPlayerId);
      handleGameEnd(io, room);

      const timedOutUser = room.users.get(timedOutPlayerId);
      io.to(roomId).emit('game:ended', {
        result: engine.result,
        scoreTable: room.scoreTable,
        scoreHistory: room.scoreHistory || [],
      });
      io.to(roomId).emit('chat:message', {
        from: null, fromId: null,
        text: `${timedOutUser ? timedOutUser.displayName : '—'} hết thời gian!`,
        code: 'GAME_TIMED_OUT', vars: { name: timedOutUser ? timedOutUser.displayName : '—' },
        timestamp: Date.now(), isSystem: true,
      });
    },
  });

  // F525: a game restored after a restart resumes from the clock saved at shutdown.
  if (restore) {
    timer.black = restore.black;
    timer.white = restore.white;
    timer.activeColor = restore.activeColor === 'white' ? 'white' : 'black';
  }

  timerMap.set(roomId, timer);
  timer.start();
  moveLag.markTurnStart(roomId); // TEMP — TODO.md #167
  // First sync of the game — the client starts its own countdown from here.
  io.to(roomId).emit('timer:sync', timer.getSync());
  return timer;
}

/**
 * The opening (Swap2 or a Renju procedure, #427) just assigned colours: remap the
 * timer's placeholder black/white slots to the real colours in place, rather than
 * creating a fresh TimerManager (which would discard time already spent during the
 * opening — instruction.md §B37), broadcast the state and announce who moves.
 */
function finishOpening(io, room, engine, lastStone, hadOwnUndoOffer) {
  const timer = timerMap.get(room.roomId);
  if (timer) {
    const blackPlayer = engine.players.find(p => p.color === 'BLACK');
    const whitePlayer = engine.players.find(p => p.color === 'WHITE');
    timer.remapForSwap2(blackPlayer.userId, whitePlayer.userId);
  }
  const swap2State = buildSwap2State(engine, lastStone, null);
  if (hadOwnUndoOffer) swap2State.undoCancelled = true;
  io.to(room.roomId).emit('game:swap2_state', swap2State);

  if (timer) io.to(room.roomId).emit('timer:sync', timer.getSync());

  const whiteP = engine.players.find(p => p.color === 'WHITE');
  io.to(room.roomId).emit('chat:message', {
    from: null, fromId: null,
    text: `Khai cuộc kết thúc! ${whiteP ? whiteP.displayName : '—'} (Trắng) đi trước.`,
    code: 'SWAP2_OPENING_DONE', vars: { name: whiteP ? whiteP.displayName : '—' },
    timestamp: Date.now(), isSystem: true,
  });
}

/**
 * per_move clock in a Renju opening (#427, user 2026-11-21): each step the actor completes (one
 * stone, one offered 5th, one choice) refreshes the actor's window, so ten Taraguchi offers do not
 * share one window. Runs before switchTurn / remapForSwap2 (slots are still the placeholder
 * first/second-player ones). Swap2 keeps its old behaviour. Returns true when the clock changed.
 */
function refreshOpeningClock(room, engine, userId) {
  if (!engine.openingRule) return false;
  const timer = timerMap.get(room.roomId);
  if (!timer || typeof timer.refreshPerMove !== 'function') return false;
  return timer.refreshPerMove(timer.blackPlayerId === userId ? 'black' : 'white');
}

/** Renju: name the opening once move 3 is down (#425; via the opening path for #427). */
function emitOpeningName(io, roomId, engine) {
  const o = engine.opening;
  io.to(roomId).emit('chat:message', {
    from: null, fromId: null,
    text: o ? `Khai cuộc: ${o.name} (${o.no}).` : 'Khai cuộc tự do (free-open).',
    code: o ? (o.group === 'indirect' ? 'GAME_OPENING_INDIRECT' : 'GAME_OPENING_DIRECT') : 'GAME_OPENING_FREE',
    vars: o ? { name: o.name, no: o.no } : undefined,
    timestamp: Date.now(), isSystem: true,
  });
}

/**
 * Build the payload for a game:swap2_state event.
 *
 * Sends the full board/players/swap2 state rather than a delta: the client
 * (client/js/room-socket.js game:swap2_state handler) fully replaces
 * gameState.board and gameState.players from this payload, so trimming it
 * to a delta would require client-side incremental-apply logic. Left as
 * full-state since Swap2 opening only fires 2-3 times per game (low volume)
 * and client changes are out of scope for this backend-only optimization.
 */
function buildSwap2State(engine, lastStone, nextColor) {
  return {
    board: engine.board,
    moveCount: engine.moveCount,
    moveHistory: engine.moveHistory,
    currentTurn: engine.currentTurn,
    openingPhase: engine.openingPhase,
    swap2: engine.serialize().swap2,
    players: engine.players.map(p => ({
      userId: p.userId,
      displayName: p.displayName,
      color: p.color,
    })),
    lastStone,
    nextColor,
  };
}

/**
 * Start a new game when both players are ready.
 *
 * @param {import('socket.io').Server} io
 * @param {any} room — room object from RoomManager
 */
function startGame(io, room) {
  const roomId = room.roomId;
  const settings = room.settings;

  /** @type {any} */
  let slot1Player = null;
  /** @type {any} */
  let slot2Player = null;
  for (const [, u] of room.users) {
    if (u.slot === 1) slot1Player = u;
    if (u.slot === 2) slot2Player = u;
  }

  if (!slot1Player || !slot2Player) {
    io.to(roomId).emit('game:error', { message: 'Thiếu người chơi.', code: 'MISSING_PLAYERS' });
    return;
  }

  // Generate walls and portals (retry loop if placement fails)
  let walls = [], firstMoveZones = [], portals = [];
  let genSuccess = false, attempts = 0;

  while (!genSuccess && attempts < 1000) {
    attempts++;
    walls = []; firstMoveZones = []; portals = [];

    let wSuccess = true;
    if (settings.ruleWall) {
      const wResult = WallGenerator.generate(settings.boardSize);
      if (!wResult) { wSuccess = false; }
      else { walls = wResult.walls; firstMoveZones = wResult.firstMoveZones; }
    }
    if (!wSuccess) continue;

    let pSuccess = true;
    if (settings.rulePortal) {
      const pResult = PortalGenerator.generate(settings.boardSize, walls);
      if (!pResult) { pSuccess = false; }
      else { portals = pResult.portals; }
    }
    if (!pSuccess) continue;

    genSuccess = true;
  }

  if (!genSuccess) {
    io.to(roomId).emit('game:error', {
      message: 'Không thể tạo bản đồ hợp lệ (quá nhiều ràng buộc). Vui lòng tắt bớt tuỳ chọn hoặc thử lại.',
      code: 'MAP_GEN_FAILED',
    });
    return;
  }

  // Auto color alternation for fairness
  if (!room.gameCount) room.gameCount = 0;
  room.gameCount++;
  const swapColors = (room.gameCount % 2 === 0);
  const blackPlayer = swapColors ? slot2Player : slot1Player;
  const whitePlayer = swapColors ? slot1Player : slot2Player;

  // ── Swap2 branch ─────────────────────────────────────────────────────────
  if (settings.ruleSwap2 || settings.openingRule) {
    const engine = new GameEngine({
      roomId,
      boardSize: settings.boardSize,
      players: [
        { userId: blackPlayer.userId, displayName: blackPlayer.displayName, color: null, isGuest: blackPlayer.isGuest },
        { userId: whitePlayer.userId, displayName: whitePlayer.displayName, color: null, isGuest: whitePlayer.isGuest },
      ],
      walls, portals, firstMoveZones,
      winningRule: settings.winningRule,
      ruleSwap2: settings.ruleSwap2 === true,
      openingRule: settings.openingRule || null,
    });
    // Snapshot at start: the Ranked toggle can't change mid-game (updateSettings
    // refuses while playing), but the game end must not depend on that.
    /** @type {any} */ (engine).ranked = settings.ranked !== false;

    room.gameState = engine;
    room.state = 'playing';
    room._timeRequestsUsed = {};
    room._timeRequestPending = null;
    for (const [, u] of room.users) u.ready = false;

    // Timer runs from the very first opening stone — no exemption for the
    // Swap2 place3/p2choice/place2/p1choice phases (instruction.md §B37).
    // Colors aren't assigned yet, so black/white slots are placeholders for
    // firstPlayerId/secondPlayerId; the game:swap2_choice handler calls
    // timer.remapForSwap2() to fix the labels once colors resolve.
    const timer = startTimerForGame(io, room, engine, {
      blackPlayerId: engine.firstPlayerId,
      whitePlayerId: engine.secondPlayerId,
    });

    io.to(roomId).emit('game:init', {
      ...engine.serialize(),
      timer: timer.getTimers(),
      timerSync: timer.getSync(),
    });
    _syncRoomControllers(io, roomId, [blackPlayer.userId, whitePlayer.userId]);
    broadcastRoomUpdate(io, room);
    broadcastLobbyUpdate(io, room.roomId);
    io.to(roomId).emit('chat:message', {
      from: null, fromId: null,
      text: engine.openingRule
        ? `${engine.openingRule === 'yamaguchi' ? 'Yamaguchi' : 'Taraguchi-10'}: ${blackPlayer.displayName} cầm Đen tạm thời.`
        : `Swap2: ${blackPlayer.displayName} đặt 3 quân mở màn.`,
      code: engine.openingRule ? 'RENJU_OPENING_START' : 'SWAP2_PLACED_OPENING',
      vars: engine.openingRule ? { name: blackPlayer.displayName, rule: engine.openingRule === 'yamaguchi' ? 'Yamaguchi' : 'Taraguchi-10' } : { name: blackPlayer.displayName },
      timestamp: Date.now(), isSystem: true,
    });
    logger.info(`[Game] Swap2 opening started in room ${roomId}`);
    return;
  }

  // ── Normal game branch ────────────────────────────────────────────────────
  const engine = new GameEngine({
    roomId,
    boardSize: settings.boardSize,
    players: [
      { userId: blackPlayer.userId, displayName: blackPlayer.displayName, color: 'BLACK', isGuest: blackPlayer.isGuest },
      { userId: whitePlayer.userId, displayName: whitePlayer.displayName, color: 'WHITE', isGuest: whitePlayer.isGuest },
    ],
    walls, portals, firstMoveZones,
    winningRule: settings.winningRule,
  });
  /** @type {any} */ (engine).ranked = settings.ranked !== false;

  room.gameState = engine;
  room.state = 'playing';
  room._timeRequestsUsed = {};
  room._timeRequestPending = null;
  for (const [, u] of room.users) u.ready = false;

  const timer = startTimerForGame(io, room, engine);

  // Full state, not a delta — game:init is the one-time initial sync each
  // client needs to build its board from scratch; there is no prior client
  // state for a delta to apply against.
  io.to(roomId).emit('game:init', {
    ...engine.serialize(),
    timer: timer.getTimers(),
    timerSync: timer.getSync(),
  });
  _syncRoomControllers(io, roomId, [blackPlayer.userId, whitePlayer.userId]);
  broadcastRoomUpdate(io, room);
  broadcastLobbyUpdate(io, room.roomId);
  io.to(roomId).emit('chat:message', {
    from: null, fromId: null,
    text: 'Ván đấu bắt đầu! Đen đi trước.',
    code: 'GAME_STARTED',
    timestamp: Date.now(), isSystem: true,
  });
  logger.info(`[Game] Game started in room ${roomId}`);
}

/** F573: confirm which attached tab controls each player's seat at game start. */
function _syncRoomControllers(io, roomId, playerIds) {
  if (typeof getActiveSockets !== 'function') return;
  const key = gameControl.roomKey(roomId);
  for (const uid of playerIds) {
    for (const s of getActiveSockets(uid)) {
      if (!attachments.atRoom(s, roomId)) continue;
      const controlling = gameControl.ensureController(key, uid, s, io);
      gameControl.emitRoomControl(s, roomId, controlling);
    }
  }
}

/** #368: how many finished games a room remembers for the phone "Tỉ số" tab. */
const GAME_LOG_MAX = 30;

/**
 * Append one scored game to the room's log (phone Tỉ số tab: result dots + one row per game).
 * `n` keeps counting past the cap so "Ván 31" stays "Ván 31" after the oldest rows drop.
 */
/** Colour to store for a player (#430); plain-object engines (tests, legacy) fall back to p.color. */
function recordColor(engine, p) {
  return typeof engine.recordColor === 'function' ? engine.recordColor(p.userId) : p.color;
}

function appendGameLog(room, engine) {
  if (!Array.isArray(room.gameLog)) room.gameLog = [];
  const prev = room.gameLog[room.gameLog.length - 1];
  room.gameLog.push({
    n: prev ? prev.n + 1 : 1,
    winnerId: engine.result.winner,
    reason: engine.result.reason,
    moves: (engine.moveHistory || []).length,
    durationMs: typeof engine.startedAt === 'number' ? Math.max(0, Date.now() - engine.startedAt) : null,
    players: engine.players.map((p) => ({ userId: p.userId, name: p.displayName, color: recordColor(engine, p) })),
  });
  if (room.gameLog.length > GAME_LOG_MAX) room.gameLog.splice(0, room.gameLog.length - GAME_LOG_MAX);
}

const SCORE_HISTORY_MAX = 20;

/** Move the finished pair's tally into room.scoreHistory; resume the new pair's old tally if they played before. */
function archiveScorePair(room, nextKey) {
  const hist = (room.scoreHistory || []).filter((h) => h.key !== room.scorePair && h.key !== nextKey);
  const prev = (room.scoreHistory || []).find((h) => h.key === nextKey);
  if (room.scoreTable && Object.keys(room.scoreTable).length) {
    hist.push({ key: room.scorePair, players: Object.entries(room.scoreTable).map(([userId, e]) => ({ userId, ...e })) });
  }
  if (hist.length > SCORE_HISTORY_MAX) hist.splice(0, hist.length - SCORE_HISTORY_MAX);
  room.scoreHistory = hist;
  room.scoreTable = {};
  if (prev) for (const { userId, ...e } of prev.players) room.scoreTable[userId] = e;
}

/**
 * Handle game end — stop timer, update scores, persist game, reset room state.
 *
 * @param {import('socket.io').Server} io
 * @param {any} room
 * @param {{ noScore?: boolean }} opts
 */
function handleGameEnd(io, room, opts = {}) {
  const roomId = room.roomId;
  const engine = room.gameState;
  const noScore = opts.noScore || false;

  cleanupRoomTimer(roomId);
  cleanupReadyTimer(roomId);
  moveLag.clearRoom(roomId); // TEMP — TODO.md #167

  if (engine && engine.result && !noScore) {
    const { winner } = engine.result;
    // The table is the CURRENT pair's tally: when either seat changes hands (even if
    // one player keeps sitting) the previous pair's counts must not carry over.
    const pairKey = engine.players.map((p) => p.userId).sort().join('|');
    if (room.scorePair !== undefined && room.scorePair !== pairKey) archiveScorePair(room, pairKey);
    room.scorePair = pairKey;
    for (const p of engine.players) {
      if (!room.scoreTable[p.userId]) {
        room.scoreTable[p.userId] = { name: p.displayName, win: 0, loss: 0, draw: 0 };
      }
      if (winner === 'draw') {
        room.scoreTable[p.userId].draw++;
      } else if (winner === p.userId) {
        room.scoreTable[p.userId].win++;
      } else {
        room.scoreTable[p.userId].loss++;
      }
    }
    appendGameLog(room, engine);
  }

  // Friend-challenge series (#222): games by anyone but the series pair end it.
  const series = room.series && !room.series.done ? room.series : null;
  const inSeries = !!(series && engine
    && ChallengeSeries.isSeriesPair(series, engine.players.map((p) => p.userId)));
  if (series && engine && !inSeries) finishSeries(io, room, 'abandoned');

  // Persist game to SQLite
  if (engine && engine.result && !noScore) {
    const players = engine.players.map(p => ({
      id: p.userId,
      name: p.displayName,
      color: recordColor(engine, p), // provisional colour if the game ended mid-opening (#430)
      isGuest: p.isGuest,
    }));
    const rated = RatingService.isRatedGame({
      ranked: engine.ranked === true,
      winningRule: engine.settings && engine.settings.winningRule,
      players,
      result: engine.result,
    });
    let saved = false;
    try {
      database.saveGame({
        gameId: engine.gameId,
        roomId: engine.roomId,
        players,
        result: engine.result,
        boardSize: engine.boardSize,
        ruleWall: engine.walls.length > 0,
        rulePortal: engine.portals.length > 0,
        moveHistory: engine.moveHistory,
        walls: engine.walls,
        portals: engine.portals,
        startedAt: engine.moveHistory.length > 0
          ? new Date(engine.moveHistory[0].timestamp).toISOString()
          : new Date().toISOString(),
        endedAt: new Date().toISOString(),
        ranked: rated,
        winningRule: engine.settings && engine.settings.winningRule, // #501
      });
      saved = true;
    } catch (err) {
      logger.warn('[Game] Failed to persist game:', err.message);
    }

    // Rating (TODO.md #175): queued, written off this handler's tick; casual
    // and guest games are a no-op. Skipped if the game row didn't persist, so
    // rating_history never points at a game that doesn't exist.
    // A series game is rated once, with the rest of the series, in finishSeries().
    if (rated && saved) FairPlayPresence.write(engine); // #496: one presence summary row per player
    if (inSeries) {
      ChallengeSeries.addGame(series, engine.gameId, engine.result.winner === 'draw' ? 'draw'
        : engine.players.some((p) => p.userId === engine.result.winner) ? engine.result.winner : null);
    } else if (rated && saved) {
      RatingService.recordGame({
        gameId: engine.gameId,
        ranked: true,
        winningRule: engine.settings.winningRule,
        players,
        result: engine.result,
      }, (deltas) => io.to(roomId).emit('rating:update', deltas));
    }
  }

  room.state = 'idle';
  room.gameState = null;
  room._timeRequestPending = null;
  // Idempotency keys are scoped to a single game (TODO.md #152) — a fresh
  // game must not resolve a moveId against the finished one's move payload.
  room._moveAcks = null;
  room.readyDeadline = null;
  room.readyMissCount = 0;
  for (const [, u] of room.users) u.ready = false;

  if (inSeries && ChallengeSeries.isDecided(series)) finishSeries(io, room, 'complete');
  else if (inSeries) io.to(roomId).emit('series:update', ChallengeSeries.view(series));

  // Quick-match session (#365): every ended game counts (draws, aborted ones
  // too); then open the "Chơi tiếp / Về trang chủ" window, or close after the cap.
  if (room.matchmade && engine) {
    room.matchGames = (room.matchGames || 0) + 1;
    openMatchDecision(io, room);
  }

  broadcastRoomUpdate(io, room);
  broadcastLobbyUpdate(io, room.roomId);
}

/**
 * Close a room's challenge series (#222): queue its single rating period (+ Swap
 * Elo stake) and tell the room. `series:end` carries the rating deltas/swap once
 * the batch commits; an unrated series gets it at once. No-op if none is running.
 * @param {'complete'|'abandoned'} reason
 */
function finishSeries(io, room, reason) {
  const series = room.series;
  if (!series || series.done) return;
  const job = ChallengeSeries.finish(series, reason, { cooldownMs: config.SWAP_COOLDOWN_MS });
  const emit = (rating) => io.to(room.roomId).emit('series:end', { ...ChallengeSeries.view(series), rating: rating || null });
  if (!job || !RatingService.recordSeries(job, (res) => {
    io.to(room.roomId).emit('rating:update', res);
    emit(res);
  })) emit(null);
}

module.exports = { register, startGame, startTimerForGame, handleGameEnd, finishSeries, GAME_LOG_MAX };
