'use strict';

/**
 * game-ui.js — Game board and in-game UI rendering.
 *
 * Reads from: window.RoomState
 * Writes to:  DOM (board area, turn bar, game controls, draw/time prompts)
 *
 * Exports (on window):
 *   GameUI.initBoard()
 *   GameUI.updateBoardState()
 *   GameUI.renderTimers()
 *   GameUI.renderTurnLabel()
 *   GameUI.renderGameControls()
 *   GameUI.renderSwap2()
 *   GameUI.renderDrawPrompt()
 *   GameUI.renderTimePrompt()
 *   window.doResign()
 *   window.doDrawOffer() / doDrawAccept() / doDrawDecline()
 *   window.doRequestTime() / doTimeAccept() / doTimeDecline()
 *   window.swap2Choose(choice)
 */

(function(global) {
  'use strict';

  const S = () => global.RoomState;
  const isControlling = (st) => !st || st.controlling !== false;

  // ── DOM refs (stable refs set on first initBoard call) ────────────────────
  const boardArea = document.getElementById('board-area');

  // ── Move sending: ack, timeout, one retry, then resync (TODO.md #152) ─────

  // How long to wait for the server's ack before assuming the packet was lost.
  // ~10x the ~0.5 s RTT measured for the affected players, so ordinary latency
  // never trips it. Worst case a player waits 2 x this (one retry) before the
  // resync path kicks in — changing it changes that number too.
  const MOVE_ACK_TIMEOUT_MS = 5000;

  /**
   * Idempotency key for one move attempt; reused verbatim across the retry.
   * Only has to be unique among one game's moves (server `room._moveAcks`, cleared per game),
   * so 8 base36 chars (~2.8e12 values) replace the 36-char UUID on the wire (#522).
   */
  function newMoveId() {
    let id = '';
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      const b = global.crypto.getRandomValues(new Uint8Array(8));
      for (const v of b) id += (v % 36).toString(36);
      return id;
    }
    return Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  }

  function moveNotice(text) {
    if (global.ChatUI) global.ChatUI.appendSystemMessage(text);
  }

  /**
   * Fold one measured move round-trip into RoomState.halfRttMs (TODO.md #165).
   *
   * Half the RTT is our estimate of the one-way delay a `timer:sync` packet
   * spends in flight — the amount the displayed clock would otherwise run
   * behind the server. An exponential moving average (α=0.5) so a single
   * outlier can't wipe the clock; ignored entirely above ~30s (that isn't
   * latency, it's a stall) and the consumer clamps to 8s regardless.
   *
   * The average itself lives in `timer-sync-core.js` (TODO.md #168) so the
   * diagnostic page reports the same estimate the room acts on; `null` back
   * means the sample was rejected, and RoomState is then left untouched.
   */
  function recordMoveRtt(rttMs) {
    const st = S();
    const next = global.TimerSyncCore.halfRttEma(st.halfRttMs, rttMs);
    if (next === null) return;
    st.halfRttMs = next;
  }

  /**
   * Send a move and see it through to a definite outcome.
   *
   * Before #152 this was a bare `emit('game:move', {x,y})`: if either that
   * packet or the `game:moved` broadcast answering it was dropped while the
   * socket stayed up, nothing on either side noticed. The stone never
   * appeared, no error, no spinner, and the only way out was F5.
   *
   *   ack {ok}     → done
   *   ack {error}  → show the reason, done. Never retried: the server saw the
   *                  move and refused it on purpose, so resending earns the
   *                  same refusal and makes the player wait for it.
   *   timeout #1   → resend, same moveId, so the server can recognise it as
   *                  the same action if the first one did land
   *   timeout #2   → stop, ask for a full resync, tell the player
   *
   * Optimistic render (TODO.md #153, upgraded to Full CSP by #155): a solid,
   * indistinguishable-from-real stone is drawn at (x,y) immediately, before
   * any of the above — the mover no longer waits out a round trip to see
   * their own move. It is a pure visual overlay (BoardRenderer.
   * optimisticStone), never written into gameState.board, so a rejected move
   * rolls back for free: clearing the overlay IS the rollback. #155 adds two
   * more predictions alongside it, same discipline: the move sound plays
   * immediately instead of waiting for game:moved, and `predictedTurn`
   * (RoomState, sibling of boardRenderer — never gameState itself) flips the
   * turn-bar/opponent timer to look switched right away. Clearing
   * `predictedTurn.active` is the entire rollback for that piece too,
   * because gameState.currentTurn/timerValues are never touched — the next
   * updateBoardState() call renders the real values automatically.
   *
   * Deliberately NOT cleared here on ack {ok}. The server sends the
   * `game:moved` broadcast before the ack (same connection, so it's ordered
   * ahead), and that broadcast is what writes the confirmed stone into
   * gameState.board — clearing the overlay only once that write has actually
   * happened (see room-socket.js's game:moved handler) avoids a one-frame
   * flash of an empty cell in the rare case where this move's own broadcast
   * was itself redirected into a resync by the receive-side gap check (an
   * earlier, unrelated broadcast this client had missed).
   */
  function sendMove(x, y) {
    const moveId = newMoveId();
    const st = S();
    const myPlayer = st.gameState && st.gameState.players.find(p => p.userId === st.myUser.userId);
    if (st.boardRenderer && myPlayer) {
      st.boardRenderer.setOptimisticStone({ x, y, color: myPlayer.color });
      // Immediate, not waiting on network (TODO.md #155) — this is always
      // our own move, never the opponent's, so `false` is not a placeholder.
      if (global.audioManager) global.audioManager.playMoveSound(false);
      // predictedTurn always travels with optimisticStone — never one
      // without the other, so the move-confirm watchdog and the rollback
      // paths below only ever need to flip a single pair together.
      st.predictedTurn.active = true;
      st.predictedTurn.forColor = myPlayer.color === 'BLACK' ? 'WHITE' : 'BLACK';
      // Freeze the deadline-derived value, not whatever the last 1s interval
      // happened to write — main-thread jank or a throttled background tab can
      // leave st.timerValues a second or two stale, and the snapshot would
      // then carry that staleness for the whole in-flight window (TODO.md
      // #165). refreshLocalTimer() is room-socket.js's own tickLocal.
      if (global.RoomSocket && global.RoomSocket.refreshLocalTimer) {
        global.RoomSocket.refreshLocalTimer();
      }
      st.predictedTurn.snapshotTimerValues = Object.assign({}, st.timerValues);
      st.predictedTurn.switchedAtLocalTs = Date.now();
      renderTimers();
      renderTurnLabel();
    }

    const attempt = (isRetry) => {
      const sentAt = Date.now();
      // TEMP (TODO.md #167): ride the client's rolling half-RTT estimate along
      // for CROSS-CHECK only — the server logs it beside its own (sparse)
      // engine.io ping/pong reading and never feeds it into any timeout math.
      // Omitted until the first ack has produced an estimate.
      const crtt = S().halfRttMs > 0 ? Math.round(S().halfRttMs) : undefined;
      // #522: positional `game:move2` when the codec is loaded (room page); else the object form.
      const codec = global.MovedCodec;
      const move = { x, y, moveId, crtt };
      if (crtt === undefined) delete move.crtt;
      global.RoomClient.emitAck(codec ? 'game:move2' : 'game:move', codec ? codec.encodeMove(move) : move, MOVE_ACK_TIMEOUT_MS, (err, res) => {
        // Any real server reply — accept or reject — is a full round trip on
        // the live game path; feed it to the transit-delay estimate (TODO.md
        // #165). A timeout (`err`) is not a measurement: the clock we read is
        // MOVE_ACK_TIMEOUT_MS, not the network.
        if (!err) recordMoveRtt(Date.now() - sentAt);
        if (err) {
          // The game may have ended while this attempt was outstanding (the
          // move itself could have been the winning one, with only its ack
          // lost). Retrying then just earns a NO_ACTIVE_GAME error for a move
          // that in fact won.
          const gs = S().gameState;
          if (!gs || gs.status !== 'ongoing') return;

          if (!isRetry) {
            if (S().boardRenderer) S().boardRenderer.markOptimisticWarning();
            moveNotice(t('room.move_retrying'));
            attempt(true);
          } else {
            moveNotice(t('room.move_failed'));
            if (global.RoomSocket) global.RoomSocket.requestResync();
            // The pending stone stays up (still showing its 'warning' look)
            // until game:resync's answer lands as room:joined and clears it
            // along with rebuilding the whole board — see room-socket.js.
            // Clearing it here instead would guess at an outcome the server
            // hasn't actually confirmed yet.
          }
          return;
        }
        if (res && res.error) {
          if (S().boardRenderer) S().boardRenderer.setOptimisticStone(null);
          // gameState.currentTurn/timerValues were never touched, so clearing
          // the flag and re-rendering just the turn-bar/timer (the only two
          // things predictedTurn affects) is the whole rollback (TODO.md
          // #155) — same "clearing the overlay IS the rollback" property as
          // the stone.
          S().predictedTurn.active = false;
          renderTimers();
          renderTurnLabel();
          moveNotice(`⚠ ${global.RoomSocket ? global.RoomSocket.serverMessage(res) : res.error}`);
          return;
        }
        // Accepted. The server broadcasts `game:moved` before it acks, so that
        // broadcast should already be in hand — if it isn't, it was dropped on
        // its own and nothing else would ever notice: the retry path above only
        // runs on a *missing ack*, and the one we are holding arrived fine.
        // Left unguarded this is the second deadlock variant in
        // docs/todo/B154-*.md, with the pending stone stuck for good.
        if (global.RoomSocket && global.RoomSocket.armMoveConfirmWatchdog) {
          global.RoomSocket.armMoveConfirmWatchdog();
        }
      });
    };

    attempt(false);
  }

  // ── Time formatting ───────────────────────────────────────────────────────

  function formatTime(seconds) {
    if (seconds < 0) seconds = 0;
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s}`;
  }

  // ── Turn bar (retired, #216) ───────────────────────────────────────────────
  // Names and clocks now live on the player cards (RoomUI.renderPlayerCards);
  // kept as an export because room-socket.js calls it — re-fits the board.
  function setTurnBarVisible() {
    requestAnimationFrame(() => {
      if (S().boardRenderer) S().boardRenderer.resize();
    });
  }

  // ── Board initialization ──────────────────────────────────────────────────

  function initBoard() {
    const st = S();
    if (!st.roomData) return;
    const boardSize = st.gameState ? st.gameState.boardSize : st.roomData.settings.boardSize;

    if (!st.boardRenderer) {
      // Just the board: players, clocks, actions and requests live in the rail (#216).
      boardArea.innerHTML = `
        <div class="board-canvas-wrap" id="board-wrap">
          <canvas id="game-canvas"></canvas>
        </div>
      `;

      const canvas = document.getElementById('game-canvas');
      st.boardRenderer = new BoardRenderer(canvas, {
        boardSize: boardSize,
        clickMode: st.clickMode,
        onCellClick: (x, y) => {
          const cur = S();
          if (!isControlling(cur)) return;
          const gs = cur.gameState;
          // Swap2 opening: route placements to opening handler
          if (gs && gs.swap2 && gs.swap2.enabled && gs.swap2.openingPhase !== 'play') {
            const RX = global.RenjuOpeningUI;
            if (gs.currentTurn === st.myUser.userId
                && (gs.swap2.openingPhase === 'place3' || gs.swap2.openingPhase === 'place2' || (RX && RX.clickActs(gs.swap2)))) {
              global.RoomClient.emit('game:swap2_place', { x, y });
            }
            return;
          }
          if (gs && gs.status === 'ongoing') {
            // Local pre-check (TODO.md #155 Q1) — cheap, early-exit only,
            // strictly bounded to what the client already authoritatively
            // has (board/currentTurn/status). Not a new validation layer:
            // anything past this (walls, portals, swap2 phase rules) stays
            // server-only and still rejects via the ack rollback path.
            if (gs.board[y] && gs.board[y][x] !== 0) return;
            if (gs.currentTurn !== st.myUser.userId) return;
            // One in-flight move at a time (TODO.md #153): `isMyTurn` in
            // board.js doesn't flip false until gameState.currentTurn changes,
            // which only happens once this move is confirmed — so without this
            // guard a second click during the round trip would start a second
            // optimistic stone and clobber the first one (BoardRenderer only
            // tracks one).
            if (S().boardRenderer && S().boardRenderer.optimisticStone) return;
            sendMove(x, y);
          }
        },
      });

      // rAF-gated: mobile Safari fires several 'resize' events in quick
      // succession while its address bar shows/hides during scroll, and an
      // unthrottled resize() reading window dimensions mid-animation can bake
      // a transient viewport size into the canvas until the next event fires.
      window._boardResizePending = false;
      window._boardResizeHandler = () => {
        if (window._boardResizePending) return;
        window._boardResizePending = true;
        requestAnimationFrame(() => {
          window._boardResizePending = false;
          if (S().boardRenderer) S().boardRenderer.resize();
        });
      };
      window.addEventListener('resize', window._boardResizeHandler);
    }

    if (!st.gameState) {
      st.boardRenderer.setState({
        boardSize, board: Array(boardSize).fill().map(() => Array(boardSize).fill(0)),
        walls: [], portals: [], firstMoveZones: [],
        showZones: false, interactive: false, lastMove: null, myColor: null,
        displayMode: st.boardDisplayMode, moveHistory: [],
      });
      const gc = document.getElementById('game-controls');
      if (gc) { gc.innerHTML = ''; gc.__html = undefined; }
      renderControlPrompt();
      renderMoves();
    } else {
      const myPlayer = st.gameState.players.find(p => p.userId === st.myUser.userId);
      const myColorStr = myPlayer ? myPlayer.color : null;
      const canControl = isControlling(st);

      st.boardRenderer.setState({
        boardSize: st.gameState.boardSize,
        board:     st.gameState.board,
        walls:     st.gameState.walls,
        portals:   st.gameState.portals,
        firstMoveZones: st.gameState.firstMoveZones,
        showZones: st.gameState.walls.length > 0 && st.gameState.moveCount === 0,
        myColor:     myColorStr,
        interactive: !!myColorStr && canControl && st.gameState.status === 'ongoing',
        peek:        !myColorStr || !canControl, // viewers & non-controlling tabs: tap/hover highlights locally, sends nothing
        displayMode: st.boardDisplayMode,
        moveHistory: st.gameState.moveHistory || [],
      });

      if (global.RoomUI && global.RoomUI.renderPlayerCards) global.RoomUI.renderPlayerCards();
      renderMoves();
    }

    requestAnimationFrame(() => {
      if (S().boardRenderer) S().boardRenderer.resize();
    });
  }

  // ── Board state update after move ─────────────────────────────────────────

  /** Renju: the cells Black may not play, shown to Black while it is their turn (the server is the judge) (#425). */
  function forbiddenCells(st, me) {
    const R = global.Renju;
    const rule = st.roomData && st.roomData.settings && st.roomData.settings.winningRule;
    if (!R || rule !== 'renju' || !me || me.color !== 'BLACK') return [];
    if (st.gameState.status !== 'ongoing' || st.gameState.currentTurn !== st.myUser.userId) return [];
    try {
      return R.forbiddenPoints(st.gameState.board.map((r) => r.slice())).map((p) => ({ x: p.x, y: p.y }));
    } catch (_) { return []; }
  }

  function updateBoardState() {
    const st = S();
    if (!st.boardRenderer || !st.gameState) return;

    const myPlayer = st.gameState.players.find(p => p.userId === st.myUser.userId);
    const canControl = isControlling(st);

    let lm = null;
    if (st.gameState.moveHistory && st.gameState.moveHistory.length > 0) {
      const last = st.gameState.moveHistory[st.gameState.moveHistory.length - 1];
      lm = { x: last.x, y: last.y };
    }

    st.boardRenderer.setState({
      board:       st.gameState.board,
      lastMove:    lm,
      isMyTurn:    canControl && st.gameState.currentTurn === st.myUser.userId && st.gameState.status === 'ongoing',
      showZones:   st.gameState.walls.length > 0 && st.gameState.moveCount === 0,
      interactive: !!myPlayer && canControl && st.gameState.status === 'ongoing',
      peek:        !myPlayer || !canControl,
      winLine:     st.gameState.result ? st.gameState.result.winLine : null,
      forbidden:   forbiddenCells(st, myPlayer),
      offers:      [], // Renju opening offers vanish once White picks (#427)
      displayMode: st.boardDisplayMode,
      moveHistory: st.gameState.moveHistory || [],
    });

    renderTimers();
    renderTurnLabel();
    renderGameControls();
    renderMoves();
  }

  // ── Moves tab (#216) ──────────────────────────────────────────────────────
  // Pairs per line (black · white) in edge coordinates (A1 bottom-left), newest highlighted.
  function moveLabel(mv, n) {
    return String.fromCharCode(65 + mv.x) + (n - mv.y);
  }
  // #368 phones: one cell per move, three per row (CSS shows this list instead of the pairs on phones).
  //
  // Both lists are append-only during play, so a move appends one row instead of rebuilding the
  // whole list (perf/play-lag: the full rebuild — one inline SVG per move — reached ~50 ms per move
  // late in a game on a 4×-throttled phone). Anything that is not "exactly one more move on top of
  // what is drawn" (undo, resync, new game, look change) falls back to a full rebuild.
  const movesView = { sig: null, count: 0, last: null };
  const moveKey = (mv) => (mv ? `${mv.x},${mv.y},${mv.color}` : null);

  function renderMovesGridRow(mv, i, n, piece, cur) {
    return `<li${cur ? ' class="moves-grid__cur"' : ''}><em>${i + 1}.</em>${piece(mv.color)}<b>${moveLabel(mv, n)}</b></li>`;
  }
  function renderMovesPairRow(hist, i, n) {
    const a = hist[i], b = hist[i + 1];
    const last = (j) => (j === hist.length - 1 ? ' class="moves__cur"' : '');
    return `<li><span class="moves__n">${i / 2 + 1}</span><span${last(i)}>${moveLabel(a, n)}</span><span${b ? last(i + 1) : ''}>${b ? moveLabel(b, n) : ''}</span></li>`;
  }

  function renderMoves() {
    const el = document.getElementById('moves-list');
    if (!el) return;
    const grid = document.getElementById('moves-grid');
    const st = S();
    const gs = st.gameState;
    const hist = (gs && gs.moveHistory) || [];
    if (!hist.length) {
      const empty = `<li class="moves__empty">${t('room.moves_empty')}</li>`;
      if (grid) grid.innerHTML = empty;
      el.innerHTML = empty;
      movesView.sig = null; movesView.count = 0; movesView.last = null;
      return;
    }
    const n = gs.boardSize;
    // One icon string per colour per render, not one boardPieceSvg() call per move.
    const icons = typeof global.boardPieceSvg === 'function'
      ? { BLACK: global.boardPieceSvg(1, 'moves-grid__pc'), WHITE: global.boardPieceSvg(2, 'moves-grid__pc') }
      : { BLACK: '', WHITE: '' };
    const piece = (c) => (c === 'BLACK' ? icons.BLACK : icons.WHITE);
    const sig = `${n}|${icons.BLACK}|${icons.WHITE}`;
    const k = hist.length;
    const drawnMatches = movesView.sig === sig && movesView.count > 0 && moveKey(hist[movesView.count - 1]) === movesView.last;

    if (drawnMatches && k === movesView.count) return; // nothing new (e.g. a timer-only refresh)

    if (drawnMatches && k === movesView.count + 1) {
      const i = k - 1, mv = hist[i];
      if (grid) {
        const prev = grid.querySelector('.moves-grid__cur');
        if (prev) prev.classList.remove('moves-grid__cur');
        grid.insertAdjacentHTML('beforeend', renderMovesGridRow(mv, i, n, piece, true));
      }
      const prevCur = el.querySelector('.moves__cur');
      if (prevCur) prevCur.classList.remove('moves__cur');
      const lastRow = el.lastElementChild;
      if (i % 2 === 1 && lastRow && lastRow.children[2]) {
        lastRow.children[2].textContent = moveLabel(mv, n); // white fills the open pair
        lastRow.children[2].className = 'moves__cur';
      } else {
        el.insertAdjacentHTML('beforeend', renderMovesPairRow(hist, i, n));
      }
    } else {
      if (grid) grid.innerHTML = hist.map((mv, i) => renderMovesGridRow(mv, i, n, piece, i === k - 1)).join('');
      let html = '';
      for (let i = 0; i < k; i += 2) html += renderMovesPairRow(hist, i, n);
      el.innerHTML = html;
    }
    movesView.sig = sig; movesView.count = k; movesView.last = moveKey(hist[k - 1]);
    scrollMovesToEnd();
  }
  // Reading scrollHeight right after the DOM write forces a synchronous layout of the whole page
  // inside the game:moved handler (~10 ms/move at 4× CPU). In the next frame callback that layout is
  // the one the frame does anyway; one pending scroll per frame.
  let movesScrollPending = false;
  function scrollMovesToEnd() {
    if (movesScrollPending) return;
    movesScrollPending = true;
    requestAnimationFrame(() => {
      movesScrollPending = false;
      const pane = document.getElementById('tab-moves');
      if (pane) pane.scrollTop = pane.scrollHeight;
    });
  }

  // ── Timer rendering ───────────────────────────────────────────────────────

  /**
   * The black/white clock values the UI should paint right now, as a
   * `{ black, white }` pair (TODO.md #155, #165).
   *
   * `st.timerValues` already carries the #165 transit-delay compensation —
   * room-socket.js's tickLocal/applyTimerSync shave it before writing there,
   * so anything reading this helper inherits it for free.
   *
   * On top of that, while our own move is in flight `predictedTurn` overlays
   * the pair: the mover's own clock frozen at its click-time value (the
   * server hasn't flipped `currentTurn` yet, so the real one is still
   * ticking for them), the opponent's counting down live from that same
   * snapshot. Never reads/writes gameState.timerValues itself, so the instant
   * predictedTurn clears the next paint shows the real server numbers again —
   * no separate "restore" needed.
   *
   * Shared verbatim by the desktop turn bar (renderTimers) and the mobile
   * players-strip (RoomUI.updateStripTimers) so the two surfaces of the same
   * feature can never show different numbers (instruction.md #166).
   */
  function effectiveTimerValues() {
    const st = S();
    const pt = st.predictedTurn;
    let black = st.timerValues.black;
    let white = st.timerValues.white;
    if (pt && pt.active && pt.snapshotTimerValues) {
      const elapsed = (Date.now() - pt.switchedAtLocalTs) / 1000;
      if (pt.forColor === 'BLACK') {
        black = Math.max(0, pt.snapshotTimerValues.black - elapsed);
        white = pt.snapshotTimerValues.white;
      } else {
        white = Math.max(0, pt.snapshotTimerValues.white - elapsed);
        black = pt.snapshotTimerValues.black;
      }
    }
    return { black, white };
  }

  /**
   * Which colour the clock/turn UI should treat as "to move" right now —
   * `'BLACK' | 'WHITE' | null` (null = no ongoing game / not resolvable).
   *
   * `predictedTurn` overrides while our move is in flight (TODO.md #155);
   * otherwise it's the authoritative `currentTurn`, with the Swap2-opening
   * placeholder rule (instruction.md §B37) applied the same way renderTimers
   * has always applied it. Shared with the mobile players-strip (#166).
   */
  function effectiveTurnColor() {
    const st = S();
    if (!st.gameState || st.gameState.status !== 'ongoing') return null;

    const pt = st.predictedTurn;
    if (pt && pt.active) return pt.forColor;

    const swap2 = st.gameState.swap2;
    if (swap2 && swap2.enabled && !swap2.colorsAssigned) {
      return st.gameState.currentTurn === swap2.firstPlayerId ? 'BLACK' : 'WHITE';
    }
    const blackP = st.gameState.players.find(p => p.color === 'BLACK');
    return st.gameState.currentTurn === (blackP ? blackP.userId : null) ? 'BLACK' : 'WHITE';
  }

  // Clocks are painted on the player cards (#216). The tick path is unchanged:
  // room-socket.js tickLocal → GameUI.renderTimers → RoomUI.updateCardClocks.
  function renderTimers() {
    if (global.RoomUI && typeof global.RoomUI.updateCardClocks === 'function') {
      global.RoomUI.updateCardClocks();
    }
  }

  // ── Turn label ────────────────────────────────────────────────────────────

  function renderTurnLabel() {
    const st = S();
    const el = document.getElementById('turn-label');
    if (!el || !st.gameState) return;

    if (st.gameState.status !== 'ongoing') {
      el.textContent = t('game.finished');
      el.classList.remove('game-info__turn--mine');
      return;
    }

    // predictedTurn is only ever set by our own sendMove(), so while it's
    // active it is by definition never our turn — this is the mover's own
    // screen the instant after they moved (TODO.md #155). Keeps this label
    // in sync with the turn-bar highlight in renderTimers() above instead of
    // contradicting it for one RTT.
    const pt = st.predictedTurn;
    const isMyTurn = (pt && pt.active) ? false : st.gameState.currentTurn === st.myUser.userId;
    el.textContent = isMyTurn ? t('game.your_turn') : t('game.opponent_turn');
    el.classList.toggle('game-info__turn--mine', isMyTurn);
  }

  // ── Action tiles (#216) ───────────────────────────────────────────────────
  // Equal tiles, one short label each: Lùi · Xin time (friendly games only —
  // the server refuses them when rated, FRIENDLY_ONLY) · Cầu hoà · Đầu hàng.
  // Draw and resign take two taps: the first arms the tile and shows a 3 s
  // countdown toast; a second tap inside it sends. #game-controls is empty
  // outside your own ongoing game (hidden by CSS), and the board is re-fit
  // whenever that flips because the rail/column height changes.
  const CONFIRM_MS = 3000;
  let armed = null;          // { action: 'resign'|'draw', until }
  let armedTimer = null;

  function tile(action, icon, labelKey, attrs = '') {
    const isArmed = armed && armed.action === action;
    return `<button class="act${isArmed ? ' act--confirm' : ''}" type="button" data-action="${action}" ${attrs}>
      <svg class="icon" aria-hidden="true"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-${icon}"></use></svg>
      <span>${isArmed ? t('room.btn_confirm') : t(labelKey)}</span>
    </button>`;
  }

  function renderGameControls() {
    const st = S();
    const el = document.getElementById('game-controls');
    if (!el) return;

    const myPlayer = st.gameState ? st.gameState.players.find(p => p.userId === st.myUser.userId) : null;
    renderControlPrompt();

    if (!st.gameState || st.gameState.status !== 'ongoing' || !myPlayer || !isControlling(st)) {
      disarm(false);
      renderDrawPrompt();
      renderTimePrompt();
      renderUndoPrompt();
      setControlsHtml(el, '');
      return;
    }

    const friendly = st.gameState.rated !== true;
    const timeTitle = escAttr(t('game.btn_time'));
    const undoTitle = escAttr(t('game.btn_undo'));
    const html =
      (friendly ? tile('doUndoRequest', 'arrow-counter-clockwise', 'room.act_undo',
        `title="${undoTitle}" ${st.undoOfferPending ? 'disabled' : ''}`) : '') +
      (friendly ? tile('doRequestTime', 'hourglass', 'room.act_time',
        `title="${timeTitle}" ${st.timeRequestPending ? 'disabled' : ''}`) : '') +
      tile('doDrawOffer', 'handshake', 'room.act_draw', st.drawOfferPending ? 'disabled' : '') +
      tile('doResign', 'flag', 'room.act_resign');

    renderDrawPrompt();
    renderTimePrompt();
    renderUndoPrompt();
    renderConfirmPrompt();
    setControlsHtml(el, html);
  }

  /**
   * Write #game-controls and re-fit the board — only when the markup actually changed. This runs
   * on every move; rebuilding identical buttons and forcing a resize() (a synchronous re-layout
   * plus a second full board redraw) per move was a measured per-move cost (perf/play-lag) and the
   * same per-move resize #90 removed from the tournament page. The board only needs re-fitting
   * when the controls row changes height (empty ↔ buttons, swap2 ↔ normal).
   */
  function setControlsHtml(el, html) {
    if (el.__html === html) return; // other writers (initBoard, renderSwap2) reset __html
    el.innerHTML = html;
    el.__html = html;
    requestAnimationFrame(() => { if (S().boardRenderer) S().boardRenderer.resize(); });
  }

  function escAttr(str) { return _esc(str).replace(/"/g, '&quot;'); }

  function disarm(rerender = true) {
    armed = null;
    if (armedTimer) { clearInterval(armedTimer); armedTimer = null; }
    if (rerender) renderGameControls();
    else renderConfirmPrompt();
  }

  // First tap arms, second tap inside CONFIRM_MS returns true (send).
  function confirmTap(action) {
    if (armed && armed.action === action && Date.now() < armed.until) {
      disarm();
      return true;
    }
    if (armedTimer) clearInterval(armedTimer);
    armed = { action, until: Date.now() + CONFIRM_MS };
    armedTimer = setInterval(() => {
      if (!armed || Date.now() >= armed.until) disarm();
      else renderConfirmPrompt();
    }, 250);
    renderGameControls();
    return false;
  }

  function renderConfirmPrompt() {
    const el = document.getElementById('confirm-prompt-area');
    if (!el) return;
    if (!armed) { el.innerHTML = ''; return; }
    const left = Math.max(0, armed.until - Date.now());
    const key = armed.action === 'doResign' ? 'room.confirm_resign' : 'room.confirm_draw';
    const icon = armed.action === 'doResign' ? 'flag' : 'handshake';
    el.innerHTML = gtoast(icon, t(key), {
      danger: armed.action === 'doResign',
      count: `${Math.ceil(left / 1000)}s`,
      pct: (left / CONFIRM_MS) * 100,
    });
  }

  // One toast row: icon, one line of text, optional countdown, optional buttons.
  function gtoast(icon, text, { danger = false, count = '', pct = null, actions = '' } = {}) {
    return `<div class="gtoast${danger ? ' gtoast--danger' : ''}" role="alert">
      <svg class="icon" aria-hidden="true"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-${icon}"></use></svg>
      <span class="gtoast__t">${text}</span>
      ${count ? `<b class="gtoast__n">${count}</b>` : ''}
      ${actions}
      ${pct !== null ? `<i class="gtoast__bar" style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></i>` : ''}
    </div>`;
  }

  function answerButtons(acceptAction, declineAction) {
    return `<button class="gtoast__btn gtoast__btn--ok" type="button" data-action="${acceptAction}" title="${escAttr(t('game.btn_accept'))}" aria-label="${escAttr(t('game.btn_accept'))}"><svg class="icon" aria-hidden="true"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-check"></use></svg></button>
      <button class="gtoast__btn" type="button" data-action="${declineAction}" title="${escAttr(t('game.btn_decline'))}" aria-label="${escAttr(t('game.btn_decline'))}"><svg class="icon" aria-hidden="true"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-x"></use></svg></button>`;
  }

  // ── Swap2 opening UI ──────────────────────────────────────────────────────

  function renderSwap2() {
    const st = S();
    if (!st.boardRenderer || !st.gameState || !st.gameState.swap2) return;

    const canControl = isControlling(st);
    const mine   = canControl && (st.gameState.currentTurn === st.myUser.userId);
    const phase  = st.gameState.swap2.openingPhase;
    // Renju Taraguchi-10 / Yamaguchi (#427): the step comes from swap2 itself (reconnect-safe).
    const RX = global.RenjuOpeningUI;
    const rx = !!(RX && RX.active(st.gameState.swap2));
    const placing = rx ? RX.clickActs(st.gameState.swap2) : (phase === 'place3' || phase === 'place2');

    let previewColor = null;
    if (rx) previewColor = RX.previewColor(st.gameState.swap2);
    else if (st.gameState._nextColor === 'BLACK') previewColor = 'BLACK';
    else if (st.gameState._nextColor === 'WHITE') previewColor = 'WHITE';
    const zone = rx ? RX.zoneCells(st.gameState.boardSize, st.gameState.swap2.zone) : [];

    st.boardRenderer.setState({
      board:       st.gameState.board,
      interactive: mine && placing,
      isMyTurn:    mine && placing,
      peek:        !canControl,
      myColor:     previewColor,
      lastMove:    st.gameState._lastStone || null,
      firstMoveZones: rx ? zone : st.gameState.firstMoveZones,
      showZones:   zone.length > 1, // the centre point alone needs no highlight
      offers:      rx ? (st.gameState.swap2.offers || []) : [],
      winLine:     null,
      displayMode: st.boardDisplayMode,
      moveHistory: st.gameState.moveHistory || [],
    });

    // Timer runs throughout the opening (instruction.md §B37) — keep the
    // turn bar visible instead of hiding it, and label the two slots by
    // firstPlayerId/secondPlayerId since `player.color` is still null.
    if (global.RoomUI && global.RoomUI.renderPlayerCards) global.RoomUI.renderPlayerCards();
    renderTimers();

    renderControlPrompt();
    renderDrawPrompt();
    renderTimePrompt();
    renderUndoPrompt();

    const el = document.getElementById('game-controls');
    if (!el) return;

    if (!canControl) {
      el.innerHTML = '';
      el.__html = undefined;
      requestAnimationFrame(() => { if (S().boardRenderer) S().boardRenderer.resize(); });
      return;
    }

    const isSecond = st.gameState.swap2.secondPlayerId === st.myUser.userId;
    const isFirst  = st.gameState.swap2.firstPlayerId  === st.myUser.userId;

    let html = '';
    if (rx) {
      html = RX.controlsHtml(st.gameState.swap2, { mine, userId: st.myUser.userId, t });
    } else if (placing && mine) {
      html = `<div class="swap2-hint">${t('game.swap2_place_title')}</div>`;
    } else if (placing && !mine) {
      html = `<div class="swap2-hint">${t('game.swap2_opponent_placing')}</div>`;
    } else if (phase === 'p2choice' && isSecond) {
      html = `
        <div class="swap2-choice">
          <button class="btn-game" data-action="swap2Choose" data-arg="white">${t('game.swap2_go_white')}</button>
          <button class="btn-game" data-action="swap2Choose" data-arg="black">${t('game.swap2_go_black')}</button>
          <button class="btn-game" data-action="swap2Choose" data-arg="place">${t('game.swap2_place_two_more')}</button>
        </div>`;
    } else if (phase === 'p2choice' && !isSecond) {
      html = `<div class="swap2-hint">${t('game.swap2_opponent_choosing')}</div>`;
    } else if (phase === 'p1choice' && isFirst) {
      html = `
        <div class="swap2-choice">
          <button class="btn-game" data-action="swap2Choose" data-arg="black">${t('game.swap2_choose_black')}</button>
          <button class="btn-game" data-action="swap2Choose" data-arg="white">${t('game.swap2_choose_white')}</button>
        </div>`;
    } else if (phase === 'p1choice' && !isFirst) {
      html = `<div class="swap2-hint">${t('game.swap2_opponent_choosing_color')}</div>`;
    }
    // Undo is available to either player throughout the opening, regardless
    // of whose turn it is to place/choose (TODO.md #128) — appended after
    // the phase-specific hint/buttons above, not a replacement for them.
    // Wrapped in its own full-width row: #game-controls is a non-wrapping
    // flex row on desktop, and .swap2-hint/.swap2-choice above already
    // claim width:100% of it, so the undo button needs its own row rather
    // than fighting them for space on the same one.
    if (st.gameState.rated !== true) {
      html += `<div class="swap2-undo-row">${tile('doUndoRequest', 'arrow-counter-clockwise', 'room.act_undo',
        `title="${escAttr(t('game.btn_undo'))}" ${st.undoOfferPending ? 'disabled' : ''}`)}</div>`;
    }
    el.innerHTML = html;
    el.__html = undefined; // the next renderGameControls() must rewrite, not skip
    // Same empty/populated-height concern as renderGameControls() above —
    // swap2 also writes directly into #game-controls.
    requestAnimationFrame(() => { if (S().boardRenderer) S().boardRenderer.resize(); });
  }

  // ── Requests as toasts (#216) ─────────────────────────────────────────────
  // Over the top of the rail panel, never over the board/clocks/actions. The
  // opponent's request carries ✓ / ✕; your own pending request is one quiet line.

  function renderRequest(areaId, pending, icon, offerKey, offerVars, acceptAction, declineAction, waitingKey) {
    const st = S();
    const el = document.getElementById(areaId);
    if (!el) return;
    if (!pending || !st.gameState || st.gameState.status !== 'ongoing') { el.innerHTML = ''; return; }
    if (pending.from === st.myUser.userId) {
      el.innerHTML = gtoast(icon, t(waitingKey));
      return;
    }
    el.innerHTML = gtoast(icon, t(offerKey, offerVars), {
      actions: isControlling(st) ? answerButtons(acceptAction, declineAction) : '',
    });
  }

  /** F573: view-only banner + "Play here" takeover button when another tab controls this game. */
  function renderControlPrompt() {
    const st = S();
    const el = document.getElementById('control-prompt-area');
    if (!el) return;
    const gs = st.gameState;
    const myPlayer = gs && st.myUser ? gs.players.find(p => p.userId === st.myUser.userId) : null;
    const activeGame = gs && (gs.status === 'ongoing' || gs.status === 'interrupted');
    if (!myPlayer || !activeGame || isControlling(st)) {
      el.innerHTML = '';
      return;
    }
    const btn = `<button class="gtoast__btn gtoast__btn--ok gtoast__btn--text" type="button" data-action="takeControl">${_esc(t('room.btn_play_here'))}</button>`;
    el.innerHTML = gtoast('eye', _esc(t('room.view_only_tab')), { actions: btn });
  }

  function renderDrawPrompt() {
    const p = S().drawOfferPending;
    renderRequest('draw-prompt-area', p, 'handshake', 'game.draw_offer',
      { name: _esc((p && p.fromName) || t('game.opponent_generic')) }, 'doDrawAccept', 'doDrawDecline', 'game.draw_waiting');
  }

  function renderTimePrompt() {
    const p = S().timeRequestPending;
    renderRequest('time-prompt-area', p, 'hourglass', 'game.time_offer',
      { name: _esc((p && p.fromName) || ''), bonus: (p && p.bonus) || 10 }, 'doTimeAccept', 'doTimeDecline', 'game.time_waiting');
  }

  function renderUndoPrompt() {
    const p = S().undoOfferPending;
    renderRequest('undo-prompt-area', p, 'arrow-counter-clockwise', 'game.undo_offer',
      { name: _esc((p && p.fromName) || t('game.opponent_generic')) }, 'doUndoAccept', 'doUndoDecline', 'game.undo_waiting');
  }

  // ── Escape helper ─────────────────────────────────────────────────────────
  function _esc(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // ── Game action handlers (global onclick shims) ───────────────────────────

  // Two-tap confirm instead of a blocking confirm() dialog (#216).
  global.doResign = function() {
    if (confirmTap('doResign')) global.RoomClient.emit('game:resign');
  };
  global.doDrawOffer = function() {
    if (S().drawOfferPending) return;
    if (confirmTap('doDrawOffer')) global.RoomClient.emit('game:draw_offer');
  };
  global.doDrawAccept  = () => global.RoomClient.emit('game:draw_accept');
  global.doDrawDecline = () => global.RoomClient.emit('game:draw_decline');
  global.doRequestTime = () => { if (!S().timeRequestPending) global.RoomClient.emit('game:request_time'); };
  global.doTimeAccept  = () => global.RoomClient.emit('game:time_accept');
  global.doTimeDecline = () => global.RoomClient.emit('game:time_decline');
  global.doUndoRequest = () => { if (!S().undoOfferPending) global.RoomClient.emit('game:undo_request'); };
  global.doUndoAccept  = () => global.RoomClient.emit('game:undo_accept');
  global.doUndoDecline = () => global.RoomClient.emit('game:undo_decline');
  global.swap2Choose   = (c) => global.RoomClient.emit('game:swap2_choice', { choice: c });
  global.takeControl   = () => {
    const r = S().roomData;
    if (r && r.roomId) global.RoomClient.emit('room:take_control', { roomId: r.roomId });
  };
  // Yamaguchi: the first player declares how many 5th moves they will offer (#427).
  global.rxDeclare     = () => {
    const sel = document.querySelector('#game-controls .rx-declare-n');
    const n = sel ? parseInt(sel.value, 10) : NaN;
    if (n >= 1) global.RoomClient.emit('game:swap2_choice', { choice: 'declare', n });
  };

  // ── Lang change listener ──────────────────────────────────────────────────
  // Swap2/draw/time/undo prompts are built as raw innerHTML strings (not
  // data-i18n), so applyI18n() alone can't re-translate them — re-run their
  // render functions on language switch instead.
  window.addEventListener('langchange', () => {
    const st = S();
    if (!st.gameState) return;
    renderSwap2();
    renderGameControls();
    renderControlPrompt();
  });

  // ── Public API ────────────────────────────────────────────────────────────
  global.GameUI = {
    initBoard,
    // Exported for its regression test (TODO.md #152); the board's own click
    // handler calls the local binding directly.
    sendMove,
    setTurnBarVisible,
    updateBoardState,
    renderTimers,
    // Shared with RoomUI.updateStripTimers so the mobile players-strip applies
    // the exact same predictedTurn overlay + transit compensation (#155/#166).
    effectiveTimerValues,
    effectiveTurnColor,
    renderTurnLabel,
    renderGameControls,
    renderControlPrompt,
    renderSwap2,
    renderMoves,
    renderDrawPrompt,
    renderTimePrompt,
    renderUndoPrompt,
  };

})(window);
