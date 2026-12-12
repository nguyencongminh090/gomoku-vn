'use strict';

/**
 * GameEngine.js — Core game logic for GomokuVN.
 *
 * Responsibilities:
 *   - Board initialization with walls and portals
 *   - Move validation (turn, bounds, cell type)
 *   - Win detection (FreeStyle: 5+ in a row, including portal traversal)
 *   - Draw detection (board full)
 *   - First-move zone enforcement (WALL rule)
 *   - Draw offer/accept/decline state
 *   - Resign handling
 *
 * Board cell values:
 *   0  = empty
 *   1  = black stone
 *   2  = white stone
 *  -1  = wall
 *  -2  = portal
 *
 * Manual test checklist:
 *   [ ] Board initializes with correct dimensions
 *   [ ] Walls placed at correct positions on board
 *   [ ] Portals placed at correct positions on board
 *   [ ] Move validation rejects: wrong turn, OOB, occupied, wall/portal
 *   [ ] First move must be in firstMoveZone (when walls exist)
 *   [ ] Win detection: horizontal, vertical, both diagonals
 *   [ ] Win detection with portal traversal (5+ distinct stones)
 *   [ ] Draw: board full with no winner
 *   [ ] Resign: immediate game end
 */

const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const { isRatedSetup } = require('./RatingService');
const Renju = require('../../client-v2/src/shared/js/renju');
const RenjuOpenings = require('../../client-v2/src/shared/js/renju-openings');
const RenjuOpening = require('./RenjuOpening');

// Board cell constants
const EMPTY  =  0;
const BLACK  =  1;
const WHITE  =  2;
const WALL   = -1;
const PORTAL = -2;

// 4 line directions: horizontal, vertical, diagonal (\), anti-diagonal (/)
const DIRECTIONS = [
  { dx: 1, dy: 0 },  // horizontal →
  { dx: 0, dy: 1 },  // vertical ↓
  { dx: 1, dy: 1 },  // diagonal ↘
  { dx: 1, dy: -1 }, // anti-diagonal ↗
];

// Swap2 opening fixed color sequences.
// place3: P1 lays BLACK, WHITE, BLACK. place2: P2 lays WHITE, BLACK.
const PLACE3 = [BLACK, WHITE, BLACK];
const PLACE2 = [WHITE, BLACK];

// ---------------------------------------------------------------------------
// GameEngine class
// ---------------------------------------------------------------------------

class GameEngine {
  /**
   * Create a new game.
   *
   * @param {object} opts
   * @param {string} opts.roomId
   * @param {number} opts.boardSize
   * @param {Array<{userId:string, displayName:string, color:string|null, isGuest?:boolean}>} opts.players
   *   players[0] = slot 1 (BLACK), players[1] = slot 2 (WHITE)
   * @param {Array<{x:number,y:number}>} opts.walls
   * @param {Array<{a:{x:number,y:number}, b:{x:number,y:number}}>} opts.portals
   * @param {Array<{x:number,y:number}>} opts.firstMoveZones
   * @param {string} [opts.winningRule]
   * @param {string} [opts.openingRule]
   * @param {boolean} [opts.ruleSwap2]
   */
  constructor(opts) {
    this.gameId    = uuidv4();
    this.roomId    = opts.roomId;
    this.boardSize = opts.boardSize;
    this.players   = opts.players; // [{ userId, displayName, color: 'BLACK'|'WHITE' }]
    this.walls     = opts.walls || [];
    this.portals   = opts.portals || [];
    this.firstMoveZones = opts.firstMoveZones || [];
    // Winning rule: 'freestyle' (5+), 'standard' (exactly 5), 'caro' (5+, open ends),
    // 'renju' (Black exactly 5 and loses on overline / 3-3 / 4-4; White 5+) — #425.
    this.settings  = { winningRule: opts.winningRule || 'freestyle' };
    this.ruleSwap2 = opts.ruleSwap2 === true;
    // Renju opening procedure (#427): 'taraguchi10' | 'yamaguchi' | null. Never together with Swap2.
    this.openingRule = !this.ruleSwap2 && RenjuOpening.RULES.includes(opts.openingRule) ? opts.openingRule : null;
    this.opening   = null; // Renju: recognised opening { group, no, name } after move 3, else null = free-open (#425)

    // Initialize board
    this.board = this._createBoard();

    // Place walls and portals on the board
    for (const w of this.walls) {
      this.board[w.y][w.x] = WALL;
    }
    for (const p of this.portals) {
      this.board[p.a.y][p.a.x] = PORTAL;
      this.board[p.b.y][p.b.x] = PORTAL;
    }

    // Build portal lookup map: "x,y" → partner position
    // Bidirectional: A→B and B→A
    this._portalMap = new Map();
    for (const p of this.portals) {
      this._portalMap.set(`${p.a.x},${p.a.y}`, p.b);
      this._portalMap.set(`${p.b.x},${p.b.y}`, p.a);
    }

    // Game state
    this.currentTurn = this.players[0].userId; // BLACK goes first
    this.moveHistory = [];
    // #493: who has made at least one action (a stone or an opening decision). A rated game in which a
    // player has not acted yet is abortable (void) instead of abandonable (features/presence-status Q12).
    this.actedBy = new Set();
    this.moveCount   = 0;
    this.startedAt   = Date.now(); // lobby card "Đang đấu · mm:ss" (#364); fixed so the lobby diff stays stable
    this.status      = 'ongoing'; // 'ongoing' | 'finished'
    this.result      = null;      // { winner, reason }
    this.drawOffer   = null;      // { from: userId } or null
    this.undoOffer   = null;      // { from: userId, mode: 'play', targetIndex } | { from: userId, mode: 'opening' } | null

    // Swap2 opening state machine.
    // When enabled, colors are NOT yet assigned and the opening drives turn order.
    if (this.ruleSwap2 || this.openingRule) {
      this.openingPhase   = 'place3';
      this.colorsAssigned = false;
      this.firstPlayerId  = this.players[0].userId;
      this.secondPlayerId = this.players[1].userId;
      this.players[0].color = null;
      this.players[1].color = null;
      this.currentTurn      = this.firstPlayerId;
      this.openingStones    = [];
      this._phaseStones     = [];
      // Set once _assignColors() runs (real play begins) — the moveHistory
      // index boundary before which Undo treats every action (stone or
      // choice) as part of the opening's "step back 1 atomic action" rule,
      // and at/after which Undo uses the normal play rule instead. null
      // while still mid-opening.
      this.playPhaseStartIndex = null;
      if (this.openingRule) RenjuOpening.init(this); // sets openingPhase / currentTurn / tentativeBlackId
    } else {
      this.openingPhase   = 'play';
      this.colorsAssigned = true;
      this.playPhaseStartIndex = 0;
    }

    // Stack of opening-state snapshots, one pushed immediately before each
    // atomic opening action (a stone placement or a Swap2 choice) mutates
    // state — see requestUndo()/_applyOpeningUndo(). Always empty for
    // non-Swap2 games.
    this.openingSnapshots = [];

    logger.info(`[GameEngine] Game ${this.gameId} created for room ${this.roomId}`);
  }

  // ---------------------------------------------------------------------------
  // Move
  // ---------------------------------------------------------------------------

  /**
   * Validate and apply a move.
   *
   * @param {string} userId
   * @param {number} x — column index (0-based)
   * @param {number} y — row index (0-based)
   * @returns {{ error?: string, won?: boolean, draw?: boolean, color?: string, nextTurn?: string }}
   */
  makeMove(userId, x, y) {
    // Swap2: block normal moves until the opening is fully resolved.
    if (this.hasOpening() && this.openingPhase !== 'play') {
      return { error: 'Đang trong giai đoạn khai cuộc Swap2.', code: 'SWAP2_IN_PROGRESS' };
    }

    // Game must be ongoing
    if (this.status !== 'ongoing') {
      return { error: 'Ván đấu đã kết thúc.', code: 'GAME_OVER' };
    }

    // Must be this player's turn
    if (userId !== this.currentTurn) {
      return { error: 'Chưa đến lượt bạn.', code: 'NOT_YOUR_TURN' };
    }

    // Bounds check
    if (x < 0 || x >= this.boardSize || y < 0 || y >= this.boardSize) {
      return { error: 'Vị trí ngoài bàn cờ.', code: 'OUT_OF_BOUNDS' };
    }

    // Cell must be empty
    const cell = this.board[y][x];
    if (cell !== EMPTY) {
      if (cell === WALL) return { error: 'Không thể đặt vào ô tường.', code: 'CELL_IS_WALL' };
      if (cell === PORTAL) return { error: 'Không thể đặt vào ô cổng dịch chuyển.', code: 'CELL_IS_PORTAL' };
      return { error: 'Ô này đã có quân.', code: 'CELL_OCCUPIED' };
    }

    // First-move zone enforcement (only when walls exist)
    const isRenju = this.settings.winningRule === 'renju';
    if (!isRenju && this.walls.length > 0 && this.moveCount === 0) {
      const inZone = this.firstMoveZones.some(z => z.x === x && z.y === y);
      if (!inZone) {
        return { error: 'Nước đầu tiên phải đặt cạnh một ô tường.', code: 'SWAP2_FIRST_MOVE_MUST_BE_ADJACENT_WALL' };
      }
    }

    // Determine stone color
    const player = this.players.find(p => p.userId === userId);
    const color = player.color === 'BLACK' ? BLACK : WHITE;
    const colorStr = player.color;

    // WALL rule: player 1's 2nd move must be Chebyshev distance >= 4 from their 1st move
    // (Chebyshev = max(|dx|, |dy|), i.e. king-move distance covering all 8 directions).
    // (only when WALL is enabled; does not apply during Swap2 opening, which blocks
    // normal moves via makeMove entirely — see check at the top of this method).
    // Renju + WALL skips this Long-Pro-style rule for now (#425).
    if (!isRenju && this.walls.length > 0 && userId === this.players[0].userId) {
      const player1Moves = this.moveHistory.filter(m => m.color === colorStr);
      if (player1Moves.length === 1) {
        const first = player1Moves[0];
        const dist = Math.max(Math.abs(x - first.x), Math.abs(y - first.y));
        if (dist < 4) {
          return {
            error: 'Nước thứ 2 phải cách nước đầu tiên khoảng cách Chebyshev tối thiểu 4.',
            code: 'WALL_SECOND_MOVE_MIN_DISTANCE',
          };
        }
      }
    }

    // Renju: Black may not make an overline / double-three / double-four (unless the stone makes five).
    // Checked before the stone is placed; a forbidden move is played and loses at once (RIF s.9.2).
    const forbidden = isRenju && colorStr === 'BLACK' ? Renju.forbiddenReason(this.board, x, y) : null;

    // Undo requests don't block gameplay, but the requester continuing to
    // play instead of waiting auto-cancels their own pending request — the
    // opponent moving does NOT cancel it (see docs/instruction/B128-*.md).
    if (this.undoOffer && this.undoOffer.from === userId) {
      this.undoOffer = null;
    }

    this.actedBy.add(userId); // #493

    // Place stone
    this.board[y][x] = color;
    this.moveCount++;
    this.moveHistory.push({
      x, y,
      color: colorStr,
      timestamp: Date.now(),
    });

    // Cancel any pending draw offer on move
    this.drawOffer = null;

    if (isRenju && !this.ruleSwap2 && this.moveCount === 3) this.opening = RenjuOpenings.detectOpening(this.moveHistory, this.boardSize);

    if (forbidden) {
      const winner = this.players.find(p => p.userId !== userId);
      this.status = 'finished';
      this.result = { winner: winner.userId, reason: 'forbidden', forbidden };
      logger.info(`[GameEngine] Game ${this.gameId}: ${player.displayName} (Black) lost on a forbidden move (${forbidden})`);
      return { won: true, forbidden, color: colorStr, nextTurn: null };
    }

    // Check win
    const winLine = this._checkWin(x, y, color);
    if (winLine) {
      this.status = 'finished';
      this.result = { winner: userId, reason: 'win', winLine };
      logger.info(`[GameEngine] Game ${this.gameId}: ${player.displayName} wins!`);
      return { won: true, color: colorStr, nextTurn: null };
    }

    // Check draw (board full)
    if (this._isBoardFull()) {
      this.status = 'finished';
      this.result = { winner: 'draw', reason: 'board_full' };
      logger.info(`[GameEngine] Game ${this.gameId}: Draw (board full)`);
      return { draw: true, color: colorStr, nextTurn: null };
    }

    // Switch turn
    const nextPlayer = this.players.find(p => p.userId !== userId);
    this.currentTurn = nextPlayer.userId;

    return {
      color: colorStr,
      nextTurn: nextPlayer.userId,
    };
  }

  // ---------------------------------------------------------------------------
  // Swap2 opening
  // ---------------------------------------------------------------------------

  /**
   * Place one opening stone during the Swap2 place3/place2 phases.
   * The stone color is fixed by the phase sequence (not by the player).
   *
   * @param {string} userId
   * @param {number} x
   * @param {number} y
   * @returns {{ error?: string, ok?: boolean, x?: number, y?: number, color?: string,
   *            openingPhase?: string, currentTurn?: string, nextColor?: string|null }}
   */
  placeOpeningStone(userId, x, y) {
    if (this.status !== 'ongoing') {
      return { error: 'Ván đấu đã kết thúc.', code: 'GAME_OVER' };
    }
    if (!this.hasOpening()) {
      return { error: 'Luật Swap2 không được bật.', code: 'SWAP2_NOT_ENABLED' };
    }
    if (this.openingRule && this.openingPhase !== 'play') {
      if (x < 0 || x >= this.boardSize || y < 0 || y >= this.boardSize) return { error: 'Vị trí ngoài bàn cờ.', code: 'OUT_OF_BOUNDS' };
      if (this.board[y][x] !== EMPTY) return { error: 'Ô này đã có quân.', code: 'CELL_OCCUPIED' };
      return RenjuOpening.place(this, userId, x, y);
    }
    if (this.openingPhase !== 'place3' && this.openingPhase !== 'place2') {
      return { error: 'Không trong giai đoạn đặt quân mở màn.', code: 'NOT_IN_OPENING_PHASE' };
    }
    if (userId !== this.currentTurn) {
      return { error: 'Chưa đến lượt bạn.', code: 'NOT_YOUR_TURN' };
    }
    if (x < 0 || x >= this.boardSize || y < 0 || y >= this.boardSize) {
      return { error: 'Vị trí ngoài bàn cờ.', code: 'OUT_OF_BOUNDS' };
    }

    const cell = this.board[y][x];
    if (cell !== EMPTY) {
      if (cell === WALL) return { error: 'Không thể đặt vào ô tường.', code: 'CELL_IS_WALL' };
      if (cell === PORTAL) return { error: 'Không thể đặt vào ô cổng dịch chuyển.', code: 'CELL_IS_PORTAL' };
      return { error: 'Ô này đã có quân.', code: 'CELL_OCCUPIED' };
    }

    const seq = this.openingPhase === 'place3' ? PLACE3 : PLACE2;
    const idx = this._phaseStones.length;
    const color = seq[idx];
    const colorStr = color === BLACK ? 'BLACK' : 'WHITE';

    this._beginOpeningAction(userId);

    // Place the stone
    this.board[y][x] = color;
    this.moveCount++;
    this.moveHistory.push({
      x, y,
      color: colorStr,
      timestamp: Date.now(),
    });
    this._phaseStones.push({ x, y });
    this.openingStones.push({ x, y, color: colorStr });

    // Phase complete?
    if (this._phaseStones.length === seq.length) {
      this._phaseStones = [];
      if (this.openingPhase === 'place3') {
        this.openingPhase = 'p2choice';
        this.currentTurn  = this.secondPlayerId;
      } else {
        this.openingPhase = 'p1choice';
        this.currentTurn  = this.firstPlayerId;
      }
      return {
        ok: true, x, y, color: colorStr,
        openingPhase: this.openingPhase,
        currentTurn: this.currentTurn,
        nextColor: null,
      };
    }

    // Phase still in progress — report the color of the next stone to place.
    const next = seq[this._phaseStones.length];
    const nextColor = next === BLACK ? 'BLACK' : 'WHITE';
    return {
      ok: true, x, y, color: colorStr,
      openingPhase: this.openingPhase,
      currentTurn: this.currentTurn,
      nextColor,
    };
  }

  /**
   * Resolve a Swap2 choice at the p2choice / p1choice phases.
   *
   * @param {string} userId
   * @param {string} choice — 'white' | 'black' | 'place' (place only valid at p2choice)
   * @returns {{ error?: string, ok?: boolean, done?: boolean,
   *            openingPhase?: string, currentTurn?: string, nextColor?: string }}
   */
  swap2Choice(userId, choice, n) {
    if (this.status !== 'ongoing') {
      return { error: 'Ván đấu đã kết thúc.', code: 'GAME_OVER' };
    }
    if (!this.hasOpening()) {
      return { error: 'Luật Swap2 không được bật.', code: 'SWAP2_NOT_ENABLED' };
    }
    if (this.openingRule) {
      if (this.openingPhase === 'play') return { error: 'Không trong giai đoạn lựa chọn.', code: 'NOT_IN_CHOICE_PHASE' };
      return RenjuOpening.choose(this, userId, choice, n);
    }

    if (this.openingPhase === 'p2choice') {
      if (userId !== this.secondPlayerId) {
        return { error: 'Chưa đến lượt bạn lựa chọn.', code: 'NOT_YOUR_TURN_TO_CHOOSE' };
      }
      if (choice !== 'white' && choice !== 'black' && choice !== 'place') {
        return { error: 'Lựa chọn không hợp lệ.', code: 'INVALID_CHOICE' };
      }
      this._beginOpeningAction(userId);
      if (choice === 'white') {
        // P2 takes white, P1 black.
        this._assignColors('BLACK', 'WHITE');
        return { ok: true, done: true, openingPhase: 'play', currentTurn: this.currentTurn };
      }
      if (choice === 'black') {
        // P2 takes black, P1 white.
        this._assignColors('WHITE', 'BLACK');
        return { ok: true, done: true, openingPhase: 'play', currentTurn: this.currentTurn };
      }
      // choice === 'place' → P2 places 2 more stones.
      this.openingPhase = 'place2';
      this.currentTurn  = this.secondPlayerId;
      this._phaseStones = [];
      return { ok: true, done: false, openingPhase: 'place2', currentTurn: this.currentTurn, nextColor: 'WHITE' };
    }

    if (this.openingPhase === 'p1choice') {
      if (userId !== this.firstPlayerId) {
        return { error: 'Chưa đến lượt bạn lựa chọn.', code: 'NOT_YOUR_TURN_TO_CHOOSE' };
      }
      if (choice !== 'black' && choice !== 'white') {
        return { error: 'Lựa chọn không hợp lệ.', code: 'INVALID_CHOICE' };
      }
      this._beginOpeningAction(userId);
      if (choice === 'black') {
        this._assignColors('BLACK', 'WHITE');
      } else {
        this._assignColors('WHITE', 'BLACK');
      }
      return { ok: true, done: true, openingPhase: 'play', currentTurn: this.currentTurn };
    }

    return { error: 'Không trong giai đoạn lựa chọn.', code: 'NOT_IN_CHOICE_PHASE' };
  }

  /**
   * Snapshot opening state, then auto-cancel the requester's own pending
   * undo offer — called as the first step of every atomic opening action
   * (a stone placement or a Swap2 choice), before that action mutates any
   * state. See requestUndo()/_applyOpeningUndo() and
   * docs/instruction/B128-*.md.
   *
   * @param {string} userId — the player performing this atomic action
   */
  _beginOpeningAction(userId) {
    this.actedBy.add(userId); // #493: an opening decision is an action
    if (this.undoOffer && this.undoOffer.from === userId) {
      this.undoOffer = null;
    }
    this.openingSnapshots.push(this._snapshotOpeningState());
  }

  /** @returns {object} a restorable snapshot of pre-mutation opening state. */
  _snapshotOpeningState() {
    return {
      moveHistoryLength: this.moveHistory.length,
      openingPhase: this.openingPhase,
      currentTurn: this.currentTurn,
      phaseStones: [...this._phaseStones],
      openingStones: [...this.openingStones],
      colorsAssigned: this.colorsAssigned,
      player0Color: this.players[0].color,
      player1Color: this.players[1].color,
      rxStep: this._rxStep,
      tentativeBlackId: this.tentativeBlackId,
      offers: this.offers ? [...this.offers] : undefined,
      offerN: this.offerN,
    };
  }

  /**
   * Assign final colors to the two players and finish the opening.
   * INVARIANT: currentTurn becomes the WHITE player (white moves next).
   *
   * @param {string} firstColor  — color for players[0]
   * @param {string} secondColor — color for players[1]
   */
  _assignColors(firstColor, secondColor) {
    this.players[0].color = firstColor;
    this.players[1].color = secondColor;
    this.colorsAssigned   = true;
    this.openingPhase     = 'play';
    this.playPhaseStartIndex = this.moveHistory.length;
    this.currentTurn      = this.players.find(p => p.color === 'WHITE').userId;
  }

  // ---------------------------------------------------------------------------
  // Resign
  // ---------------------------------------------------------------------------

  /**
   * Player resigns. The other player wins.
   *
   * @param {string} userId
   * @returns {{ error?: string, winner?: string, loser?: string }}
   */
  resign(userId) {
    if (this.status !== 'ongoing') {
      return { error: 'Ván đấu đã kết thúc.', code: 'GAME_OVER' };
    }

    const player = this.players.find(p => p.userId === userId);
    if (!player) return { error: 'Bạn không phải người chơi.', code: 'NOT_A_PLAYER' };

    const opponent = this.players.find(p => p.userId !== userId);

    this.status = 'finished';
    this.result = { winner: opponent.userId, reason: 'resign' };

    logger.info(`[GameEngine] Game ${this.gameId}: ${player.displayName} resigned`);
    return { winner: opponent.userId, loser: userId };
  }

  // ---------------------------------------------------------------------------
  // Draw offer
  // ---------------------------------------------------------------------------

  /**
   * Offer a draw. Only the player whose turn it is can offer.
   * Only one pending draw offer may exist at a time.
   *
   * @param {string} userId
   * @returns {{ error?: string, offered?: boolean }}
   */
  offerDraw(userId) {
    if (this.status !== 'ongoing') return { error: 'Ván đấu đã kết thúc.', code: 'GAME_OVER' };

    const player = this.players.find(p => p.userId === userId);
    if (!player) return { error: 'Bạn không phải người chơi.', code: 'NOT_A_PLAYER' };

    if (this.drawOffer) return { error: 'Đã có lời đề nghị hoà đang chờ.', code: 'DRAW_OFFER_PENDING' };

    this.drawOffer = { from: userId };
    return { offered: true };
  }

  /**
   * Accept a pending draw offer. Only the opponent can accept.
   *
   * @param {string} userId
   * @returns {{ error?: string, accepted?: boolean }}
   */
  acceptDraw(userId) {
    if (this.status !== 'ongoing') return { error: 'Ván đấu đã kết thúc.', code: 'GAME_OVER' };

    const player = this.players.find(p => p.userId === userId);
    if (!player) return { error: 'Bạn không phải người chơi.', code: 'NOT_A_PLAYER' };

    if (!this.drawOffer) return { error: 'Không có lời đề nghị hoà nào.', code: 'NO_DRAW_OFFER' };
    if (this.drawOffer.from === userId) return { error: 'Bạn không thể tự chấp nhận.', code: 'CANNOT_SELF_ACCEPT' };

    this.status = 'finished';
    this.result = { winner: 'draw', reason: 'agreement' };
    this.drawOffer = null;

    logger.info(`[GameEngine] Game ${this.gameId}: Draw by agreement`);
    return { accepted: true };
  }

  /**
   * Decline a pending draw offer.
   *
   * @param {string} userId
   * @returns {{ error?: string, declined?: boolean }}
   */
  declineDraw(userId) {
    const player = this.players.find(p => p.userId === userId);
    if (!player) return { error: 'Bạn không phải người chơi.', code: 'NOT_A_PLAYER' };

    if (!this.drawOffer) return { error: 'Không có lời đề nghị hoà nào.', code: 'NO_DRAW_OFFER' };
    if (this.drawOffer.from === userId) return { error: 'Bạn không thể tự từ chối.', code: 'CANNOT_SELF_DECLINE' };

    this.drawOffer = null;
    return { declined: true };
  }

  // ---------------------------------------------------------------------------
  // Undo (TODO.md #128 / docs/instruction/B128-*.md)
  //
  // Two modes, chosen automatically by requestUndo() based on whether any
  // real "play"-phase move exists yet:
  //   - 'play': rolls back to right before the requester's own last move
  //     (their move alone, or their move + the opponent's reply if one
  //     followed) — targetIndex is snapshotted at request time so a reply
  //     made while the request is pending still resolves correctly.
  //   - 'opening': while still inside the Swap2 opening (or immediately
  //     after it ends with zero real moves played), each accepted request
  //     steps back exactly one atomic action (a stone placement or a
  //     choice) — resolved dynamically against openingSnapshots at ACCEPT
  //     time, not frozen at request time, since the rule isn't anchored to
  //     "whose action" the way 'play' mode is.
  // ---------------------------------------------------------------------------

  /**
   * Request an undo. Either player may request, at any time, unlimited
   * times (gated only by the opponent's approval each time).
   *
   * @param {string} userId
   * @returns {{ error?: string, requested?: boolean, mode?: 'play'|'opening' }}
   */
  requestUndo(userId) {
    if (this.status !== 'ongoing') return { error: 'Ván đấu đã kết thúc.', code: 'GAME_OVER' };

    const player = this.players.find(p => p.userId === userId);
    if (!player) return { error: 'Bạn không phải người chơi.', code: 'NOT_A_PLAYER' };

    if (this.undoOffer) return { error: 'Đã có lời đề nghị đi lại đang chờ.', code: 'UNDO_OFFER_PENDING' };

    // No real play move exists yet (either still mid-opening, or just past
    // it) — opening mode: step back exactly one atomic action.
    const zeroRealPlayMoves =
      this.playPhaseStartIndex === null || this.moveHistory.length === this.playPhaseStartIndex;

    if (zeroRealPlayMoves) {
      if (this.openingSnapshots.length === 0) {
        return { error: 'Chưa có nước nào để đi lại.', code: 'NO_MOVE_TO_UNDO' };
      }
      this.undoOffer = { from: userId, mode: 'opening' };
      return { requested: true, mode: 'opening' };
    }

    // Play mode — find the requester's own last move at/after the play boundary.
    const colorStr = player.color;
    let targetIndex = -1;
    for (let i = this.moveHistory.length - 1; i >= this.playPhaseStartIndex; i--) {
      if (this.moveHistory[i].color === colorStr) { targetIndex = i; break; }
    }
    if (targetIndex === -1) {
      return { error: 'Bạn chưa đi nước nào để đi lại.', code: 'NO_MOVE_TO_UNDO' };
    }
    this.undoOffer = { from: userId, mode: 'play', targetIndex };
    return { requested: true, mode: 'play' };
  }

  /**
   * Accept a pending undo request. Only the opponent can accept.
   *
   * @param {string} userId
   * @returns {{ error?: string, accepted?: boolean, mode?: 'play'|'opening',
   *            cleared?: Array<{x:number,y:number}>, currentTurn?: string,
   *            moveCount?: number, openingPhase?: string, colorsAssigned?: boolean }}
   */
  acceptUndo(userId) {
    if (this.status !== 'ongoing') return { error: 'Ván đấu đã kết thúc.', code: 'GAME_OVER' };

    const player = this.players.find(p => p.userId === userId);
    if (!player) return { error: 'Bạn không phải người chơi.', code: 'NOT_A_PLAYER' };

    if (!this.undoOffer) return { error: 'Không có lời đề nghị đi lại nào.', code: 'NO_UNDO_OFFER' };
    if (this.undoOffer.from === userId) return { error: 'Bạn không thể tự chấp nhận.', code: 'CANNOT_SELF_ACCEPT' };

    const offer = this.undoOffer;
    this.undoOffer = null;

    if (offer.mode === 'opening') {
      return this._applyOpeningUndo();
    }
    return this._applyPlayUndo(offer.from, offer.targetIndex);
  }

  /**
   * Decline a pending undo request.
   *
   * @param {string} userId
   * @returns {{ error?: string, declined?: boolean }}
   */
  declineUndo(userId) {
    const player = this.players.find(p => p.userId === userId);
    if (!player) return { error: 'Bạn không phải người chơi.', code: 'NOT_A_PLAYER' };

    if (!this.undoOffer) return { error: 'Không có lời đề nghị đi lại nào.', code: 'NO_UNDO_OFFER' };
    if (this.undoOffer.from === userId) return { error: 'Bạn không thể tự từ chối.', code: 'CANNOT_SELF_DECLINE' };

    this.undoOffer = null;
    return { declined: true };
  }

  /**
   * Roll back to right before `targetIndex` in moveHistory (removing it and
   * anything after — at most 2 entries, per requestUndo()'s invariant),
   * landing on the requester's turn.
   *
   * @param {string} requesterId
   * @param {number} targetIndex
   */
  _applyPlayUndo(requesterId, targetIndex) {
    const cleared = [];
    while (this.moveHistory.length > targetIndex) {
      const removed = this.moveHistory.pop();
      this.board[removed.y][removed.x] = EMPTY;
      cleared.push({ x: removed.x, y: removed.y });
    }
    this.moveCount = this.moveHistory.length;
    this.currentTurn = requesterId;

    logger.info(`[GameEngine] Game ${this.gameId}: undo accepted (play), rolled back ${cleared.length} move(s)`);
    return {
      accepted: true, mode: 'play', cleared,
      currentTurn: this.currentTurn, moveCount: this.moveCount,
    };
  }

  /**
   * Pop and restore the most recent opening snapshot — reversing exactly
   * one atomic opening action (a stone placement or a Swap2 choice).
   * Always lands back in an opening sub-phase (never 'play'): every
   * snapshot was taken before a mutation that only runs while
   * `openingPhase !== 'play'`.
   */
  _applyOpeningUndo() {
    const snapshot = this.openingSnapshots.pop();
    const cleared = [];
    while (this.moveHistory.length > snapshot.moveHistoryLength) {
      const removed = this.moveHistory.pop();
      this.board[removed.y][removed.x] = EMPTY;
      cleared.push({ x: removed.x, y: removed.y });
    }
    this.moveCount = this.moveHistory.length;
    this.openingPhase = snapshot.openingPhase;
    this.currentTurn = snapshot.currentTurn;
    this._phaseStones = snapshot.phaseStones;
    this.openingStones = snapshot.openingStones;
    this.colorsAssigned = snapshot.colorsAssigned;
    this.players[0].color = snapshot.player0Color;
    this.players[1].color = snapshot.player1Color;
    this.playPhaseStartIndex = null;
    if (this.openingRule) {
      this._rxStep = snapshot.rxStep;
      this.tentativeBlackId = snapshot.tentativeBlackId;
      this.offers = snapshot.offers;
      this.offerN = snapshot.offerN;
      if (this.moveCount < 3) this.opening = null;
    }

    // Color of the next stone to place, if we landed back in a placement
    // sub-phase — mirrors placeOpeningStone()'s own nextColor calculation,
    // exposed here so callers (GameHandler) don't need to reach into
    // _phaseStones directly.
    let nextColor = null;
    if (this.openingRule) nextColor = RenjuOpening.stepColor(this);
    else if (this.openingPhase === 'place3' || this.openingPhase === 'place2') {
      const seq = this.openingPhase === 'place3' ? PLACE3 : PLACE2;
      const next = seq[this._phaseStones.length];
      nextColor = next === BLACK ? 'BLACK' : 'WHITE';
    }

    logger.info(`[GameEngine] Game ${this.gameId}: undo accepted (opening), reverted to phase ${this.openingPhase}`);
    return {
      accepted: true, mode: 'opening', cleared,
      currentTurn: this.currentTurn, moveCount: this.moveCount,
      openingPhase: this.openingPhase, colorsAssigned: this.colorsAssigned,
      nextColor,
    };
  }

  // ---------------------------------------------------------------------------
  // Timeout
  // ---------------------------------------------------------------------------

  /**
   * Handle timeout. The timed-out player loses.
   *
   * @param {string} timedOutPlayerId
   */
  handleTimeout(timedOutPlayerId) {
    if (this.status !== 'ongoing') return;

    const opponent = this.players.find(p => p.userId !== timedOutPlayerId);
    this.status = 'finished';
    this.result = { winner: opponent.userId, reason: 'timeout' };

    logger.info(`[GameEngine] Game ${this.gameId}: ${timedOutPlayerId} timed out`);
  }

  // ---------------------------------------------------------------------------
  // Serialization
  // ---------------------------------------------------------------------------

  /** Serialize full game state for the game:init payload. */
  /**
   * Whether this game will be rated when it ends (#216). Undo and extra time are
   * friendly-only ("Giao hữu"), so GameHandler refuses them when this is true.
   */
  /**
   * Colour to RECORD for a player (#430): the assigned colour, or — when the game ended before the
   * opening assigned colours — the provisional one: Renju's current Black holder, else Swap2's first
   * player (who placed Black 1). Live `players[].color` stays null for the opening UI.
   * @param {string} userId
   * @returns {'BLACK'|'WHITE'|null}
   */
  recordColor(userId) {
    const p = this.players.find((q) => q.userId === userId);
    if (!p) return null;
    if (p.color) return p.color;
    const black = this.tentativeBlackId || this.firstPlayerId;
    if (!black) return null;
    return userId === black ? 'BLACK' : 'WHITE';
  }

  /** Swap2 or a Renju opening procedure (#427) drives the first moves. */
  hasOpening() { return this.ruleSwap2 === true || !!this.openingRule; }

  isRated() {
    return isRatedSetup({
      ranked: this.ranked === true,
      winningRule: this.settings && this.settings.winningRule,
      players: this.players.map(p => ({ id: p.userId, isGuest: p.isGuest })),
    });
  }

  serialize() {
    return {
      gameId: this.gameId,
      roomId: this.roomId,
      boardSize: this.boardSize,
      board: this.board,
      players: this.players.map(p => ({
        userId: p.userId,
        displayName: p.displayName,
        color: p.color,
      })),
      walls: this.walls,
      portals: this.portals,
      firstMoveZones: this.firstMoveZones,
      currentTurn: this.currentTurn,
      moveHistory: this.moveHistory,
      moveCount: this.moveCount,
      status: this.status,
      result: this.result,
      undoOffer: this.undoOffer,
      rated: this.isRated(),
      winningRule: this.settings.winningRule,
      opening: this.opening, // Renju only: { group, no, name } once move 3 is down, else null (free-open) (#425)
      openingRule: this.openingRule,
      swap2: {
        // enabled = an opening step machine runs (Swap2, or a Renju opening #427); `rule` names which.
        enabled: this.hasOpening(),
        rule: this.openingRule || (this.ruleSwap2 ? 'swap2' : null),
        openingPhase: this.openingPhase,
        firstPlayerId: this.firstPlayerId || null,
        secondPlayerId: this.secondPlayerId || null,
        colorsAssigned: this.colorsAssigned !== false,
        ...(this.openingRule ? RenjuOpening.describe(this) : {}),
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Win detection
  // ---------------------------------------------------------------------------

  /**
   * Check if placing a stone at (x, y) of given color results in a win.
   * FreeStyle rule: 5 or more consecutive stones.
   * Includes portal traversal for extended lines.
   *
   * @param {number} x
   * @param {number} y
   * @param {number} color — BLACK (1) or WHITE (2)
   * @returns {Array<{x,y}> | null} Array of winning stone coordinates, or null
   */
  _checkWin(x, y, color) {
    for (const dir of DIRECTIONS) {
      const line1 = this._getLineInDirection(x, y, dir.dx, dir.dy, color);
      const line2 = this._getLineInDirection(x, y, -dir.dx, -dir.dy, color);

      // PORTAL BUG FIX: Deduplicate the merged line to prevent double-counting.
      // When a portal pair (A, B) is in the path, _getLineInDirection in the +dir
      // direction may teleport A→B (collecting stones past B), and _getLineInDirection
      // in the -dir direction may teleport B→A (collecting the same stones again).
      // We use a coordinate Set to ensure each board position is counted only once.
      const seen = new Set();
      const deduped = [];

      for (const stone of [{x, y}, ...line1, ...line2]) {
        const key = `${stone.x},${stone.y}`;
        if (!seen.has(key)) {
          seen.add(key);
          deduped.push(stone);
        }
      }

      const rule = (this.settings && this.settings.winningRule) || 'freestyle';
      // Standard wins only on EXACTLY 5 (overlines of 6+ do not win).
      // Freestyle and Caro win on 5 OR MORE.
      // Renju: Black exactly 5 (its overline is forbidden, never a win), White 5 or more.
      const lengthWins = rule === 'standard' || (rule === 'renju' && color === BLACK)
        ? (deduped.length === 5) : (deduped.length >= 5);

      if (lengthWins) {
        // Caro (Luật 2 đầu): a row blocked by an OPPONENT stone on BOTH ends is not
        // a win. Only an opponent stone blocks — the board edge (out of bounds),
        // a wall (-1), an empty cell (0) and a portal (-2) all count as OPEN.
        if (rule === 'caro') {
          // Furthest stone in +dir is the last element of line1 (or {x,y} if empty);
          // furthest in -dir is the last element of line2 (or {x,y} if empty).
          const fwdEnd  = line1.length > 0 ? line1[line1.length - 1] : {x, y};
          const bwdEnd  = line2.length > 0 ? line2[line2.length - 1] : {x, y};
          const beyondFwd = this._cellValue(fwdEnd.x + dir.dx, fwdEnd.y + dir.dy);
          const beyondBwd = this._cellValue(bwdEnd.x - dir.dx, bwdEnd.y - dir.dy);
          const opponent = color === BLACK ? WHITE : BLACK;
          const isBlocked = (v) => v === opponent; // ONLY an opponent stone blocks
          if (isBlocked(beyondFwd) && isBlocked(beyondBwd)) continue; // blocked both ends → not a win
        }
        return deduped;
      }
    }
    return null;
  }

  /**
   * Get consecutive stones of the given color in one direction,
   * with portal traversal support.
   *
   * Portal traversal: when the next cell is a PORTAL, teleport to the partner
   * and continue in the same direction. The portal cell itself does NOT count
   * as a stone. Prevents infinite loops by tracking visited positions.
   *
   * @param {number} startX — origin x (not counted)
   * @param {number} startY — origin y (not counted)
   * @param {number} dx — direction x
   * @param {number} dy — direction y
   * @param {number} color
   * @returns {Array<{x,y}>} array of consecutive same-color stones
   */
  _getLineInDirection(startX, startY, dx, dy, color) {
    const line = [];
    let cx = startX + dx;
    let cy = startY + dy;

    // Track visited portal cells to prevent infinite loops
    const visited = new Set();
    visited.add(`${startX},${startY}`);

    while (true) {
      // Bounds check
      if (cx < 0 || cx >= this.boardSize || cy < 0 || cy >= this.boardSize) break;

      const posKey = `${cx},${cy}`;

      // Prevent infinite loop through portals
      if (visited.has(posKey)) break;
      visited.add(posKey);

      const cell = this.board[cy][cx];

      if (cell === color) {
        // Same color stone — add it and continue
        line.push({x: cx, y: cy});
        cx += dx;
        cy += dy;
      } else if (cell === PORTAL) {
        // Portal cell — teleport to partner and continue in same direction
        // Portal itself is zero-width (not counted as a stone)
        const partner = this._portalMap.get(`${cx},${cy}`);
        if (!partner) break; // No partner? Shouldn't happen, but be safe

        const partnerKey = `${partner.x},${partner.y}`;
        if (visited.has(partnerKey)) break; // Already visited partner
        visited.add(partnerKey);

        // Continue from after the partner portal in the same direction
        cx = partner.x + dx;
        cy = partner.y + dy;
      } else {
        // Wall, empty, or opponent stone — stop
        break;
      }
    }

    return line;
  }

  /**
   * Return the board cell value at (x, y), or null if out of bounds.
   * @param {number} x
   * @param {number} y
   * @returns {number|null}
   */
  _cellValue(x, y) {
    if (x < 0 || x >= this.boardSize || y < 0 || y >= this.boardSize) return null;
    return this.board[y][x];
  }

  // ---------------------------------------------------------------------------
  // Draw detection
  // ---------------------------------------------------------------------------

  /** Check if the board is completely full (no empty cells). */
  _isBoardFull() {
    for (let y = 0; y < this.boardSize; y++) {
      for (let x = 0; x < this.boardSize; x++) {
        if (this.board[y][x] === EMPTY) return false;
      }
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  /** Create an empty board of the given size. */
  _createBoard() {
    const board = [];
    for (let y = 0; y < this.boardSize; y++) {
      board.push(new Array(this.boardSize).fill(EMPTY));
    }
    return board;
  }
}

// Export class and cell constants
module.exports = { GameEngine, EMPTY, BLACK, WHITE, WALL, PORTAL };
