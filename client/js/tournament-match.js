'use strict';

/**
 * tournament-match.js — Tournament match-play page (client/tournament-match.html).
 *
 * Wires the Phase 6 mockup's match screen to the real Phase 4 gameplay
 * events (server/socket/handlers/TournamentMatchHandler.js). See TODO.md #48
 * / instruction.md B48.
 *
 * Deliberately does NOT reuse client/js/game-ui.js — that file is coupled
 * throughout to `window.RoomState`/`window.RoomClient`. Reusing it would mean
 * stripping out more than would be reused, so draw-offer/bonus-time-request
 * UI (TODO.md #57) got its own small port here instead of a shared module —
 * same CSS classes and i18n keys as game-ui.js's version, different plumbing.
 * client/js/board.js's `BoardRenderer`, however, is a clean, self-contained
 * canvas renderer with no such coupling, so it IS reused directly.
 *
 * The timer countdown logic (applyTimerSync/tickLocal) is a deliberate,
 * small port of the same pattern in room-socket.js — same reasoning: the
 * algorithm (count down locally between syncs, using a server/client clock
 * offset) is generic, but the surrounding state (`RoomState`) is not
 * something this page has or should have.
 *
 * Manual test checklist:
 *   [ ] Direct navigation to the URL (not just via "Vào trận") loads the
 *       current board state via tmatch:subscribe
 *   [ ] Moves render immediately for both players; timer counts down locally
 *       between server syncs
 *   [ ] Swap2 opening (if the tournament's ruleSet enables it) renders the
 *       placement/choice banner correctly
 *   [ ] Resign asks for confirmation; only shown to participants
 *   [ ] Draw offer/accept/decline works between the two participants
 *       (TODO.md #57); the offering player sees a "waiting" state
 *   [ ] Bonus-time request auto-grants up to config.TIME_REQUEST_FREE times,
 *       then requires opponent accept/decline; limit resets each new game
 *       in a series
 *   [ ] tmatch:ended shows the result overlay with a link back to the
 *       tournament detail page
 *   [ ] A spectator (non-participant) can watch but sees no action buttons
 */

(function authGuard() {
  // See lobby.js — optimistic only (TODO.md #68); the socket handshake is the
  // real check, since an HttpOnly cookie is unreadable from here.
  window.GvnSession.requireAuth();
})();

const client = new SocketClient();
// #434: no transport drop (leaving stuck long-polling) while I play this match's ongoing game.
client.quietReconnectOk = () => SocketClient.seatIsQuiet({ gameState, mySlot: myPlayer() ? 1 : null });

const params = new URLSearchParams(window.location.search);
const tournamentId = params.get('tournamentId');
const pairingId = params.get('pairingId');
if (!tournamentId || !pairingId) window.location.replace('index.html');

const backToTournamentLink = document.getElementById('back-to-tournament');
backToTournamentLink.href = `tournament.html?id=${encodeURIComponent(tournamentId)}`;
const resultBackLink = document.getElementById('match-result-back');
resultBackLink.href = `tournament.html?id=${encodeURIComponent(tournamentId)}`;

// #561 auto-queue: the next match is often assigned the instant this one ends. A player of this
// match stays here and sees it on the result overlay (planning.md "chained assignment") instead
// of being pulled away mid-result; spectators are redirected as on any other page.
let nextAssignment = null;
function renderNextAssignment() {
  if (!nextAssignment) return;
  const a = nextAssignment;
  let note = document.getElementById('match-result-next');
  if (!note) {
    note = document.createElement('div');
    note.id = 'match-result-next';
    note.className = 'match-result-card__sub';
    resultBackLink.before(note);
  }
  note.textContent = t('tmatch.next_match', { name: a.opponentName || '—' });
  resultBackLink.href = `tournament.html?id=${encodeURIComponent(a.tournamentId)}&ready=${encodeURIComponent(a.pairingId)}`;
  resultBackLink.textContent = t('tmatch.go_next_match');
}
if (window.SocketClient) {
  window.SocketClient.assignmentHandler = (a) => {
    if (!a || a.pairingId === pairingId || !myPlayer()) return false;
    nextAssignment = a;
    renderNextAssignment();
    return true;
  };
}

// TODO.md #62: locked while the pairing is still undecided (mid-game or
// waiting on series check-in) — released once a final result overlay shows
// (single-game pairing decided, or series decided). Prevents a player from
// wandering off mid-series the way the old "back to tournament to check in"
// link on the between-games overlay used to require. Only ever locked for
// the two actual players (see the `myPlayer()`-gated call sites below) —
// spectators/guests watching are never locked (TODO.md #88). No default lock
// here at module load: `myPlayer()` needs `gameState`, which only arrives
// with the first `tmatch:init` below, so that handler is the first point
// that can tell player and spectator apart.
function setLeaveLocked(locked) {
  backToTournamentLink.classList.toggle('detail-back--disabled', locked);
  backToTournamentLink.setAttribute('aria-disabled', locked ? 'true' : 'false');
}
backToTournamentLink.addEventListener('click', (e) => {
  if (backToTournamentLink.classList.contains('detail-back--disabled')) e.preventDefault();
});

// ── Element refs ─────────────────────────────────────────────────────────
const statusBanner = document.getElementById('status-banner');
const matchTitleEl = document.getElementById('match-title');
const matchMetaEl = document.getElementById('match-meta');
const swap2BannerSlot = document.getElementById('swap2-banner-slot');
const matchActionsEl = document.getElementById('match-actions');
const btnResign = document.getElementById('btn-resign');
const btnDraw = document.getElementById('btn-draw');
const moveListEl = document.getElementById('moves-list');
const moveGridEl = document.getElementById('moves-grid');
const resultOverlay = document.getElementById('match-result-overlay');

// Live view of the session identity (TODO.md #68).
//
// Deliberately an object of getters rather than a snapshot: identity now
// arrives from the server as `session:me` shortly AFTER this module runs, so
// a value captured here would be null on the first load following the
// migration and would never update. Every `userInfo.userId` / `.displayName`
// read below therefore stays live, with no re-assignment plumbing. Use
// `userInfo.signedIn` where the old code tested the snapshot for truthiness —
// this object itself is always truthy.
const userInfo = {
  get signedIn()    { return !!window.GvnSession.getUser(); },
  get userId()      { const u = window.GvnSession.getUser(); return u ? u.userId : null; },
  get displayName() { const u = window.GvnSession.getUser(); return u ? u.displayName : ''; },
  get isGuest()     { const u = window.GvnSession.getUser(); return !!(u && u.isGuest); },
};
client.bindStatusBanner(statusBanner);

// ── Local game state (built from tmatch:init, patched by tmatch:moved/etc.) ─
let gameState = null;    // GameEngine.serialize() shape, plus _lastStone/_nextColor scratch fields
let boardRenderer = null;
let myColor = null;      // 'BLACK' | 'WHITE' | null (spectator)
let isControlling = true; // F573: only one tab of this session controls the match; sibling tabs are view-only
let seriesInfo = null;   // { seriesMode, gameIndex, seriesScore, seriesGameCount, seriesTargetScore, seriesMargin } | null (TODO.md #50)
let drawOfferPending = null;   // { from, fromName } | null (TODO.md #57)

function myPlayer() {
  return gameState ? gameState.players.find((p) => p.userId === userInfo.userId) : null;
}

client.emit('tmatch:subscribe', { tournamentId, pairingId });
// #472: ask again after every reconnect. A server restart drops the live match
// (pairing replays from Ready); the answer is then NO_ACTIVE_MATCH → leave below.
client.onReconnect(() => client.emit('tmatch:subscribe', { tournamentId, pairingId }));

client.on('tmatch:error', (data) => {
  alert(data.code ? t('err.' + data.code.toLowerCase()) : data.message);
  if (data.code === 'NO_ACTIVE_MATCH') window.location.href = `tournament.html?id=${encodeURIComponent(tournamentId)}`;
});

client.on('tmatch:control', (data) => {
  if (!data || (data.pairingId && data.pairingId !== pairingId)) return;
  isControlling = data.controlling !== false;
  if (!isControlling) clearOptimisticStone();
  renderControlPrompt();
  if (gameState) {
    const mp = myPlayer();
    setLeaveLocked(!!mp && isControlling && gameState.status !== 'finished');
    matchActionsEl.style.display = (mp && gameState.status === 'ongoing' && isControlling) ? '' : 'none';
    renderDrawPrompt();
    renderSwap2Banner();
    if (gameState.swap2 && gameState.swap2.enabled && gameState.swap2.openingPhase !== 'play') {
      renderSwap2Board();
    } else {
      updateBoardState();
    }
  }
});

client.on('tmatch:init', (data) => {
  if (data.pairingId !== pairingId) return;
  gameState = data;
  seriesInfo = data.series || null;
  const mp = myPlayer();
  myColor = mp ? mp.color : null;
  setLeaveLocked(!!mp && isControlling); // pairing active again, controlling player only (TODO.md #88, F573) — see showResultOverlay for the release point

  // A new game just (re)started (initial start, reconnect, or the next game
  // in a series) — any draw prompt from a PREVIOUS game no longer applies.
  drawOfferPending = null;

  clearOptimisticStone(); // the board is rebuilt from the server's state
  hideSeriesTransition(); // the next game just started — clear any "waiting for next game" state

  // #566: a reload / late spectator during a pause learns who is away (the clock in timerSync is stopped).
  awayPlayers.clear();
  for (const d of data.disconnected || []) markAway(d.playerId, d.playerName, d.secondsLeft);
  renderAwayPrompt();
  if (awayPlayers.size && gameState.status === 'ongoing') gameState.status = 'interrupted';

  initBoard();
  applyTimerSync(data.timerSync);
  renderHeader();
  renderSwap2Banner();
  renderMoveList();
  updateBoardState();
  // Reconnect mid-opening: draw the opening step (zone, offers, preview) over the plain board (#427).
  if (gameState.swap2 && gameState.swap2.enabled && gameState.swap2.openingPhase !== 'play') renderSwap2Board();

  matchActionsEl.style.display = (mp && isControlling) ? '' : 'none';
  renderControlPrompt();
  renderDrawPrompt();
});

// ── Moves: same path as the room (#560) ────────────────────────────────────
// Out: positional `tmatch:move2` [x, y, moveId, pairingId] with an ack. The stone is drawn at once as an
// overlay (BoardRenderer.optimisticStone — never written into gameState, so clearing it IS the rollback).
// Ack timeout → resend once with the same moveId (server replays instead of moving twice) → re-subscribe.
// In: `tmatch:moved2` (MovedCodec, same frame as the room's game:moved2); a moveCount gap → re-subscribe.
const MOVE_ACK_TIMEOUT_MS = 5000;

function newMoveId() {
  let id = '';
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
    for (const v of window.crypto.getRandomValues(new Uint8Array(8))) id += (v % 36).toString(36);
    return id;
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// Room parity (game-ui.js moveNotice): a one-line system note in the match chat, no modal.
function moveNotice(text) {
  const el = document.getElementById('chat-messages');
  if (!el) return;
  const div = document.createElement('div');
  div.className = 'chat-msg chat-msg--system';
  div.textContent = text;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
}

function clearOptimisticStone() {
  if (boardRenderer && boardRenderer.optimisticStone) boardRenderer.setOptimisticStone(null);
}

function resubscribe() {
  client.emit('tmatch:subscribe', { tournamentId, pairingId });
}

function sendMove(x, y) {
  const moveId = newMoveId();
  if (boardRenderer && myColor) {
    boardRenderer.setOptimisticStone({ x, y, color: myColor });
    if (window.audioManager) window.audioManager.playMoveSound(false); // our own move, immediately
  }
  const attempt = (isRetry) => {
    client.emitAck('tmatch:move2', [x, y, moveId, pairingId], MOVE_ACK_TIMEOUT_MS, (err, res) => {
      if (err) {
        if (!gameState || gameState.status !== 'ongoing') return; // the move may have ended the game
        if (!isRetry) { moveNotice(t('room.move_retrying')); attempt(true); return; }
        moveNotice(t('room.move_failed'));
        resubscribe(); // tmatch:init rebuilds the board and clears the overlay
        return;
      }
      if (res && res.error) {
        // A refusal the click guard could not foresee (walls, renju forbidden, a race): roll back and
        // say it quietly in the chat, as the room does — never a blocking alert mid-game.
        clearOptimisticStone();
        moveNotice(`⚠ ${res.code ? t('err.' + res.code.toLowerCase()) : res.error}`);
      }
    });
  };
  attempt(false);
}

client.on('tmatch:moved2', (arr) => {
  if (!gameState) return;
  const data = window.MovedCodec.decode(arr, gameState.players);
  if (data.moveCount <= gameState.moveCount) return; // a replay of a move we already have
  if (data.moveCount !== gameState.moveCount + 1) { resubscribe(); return; } // missed one: ask for the whole state

  clearOptimisticStone();
  const colorVal = data.color === 'BLACK' ? 1 : 2;
  gameState.board[data.y][data.x] = colorVal;
  gameState.currentTurn = data.nextTurn;
  gameState.moveCount = data.moveCount;
  if (!gameState.moveHistory) gameState.moveHistory = [];
  gameState.moveHistory.push({ x: data.x, y: data.y, color: data.color, timestamp: Date.now() });
  if (data.timer) timerValues = data.timer;
  if (data.timerSync) applyTimerSync(data.timerSync);
  if (data.gameOver) gameState.status = 'finished';
  if (data.result) gameState.result = data.result;

  // The mover already heard their own sound when they clicked.
  if (window.audioManager && isControlling) {
    const mp = myPlayer();
    if (!mp || mp.color !== data.color) window.audioManager.playMoveSound(true);
  }

  updateBoardState();
  appendMoveToList(gameState.moveHistory.length - 1);
});

client.on('tmatch:swap2_state', (data) => {
  if (!gameState || data.pairingId !== pairingId) return;
  gameState.board = data.board;
  gameState.moveCount = data.moveCount;
  gameState.moveHistory = data.moveHistory;
  gameState.currentTurn = data.currentTurn;
  gameState.swap2.openingPhase = data.openingPhase;
  Object.assign(gameState.swap2, data.swap2);
  gameState._lastStone = data.lastStone;
  gameState._nextColor = data.nextColor;
  // The opening assigns colours when it ends; without them White could not play move 6 and
  // Black never saw Renju forbidden points (B428). Older servers sent no players.
  if (data.players) {
    gameState.players = data.players;
    const mp = myPlayer();
    myColor = mp ? mp.color : null;
  }

  if (data.openingPhase === 'play') {
    updateBoardState();
    renderHeader();
  } else {
    renderSwap2Board();
  }
  renderSwap2Banner();
  renderMoveList();
});

// ── Disconnect grace (#566, room parity with room-socket.js game:interrupted / game:resumed) ──────────
// The server stops the clock while a seated player has no socket; the board stays locked until every
// player is back. Same strings as the room.
const awayPlayers = new Map(); // playerId -> toast text

// The chat line alone is invisible on a phone (sheet closed): a toast stays up while someone is away.
function renderAwayPrompt() {
  const el = document.getElementById('away-prompt-area');
  if (el) el.innerHTML = [...awayPlayers.values()].map((text) => toast('warning', escapeHtml(text))).join('');
}

function markAway(playerId, playerName, seconds) {
  const text = t('room.disconnected', { name: playerName, seconds });
  awayPlayers.set(playerId, text);
  appendSystemLine(text);
}

function applyAway() {
  renderAwayPrompt();
  if (!gameState || gameState.status === 'finished') return;
  gameState.status = awayPlayers.size ? 'interrupted' : 'ongoing';
  renderTimers();
  updateBoardState();
}

client.on('tmatch:interrupted', (data) => {
  if (data.pairingId !== pairingId) return;
  markAway(data.playerId, data.playerName, data.secondsLeft);
  applyTimerSync(data.timerSync);
  applyAway();
});

// Only the others get this; the returning socket gets tmatch:init (already resumed).
client.on('tmatch:resumed', (data) => {
  if (data.pairingId !== pairingId) return;
  awayPlayers.delete(data.playerId);
  if (data.playerId !== userInfo.userId) {
    // #387: "Đối thủ" only fits the other player; a viewer gets the name.
    if (awayPlayers.size) appendSystemLine(t('sys.player_reconnected_waiting', { name: data.playerName }));
    else if (myPlayer()) appendSystemLine(t('room.reconnected'));
    else appendSystemLine(t('sys.player_reconnected_resumed', { name: data.playerName }));
  }
  applyTimerSync(data.timerSync);
  applyAway();
});

client.on('tmatch:timer_sync', (data) => {
  if (data.pairingId !== pairingId) return;
  applyTimerSync(data);
});

client.on('tmatch:ended', (data) => {
  if (data.pairingId !== pairingId) return;
  stopLocalTimer();
  awayPlayers.clear(); // #566: the game is over, the "waiting for X" toast goes with it
  renderAwayPrompt();

  // The whole tournament was cancelled by the organizer mid-match (TODO.md
  // #59) — not a normal game outcome, so skip the win/loss/draw overlay
  // entirely and redirect straight back, same pattern as the NO_ACTIVE_MATCH
  // error above.
  if (data.result && (data.result.reason === 'tournament_cancelled' || data.result.reason === 'player_withdrawn')) {
    alert(t(data.result.reason === 'player_withdrawn' ? 'tmatch.player_withdrawn_message' : 'tmatch.tournament_cancelled_message'));
    window.location.href = `tournament.html?id=${encodeURIComponent(tournamentId)}`;
    return;
  }

  if (gameState) { gameState.status = 'finished'; gameState.result = data.result; }
  matchActionsEl.style.display = 'none';
  drawOfferPending = null;

  // Win/lose sound cue, participants only — same trigger as
  // room-socket.js's game:ended handler (TODO.md #74).
  if (window.audioManager && isControlling && myPlayer() && data.result && data.result.winner !== 'draw') {
    if (data.result.winner === userInfo.userId) window.audioManager.playWinSound();
    else window.audioManager.playLoseSound();
  }
  renderControlPrompt();
  renderDrawPrompt();

  if (data.series) {
    seriesInfo = { ...seriesInfo, scores: data.series.scores, absenceUntil: data.series.absenceUntil || null };
    renderScorePanel(seriesInfo.seriesMode && seriesInfo.seriesMode !== 'single');
  }

  // A game inside an unfinished series (TODO.md #50) ends differently from
  // the whole pairing: show a lighter "waiting for next game" transition
  // instead of the final result overlay + "back to tournament" link — the
  // next game's tmatch:init (already inbound, since the match room stays
  // joined — see TournamentMatchHandler.js's _endMatch) clears it again.
  if (data.series && data.series.seriesComplete === false) {
    showSeriesTransition(data.result);
  } else if (seriesInfo && seriesInfo.seriesMode && seriesInfo.seriesMode !== 'single') {
    // The PAIRING's overall winner can differ from who won this last
    // individual game (e.g. a series that ties 1-1 after 2 games) —
    // data.result is only ever this game's outcome, so a decided multi-game
    // series must show its OWN winner/draw, not the last game's.
    showResultOverlay(data.result, {
      winnerUserId: data.series.seriesWinnerUserId,
      isDraw: data.series.seriesIsDraw,
    });
  } else {
    showResultOverlay(data.result);
  }
});

// ── Board ────────────────────────────────────────────────────────────────

// Board display style (Giấy/Paper vs Đá/Stone) — persists across pages via
// the shared 'play3cr_board_display' localStorage key (room-ui.js:618) —
// read it here instead of leaving BoardRenderer on its hardcoded 'paper'
// default, same root cause as TODO.md #55's click-mode fix (initBoard()
// never read a saved setting at all).
//
// TODO.md #74: this page has no Settings tab of its own (the room Settings
// tab's other controls — board size, win rule, Wall/Portal, Swap2, timer —
// are tournament-fixed and shouldn't be editable mid-match), but the global
// Settings panel (settings-panel.js) can now change Display mode from here
// too, so this DOES need to live-sync like click-mode does.
function boardDisplayMode() {
  const v = localStorage.getItem('play3cr_board_display');
  return v === 'stone' ? 'stone' : 'paper';
}

window.addEventListener('displaymodechange', () => {
  if (boardRenderer) updateBoardState();
});

function initBoard() {
  if (boardRenderer) return;
  const canvas = document.getElementById('match-canvas');
  boardRenderer = new BoardRenderer(canvas, {
    boardSize: gameState.boardSize,
    // TODO.md #55: initBoard() never read the user's click-mode setting, so
    // BoardRenderer fell back to its hardcoded 'double' default regardless of
    // what Cài đặt had — game-ui.js:96 (room.html) is the reference behavior.
    clickMode: (typeof window.getClickMode === 'function') ? window.getClickMode() : 'double',
    displayMode: boardDisplayMode(),
    onCellClick: (x, y) => {
      if (!gameState || !isControlling) return;
      if (gameState.swap2 && gameState.swap2.enabled && gameState.swap2.openingPhase !== 'play') {
        const RX = window.RenjuOpeningUI;
        if (gameState.currentTurn === userInfo.userId
            && (gameState.swap2.openingPhase === 'place3' || gameState.swap2.openingPhase === 'place2' || (RX && RX.clickActs(gameState.swap2)))) {
          client.emit('tmatch:swap2_place', { tournamentId, pairingId, x, y });
        }
        return;
      }
      if (gameState.status === 'ongoing') {
        // Room parity (game-ui.js onCellClick, #560): what the client already knows is pointless —
        // an occupied cell, not my turn (spectators included), a move still in flight — never leaves
        // the page, so it cannot come back as an error to show.
        if (gameState.board[y] && gameState.board[y][x] !== 0) return;
        if (gameState.currentTurn !== userInfo.userId) return;
        if (boardRenderer && boardRenderer.optimisticStone) return;
        sendMove(x, y);
      }
    },
  });
  window.addEventListener('resize', () => { if (boardRenderer) boardRenderer.resize(); });
  requestAnimationFrame(() => boardRenderer.resize());
}

/** Renju: cells Black may not play, shown to Black on their turn (the server is the judge) (#425). */
function forbiddenCells() {
  const R = window.Renju;
  if (!R || !gameState || gameState.winningRule !== 'renju' || myColor !== 'BLACK') return [];
  if (gameState.status !== 'ongoing' || gameState.currentTurn !== userInfo.userId) return [];
  try { return R.forbiddenPoints(gameState.board.map((r) => r.slice())).map((p) => ({ x: p.x, y: p.y })); } catch (_) { return []; }
}

function updateBoardState() {
  if (!boardRenderer || !gameState) return;
  let lm = null;
  if (gameState.moveHistory && gameState.moveHistory.length > 0) {
    const last = gameState.moveHistory[gameState.moveHistory.length - 1];
    lm = { x: last.x, y: last.y };
  }
  boardRenderer.setState({
    boardSize: gameState.boardSize,
    board: gameState.board,
    walls: gameState.walls,
    portals: gameState.portals,
    firstMoveZones: gameState.firstMoveZones,
    showZones: gameState.walls.length > 0 && gameState.moveCount === 0,
    lastMove: lm,
    isMyTurn: isControlling && gameState.currentTurn === userInfo.userId && gameState.status === 'ongoing',
    interactive: !!myPlayer() && isControlling && gameState.status === 'ongoing',
    peek: !myPlayer() || !isControlling,
    myColor,
    winLine: gameState.result ? gameState.result.winLine : null,
    forbidden: forbiddenCells(),
    offers: [], // Renju opening offers vanish once White picks (#427)
    moveHistory: gameState.moveHistory || [],
    displayMode: boardDisplayMode(),
  });
  renderTimers();
}

function renderSwap2Board() {
  if (!boardRenderer || !gameState) return;
  const mine = isControlling && gameState.currentTurn === userInfo.userId;
  // Renju Taraguchi-10 / Yamaguchi (#427): step, zone and offers come from swap2 (shared RenjuOpeningUI).
  const RX = window.RenjuOpeningUI;
  const rx = !!(RX && RX.active(gameState.swap2));
  const placing = rx ? RX.clickActs(gameState.swap2) : (gameState.swap2.openingPhase === 'place3' || gameState.swap2.openingPhase === 'place2');
  let previewColor = null;
  if (rx) previewColor = RX.previewColor(gameState.swap2);
  else if (gameState._nextColor === 'BLACK') previewColor = 'BLACK';
  else if (gameState._nextColor === 'WHITE') previewColor = 'WHITE';
  const zone = rx ? RX.zoneCells(gameState.boardSize, gameState.swap2.zone) : [];

  boardRenderer.setState({
    board: gameState.board,
    interactive: mine && placing,
    isMyTurn: mine && placing,
    peek: !isControlling,
    myColor: previewColor,
    lastMove: gameState._lastStone || null,
    firstMoveZones: zone,
    showZones: zone.length > 1,
    offers: rx ? (gameState.swap2.offers || []) : [],
    winLine: null,
    moveHistory: gameState.moveHistory || [],
    displayMode: boardDisplayMode(),
  });
}

// ── Header / meta ────────────────────────────────────────────────────────

const scorecardEl = document.getElementById('scorecard');
const scorePanelTitleEl = document.getElementById('score-panel-title');
const scoreHeroEl = document.getElementById('score-hero');
const cardTop = document.getElementById('seatcard-top');
const cardBottom = document.getElementById('seatcard-bottom');

const sprite = (name) => `<svg class="icon" aria-hidden="true"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-${name}"></use></svg>`;

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] || '?').slice(0, 2)).toUpperCase();
}

/** Which server clock is this player's. Before a Swap2 opening assigns colours, 'black' is the first player's. */
function clockKey(player) {
  const swap2 = gameState.swap2;
  if (swap2 && swap2.enabled && !swap2.colorsAssigned) return player.userId === swap2.firstPlayerId ? 'black' : 'white';
  return player.color === 'BLACK' ? 'black' : 'white';
}

// Same seat cards as room.html (room-ui.js renderCard): you at the bottom; a spectator sees player 1 there.
function renderCard(el, player) {
  el.classList.toggle('seatcard--empty', !player);
  if (!player) { delete el.dataset.clock; el.innerHTML = ''; return; }
  const isMe = player.userId === userInfo.userId;
  const key = clockKey(player);
  const coloured = player.color === 'BLACK' || player.color === 'WHITE';
  const piece = coloured && typeof window.boardPieceSvg === 'function'
    ? window.boardPieceSvg(player.color === 'BLACK' ? 1 : 2, 'seatcard__piece') : '';
  el.dataset.clock = key;
  el.innerHTML = `
    <div class="seatcard__av${isMe ? ' seatcard__av--me' : ''}" aria-hidden="true">${avatarInner(player)}${piece}</div>
    <div class="seatcard__id"><div class="seatcard__name">${escapeHtml(player.displayName)}</div></div>
    <div class="seatcard__clock" data-clock-text></div>`;
  el.querySelector('.seatcard__name').title = player.displayName;
  bindAvatarFallback(el);
}

// CSP forbids inline onerror — a photo that fails to load falls back to initials from here.
function bindAvatarFallback(root) {
  root.querySelectorAll('.seatcard__img').forEach((img) =>
    img.addEventListener('error', () => img.replaceWith(document.createTextNode(img.dataset.ini)), { once: true }));
}

// Same rule as room-ui.js avatarInner; avatarUrl comes from the server (players + series scores, #473).
function avatarInner(player) {
  const ini = escapeHtml(initials(player.displayName));
  const url = player.avatarUrl;
  if (!url || !/^\/api\/profile\/avatar\/[\w-]+\.webp\?v=\d+$/.test(url)) return ini;
  return `<img class="seatcard__img" src="${url}" alt="" data-ini="${ini}">`;
}

function renderHeader() {
  const [p1, p2] = gameState.players;
  matchTitleEl.textContent = `${p1 ? p1.displayName : '—'} vs ${p2 ? p2.displayName : '—'}`;

  const meta = [`<span class="tm-meta__lead">${sprite('trophy')}<span class="tm-meta__text">${t('tmatch.in_tournament')}</span></span>`];
  const isSeries = !!(seriesInfo && seriesInfo.seriesMode && seriesInfo.seriesMode !== 'single');
  if (isSeries) {
    meta.push(`<span class="rpill">${t('tmatch.series_game_index', { n: seriesInfo.gameIndex + 1 })}</span>`);
    meta.push(`<span class="rpill tm-meta__target">${seriesInfo.seriesMode === 'raceToMargin'
      ? t('tmatch.series_race_to_margin', { target: seriesInfo.seriesTargetScore, margin: seriesInfo.seriesMargin })
      : t('tmatch.series_fixed_count', { n: seriesInfo.seriesGameCount })}</span>`);
  }
  matchMetaEl.innerHTML = meta.join('');

  const me = myPlayer();
  const bottom = me || p1;
  renderCard(cardBottom, bottom);
  renderCard(cardTop, gameState.players.find((p) => p !== bottom));
  renderTimers();
  renderScorePanel(isSeries);
}

let seriesShown = false;

// As room.html: the score sits in the left score card on desktop, and in the third sheet tab on phones
// (the card is hidden there), which is then labelled "Score" instead of "Spectators".
function placeScore() {
  const phone = !!(window.matchMedia && window.matchMedia('(max-width: 768px)').matches);
  const home = phone ? document.getElementById('tab-users') : scorecardEl;
  if (scoreHeroEl.parentNode !== home) home.insertBefore(scoreHeroEl, phone ? home.firstChild : null);
  const label = document.querySelector('.tab-btn[data-tab="tab-users"] .tab-btn__label');
  const key = phone && seriesShown ? 'room.tab_scores' : 'room.tab_spectators';
  label.dataset.i18n = key;
  label.textContent = t(key);
}

// Series score, drawn like the room's score card (score hero between the two names).
function renderScorePanel(isSeries) {
  scorecardEl.hidden = !isSeries;
  seriesShown = isSeries;
  placeScore();
  if (!isSeries) { scoreHeroEl.innerHTML = ''; return; }
  // seriesInfo.scores is null until the series' first game finishes — show both players at 0.
  const scores = seriesInfo.scores || gameState.players.map((p) => ({ displayName: p.displayName, score: 0, avatarUrl: p.avatarUrl }));
  scorePanelTitleEl.textContent = seriesInfo.seriesMode === 'raceToMargin'
    ? t('tmatch.score_title_race_to_margin', { target: seriesInfo.seriesTargetScore })
    : t('tmatch.score_title_fixed_count', { n: seriesInfo.seriesGameCount });
  const side = (s) => `<div class="score-hero__p"><span class="score-hero__av">${avatarInner(s)}</span><span class="score-hero__name">${escapeHtml(s.displayName)}</span></div>`;
  const [a, b] = scores;
  scoreHeroEl.innerHTML = a && b
    ? `<div class="score-hero__top">${side(a)}<span class="score-hero__num">${Number(a.score) || 0} – ${Number(b.score) || 0}</span>${side(b)}</div>`
    : '';
  bindAvatarFallback(scoreHeroEl);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

// ── Swap2 banner (choice phase only — placement phase just uses the board) ─

function renderSwap2Banner() {
  if (!gameState || !gameState.swap2 || !gameState.swap2.enabled || !isControlling) { swap2BannerSlot.innerHTML = ''; return; }
  const { openingPhase } = gameState.swap2;
  const mine = gameState.currentTurn === userInfo.userId;
  const RX = window.RenjuOpeningUI;
  if (RX && RX.active(gameState.swap2)) {
    swap2BannerSlot.innerHTML = `<div class="swap2-banner swap2-banner--rx">${RX.controlsHtml(gameState.swap2, { mine, userId: userInfo.userId, t })}</div>`;
    swap2BannerSlot.querySelectorAll('[data-action="swap2Choose"]').forEach((b) => b.addEventListener('click', () =>
      client.emit('tmatch:swap2_choice', { tournamentId, pairingId, choice: b.dataset.arg })));
    const declare = swap2BannerSlot.querySelector('[data-action="rxDeclare"]');
    if (declare) declare.addEventListener('click', () => {
      const n = parseInt(swap2BannerSlot.querySelector('.rx-declare-n').value, 10);
      client.emit('tmatch:swap2_choice', { tournamentId, pairingId, choice: 'declare', n });
    });
    return;
  }

  if ((openingPhase === 'p2choice' || openingPhase === 'p1choice') && mine) {
    swap2BannerSlot.innerHTML = `
      <div class="swap2-banner">
        <svg class="icon"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-shuffle"></use></svg>
        <span>${t('tmatch.swap2_choice_prompt')}</span>
        <div class="swap2-banner__actions">
          <button class="btn-secondary" type="button" id="swap2-choose-black">${t('tmatch.swap2_choose_black')}</button>
          <button class="btn-secondary" type="button" id="swap2-choose-white">${t('tmatch.swap2_choose_white')}</button>
          ${openingPhase === 'p2choice' ? `<button class="btn btn-confirm" type="button" id="swap2-choose-place">${t('tmatch.swap2_choose_place')}</button>` : ''}
        </div>
      </div>
    `;
    const choose = (choice) => client.emit('tmatch:swap2_choice', { tournamentId, pairingId, choice });
    document.getElementById('swap2-choose-black').addEventListener('click', () => choose('black'));
    document.getElementById('swap2-choose-white').addEventListener('click', () => choose('white'));
    const placeBtn = document.getElementById('swap2-choose-place');
    if (placeBtn) placeBtn.addEventListener('click', () => choose('place'));
  } else if (openingPhase !== 'play') {
    swap2BannerSlot.innerHTML = `
      <div class="swap2-banner">
        <svg class="icon"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-shuffle"></use></svg>
        <span>${mine ? t('tmatch.swap2_place_prompt') : t('tmatch.swap2_waiting_opponent')}</span>
      </div>
    `;
  } else {
    swap2BannerSlot.innerHTML = '';
  }
}

// ── Move list ────────────────────────────────────────────────────────────

function renderMoveList() {
  if (!gameState) return;
  const history = gameState.moveHistory || [];
  if (!history.length) {
    moveListEl.innerHTML = moveGridEl.innerHTML = `<li class="moves__empty">${t('room.moves_empty')}</li>`;
    return;
  }
  const label = (m) => window.Coords ? window.Coords.label(m.x, m.y, gameState.boardSize) : `${m.x},${m.y}`;
  const piece = (c) => typeof window.boardPieceSvg === 'function' ? window.boardPieceSvg(c === 'BLACK' ? 1 : 2, 'moves-grid__pc') : '';
  const last = history.length - 1;
  moveGridEl.innerHTML = history.map((m, i) =>
    `<li${i === last ? ' class="moves-grid__cur"' : ''}><em>${i + 1}.</em>${piece(m.color)}<b>${label(m)}</b></li>`).join('');
  let rows = '';
  for (let i = 0; i <= last; i += 2) {
    const cell = (k) => history[k] ? `<span${k === last ? ' class="moves__cur"' : ''}>${label(history[k])}</span>` : '<span></span>';
    rows += `<li><span class="moves__n">${i / 2 + 1}</span>${cell(i)}${cell(i + 1)}</li>`;
  }
  moveListEl.innerHTML = rows;
  const box = document.getElementById('tab-moves');
  box.scrollTop = box.scrollHeight;
}

// #560: one new move touches one grid cell and one list span instead of rebuilding both lists.
// Falls back to the full render whenever the DOM does not hold exactly the previous history.
function appendMoveToList(i) {
  const history = gameState.moveHistory;
  const m = history[i];
  const cells = moveGridEl.querySelectorAll('li:not(.moves__empty)').length;
  if (!m || i === 0 || cells !== i) { renderMoveList(); return; }
  const label = window.Coords ? window.Coords.label(m.x, m.y, gameState.boardSize) : `${m.x},${m.y}`;
  const piece = typeof window.boardPieceSvg === 'function' ? window.boardPieceSvg(m.color === 'BLACK' ? 1 : 2, 'moves-grid__pc') : '';
  const prevGrid = moveGridEl.querySelector('.moves-grid__cur');
  if (prevGrid) prevGrid.classList.remove('moves-grid__cur');
  moveGridEl.insertAdjacentHTML('beforeend', `<li class="moves-grid__cur"><em>${i + 1}.</em>${piece}<b>${label}</b></li>`);
  const prevCur = moveListEl.querySelector('.moves__cur');
  if (prevCur) prevCur.classList.remove('moves__cur');
  if (i % 2 === 0) {
    moveListEl.insertAdjacentHTML('beforeend', `<li><span class="moves__n">${i / 2 + 1}</span><span class="moves__cur">${label}</span><span></span></li>`);
  } else {
    const spans = moveListEl.lastElementChild.querySelectorAll('span');
    spans[2].className = 'moves__cur';
    spans[2].textContent = label;
  }
  const box = document.getElementById('tab-moves');
  box.scrollTop = box.scrollHeight;
}

// ── Timer (ported pattern from room-socket.js's applyTimerSync/tickLocal) ──

let timerValues = { black: 0, white: 0 };
let localTimer = null;
let clockOffsetMs = 0;
let activeDeadline = null;
let activeColor = null;

function serverNow() { return Date.now() + clockOffsetMs; }
function stopLocalTimer() { if (localTimer) { clearInterval(localTimer); localTimer = null; } }

function formatTime(seconds) {
  if (seconds < 0) seconds = 0;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function tickLocal() {
  if (activeDeadline === null || !activeColor) return;
  const remaining = Math.max(0, Math.round((activeDeadline - serverNow()) / 1000));
  timerValues = { ...timerValues, [activeColor]: remaining };
  renderTimers();

  // Beep once per second through the active player's own final 10s — same
  // trigger as room-socket.js's tickLocal (TODO.md #74).
  if (window.audioManager && isControlling && gameState && gameState.status === 'ongoing' && myColor) {
    const myColorLower = myColor === 'BLACK' ? 'black' : 'white';
    if (gameState.currentTurn === userInfo.userId && myColorLower === activeColor && remaining > 0 && remaining <= 10) {
      window.audioManager.playTimerTickSound();
    }
  }

  if (remaining <= 0) stopLocalTimer();
}

function applyTimerSync(sync) {
  if (!sync) return;
  clockOffsetMs = (sync.serverTime || Date.now()) - Date.now();
  timerValues = { black: sync.black, white: sync.white };
  activeColor = sync.activeColor;
  activeDeadline = sync.deadline;
  stopLocalTimer();
  renderTimers();
  if (sync.running && sync.deadline) localTimer = setInterval(tickLocal, 1000);
}

function renderTimers() {
  if (!gameState) return;
  const swap2 = gameState.swap2;
  const black = gameState.players.find((p) => p.color === 'BLACK');
  const blackTurnId = swap2 && swap2.enabled && !swap2.colorsAssigned ? swap2.firstPlayerId : (black ? black.userId : null);
  const turnKey = gameState.currentTurn === blackTurnId ? 'black' : 'white';
  const ongoing = gameState.status === 'ongoing';
  for (const el of [cardTop, cardBottom]) {
    const key = el.dataset.clock;
    if (!key) continue;
    el.querySelector('[data-clock-text]').textContent = formatTime(timerValues[key]);
    el.classList.toggle('seatcard--turn', ongoing && key === turnKey);
    el.classList.toggle('seatcard--low', ongoing && timerValues[key] <= 10);
  }
}

// ── Resign ───────────────────────────────────────────────────────────────

btnResign.addEventListener('click', () => {
  if (!confirm(t('tmatch.confirm_resign'))) return;
  client.emit('tmatch:resign', { tournamentId, pairingId });
});

// ── Draw offer (TODO.md #57; bonus-time removed in F569) ────────────────────
// Deliberately a small self-contained port, not a reuse of game-ui.js's
// renderDrawPrompt — that is written against window.RoomState, which this
// page has never had (see file header).
// Reuses game.css's .draw-prompt/.btn-draw-action classes and the existing
// game.* i18n keys as-is (same wording as room.html, no tmatch.* duplicates).

btnDraw.addEventListener('click', () => {
  client.emit('tmatch:draw_offer', { tournamentId, pairingId });
});

// Requests as the room's toasts (.gtoast) — floating over the panel, never over the board or clocks.
function toast(iconName, text, buttons = '') {
  return `<div class="gtoast">${sprite(iconName)}<span class="gtoast__t">${text}</span>${buttons}</div>`;
}
function answerButtons(prefix) {
  return `<button class="gtoast__btn gtoast__btn--ok" type="button" id="${prefix}-accept-btn" title="${t('game.btn_accept')}" aria-label="${t('game.btn_accept')}">${sprite('check')}</button>`
    + `<button class="gtoast__btn" type="button" id="${prefix}-decline-btn" title="${t('game.btn_decline')}" aria-label="${t('game.btn_decline')}">${sprite('x')}</button>`;
}
function renderPrompt(el, pending, kind, iconName, waitingText, offerText) {
  if (!el) return;
  if (!pending || !gameState || gameState.status !== 'ongoing') { el.innerHTML = ''; return; }
  if (pending.from === userInfo.userId) { el.innerHTML = toast(iconName, waitingText); return; }
  el.innerHTML = toast(iconName, offerText(), isControlling ? answerButtons(kind) : '');
  if (isControlling) {
    document.getElementById(`${kind}-accept-btn`).addEventListener('click', () => client.emit(`tmatch:${kind}_accept`, { tournamentId, pairingId }));
    document.getElementById(`${kind}-decline-btn`).addEventListener('click', () => client.emit(`tmatch:${kind}_decline`, { tournamentId, pairingId }));
  }
}

function renderControlPrompt() {
  const el = document.getElementById('control-prompt-area');
  if (!el) return;
  const mp = myPlayer();
  const active = gameState && (gameState.status === 'ongoing' || gameState.status === 'interrupted');
  if (!mp || !active || isControlling) { el.innerHTML = ''; return; }
  const btn = `<button class="gtoast__btn gtoast__btn--ok gtoast__btn--text" type="button" id="btn-take-control">${escapeHtml(t('room.btn_play_here'))}</button>`;
  el.innerHTML = toast('eye', escapeHtml(t('room.view_only_tab')), btn);
  const btnEl = document.getElementById('btn-take-control');
  if (btnEl) btnEl.addEventListener('click', () => client.emit('tmatch:take_control', { tournamentId, pairingId }));
}

function renderDrawPrompt() {
  renderPrompt(document.getElementById('draw-prompt-area'), drawOfferPending, 'draw', 'handshake', t('game.draw_waiting'),
    () => t('game.draw_offer', { name: escapeHtml(drawOfferPending.fromName || t('game.opponent_generic')) }));
}

client.on('tmatch:draw_offered', (data) => {
  if (data.pairingId !== pairingId) return;
  drawOfferPending = { from: data.from, fromName: data.fromName };
  renderDrawPrompt();
});
client.on('tmatch:draw_declined', (data) => {
  if (data.pairingId !== pairingId) return;
  drawOfferPending = null;
  renderDrawPrompt();
});

// ── Result overlay ───────────────────────────────────────────────────────

/**
 * @param {object} result — the last GAME's engine result (used for `reason`
 *   regardless of scope — see below).
 * @param {{winnerUserId: string|null, isDraw: boolean}} [seriesOverride] —
 *   when the pairing is a decided multi-game series (TODO.md #50), the
 *   PAIRING's overall winner can differ from who won this last game (e.g. a
 *   series tied 1-1 after 2 games) — pass this to show the series' own
 *   outcome instead of defaulting to `result.winner`.
 */
// Phosphor icon (this app's icon font everywhere else — see topnav/action-banner/
// pairing-card — not raw emoji) for a win/lose/draw/spectator outcome.
function outcomeIconClass(isDraw, isWin, isSpectator) {
  if (isDraw) return 'ph-handshake';
  if (isSpectator) return 'ph-flag-checkered';
  return isWin ? 'ph-trophy' : 'ph-smiley-sad';
}

function showResultOverlay(result, seriesOverride) {
  if (!result) return;
  const mp = myPlayer();
  let iconClass = 'ph-flag-checkered', title, sub = '';

  const isDraw = seriesOverride ? seriesOverride.isDraw : result.winner === 'draw';
  const winnerUserId = seriesOverride ? seriesOverride.winnerUserId : result.winner;

  if (isDraw) {
    iconClass = outcomeIconClass(true); title = t('tmatch.result_draw');
  } else if (mp && winnerUserId === userInfo.userId) {
    iconClass = outcomeIconClass(false, true); title = t('tmatch.result_you_won');
  } else if (mp) {
    iconClass = outcomeIconClass(false, false); title = t('tmatch.result_you_lost');
  } else {
    iconClass = outcomeIconClass(false, false, true);
    const winnerP = gameState.players.find((p) => p.userId === winnerUserId);
    title = t('tmatch.result_winner', { name: winnerP ? winnerP.displayName : '—' });
  }
  if (result.reason === 'resign') sub = t('tmatch.reason_resign');
  else if (result.reason === 'timeout') sub = t('tmatch.reason_timeout');
  else if (result.reason === 'forbidden') sub = t('tmatch.reason_forbidden', { kind: t('tmatch.forbidden_' + result.forbidden) });
  else if (result.reason === 'board_full') sub = t('tmatch.reason_board_full');

  document.getElementById('match-result-icon').querySelector('use').setAttribute('href', `assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-bold-${iconClass.slice(3)}`);
  document.getElementById('match-result-title').textContent = title;
  document.getElementById('match-result-sub').textContent = sub;
  resultOverlay.classList.add('visible');
  setLeaveLocked(false); // pairing decided (single-game, or series' final game) — safe to leave now
}

// ── Series between-games transition (TODO.md #50 / #62) ─────────────────────
// TODO.md #62: the "Sẵn sàng" button here reuses the SAME tournament:ready
// socket event tournament-detail.js's pairing-card "Sẵn sàng" button sends
// (server/socket/handlers/TournamentHandler.js's pairingAction('tournament:ready', ...)
// -> TournamentManager.markPairingReady() -> PairingLifecycle.markReady()) —
// no new server event, only a second UI entry point into the existing one.

const seriesTransitionOverlay = document.getElementById('series-transition-overlay');
const seriesTransitionReadyBtn = document.getElementById('series-transition-ready-btn');
const seriesTransitionWaitingEl = document.getElementById('series-transition-waiting');

seriesTransitionReadyBtn.addEventListener('click', () => {
  client.emit('tournament:ready', { tournamentId, pairingId });
  seriesTransitionReadyBtn.style.display = 'none';
  seriesTransitionWaitingEl.textContent = t('tmatch.series_ready_waiting');
  seriesTransitionWaitingEl.style.display = '';
});

// #558: visible countdown of the between-games absence window.
const seriesTransitionAbsenceEl = document.getElementById('series-transition-absence');
let absenceTicker = null;
function renderAbsenceCountdown() {
  const until = seriesInfo && seriesInfo.absenceUntil;
  const left = until ? until - Date.now() : 0;
  if (left <= 0) {
    seriesTransitionAbsenceEl.style.display = 'none';
    if (absenceTicker) { clearInterval(absenceTicker); absenceTicker = null; }
    return;
  }
  const s = Math.ceil(left / 1000);
  seriesTransitionAbsenceEl.textContent = t('tmatch.series_absence_countdown', { time: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` });
  seriesTransitionAbsenceEl.style.display = '';
}
function startAbsenceCountdown() {
  if (absenceTicker) clearInterval(absenceTicker);
  renderAbsenceCountdown();
  absenceTicker = setInterval(renderAbsenceCountdown, 1000);
}

function showSeriesTransition(result) {
  const mp = myPlayer();
  let title, iconClass;
  if (result.winner === 'draw') {
    iconClass = outcomeIconClass(true); title = t('tmatch.result_draw');
  } else if (mp && result.winner === userInfo.userId) {
    iconClass = outcomeIconClass(false, true); title = t('tmatch.result_you_won');
  } else if (mp) {
    iconClass = outcomeIconClass(false, false); title = t('tmatch.result_you_lost');
  } else {
    iconClass = outcomeIconClass(false, false, true);
    const winnerP = gameState ? gameState.players.find((p) => p.userId === result.winner) : null;
    title = t('tmatch.result_winner', { name: winnerP ? winnerP.displayName : '—' });
  }
  document.getElementById('series-transition-icon').querySelector('use').setAttribute('href', `assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-bold-${iconClass.slice(3)}`);
  document.getElementById('series-transition-title').textContent = title;

  const sub = (seriesInfo && seriesInfo.scores)
    ? seriesInfo.scores.map((s) => `${s.displayName}: ${s.score}`).join(' — ')
    : '';
  document.getElementById('series-transition-sub').textContent = sub;

  // Fresh Ready-state window every game (PairingLifecycle.startNextGame
  // clears pairing.readyPlayers) — reset the button/waiting toggle each time
  // this overlay opens rather than carrying over the previous game's click.
  if (mp) {
    seriesTransitionReadyBtn.style.display = '';
    seriesTransitionWaitingEl.style.display = 'none';
  } else {
    // Spectators can't check in on anyone's behalf — just show the wait state.
    seriesTransitionReadyBtn.style.display = 'none';
    seriesTransitionWaitingEl.textContent = t('tmatch.series_ready_waiting_spectator');
    seriesTransitionWaitingEl.style.display = '';
  }

  seriesTransitionOverlay.classList.add('visible');
  startAbsenceCountdown();
  setLeaveLocked(!!mp); // still mid-series, players only (TODO.md #88) — see showResultOverlay for the release point
}

function hideSeriesTransition() {
  if (absenceTicker) { clearInterval(absenceTicker); absenceTicker = null; }
  seriesTransitionAbsenceEl.style.display = 'none';
  seriesTransitionOverlay.classList.remove('visible');
}

// ── Chat (ported from room.html/room.js — TODO.md #50 step 7 "component
// reuse only": same CSS classes and interaction pattern, but a fresh, small,
// self-contained implementation rather than reusing chat-ui.js/room.js's JS,
// since those are written against window.RoomState which this page has
// deliberately never had (see this file's header). ─────────────────────────

const chatMessagesEl = document.getElementById('chat-messages');
const chatInputEl = document.getElementById('chat-input');
const btnSend = document.getElementById('btn-send');

// Server-sent chat text arrives with `<`/`>` escaped (ChatHandler.sanitize) —
// decode before writing into a text node so the reader sees what the sender
// typed. Safe because textContent never parses its input as markup.
function decodeChatText(str) {
  return String(str).replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function appendChatMessage(msg) {
  const div = document.createElement('div');
  const isSelf = msg.fromId === userInfo.userId;
  div.className = `chat-msg ${isSelf ? 'chat-msg--self' : 'chat-msg--other'}`;

  const bubble = document.createElement('div');
  bubble.className = 'chat-msg__bubble';

  if (!isSelf) {
    const nameSpan = document.createElement('div');
    nameSpan.className = 'chat-msg__name';
    nameSpan.textContent = msg.from;
    bubble.appendChild(nameSpan);
  }

  const textSpan = document.createElement('div');
  textSpan.className = 'chat-msg__text';
  textSpan.textContent = decodeChatText(msg.text);
  bubble.appendChild(textSpan);

  div.appendChild(bubble);
  chatMessagesEl.appendChild(div);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  if (!isSelf && isPhone() && !chatOnScreen()) setUnread(unread + 1);
}

/** A system line in the match chat (room's .chat-msg--system look, room.css); counts as unread on a phone. */
function appendSystemLine(text) {
  const div = document.createElement('div');
  div.className = 'chat-msg chat-msg--system';
  div.textContent = text;
  chatMessagesEl.appendChild(div);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  if (isPhone() && !chatOnScreen()) setUnread(unread + 1);
}

function sendChat() {
  const text = chatInputEl.value.trim();
  if (!text) return;
  client.emit('tmatch:chat_message', { tournamentId, pairingId, text });
  chatInputEl.value = '';
}

btnSend.addEventListener('click', sendChat);
chatInputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendChat();
});

client.on('chat:message', (msg) => appendChatMessage(msg));
// Chat-specific errors (CHAT_RATE_LIMITED, MUST_BE_IN_MATCH_TO_CHAT) are
// already covered by the generic tmatch:error handler registered above.

// ── Spectators tab (ported room.html component — TODO.md #50 step 7) ───────

const usersListEl = document.getElementById('users-list');

function renderSpectators(spectators) {
  usersListEl.innerHTML = (spectators || []).map(
    (s) => `<li><span class="user-name">${escapeHtml(s.displayName)}</span></li>`
  ).join('');
}

client.on('tmatch:presence', (data) => {
  if (data.pairingId !== pairingId) return;
  renderSpectators(data.spectators);
});

// ── Tabs: Nước đi | Trò chuyện | Khán giả (ported room.html chrome) ─────────

const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');
tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    tabBtns.forEach((b) => b.classList.remove('tab-btn--active'));
    tabContents.forEach((c) => c.classList.remove('tab-content--active'));
    btn.classList.add('tab-btn--active');
    const tabId = btn.getAttribute('data-tab');
    document.getElementById(tabId).classList.add('tab-content--active');
    if (tabId === 'tab-chat') { chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight; if (chatOnScreen()) setUnread(0); }
  });
});

// ── Phone layout: chat input in the dock, tabs in a bottom sheet (as room-stage.js does for room.html;
// not reused — it is written against window.RoomState and brings reactions/bubbles this page lacks). ──
const phoneQuery = window.matchMedia ? window.matchMedia('(max-width: 768px)') : null;
const sheetEl = document.getElementById('rsheet');
const sheetBtn = document.getElementById('btn-sheet');
const sheetScrim = document.getElementById('rsheet-scrim');
const sheetBadge = document.getElementById('sheet-badge');
let unread = 0;

function isPhone() { return !!(phoneQuery && phoneQuery.matches); }
function chatOnScreen() {
  return document.body.classList.contains('stage-sheet-open') && document.getElementById('tab-chat').classList.contains('tab-content--active');
}
function setUnread(n) {
  unread = n;
  sheetBadge.hidden = n <= 0;
  sheetBadge.textContent = n > 9 ? '9+' : String(n);
}
function setSheetOpen(open) {
  const isOpen = !!open && isPhone();
  document.body.classList.toggle('stage-sheet-open', isOpen);
  sheetBtn.setAttribute('aria-expanded', String(isOpen));
  sheetScrim.hidden = !isOpen;
  if (isPhone() && !isOpen) sheetEl.setAttribute('inert', ''); else sheetEl.removeAttribute('inert');
  if (chatOnScreen()) { setUnread(0); chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight; }
}
function placeChatInput() {
  // The dock holds the input at both widths (phone: bottom bar; desktop: foot of the right column).
  const wrap = document.getElementById('chat-input-wrapper');
  document.getElementById('rdock').insertBefore(wrap, sheetBtn);
  placeScore();
  setSheetOpen(false);
}
sheetBtn.addEventListener('click', () => setSheetOpen(!document.body.classList.contains('stage-sheet-open')));
document.getElementById('rsheet-grab').addEventListener('click', () => setSheetOpen(false));
sheetScrim.addEventListener('click', () => setSheetOpen(false));
if (phoneQuery && phoneQuery.addEventListener) phoneQuery.addEventListener('change', placeChatInput);
placeChatInput();

window.addEventListener('langchange', () => {
  if (gameState) { renderHeader(); renderControlPrompt(); renderSwap2Banner(); renderMoveList(); }
});

// TODO.md #55: live-sync an already-open match when Cài đặt's click-mode
// toggle changes, same mechanism room-ui.js:560 uses for room.html.
window.addEventListener('clickmodechange', (e) => {
  if (boardRenderer) boardRenderer.clickMode = e.detail.mode;
});
