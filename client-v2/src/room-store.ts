/**
 * room-store.ts — one room per tab: events, moves and the board, outside Preact.
 *
 * A move goes socket → `gs` (plain object) → BoardRenderer + RoomClock and touches NO signal, so it never renders a
 * component. Signals change only with room data (seats, presence), game start/end, offers and control.
 *
 * Behaviour carried over from client/js/room-socket.js, game-ui.js, chat-ui.js and room-ui.js: optimistic stone, move
 * ack + one retry, the moveCount gap check (#152), the turn and confirm watchdogs (#154), room:updated as a patch,
 * presence reports, Swap2 and Renju (Taraguchi-10 / Yamaguchi) openings, Renju forbidden cells, offers, chat, sounds
 * (only the tab that controls the game plays them, F573), scores, settings and kick (F591).
 */
import { unpack, type Snapshot } from './snapshot';
import { batch, effect, signal, untracked } from '@preact/signals';
import { getClickMode } from './click-mode';
import { RoomClock } from './clock';
import { engine, stopForGame } from './engine';
import { serverMessage, t, setLang } from './i18n';
import { markReady, moveAckMs, movePaintMs } from './metrics';
import type { MovesView } from './room-dom';
import { navigate, roomPath, route } from './router';
import { getClient, me, onClient, onDisconnect } from './socket';
import { BoardRenderer, MovedCodec } from './v1';
import type {
  AudioApi, BoardApi, RenjuApi, RenjuOpeningUIApi, Cell, ChatMsg, Coded, Color, GameResult, GameState, MoveAck, Moved, Offer, Player, RoomData, RoomPatch, RoomSettings, ScorePair,
  ScoreEntry, Side, Swap2, TimerSync,
} from './types';

// = game-ui.js / room-socket.js; the reasoning behind each number is there.
const MOVE_ACK_TIMEOUT_MS = 5000;
const MOVE_CONFIRM_TIMEOUT_MS = 2500;
const WAIT_FRACTION = 0.75;
const WAIT_CEILING_MS = 83500;
const WATCHDOG_MIN_MS = 3000;
const WATCHDOG_FLOOR_MS = 15000;
const WATCHDOG_MAX_BACKOFF = 5;
/** v1 modules that ride in the room chunk (room-kit.ts). Absent until the room page loads: no board, no sound yet. */
export interface RoomKit {
  Renju: RenjuApi; RenjuOpeningUI: RenjuOpeningUIApi; audio: AudioApi | null;
  loadProfanityFilter(): Promise<{ filterMessage(s: string): string } | null>;
}
let kit: RoomKit | null = null;
export function installKit(k: RoomKit): void { kit = k; }

const CHAT_MAX = 200;
const CHAT_ACK_MS = 6000; // = room.js
const CHAT_TRIES = 3;

/**
 * What components show of the game. Changes on start/end and opening steps, never on an ordinary move.
 * `sides`: whose clock is whose; during an opening the colours are not decided yet and the server keys the clocks by
 * first player = black, second = white (§B37). `openingTurn`: who acts in the opening (null once play starts).
 */
export interface GameMeta {
  gameId: string; status: GameState['status']; players: Player[]; rated: boolean; result: GameResult | null; opening: boolean;
  sides: Record<string, Side>; swap2: Swap2 | null; openingTurn: string | null;
}
export type OfferKind = 'draw' | 'time' | 'undo';

export const room = signal<RoomData | null>(null);
export const game = signal<GameMeta | null>(null);
export const controlling = signal(true);
export const offers = signal<Partial<Record<OfferKind, Offer>>>({});
/** Room chat: players' and spectators' messages and the system lines (v1 shows both in one list). */
export interface ChatLine { sys: boolean; text: string; from?: string; fromId?: string }
export const chat = signal<ChatLine[]>([]);
/** Shown on every route (a room that closed, a refused create). */
export const notice = signal('');
const NOTICE_MS = 5000; // = the shell's info toast
/** My live game while this tab shows another page: the opponent sees me as absent. */
export const elsewhere = signal<string | null>(null);
export const clock = new RoomClock();

let gs: GameState | null = null;
let board: BoardApi | null = null;
let current: string | null = null;   // the room this tab shows
let creating = false;
let expectedRoom: { id: string; until: number } | null = null;
let tabLimited = false;
let started = false;

/** Mark a roomId as expected so an imminent server-pushed `room:joined` (quick match / accepted challenge) navigates here. */
export function expectRoom(roomId: string): void {
  if (roomId) expectedRoom = { id: roomId, until: Date.now() + 15000 };
}
// Swap2 opening extras from game:swap2_state (v1 keeps them as gameState._nextColor / _lastStone).
let nextColor: Color | null = null;
let lastStone: Cell | null = null;

const routeRoomId = (): string | null => (route.value.name === 'room' ? route.value.query.get('id') : null);

const emit = (ev: string, data: object = {}) => getClient()?.emit(ev, data);
const myId = () => me.value?.userId ?? '';
const mine = () => gs?.players.find((p) => p.userId === myId());
const sideOf = (c: Color): Side => (c === 'BLACK' ? 'black' : 'white');
export const currentGame = (): GameState | null => gs;

// The handle v1 exposes as window.RoomState (room.js), read-only: the e2e specs drive both UIs through it (#599).
(window as any).setLanguage = setLang; // v1's i18n.js global
(window as any).RoomState = {
  get gameState() { return gs; },
  get myUser() { return me.value; },
  get roomData() { return room.value; },
  get myRole() { return room.value?.users.find((u) => u.userId === me.value?.userId)?.role ?? null; },
  get mySlot() { return room.value ? room.value.users.find((u) => u.userId === me.value?.userId)?.slot ?? null : null; },
  get boardRenderer() { return board; },
  get timerValues() { return clock.values; },
};

function push(line: ChatLine): void { chat.value = [...chat.value.slice(1 - CHAT_MAX), line]; }
function say(text: string): void { if (text) push({ sys: true, text }); }
const warn = (text: string) => { if (text) say(`⚠ ${text}`); };

/** Sounds come from the one tab that controls the game (F573); a view-only sibling tab stays silent. */
function sound(play: (a: AudioApi) => void): void {
  const a = kit?.audio;
  if (a && controlling.value) { try { play(a); } catch { /* audio blocked */ } }
}

/** Whose clock (black/white) belongs to `userId`, also during an opening (= RoomUI.playerClock). */
function clockSide(g: GameState, userId: string): Side | null {
  const p = g.players.find((x) => x.userId === userId);
  if (p?.color) return sideOf(p.color);
  const sw = g.swap2;
  if (sw?.enabled && !sw.colorsAssigned) {
    if (userId === sw.firstPlayerId) return 'black';
    if (userId === sw.secondPlayerId) return 'white';
  }
  return null;
}

// ── Board ───────────────────────────────────────────────────────────────────

/** Put the board into `host`; Preact renders that element empty and never looks inside. */
export function mountBoard(host: HTMLElement): () => void {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'game-canvas';
  const wrap = document.createElement('div');
  wrap.className = 'board-canvas-wrap';
  wrap.id = 'board-wrap';
  wrap.appendChild(svg);
  host.appendChild(wrap);
  const b = new BoardRenderer(svg, { boardSize: gs?.boardSize ?? room.value?.settings.boardSize ?? 17, clickMode: getClickMode(), onCellClick: cellClick });
  board = b;
  drawBoard();
  const raf = requestAnimationFrame(() => { b.resize(); if (gs) markReady('board'); });
  // The room's own quick switch: a cell already picked in 2-tap mode is dropped.
  const onClickMode = () => { (b as any).clickMode = getClickMode(); b.clearPending(); };
  window.addEventListener('clickmodechange', onClickMode);
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('clickmodechange', onClickMode);
    b.destroy();
    host.replaceChildren();
    if (board === b) board = null;
  };
}

// ── Move list and reactions (#600): imperative views the room page binds ─────

let moves: MovesView | null = null;
const drawMoves = () => moves?.update(gs?.moveHistory ?? [], gs?.boardSize ?? 17);
export function bindMoves(view: MovesView): () => void {
  moves = view;
  drawMoves();
  return () => { if (moves === view) moves = null; };
}

let float: ((kind: string) => void) | null = null;
export function bindReactions(show: (kind: string) => void): () => void {
  float = show;
  return () => { if (float === show) float = null; };
}
let reactedAt = 0;
/** 👏 (#368): played here at once, the server broadcasts to everyone else. */
export function react(): void {
  const now = Date.now();
  if (!room.value || now - reactedAt < 250) return; // = room-stage.js: the server allows 8 per 3 s
  reactedAt = now;
  float?.('clap');
  emit('room:react', { kind: 'clap' });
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
  if (inOpening(gs)) { drawOpening(gs); return; }
  const canPlay = !!my && controlling.value && gs.status === 'ongoing';
  const last = gs.moveHistory[gs.moveHistory.length - 1];
  board.setState({
    boardSize: gs.boardSize, board: gs.board, walls: gs.walls, portals: gs.portals, firstMoveZones: gs.firstMoveZones,
    showZones: gs.walls.length > 0 && gs.moveCount === 0, myColor: my?.color ?? null, moveHistory: gs.moveHistory,
    lastMove: last ? { x: last.x, y: last.y } : null, winLine: gs.result?.winLine ?? null,
    interactive: canPlay, isMyTurn: canPlay && gs.currentTurn === myId(), peek: !my || !controlling.value,
    forbidden: forbiddenCells(gs), offers: [], // Renju opening offers vanish once White picks (#427)
  });
}

/** = GameUI.renderSwap2's board part: who may click, the stone preview, the Renju zone and offered 5th moves. */
function drawOpening(g: GameState): void {
  const sw = g.swap2!;
  const rx = kit!.RenjuOpeningUI.active(sw);
  const placing = rx ? kit!.RenjuOpeningUI.clickActs(sw) : sw.openingPhase === 'place3' || sw.openingPhase === 'place2';
  const acts = placing && controlling.value && g.currentTurn === myId();
  const zone = rx ? kit!.RenjuOpeningUI.zoneCells(g.boardSize, sw.zone) : [];
  board!.setState({
    boardSize: g.boardSize, board: g.board, walls: g.walls, portals: g.portals, moveHistory: g.moveHistory,
    interactive: acts, isMyTurn: acts, peek: !mine() || !controlling.value,
    myColor: rx ? kit!.RenjuOpeningUI.previewColor(sw) : nextColor, lastMove: lastStone,
    firstMoveZones: rx ? zone : g.firstMoveZones, showZones: zone.length > 1, // the centre point alone needs no highlight
    offers: rx ? sw.offers ?? [] : [], winLine: null, forbidden: [],
  });
}

/** Renju: the cells Black may not play, shown to Black on their turn; the server is the judge (#425). */
function forbiddenCells(g: GameState): Cell[] {
  const rule = room.value?.settings.winningRule ?? g.winningRule;
  if (rule !== 'renju' || g.status !== 'ongoing' || g.currentTurn !== myId() || mine()?.color !== 'BLACK') return [];
  try { return kit!.Renju.forbiddenPoints(g.board.map((r) => r.slice())).map(({ x, y }) => ({ x, y })); } catch { return []; }
}

const inOpening = (g: GameState) => !!g.swap2?.enabled && g.swap2.openingPhase !== 'play';

/** Board, clock colours and the watchdog after any change of `gs`. */
function applied(): void {
  clock.live = gs?.status === 'ongoing';
  drawBoard();
  drawMoves();
  clock.paint();
  armTurnWatchdog();
}

/** Publish what components show of the game. Not called for an ordinary move. */
function publish(): void {
  const g = gs;
  game.value = g && {
    gameId: g.gameId, status: g.status, players: g.players.map((p) => ({ ...p })), rated: g.rated, result: g.result, opening: inOpening(g),
    sides: Object.fromEntries(g.players.flatMap((p) => { const s = clockSide(g, p.userId); return s ? [[p.userId, s]] : []; })),
    swap2: g.swap2 ? { ...g.swap2 } : null, openingTurn: inOpening(g) ? g.currentTurn : null,
  };
}

// ── Moves ───────────────────────────────────────────────────────────────────

const newMoveId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) => (v % 36).toString(36)).join('');

function clearPending(): void {
  board?.setOptimisticStone(null);
  clock.predict(null);
  clearTimeout(confirmTimer);
}

/** Board click: an opening step goes to game:swap2_place (the server checks it), anything else is a move. */
function cellClick(x: number, y: number): void {
  if (!gs || !controlling.value) return;
  if (inOpening(gs)) {
    const sw = gs.swap2!;
    if (gs.currentTurn === myId() && (sw.openingPhase === 'place3' || sw.openingPhase === 'place2' || kit!.RenjuOpeningUI.clickActs(sw))) {
      emit('game:swap2_place', { x, y });
    }
    return;
  }
  play(x, y);
}

function play(x: number, y: number): void {
  const my = mine();
  if (!gs || !my?.color || !board || !controlling.value || gs.status !== 'ongoing' || inOpening(gs)) return;
  if (gs.board[y]?.[x] !== 0 || gs.currentTurn !== myId() || board.optimisticStone) return;
  const t0 = performance.now();
  board.setOptimisticStone({ x, y, color: my.color });
  clock.predict(my.color === 'BLACK' ? 'white' : 'black');
  sound((a) => a.playMoveSound(false)); // our own move sounds at the click, not at the confirmation (#155)
  requestAnimationFrame(() => movePaintMs.push(performance.now() - t0));
  sendMove(x, y, newMoveId(), false);
}

function sendMove(x: number, y: number, moveId: string, isRetry: boolean): void {
  const at = Date.now();
  const state = gs;
  const count = gs?.moveCount;
  const crtt = clock.halfRttMs > 0 ? Math.round(clock.halfRttMs) : undefined;
  getClient()?.emitAck('game:move2', MovedCodec.encodeMove(crtt === undefined ? { x, y, moveId } : { x, y, moveId, crtt }), MOVE_ACK_TIMEOUT_MS, (err, res: MoveAck | undefined) => {
    if (!err) { clock.rtt(Date.now() - at); moveAckMs.push(Date.now() - at); }
    // A broadcast or full snapshot already superseded this attempt. An old timeout must
    // never retry it or clear the next optimistic stone.
    if (!gs || gs !== state || gs.moveCount !== count) {
      // Superseded (a snapshot, undo or swap changed the position). A refusal still has to take
      // back its own stone, but never a newer one at another cell.
      const s = board?.optimisticStone;
      if (res?.error && s && s.x === x && s.y === y) { clearPending(); say(serverMessage(res)); }
      return;
    }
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
    // Socket.IO delivers the broadcast before its ack. A higher confirmed count proves a gap.
    if (res?.ok && typeof res.moveCount === 'number' && res.moveCount > gs.moveCount) {
      resync();
      return;
    }
    // Compatibility with an ack that has no count.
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
  const own = !!s && s.x === d.x && s.y === d.y;
  const opponent = mine()?.color !== d.color;
  if (opponent || !own) sound((a) => a.playMoveSound(opponent)); // own predicted move already sounded
  if (own) { board!.setOptimisticStone(null); clearTimeout(confirmTimer); }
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
  nextColor = null;
  lastStone = null;
  clock.reset();
  drawMoves();
  batch(() => { room.value = null; game.value = null; offers.value = {}; chat.value = []; controlling.value = true; });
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

/** Where `room:left` lands: the Rooms page, unless the button pressed promises somewhere else (#619). */
let leftTo = '/#rooms';
export function leaveRoom(to = '/#rooms'): void { leftTo = to; emit('room:leave'); }

/** Out of the room (left, gone or refused): forget it without a detach, then go home or to `opts.to`. */
function lost(message: string, opts: { keepElsewhere?: boolean; to?: string } = {}): void {
  if (!opts.keepElsewhere) elsewhere.value = null;
  notice.value = message;
  getClient()?.detach();
  current = null;
  reset();
  navigate(opts.to ?? '/', { replace: true });
}

export const sit = (slot: 1 | 2): void => emit('room:sit', { slot });
export const stand = (): void => emit('room:stand');
export const ready = (): void => emit('room:ready');
export const takeControl = (): void => emit('room:take_control', current ? { roomId: current } : {});

/** Game actions: only my own live game, from the tab that controls it (a view-only tab is read-only, F573). */
const canAct = (): boolean => controlling.value && !!mine() && gs?.status === 'ongoing';
export const resign = (): void => { if (canAct()) emit('game:resign'); };
export const answer = (kind: OfferKind, yes: boolean): void => { if (canAct()) emit(`game:${kind}_${yes ? 'accept' : 'decline'}`); };
const REQUEST: Record<OfferKind, string> = { draw: 'game:draw_offer', time: 'game:request_time', undo: 'game:undo_request' };
/** One request of a kind at a time; undo and time only in a friendly (unrated) game, as v1 shows them. */
export function request(kind: OfferKind): void {
  if (!canAct() || offers.value[kind] || (kind !== 'draw' && gs!.rated === true)) return;
  emit(REQUEST[kind]);
}
/** Swap2 / Renju opening choice: 'white' | 'black' | 'place' (Swap2), 'stay' | 'swap' | 'offer' (Renju). */
export const openingChoice = (choice: string): void => { if (canAct() && gs!.currentTurn === myId()) emit('game:swap2_choice', { choice }); };
/** Yamaguchi: the first player declares how many 5th moves they will offer (#427). */
export const declareOffers = (n: number): void => { if (n >= 1 && canAct() && gs!.currentTurn === myId()) emit('game:swap2_choice', { choice: 'declare', n }); };

const amHost = (): boolean => !!room.value && room.value.hostId === myId();
/** Host only, outside a game (the server checks both again). */
export function kick(userId: string): void {
  if (amHost() && userId !== myId() && room.value!.state !== 'playing' && controlling.value) emit('room:kick', { userId });
}
export function saveSettings(settings: RoomSettings): void {
  if (amHost() && room.value!.state !== 'playing') emit('room:settings', { settings });
}

// ── Chat (= room.js sendChatReliably, chat-ui.js systemText) ───────────────

let profanity: { filterMessage(s: string): string } | null = null;
export const warmChat = (): void => { void kit?.loadProfanityFilter().then((f) => { profanity = f; }); };

export function sendChat(raw: string): boolean {
  const text = raw.trim();
  if (!text || !getClient()) return false;
  sendReliably(profanity ? profanity.filterMessage(text) : text);
  return true;
}

function sendReliably(text: string, cid = Date.now().toString(36) + Math.random().toString(36).slice(2, 8), tries = 1): void {
  const c = getClient();
  c?.emitAck('chat:message', { text, cid }, CHAT_ACK_MS, (err) => {
    if (!err) return;
    if (tries >= CHAT_TRIES) { warn(t('room.chat_not_sent', { text })); return; }
    const retry = () => sendReliably(text, cid, tries + 1);
    const sock = getClient()?.socket;
    if (!sock) return;
    if (sock.connected) retry(); else sock.once('connect', retry);
  });
}

/** ROOM_SETTINGS_CHANGED carries vars.changes ([{k, v}]): name what changed (#286). */
function settingLabel(k: string, v: unknown): string | null {
  const on = t(v ? 'sys.set_on' : 'sys.set_off');
  switch (k) {
    case 'boardSize': return `${t('modal.board_size')}: ${v}×${v}`;
    case 'winningRule': return t(`rule.${v}`);
    case 'ruleWall': return `${t('modal.rule_wall')}: ${on}`;
    case 'rulePortal': return `${t('modal.rule_portal')}: ${on}`;
    case 'ruleSwap2': return `Swap2: ${on}`;
    case 'openingRule': return `${t('modal.opening')}: ${v ? t(`rule.opening_${v}`) : t('rule.none')}`;
    case 'ranked': return `${t('room.ranked')}: ${on}`;
    case 'timerMode': return `${t('modal.timer_mode')}: ${t(`room.timer_${v}`)}`;
    case 'timerSeconds': return `${t('sys.set_timer_seconds')}: ${v}s`;
    case 'timerIncrementSeconds': return `${t('sys.set_increment')}: +${v}s`;
    default: return null;
  }
}

export function systemText(m: ChatMsg): string {
  if (!m.code) return m.text ?? '';
  if (m.code === 'ROOM_SETTINGS_CHANGED' && Array.isArray(m.vars?.changes)) {
    const detail = (m.vars!.changes as Array<{ k: string; v: unknown }>).map((c) => settingLabel(c.k, c.v)).filter(Boolean).join('; ');
    if (detail) return t('sys.room_settings_changed_detail', { detail });
  }
  return t(`sys.${m.code.toLowerCase()}`, m.vars);
}

/** Friend-challenge series (#222): { total, score: {userId: wins}, winnerId, reason, rating }. */
interface SeriesView { total: number; score: Record<string, number>; winnerId?: string; reason?: string; rating?: { swap?: { winnerId: string; winnerAfter: number } } }
function seriesScore(v: SeriesView) {
  const name = (id: string) => room.value?.users.find((u) => u.userId === id)?.displayName ?? '?';
  return { name, text: Object.keys(v.score).map((id) => `${name(id)} ${v.score[id]}`).join(' – ') };
}

/** Score table rows, best first (= RoomUI.renderScoreTable): win 1, draw ½, then more wins, fewer losses, name. */
export function scoreRows(r: RoomData): ScoreEntry[] {
  const raw = r.scoreTable ?? {};
  if (!Object.values(raw).some((e) => (e.win ?? 0) + (e.loss ?? 0) + (e.draw ?? 0) > 0)) return [];
  const all: Record<string, ScoreEntry> = { ...raw };
  for (const u of r.users) if (u.slot && !all[u.userId]) all[u.userId] = { name: u.displayName, win: 0, loss: 0, draw: 0 };
  const pts = (e: ScoreEntry) => (e.win ?? 0) + (e.draw ?? 0) / 2;
  return Object.values(all).sort((a, b) => pts(b) - pts(a) || (b.win ?? 0) - (a.win ?? 0) || (a.loss ?? 0) - (b.loss ?? 0)
    || String(a.name ?? '').localeCompare(String(b.name ?? '')));
}
export type { ScorePair };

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
  const expected = !!expectedRoom && expectedRoom.id === d.roomId && Date.now() <= expectedRoom.until;
  // A room the server pushed (accepted challenge): this socket has not joined it, so every game action
  // would be refused. v1 joins by loading room.html; here the join is sent below.
  const pushed = d.roomId !== current && !creating;
  if (d.roomId !== current) {
    if (!creating && !expected) {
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
  expectedRoom = null;
  const c = getClient();
  if (c?.socket) c.socket.auth = { ...(c.socket.auth as object), roomPage: true, roomId: d.roomId }; // reconnect = enter here again
  if (pushed) c?.enter({ roomId: d.roomId });
  clearPending();
  clock.serverTime(d.serverTime);
  const { gameState, timer, timerSync, ...data } = d;
  gs = gameState ?? null;
  nextColor = null;
  lastStone = null;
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
  nextColor = null;
  lastStone = null;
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

  c.on('room:joined', (d: Omit<RoomData, 'gameState'> & { gameState?: Snapshot<GameState> }) =>
    onJoined({ ...d, gameState: d.gameState && unpack<GameState>(d.gameState) }));
  c.on('room:updated', onUpdated);
  c.on('room:control', (d: { roomId?: string; controlling: boolean }) => {
    if (!d || (d.roomId && d.roomId !== current)) return;
    controlling.value = d.controlling !== false;
    if (!controlling.value) clearPending();
    applied();
  });
  c.on('room:left', () => { const to = leftTo; leftTo = '/#rooms'; if (current) lost('', { to }); });
  c.on('room:kicked', (d: Coded) => { elsewhere.value = null; if (current) lost(serverMessage(d) || t('room.kicked')); });
  // Also sent to any reconnecting socket whose user is in no room (ROOM_GONE): then it only means "no game to return to".
  c.on('room:destroyed', (d: Coded) => { elsewhere.value = null; if (current) lost(serverMessage(d)); });
  c.on('room:error', (d: Coded) => {
    if (creating) { creating = false; notice.value = serverMessage(d); }
    else if (current && !room.value) lost(serverMessage(d), { keepElsewhere: d?.code === 'ALREADY_IN_ANOTHER_ROOM' || (!!elsewhere.value && elsewhere.value !== current) });
    else warn(serverMessage(d));
  });

  c.on('room:react', (d: { kind?: string }) => { if (room.value && d?.kind) float?.(d.kind); });
  c.on('chat:message', (m: ChatMsg) => {
    if (!room.value || !m) return;
    // User text stays as the server sent it (`<`/`>` escaped); the page decodes it into a text node.
    push(m.isSystem ? { sys: true, text: systemText(m) } : { sys: false, from: m.from, fromId: m.fromId, text: m.text ?? '' });
  });
  c.on('chat:error', (d: Coded) => warn(serverMessage(d)));
  // Rating change after a ranked game (#182): everyone gets the payload, each shows only their own line.
  c.on('rating:update', (d: { category: string; players?: Array<{ userId: string; before: number; after: number; delta: number; provisional?: boolean }> }) => {
    const p = d?.players?.find((x) => x.userId === myId());
    if (!p) return;
    const sign = p.delta > 0 ? '+' : p.delta < 0 ? '−' : '±';
    say(t('sys.rating_update', { category: t(`rule.${d.category}`), before: p.before, after: p.after, delta: sign + Math.abs(p.delta),
      provisional: p.provisional ? t('sys.rating_provisional') : '' }));
  });
  c.on('series:update', (v: SeriesView) => { if (v?.score) say(t('series.status', { n: v.total, score: seriesScore(v).text })); });
  c.on('series:end', (v: SeriesView) => {
    if (!v?.score) return;
    const { name, text } = seriesScore(v);
    if (v.reason === 'abandoned') say(t('series.end_abandoned'));
    say(v.winnerId ? t('series.end_win', { name: name(v.winnerId), score: text }) : t('series.end_tie', { score: text }));
    const swap = v.rating?.swap;
    if (swap) say(t('series.swap', { name: name(swap.winnerId), r: swap.winnerAfter }));
  });

  c.on('game:init', (d: Snapshot<GameState>) => onInit(unpack<GameState>(d)));
  c.on('game:moved2', (arr: unknown[]) => { if (gs) onMoved(MovedCodec.decode(arr, gs.players)); });
  c.on('game:swap2_state', (d: Partial<GameState> & { undoCancelled?: boolean; nextColor?: Color | null; lastStone?: Cell | null }) => {
    if (!gs) return;
    Object.assign(gs, { board: d.board, currentTurn: d.currentTurn, moveCount: d.moveCount, swap2: d.swap2, players: d.players }, d.moveHistory ? { moveHistory: d.moveHistory } : {});
    nextColor = d.nextColor ?? null;
    if (d.lastStone) lastStone = d.lastStone;
    if (d.undoCancelled) closeOffer('undo')();
    clearPending();
    fires = 0; // a full-state load without a timerSync: re-point the watchdog at this turn (#154)
    lastFire = '';
    publish();
    applied();
  });
  c.on('timer:sync', (s: TimerSync) => { if (!gs) return; clock.sync(s); armTurnWatchdog(); });
  c.on('game:ended', (d: { result?: GameResult; scoreTable?: RoomData['scoreTable']; scoreHistory?: ScorePair[] }) => {
    if (!gs) return;
    clearPending();
    clock.stop();
    gs.status = 'finished';
    if (d.result) gs.result = d.result;
    batch(() => {
      if (room.value && (d.scoreTable || d.scoreHistory)) {
        room.value = { ...room.value, ...(d.scoreTable ? { scoreTable: d.scoreTable } : {}), ...(d.scoreHistory ? { scoreHistory: d.scoreHistory } : {}) };
      }
      offers.value = {};
      publish();
    });
    applied();
    // The win/lose cue, for a seated player (= room-socket.js game:ended).
    const seated = !!room.value?.users.some((u) => u.userId === myId() && u.slot);
    const w = d.result?.winner;
    if (seated && w && w !== 'draw') sound((a) => (w === myId() ? a.playWinSound() : a.playLoseSound()));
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
  c.on('game:error', (d: Coded) => warn(serverMessage(d)));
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
  expectedRoom = null;
  tabLimited = false;
  sentAway = null;
  elsewhere.value = null;
  notice.value = '';
  reset();
});

/** The last 10 s of my own clock beep once a second (= room-socket.js tickLocal). Writes no signal. */
clock.onTick = () => {
  if (!gs || gs.status !== 'ongoing' || gs.currentTurn !== myId()) return;
  const side = clockSide(gs, myId());
  const left = side ? clock.values[side] : 0;
  if (side && clock.active === side && left > 0 && left <= 10) sound((a) => a.playTimerTickSound());
};

/** Start following the route. After connect(), so a deep link to a room joins at once. */
export function startRoomStore(): void {
  started = true;
  // #612: the lobby notice hides by itself; a new one starts the time again.
  effect(() => {
    if (!notice.value) return;
    const hide = setTimeout(() => { notice.value = ''; }, NOTICE_MS);
    return () => clearTimeout(hide);
  });
  effect(() => {
    const id = routeRoomId();
    const bare = !id && route.value.name === 'room';
    untracked(() => {
      creating = false;
      follow(id);
      // #40: a bare /room has nothing to join, so nothing would ever end the entry overlay. Signed out, Login shows.
      if (bare && getClient()) navigate('/', { replace: true });
    });
  });
  document.addEventListener('visibilitychange', onReturn);
  window.addEventListener('focus', onReturn);
  window.addEventListener('blur', () => reportPresence());
  setInterval(() => reportPresence(), 2000);
}
