/**
 * room-store.ts — one room per tab: events, moves and the board, outside Preact.
 *
 * A move goes socket → `gs` (plain object) → BoardRenderer + RoomClock and touches NO signal, so it never renders a
 * component. Signals change only with room data (seats, presence), game start/end, offers and control.
 *
 * Behaviour carried over from client/js/room-socket.js and game-ui.js: optimistic stone, move ack + one retry, the
 * moveCount gap check (#152), the turn and confirm watchdogs (#154), room:updated as a patch, presence reports.
 * Not in the prototype: Swap2/Renju openings, chat input, sounds, score table, settings, invites, kick, Renju bans.
 */
import { batch, effect, signal, untracked } from '@preact/signals';
import { RoomClock } from './clock';
import { engine, stopForGame } from './engine';
import { serverMessage, t } from './i18n';
import { markReady, moveAckMs, movePaintMs } from './metrics';
import { navigate, roomPath, route } from './router';
import { getClient, me, onClient, onDisconnect } from './socket';
import { BoardRenderer, MovedCodec } from './v1';
import type { BoardApi, Coded, Color, GameResult, GameState, Moved, Offer, Player, RoomData, RoomPatch, Side, TimerSync } from './types';

// = game-ui.js / room-socket.js; the reasoning behind each number is there.
const MOVE_ACK_TIMEOUT_MS = 5000;
const MOVE_CONFIRM_TIMEOUT_MS = 2500;
const WAIT_FRACTION = 0.75;
const WAIT_CEILING_MS = 83500;
const WATCHDOG_MIN_MS = 3000;
const WATCHDOG_FLOOR_MS = 15000;
const WATCHDOG_MAX_BACKOFF = 5;
const LOG_MAX = 30;

export interface GameMeta { gameId: string; status: GameState['status']; players: Player[]; rated: boolean; result: GameResult | null; opening: boolean }
export type OfferKind = 'draw' | 'time' | 'undo';

export const room = signal<RoomData | null>(null);
export const game = signal<GameMeta | null>(null);
export const controlling = signal(true);
export const offers = signal<Partial<Record<OfferKind, Offer>>>({});
export const log = signal<string[]>([]);
/** Shown on every route (a room that closed, a refused create). */
export const notice = signal('');
/** My live game while this tab shows another page: the opponent sees me as absent. */
export const elsewhere = signal<string | null>(null);
export const clock = new RoomClock();

let gs: GameState | null = null;
let board: BoardApi | null = null;
let current: string | null = null;   // the room this tab shows
let creating = false;
let tabLimited = false;
let started = false;

const routeRoomId = (): string | null => (route.value.name === 'room' ? route.value.query.get('id') : null);

const emit = (ev: string, data: object = {}) => getClient()?.emit(ev, data);
const myId = () => me.value?.userId ?? '';
const mine = () => gs?.players.find((p) => p.userId === myId());
const sideOf = (c: Color): Side => (c === 'BLACK' ? 'black' : 'white');
export const currentGame = (): GameState | null => gs;

function say(text: string): void { if (text) log.value = [...log.value.slice(1 - LOG_MAX), text]; }

// ── Board ───────────────────────────────────────────────────────────────────

/** Put the board into `host`; Preact renders that element empty and never looks inside. */
export function mountBoard(host: HTMLElement): () => void {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'game-canvas';
  host.appendChild(svg);
  let clickMode = 'double';
  try { if (localStorage.getItem('gomoku_click_mode') === 'single') clickMode = 'single'; } catch { /* storage blocked */ }
  const b = new BoardRenderer(svg, { boardSize: gs?.boardSize ?? room.value?.settings.boardSize ?? 17, clickMode, onCellClick: play });
  board = b;
  drawBoard();
  const raf = requestAnimationFrame(() => { b.resize(); if (gs) markReady('board'); });
  return () => {
    cancelAnimationFrame(raf);
    b.destroy();
    host.replaceChildren();
    if (board === b) board = null;
  };
}

/** Full board state. BoardRenderer itself patches a single new stone instead of redrawing (#378). */
function drawBoard(): void {
  if (!board) return;
  if (!gs) {
    const n = room.value?.settings.boardSize ?? 17;
    board.setState({ boardSize: n, board: Array.from({ length: n }, () => Array(n).fill(0)), walls: [], portals: [], firstMoveZones: [],
      showZones: false, interactive: false, isMyTurn: false, lastMove: null, winLine: null, myColor: null, moveHistory: [] });
    return;
  }
  const my = mine();
  const canPlay = !!my && controlling.value && gs.status === 'ongoing' && !inOpening(gs);
  const last = gs.moveHistory[gs.moveHistory.length - 1];
  board.setState({
    boardSize: gs.boardSize, board: gs.board, walls: gs.walls, portals: gs.portals, firstMoveZones: gs.firstMoveZones,
    showZones: gs.walls.length > 0 && gs.moveCount === 0, myColor: my?.color ?? null, moveHistory: gs.moveHistory,
    lastMove: last ? { x: last.x, y: last.y } : null, winLine: gs.result?.winLine ?? null,
    interactive: canPlay, isMyTurn: canPlay && gs.currentTurn === myId(), peek: !my || !controlling.value,
  });
}

const inOpening = (g: GameState) => !!g.swap2?.enabled && g.swap2.openingPhase !== 'play';

/** Board, clock colours and the watchdog after any change of `gs`. */
function applied(): void {
  clock.live = gs?.status === 'ongoing';
  drawBoard();
  clock.paint();
  armTurnWatchdog();
}

/** Publish what components show of the game. Not called for an ordinary move. */
function publish(): void {
  game.value = gs && { gameId: gs.gameId, status: gs.status, players: gs.players.map((p) => ({ ...p })), rated: gs.rated, result: gs.result, opening: inOpening(gs) };
}

// ── Moves ───────────────────────────────────────────────────────────────────

const newMoveId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) => (v % 36).toString(36)).join('');

function clearPending(): void {
  board?.setOptimisticStone(null);
  clock.predict(null);
  clearTimeout(confirmTimer);
}

function play(x: number, y: number): void {
  const my = mine();
  if (!gs || !my?.color || !board || !controlling.value || gs.status !== 'ongoing' || inOpening(gs)) return;
  if (gs.board[y]?.[x] !== 0 || gs.currentTurn !== myId() || board.optimisticStone) return;
  const t0 = performance.now();
  board.setOptimisticStone({ x, y, color: my.color });
  clock.predict(my.color === 'BLACK' ? 'white' : 'black');
  requestAnimationFrame(() => movePaintMs.push(performance.now() - t0));
  sendMove(x, y, newMoveId(), false);
}

function sendMove(x: number, y: number, moveId: string, isRetry: boolean): void {
  const at = Date.now();
  const gameId = gs?.gameId;
  const crtt = clock.halfRttMs > 0 ? Math.round(clock.halfRttMs) : undefined;
  getClient()?.emitAck('game:move2', MovedCodec.encodeMove(crtt === undefined ? { x, y, moveId } : { x, y, moveId, crtt }), MOVE_ACK_TIMEOUT_MS, (err, res: Coded | undefined) => {
    if (!err) { clock.rtt(Date.now() - at); moveAckMs.push(Date.now() - at); }
    if (!gs || gs.gameId !== gameId) return; // left the room, or a new game
    if (err) {
      if (gs.status !== 'ongoing') return;
      if (!isRetry) {
        board?.markOptimisticWarning();
        say(t('room.move_retrying'));
        sendMove(x, y, moveId, true);
      } else {
        say(t('room.move_failed'));
        resync();
      }
      return;
    }
    if (res?.error) {
      clearPending();
      say(serverMessage(res));
      return;
    }
    // game:moved2 is sent before the ack: still pending after this window = that broadcast was lost.
    clearTimeout(confirmTimer);
    if (board?.optimisticStone) confirmTimer = setTimeout(() => { if (gs?.status === 'ongoing' && board?.optimisticStone) resync(); }, MOVE_CONFIRM_TIMEOUT_MS);
  });
}

function onMoved(d: Moved): void {
  if (!gs) return;
  if (d.moveCount <= gs.moveCount) return;               // a replay for a retried moveId
  if (d.moveCount > gs.moveCount + 1) { resync(); return; } // a broadcast was lost
  fires = 0;
  const row = gs.board[d.y];
  if (row) row[d.x] = d.color === 'BLACK' ? 1 : 2;
  gs.currentTurn = d.nextTurn;
  gs.moveCount = d.moveCount;
  gs.moveHistory.push({ x: d.x, y: d.y, color: d.color });
  const s = board?.optimisticStone;
  if (s && s.x === d.x && s.y === d.y) { board!.setOptimisticStone(null); clearTimeout(confirmTimer); }
  clock.predict(null);
  clock.set(d.timer);
  clock.sync(d.timerSync);
  if (d.gameOver) { gs.status = 'finished'; gs.result = d.result ?? gs.result; clock.stop(); }
  applied();
  if (offers.value.draw || (d.undoCancelled && offers.value.undo)) {
    offers.value = { ...offers.value, draw: undefined, ...(d.undoCancelled ? { undo: undefined } : {}) };
  }
  if (d.gameOver) publish();
}

// ── Watchdogs (#154) ────────────────────────────────────────────────────────

let confirmTimer: ReturnType<typeof setTimeout> | undefined;
let turnTimer: ReturnType<typeof setTimeout> | undefined;
let fires = 0;
let lastFire = '';

const resync = () => emit('game:resync');

function armTurnWatchdog(): void {
  clearTimeout(turnTimer);
  if (!gs || gs.status !== 'ongoing' || clock.deadline === null || gs.currentTurn === myId()) return;
  const wait = Math.min((clock.deadline - clock.serverNow()) * WAIT_FRACTION, WAIT_CEILING_MS);
  const floor = fires ? WATCHDOG_FLOOR_MS * 2 ** Math.min(fires - 1, WATCHDOG_MAX_BACKOFF) : WATCHDOG_MIN_MS;
  turnTimer = setTimeout(() => {
    if (!gs || gs.status !== 'ongoing') return;
    const sig = `${gs.moveCount}|${gs.currentTurn}|${clock.deadline}`;
    fires = sig === lastFire ? fires + 1 : 1;
    lastFire = sig;
    resync();
    armTurnWatchdog();
  }, Math.max(floor, wait));
}

// ── Enter / leave ───────────────────────────────────────────────────────────

function reset(): void {
  clearTimeout(turnTimer);
  clearTimeout(confirmTimer);
  gs = null;
  fires = 0;
  clock.reset();
  batch(() => { room.value = null; game.value = null; offers.value = {}; log.value = []; controlling.value = true; });
}

const playing = () => !!mine() && !!gs && gs.status !== 'finished';

/** Follow the route: entering = room:join, leaving the page = room:detach (the opponent sees an absence, F572). */
function follow(id: string | null): void {
  if (id === current) return;
  const c = getClient();
  if (!c) {
    if (current !== null) { current = null; reset(); }
    return; // signed out: the login page comes first
  }
  const left = current;
  if (left) {
    if (playing()) elsewhere.value = left;
    else if (elsewhere.value === left) elsewhere.value = null;
    reset();
  }
  current = id;
  if (id) {
    if (elsewhere.value === id) elsewhere.value = null;
    c.enter({ roomId: id }); // detaches from another room first
  } else {
    c.detach();
    c._reportPresence(true); // site presence is this page's again
  }
}

export function createRoom(settings: object): void {
  if (!getClient()) { navigate('/login'); return; }
  if (creating) return;
  creating = true;
  notice.value = '';
  emit('room:create', { settings });
}

export function leaveRoom(): void { emit('room:leave'); }

/** The room is gone or refused: forget it without a detach, then go home. */
function lost(message: string, opts: { keepElsewhere?: boolean } = {}): void {
  if (!opts.keepElsewhere) elsewhere.value = null;
  notice.value = message;
  getClient()?.detach();
  current = null;
  reset();
  navigate('/', { replace: true });
}

export const sit = (slot: 1 | 2): void => emit('room:sit', { slot });
export const stand = (): void => emit('room:stand');
export const ready = (): void => emit('room:ready');
export const resign = (): void => emit('game:resign');
export const takeControl = (): void => emit('room:take_control', current ? { roomId: current } : {});
export const answer = (kind: OfferKind, yes: boolean): void => emit(`game:${kind}_${yes ? 'accept' : 'decline'}`);

// ── Presence: away = tab hidden or window unfocused, reported by the room page (#492) ──

let sentAway: boolean | null = null;
function reportPresence(force = false): void {
  if (!room.value) return;
  const away = document.hidden || !document.hasFocus();
  if (!force && away === sentAway) return;
  sentAway = away;
  emit('room:presence', { presence: away ? 'away' : 'active' });
}

let lastReturn = 0;
function onReturn(): void {
  reportPresence();
  if (document.hidden || gs?.status !== 'ongoing' || Date.now() - lastReturn < 1000) return;
  lastReturn = Date.now();
  resync(); // a hidden tab's timers are throttled
}

// ── Socket events ───────────────────────────────────────────────────────────

function onJoined(d: RoomData): void {
  if (d.roomId !== current) {
    if (!creating) {
      // Pushed on connect because I am still in a room no tab shows. v1 sends the page there; here the player may be
      // on another route on purpose, so offer the way back instead.
      const g = d.gameState;
      const seated = !!g && g.status !== 'finished' && g.players.some((p) => p.userId === myId());
      elsewhere.value = seated ? d.roomId : null;
      if (seated) stopForGame();
      return;
    }
    current = d.roomId;
  }
  creating = false;
  const c = getClient();
  if (c?.socket) c.socket.auth = { ...(c.socket.auth as object), roomPage: true, roomId: d.roomId }; // reconnect = enter here again
  clearPending();
  clock.serverTime(d.serverTime);
  const { gameState, timer, timerSync, ...data } = d;
  gs = gameState ?? null;
  if (playing() || (gs && gs.status !== 'finished') || (engine.targetGameId && gs?.gameId !== engine.targetGameId)) {
    stopForGame();
  }
  batch(() => {
    room.value = data;
    if (typeof d.controlling === 'boolean') controlling.value = d.controlling;
    offers.value = { undo: gs?.undoOffer ?? undefined };
    publish();
  });
  if (!gs) {
    clock.reset();
  } else {
    clock.set(timer);
    if (timerSync) clock.sync(timerSync);
    if (!timerSync || gs.status !== 'ongoing') clock.stop();
  }
  applied();
  if (board && gs) markReady('board');
  if (route.value.name !== 'room' || route.value.query.get('id') !== d.roomId) navigate(roomPath(d.roomId));
  reportPresence(true);
}

function onUpdated(p: RoomPatch): void {
  const r = room.value;
  if (!r) return;
  clock.serverTime(p.serverTime);
  const { users, ...rest } = p;
  let list = r.users;
  if (users) {
    const byId = new Map(list.map((u) => [u.userId, u]));
    for (const id of users.removed ?? []) byId.delete(id);
    for (const u of users.upserts ?? []) byId.set(u.userId, u);
    list = [...byId.values()];
  }
  room.value = { ...r, ...rest, users: list };
}

function onInit(g: GameState): void {
  if (!current) return;
  gs = g;
  fires = 0;
  clearPending();
  stopForGame();
  batch(() => {
    if (typeof g.controlling === 'boolean') controlling.value = g.controlling;
    offers.value = { undo: g.undoOffer ?? undefined };
    publish();
  });
  clock.set(g.timer);
  if (g.timerSync) clock.sync(g.timerSync);
  if (!g.timerSync || g.status !== 'ongoing') clock.stop();
  applied();
  board?.resize();
  markReady('board');
}

function setStatus(status: GameState['status'], sync?: TimerSync): void {
  if (!gs) return;
  gs.status = status;
  if (sync) clock.sync(sync);
  else if (status !== 'ongoing') clock.stop();
  publish();
  applied();
}

const offer = (kind: OfferKind) => (d: Offer) => { offers.value = { ...offers.value, [kind]: d }; };
const closeOffer = (kind: OfferKind) => () => { offers.value = { ...offers.value, [kind]: undefined }; };

onClient((c) => {
  c.quietReconnectOk = () => !playing() && !room.value?.users.find((u) => u.userId === myId())?.ready; // #434

  c.on('room:joined', onJoined);
  c.on('room:updated', onUpdated);
  c.on('room:control', (d: { roomId?: string; controlling: boolean }) => {
    if (!d || (d.roomId && d.roomId !== current)) return;
    controlling.value = d.controlling !== false;
    if (!controlling.value) clearPending();
    applied();
  });
  c.on('room:left', () => { if (current) lost(''); });
  c.on('room:kicked', (d: Coded) => { elsewhere.value = null; if (current) lost(serverMessage(d) || t('room.kicked')); });
  // Also sent to any reconnecting socket whose user is in no room (ROOM_GONE): then it only means "no game to return to".
  c.on('room:destroyed', (d: Coded) => { elsewhere.value = null; if (current) lost(serverMessage(d)); });
  c.on('room:error', (d: Coded) => {
    if (creating) { creating = false; notice.value = serverMessage(d); }
    else if (current && !room.value) lost(serverMessage(d), { keepElsewhere: d?.code === 'ALREADY_IN_ANOTHER_ROOM' || (!!elsewhere.value && elsewhere.value !== current) });
    else say(serverMessage(d));
  });

  c.on('game:init', onInit);
  c.on('game:moved2', (arr: unknown[]) => { if (gs) onMoved(MovedCodec.decode(arr, gs.players)); });
  c.on('game:swap2_state', (d: Partial<GameState> & { undoCancelled?: boolean }) => {
    if (!gs) return;
    Object.assign(gs, { board: d.board, currentTurn: d.currentTurn, moveCount: d.moveCount, swap2: d.swap2, players: d.players }, d.moveHistory ? { moveHistory: d.moveHistory } : {});
    if (d.undoCancelled) closeOffer('undo')();
    clearPending();
    publish();
    applied();
  });
  c.on('timer:sync', (s: TimerSync) => { if (!gs) return; clock.sync(s); armTurnWatchdog(); });
  c.on('game:ended', (d: { result?: GameResult }) => {
    if (!gs) return;
    clearPending();
    clock.stop();
    gs.status = 'finished';
    if (d.result) gs.result = d.result;
    offers.value = {};
    publish();
    applied();
  });
  c.on('game:undo_applied', (d: { cleared: Array<{ x: number; y: number }>; currentTurn: string; moveCount: number }) => {
    if (!gs) return;
    for (const { x, y } of d.cleared) { const row = gs.board[y]; if (row) row[x] = 0; }
    gs.currentTurn = d.currentTurn;
    gs.moveCount = d.moveCount;
    gs.moveHistory = gs.moveHistory.slice(0, d.moveCount);
    fires = 0;
    clearPending();
    closeOffer('undo')();
    applied();
  });
  c.on('game:interrupted', (d: { playerName: string; secondsLeft: number; timerSync?: TimerSync }) => {
    if (!gs) return;
    say(t('room.disconnected', { name: d.playerName, seconds: d.secondsLeft }));
    setStatus('interrupted', d.timerSync);
  });
  c.on('game:absent', (d: { playerName: string; abortable?: boolean }) => { // rated: the clock runs on
    if (gs) say(t(d.abortable ? 'room.absent_abortable' : 'room.absent', { name: d.playerName }));
  });
  c.on('game:resumed', (d: { playerId?: string; timerSync?: TimerSync }) => {
    if (!gs) return;
    if (d?.playerId !== myId() && mine()) say(t('room.reconnected'));
    setStatus('ongoing', d?.timerSync);
  });
  c.on('game:error', (d: Coded) => say(serverMessage(d)));
  c.on('game:draw_offered', offer('draw'));
  c.on('game:draw_declined', closeOffer('draw'));
  c.on('game:time_offered', offer('time'));
  c.on('game:time_granted', closeOffer('time'));
  c.on('game:time_declined', closeOffer('time'));
  c.on('game:undo_offered', offer('undo'));
  c.on('game:undo_declined', closeOffer('undo'));

  // A join refused by the tab limit is sent again once a retry is admitted (B576).
  c.on('disconnect', () => { creating = false; });
  c.on('session:tab_limit', () => { tabLimited = true; creating = false; });
  c.on('session:me', () => {
    if (tabLimited && current && !room.value) c.enter({ roomId: current });
    tabLimited = false;
  });

  // If the route already moved to /room?id=... while signed out (e.g. while login was in flight), join now.
  if (started) follow(routeRoomId());
});

onDisconnect(() => {
  current = null;
  creating = false;
  tabLimited = false;
  sentAway = null;
  elsewhere.value = null;
  notice.value = '';
  reset();
});

/** Start following the route. After connect(), so a deep link to a room joins at once. */
export function startRoomStore(): void {
  started = true;
  effect(() => {
    const id = routeRoomId();
    untracked(() => { creating = false; follow(id); });
  });
  document.addEventListener('visibilitychange', onReturn);
  window.addEventListener('focus', onReturn);
  window.addEventListener('blur', () => reportPresence());
  setInterval(() => reportPresence(), 2000);
}
