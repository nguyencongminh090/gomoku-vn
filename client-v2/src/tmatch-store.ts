/**
 * tmatch-store.ts — live tournament match state, imperative board & clock, outside Preact.
 *
 * Moves (`tmatch:moved2`) and clock ticks (`RoomClock`) update `gs`, `BoardRenderer`, `RoomClock`,
 * and the imperative move list DOM without writing any Preact signal (0 component re-renders per move/tick).
 *
 * Preserves all tournament match invariants:
 *   - F572 SPA detach (`tmatch:unsubscribe` on route leave) → triggers #566 absence grace
 *   - #568 pause enforcement: `gs.status = 'interrupted'` locks board & blocks moves while any player is away
 *   - #558 series between-games transition & absence countdown (`absenceUntil`)
 *   - #570 audience chat isolation (server-enforced spectator room + clean per-match chat reset)
 *   - #561 auto-queue chained assignment handler (SPA navigation without reload)
 *   - F642 auto-queue waiting room: opening the match page is the check-in (`tmatch:waiting` until `tmatch:init`)
 *   - F573 multi-tab controlling tab (view-only siblings + `tmatch:take_control` + single-tab audio)
 */
import { unpack, type Snapshot } from './snapshot';
import { batch, effect, signal, untracked } from '@preact/signals';
import { RoomClock } from './clock';
import { turnWatchdog } from './turn-watchdog';
import { movesView, type MovesView } from './room-dom';
import { stopForGame } from './engine';
import { serverMessage, t } from './i18n';
import { getClickMode } from './click-mode';
import { navigate, route, tournamentMatchPath, tournamentPath } from './router';
import { pushToast } from './shell-store';
import { elsewhere as roomElsewhere, game as roomGame, systemText } from './room-store';
import { getClient, me, onClient, onDisconnect } from './socket';
import { BoardRenderer, GvnSession, MovedCodec, pieceSvg, SocketClient } from './v1';
import type {
  AudioApi, BoardApi, Cell, ChatMsg, Coded, Color, GameResult, GameState, MoveAck, Moved, Offer, Player,
  RenjuApi, RenjuOpeningUIApi, Side, Swap2, TimerSync,
} from './types';

const MOVE_ACK_TIMEOUT_MS = 5000;
const CHAT_MAX = 200;

export interface TMatchKit {
  Renju: RenjuApi;
  RenjuOpeningUI: RenjuOpeningUIApi;
  audio: AudioApi | null;
  Coords: { label(x: number, y: number, size: number): string };
}

let kit: TMatchKit | null = null;
export function installTMatchKit(k: TMatchKit): void { kit = k; }

export interface TMatchTarget { tournamentId: string; pairingId: string }

export interface SeriesScoreItem { displayName: string; score: number; frameTier?: number; avatarUrl?: string | null }
export interface SeriesInfo {
  seriesMode?: 'single' | 'fixedCount' | 'raceToMargin';
  gameIndex?: number;
  seriesGameCount?: number | null;
  seriesTargetScore?: number | null;
  seriesMargin?: number | null;
  scores?: SeriesScoreItem[] | null;
  absenceUntil?: number | null;
}

export interface TMatchPlayer extends Player {
  frameTier?: number; avatarUrl?: string | null;
}

export interface TMatchMeta {
  tournamentId: string;
  pairingId: string;
  status: GameState['status'];
  players: TMatchPlayer[];
  result: GameResult | null;
  opening: boolean;
  sides: Record<string, Side>;
  swap2: Swap2 | null;
  openingTurn: string | null;
}

export interface TMatchChatLine {
  sys: boolean;
  text: string;
  from?: string;
  fromId?: string;
}

export interface TMatchSpectator {
  userId?: string;
  displayName: string;
}

export interface FinalOutcome {
  result: GameResult;
  seriesOverride?: { winnerUserId: string | null; isDraw: boolean } | null;
}

export interface SeriesTransition {
  result: GameResult;
  scores: SeriesScoreItem[];
  absenceUntil: number | null;
  readySent: boolean;
}

export interface NextAssignment {
  tournamentId: string;
  pairingId: string;
  opponentName?: string;
  noShowAt?: number | null;
}

/** F642: an assigned auto-queue match waiting for the opponent on this page (server `tmatch:waiting`). */
export interface TMatchWaiting {
  tournamentId: string;
  pairingId: string;
  tournamentName?: string | null;
  noShowAt: number | null;
  opponent: { displayName: string; frameTier?: number; avatarUrl?: string | null } | null;
}

export const matchMeta = signal<TMatchMeta | null>(null);
export const series = signal<SeriesInfo | null>(null);
export const controlling = signal(true);
export const drawOffer = signal<Offer | null>(null);
export const awayNotices = signal<string[]>([]);
export const spectators = signal<TMatchSpectator[]>([]);
export const chat = signal<TMatchChatLine[]>([]);
export const finalOutcome = signal<FinalOutcome | null>(null);
export const seriesTransition = signal<SeriesTransition | null>(null);
export const nextAssignment = signal<NextAssignment | null>(null);
export const tmatchElsewhere = signal<TMatchTarget | null>(null);
export const waiting = signal<TMatchWaiting | null>(null);
/** F642 decision 1: assigned while seated in a live casual game — offered, not forced (app banner). */
export const pendingMatch = signal<NextAssignment | null>(null);
// The assignment's once-per-tab redirect slot is spent on the banner, so the banner itself survives a reload.
const PENDING_KEY = 'gvn_aq_pending';
effect(() => {
  const p = pendingMatch.value;
  try {
    if (p) sessionStorage.setItem(PENDING_KEY, JSON.stringify(p));
    else sessionStorage.removeItem(PENDING_KEY);
  } catch { /* storage blocked */ }
});
export function restorePending(): void {
  try {
    const p = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null') as NextAssignment | null;
    if (p && p.tournamentId && p.pairingId && typeof p.noShowAt === 'number' && p.noShowAt > Date.now()) pendingMatch.value = p;
    else sessionStorage.removeItem(PENDING_KEY);
  } catch { /* storage blocked or bad JSON */ }
}
/** F642 decision 4: the result overlay moves on to the next assigned match after this long. */
export const NEXT_MATCH_AUTO_MS = 10_000;
export const clock = new RoomClock();

interface TMatchGameState extends Omit<GameState, 'players'> {
  tournamentId: string;
  pairingId: string;
  players: TMatchPlayer[];
}

let gs: TMatchGameState | null = null;
let board: BoardApi | null = null;
let moves: MovesView | null = null;
let current: TMatchTarget | null = null;
let nextColor: Color | null = null;
let lastStone: Cell | null = null;
let awayPlayers = new Map<string, string>();
let tabLimited = false;
let started = false;
let waitedPairingId: string | null = null; // F642: kept across reset() so a close arriving after the next redirect still tells the player

const myId = () => me.value?.userId ?? '';
const mine = (): TMatchPlayer | undefined => gs?.players.find((p) => p.userId === myId());
const sideOf = (c: Color): Side => (c === 'BLACK' ? 'black' : 'white');
const inOpening = (g: TMatchGameState) => !!g.swap2?.enabled && g.swap2.openingPhase !== 'play';
const isPlayingMatch = () => !!mine() && !!gs && gs.status !== 'finished';
/** Live or grace-paused: the server blocks only moves/opening while a player is away (#568), not resign/draw. */
const undecided = (g: TMatchGameState) => g.status === 'ongoing' || g.status === 'interrupted';

export const currentMatchState = (): TMatchGameState | null => gs;
export const isPlayerInMatch = (): boolean => !!mine();
export const isLeaveLocked = (): boolean => {
  if (!mine() || !controlling.value) return false;
  if (finalOutcome.value) return false;
  return !!(gs && gs.status !== 'finished') || !!seriesTransition.value;
};

function routeTarget(): TMatchTarget | null {
  if (route.value.name !== 'tournament-match') return null;
  const tournamentId = route.value.query.get('tournamentId');
  const pairingId = route.value.query.get('pairingId');
  return tournamentId && pairingId ? { tournamentId, pairingId } : null;
}

function boardDisplayMode(): 'stone' | 'paper' {
  try { return localStorage.getItem('play3cr_board_display') === 'stone' ? 'stone' : 'paper'; } catch { return 'paper'; }
}

function clockSide(g: TMatchGameState, userId: string): Side | null {
  const sw = g.swap2;
  if (sw?.enabled && !sw.colorsAssigned) {
    if (userId === sw.firstPlayerId) return 'black';
    if (userId === sw.secondPlayerId) return 'white';
  }
  const p = g.players.find((x) => x.userId === userId);
  if (p?.color) return sideOf(p.color);
  return null;
}

function pushChat(line: TMatchChatLine): void {
  chat.value = [...chat.value.slice(1 - CHAT_MAX), line];
}
function say(text: string): void { if (text) pushChat({ sys: true, text }); }

function sound(playFn: (a: AudioApi) => void): void {
  const a = kit?.audio;
  if (a && controlling.value) { try { playFn(a); } catch { /* autoplay blocked */ } }
}

function publishMeta(): void {
  const g = gs;
  matchMeta.value = g && {
    tournamentId: g.tournamentId,
    pairingId: g.pairingId,
    status: g.status,
    players: g.players.map((p) => ({ ...p })),
    result: g.result,
    opening: inOpening(g),
    sides: Object.fromEntries(g.players.flatMap((p) => { const s = clockSide(g, p.userId); return s ? [[p.userId, s]] : []; })),
    swap2: g.swap2 ? { ...g.swap2 } : null,
    openingTurn: inOpening(g) ? g.currentTurn : null,
  };
}

// ── Imperative move list (0 Preact re-renders per move) ─────────────────────

const syncMoves = (): void => { moves?.update(gs?.moveHistory ?? [], gs?.boardSize ?? 15); };

export function mountMoves(list: HTMLElement, pane: HTMLElement, grid: HTMLElement): () => void {
  const view = movesView(list, pane, () => t('room.moves_empty'), grid);
  moves = view;
  syncMoves();
  return () => { if (moves === view) moves = null; };
}

// ── Imperative board (outside Preact) ───────────────────────────────────────

function forbiddenCells(g: TMatchGameState): Cell[] {
  if (!kit?.Renju || g.winningRule !== 'renju' || g.status !== 'ongoing') return [];
  if (g.currentTurn !== myId() || mine()?.color !== 'BLACK') return [];
  try { return kit.Renju.forbiddenPoints(g.board.map((r) => r.slice())).map(({ x, y }) => ({ x, y })); } catch { return []; }
}

function drawOpening(g: TMatchGameState): void {
  if (!board) return;
  const sw = g.swap2!;
  const rx = !!kit?.RenjuOpeningUI.active(sw);
  const placing = rx ? kit!.RenjuOpeningUI.clickActs(sw) : (sw.openingPhase === 'place3' || sw.openingPhase === 'place2');
  const acts = placing && controlling.value && g.currentTurn === myId() && g.status === 'ongoing';
  const zone = rx ? kit!.RenjuOpeningUI.zoneCells(g.boardSize, sw.zone) : [];
  board.setState({
    boardSize: g.boardSize,
    board: g.board,
    walls: g.walls,
    portals: g.portals,
    moveHistory: g.moveHistory,
    interactive: acts,
    isMyTurn: acts,
    peek: !mine() || !controlling.value,
    myColor: rx ? kit!.RenjuOpeningUI.previewColor(sw) : nextColor,
    lastMove: lastStone,
    firstMoveZones: rx ? zone : g.firstMoveZones,
    showZones: zone.length > 1,
    offers: rx ? (sw.offers ?? []) : [],
    winLine: null,
    forbidden: [],
    displayMode: boardDisplayMode(),
  });
}

function drawBoard(): void {
  if (!board) return;
  if (!gs) {
    const n = 15;
    board.setState({
      boardSize: n,
      board: Array.from({ length: n }, () => Array(n).fill(0)),
      walls: [], portals: [], firstMoveZones: [], showZones: false,
      interactive: false, isMyTurn: false, lastMove: null, winLine: null, myColor: null, moveHistory: [],
      displayMode: boardDisplayMode(),
    });
    return;
  }
  if (inOpening(gs)) { drawOpening(gs); return; }
  const my = mine();
  // #568 pause enforcement: interactive is ONLY true when status === 'ongoing' (never while 'interrupted'!).
  const canPlay = !!my && controlling.value && gs.status === 'ongoing';
  const last = gs.moveHistory[gs.moveHistory.length - 1];
  board.setState({
    boardSize: gs.boardSize,
    board: gs.board,
    walls: gs.walls,
    portals: gs.portals,
    firstMoveZones: gs.firstMoveZones,
    showZones: gs.walls.length > 0 && gs.moveCount === 0,
    lastMove: last ? { x: last.x, y: last.y } : null,
    isMyTurn: canPlay && gs.currentTurn === myId(),
    interactive: canPlay,
    peek: !my || !controlling.value,
    myColor: my?.color ?? null,
    winLine: gs.result?.winLine ?? null,
    forbidden: forbiddenCells(gs),
    offers: [],
    moveHistory: gs.moveHistory,
    displayMode: boardDisplayMode(),
  });
}

function applied(): void {
  clock.live = gs?.status === 'ongoing';
  drawBoard();
  clock.paint();
  watchdog.arm();
}

export function mountBoard(host: HTMLElement): () => void {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'match-canvas';
  const wrap = document.createElement('div'); // v1's wrapper: board.js sizes the board from it
  wrap.className = 'board-canvas-wrap';
  wrap.id = 'board-wrap';
  wrap.appendChild(svg);
  host.appendChild(wrap);
  const b = new BoardRenderer(svg, {
    boardSize: gs?.boardSize ?? 15,
    clickMode: getClickMode(),
    displayMode: boardDisplayMode(),
    onCellClick: cellClick,
  });
  board = b;
  drawBoard();
  const onResize = () => b.resize();
  const onDisplay = () => drawBoard();
  // A cell already picked in 2-tap mode is dropped, as in casual rooms.
  const onClickMode = () => { (b as any).clickMode = getClickMode(); b.clearPending(); };
  window.addEventListener('resize', onResize);
  window.addEventListener('displaymodechange', onDisplay);
  window.addEventListener('clickmodechange', onClickMode);
  const raf = requestAnimationFrame(() => b.resize());
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('displaymodechange', onDisplay);
    window.removeEventListener('clickmodechange', onClickMode);
    b.destroy();
    host.replaceChildren();
    if (board === b) board = null;
  };
}

// ── Moves & gameplay actions ────────────────────────────────────────────────

const newMoveId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    return Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) => (v % 36).toString(36)).join('');
  }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
};

function clearOptimistic(): void {
  board?.setOptimisticStone(null);
  clock.predict(null);
  watchdog.confirmed();
}

function resubscribe(): void {
  if (!current) return;
  getClient()?.emit('tmatch:subscribe', { tournamentId: current.tournamentId, pairingId: current.pairingId });
}

// #669: a viewer has no turn of its own, so only a seated player is watched.
const watchdog = turnWatchdog({
  clock,
  waiting: () => (!gs || gs.status !== 'ongoing' || !mine() || gs.currentTurn === myId() ? null : `${gs.moveCount}|${gs.currentTurn}`),
  resync: resubscribe,
});

function onReturn(): void {
  watchdog.returned(gs?.status === 'ongoing');
}

function cellClick(x: number, y: number): void {
  if (!gs || !controlling.value || !current) return;
  if (gs.status !== 'ongoing') return; // #568: paused/interrupted or finished match rejects clicks
  if (inOpening(gs)) {
    const sw = gs.swap2!;
    const rxActs = !!kit?.RenjuOpeningUI.clickActs(sw);
    if (gs.currentTurn === myId() && (sw.openingPhase === 'place3' || sw.openingPhase === 'place2' || rxActs)) {
      getClient()?.emit('tmatch:swap2_place', { tournamentId: current.tournamentId, pairingId: current.pairingId, x, y });
    }
    return;
  }
  play(x, y);
}

export function play(x: number, y: number): void {
  const my = mine();
  if (!gs || !current || !my?.color || !controlling.value || gs.status !== 'ongoing' || inOpening(gs)) return;
  if (gs.board[y]?.[x] !== 0 || gs.currentTurn !== myId() || board?.optimisticStone) return;
  const state = gs;
  const count = gs.moveCount;
  const moveId = newMoveId();
  const pairingId = current.pairingId;
  board?.setOptimisticStone({ x, y, color: my.color });
  clock.predict(my.color === 'BLACK' ? 'white' : 'black');
  sound((a) => a.playMoveSound(false));
  const attempt = (isRetry: boolean) => {
    const at = Date.now();
    getClient()?.emitAck('tmatch:move2', [x, y, moveId, pairingId], MOVE_ACK_TIMEOUT_MS, (err, res: MoveAck | undefined) => {
      if (!err) clock.rtt(Date.now() - at);
      if (!gs || gs !== state || gs.moveCount !== count) {
        const s = board?.optimisticStone;
        if (res?.error && s && s.x === x && s.y === y) { clearOptimistic(); say(`⚠ ${serverMessage(res)}`); }
        return;
      }
      if (err) {
        if (gs.status !== 'ongoing') return;
        if (!isRetry) {
          board?.markOptimisticWarning();
          say(t('room.move_retrying'));
          attempt(true);
          return;
        }
        say(t('room.move_failed'));
        resubscribe();
        return;
      }
      if (res && res.error) {
        clearOptimistic();
        say(`⚠ ${serverMessage(res)}`);
      } else if (res?.ok && typeof res.moveCount === 'number' && res.moveCount > gs.moveCount) {
        // Same ordering as casual rooms. The ack arrived without its preceding broadcast.
        resubscribe();
      } else {
        watchdog.expectConfirm(() => gs?.status === 'ongoing' && !!board?.optimisticStone);
      }
    });
  };
  attempt(false);
}

export function openingChoice(choice: string): void {
  if (!gs || !current || !controlling.value || gs.status !== 'ongoing' || gs.currentTurn !== myId()) return;
  getClient()?.emit('tmatch:swap2_choice', { tournamentId: current.tournamentId, pairingId: current.pairingId, choice });
}

export function declareOffers(n: number): void {
  if (!gs || !current || !controlling.value || gs.status !== 'ongoing' || gs.currentTurn !== myId() || !(n >= 1)) return;
  getClient()?.emit('tmatch:swap2_choice', { tournamentId: current.tournamentId, pairingId: current.pairingId, choice: 'declare', n });
}

export function takeControl(): void {
  if (!current) return;
  getClient()?.emit('tmatch:take_control', { tournamentId: current.tournamentId, pairingId: current.pairingId });
}

export function offerDraw(): void {
  if (!gs || !current || !controlling.value || !mine() || !undecided(gs)) return;
  getClient()?.emit('tmatch:draw_offer', { tournamentId: current.tournamentId, pairingId: current.pairingId });
}

export function answerDraw(accept: boolean): void {
  if (!gs || !current || !controlling.value || !mine() || !undecided(gs)) return;
  getClient()?.emit(accept ? 'tmatch:draw_accept' : 'tmatch:draw_decline', { tournamentId: current.tournamentId, pairingId: current.pairingId });
}

export function resign(): void {
  if (!gs || !current || !controlling.value || !mine() || !undecided(gs)) return;
  getClient()?.emit('tmatch:resign', { tournamentId: current.tournamentId, pairingId: current.pairingId });
}

export function readyForNextGame(): void {
  if (!current || !seriesTransition.value || seriesTransition.value.readySent) return;
  getClient()?.emit('tournament:ready', { tournamentId: current.tournamentId, pairingId: current.pairingId });
  seriesTransition.value = { ...seriesTransition.value, readySent: true };
}

export function sendChat(raw: string): boolean {
  const text = raw.trim();
  if (!text || !current || !getClient()) return false;
  getClient()!.emit('tmatch:chat_message', { tournamentId: current.tournamentId, pairingId: current.pairingId, text });
  return true;
}

// ── Route enter / detach (F572) ─────────────────────────────────────────────

function reset(): void {
  watchdog.stop();
  gs = null;
  nextColor = null;
  lastStone = null;
  awayPlayers = new Map();
  clock.reset();
  moves?.update([], 0);
  batch(() => {
    matchMeta.value = null;
    series.value = null;
    controlling.value = true;
    drawOffer.value = null;
    awayNotices.value = [];
    spectators.value = [];
    chat.value = [];
    finalOutcome.value = null;
    seriesTransition.value = null;
    nextAssignment.value = null;
    waiting.value = null;
  });
}

function detachMatchOnly(c: ReturnType<typeof getClient>, pairingId: string): void {
  if (!c?.socket) return;
  const auth = (c.socket.auth || {}) as Record<string, unknown>;
  if (auth.tmatchPairingId === pairingId) {
    const { tmatchPairingId: _drop, ...rest } = auth;
    c.socket.auth = rest;
    if (c.socket.connected) c.socket.emit('tmatch:unsubscribe', { pairingId });
  }
}

function follow(target: TMatchTarget | null): void {
  const same = current?.tournamentId === target?.tournamentId && current?.pairingId === target?.pairingId;
  if (same) return;
  const c = getClient();
  if (!c) {
    if (current) { current = null; reset(); }
    return;
  }
  const left = current;
  if (left) {
    if (isPlayingMatch() || (mine() && seriesTransition.value)) tmatchElsewhere.value = left;
    else if (tmatchElsewhere.value?.pairingId === left.pairingId) tmatchElsewhere.value = null;
    reset();
  }
  current = target;
  if (target) {
    if (tmatchElsewhere.value?.pairingId === target.pairingId) tmatchElsewhere.value = null;
    if (pendingMatch.value?.pairingId === target.pairingId) pendingMatch.value = null;
    c.enter({ tournamentId: target.tournamentId, pairingId: target.pairingId });
  } else if (left) {
    // Avoid clobbering a casual room that room-store just entered in the same route change.
    if (route.value.name === 'room') detachMatchOnly(c, left.pairingId);
    else c.detach();
  }
}

// ── Socket listeners ────────────────────────────────────────────────────────

function syncAwayState(): void {
  awayNotices.value = Array.from(awayPlayers.values());
  if (!gs || gs.status === 'finished') return;
  gs.status = awayPlayers.size ? 'interrupted' : 'ongoing';
  publishMeta();
  applied();
}

function onInit(data: TMatchGameState & { series?: SeriesInfo | null; disconnected?: Array<{ playerId: string; playerName: string; secondsLeft: number }> }): void {
  if (!current || data.pairingId !== current.pairingId) return;
  // A watchdog or return-to-tab resync reloads a position already on screen. The draw offer and the opening
  // preview are not in the snapshot, and the server drops an offer only when a move lands.
  const prev = gs && gs.gameId === data.gameId && gs.status !== 'finished' ? gs : null;
  const samePosition = !!prev && prev.moveCount === data.moveCount;
  const sameOpening = samePosition && prev!.swap2?.openingPhase === data.swap2?.openingPhase;
  if (!samePosition || prev!.currentTurn !== data.currentTurn) watchdog.settled();
  gs = { ...data, moveHistory: [...(data.moveHistory || [])], walls: data.walls || [], portals: data.portals || [], firstMoveZones: data.firstMoveZones || [] };
  if (!sameOpening) { nextColor = null; lastStone = null; }
  clearOptimistic();
  stopForGame();

  awayPlayers = new Map();
  for (const d of data.disconnected || []) {
    const text = t('room.disconnected', { name: d.playerName, seconds: d.secondsLeft });
    awayPlayers.set(d.playerId, text); // shown as a toast while they are away, not in the chat
  }
  if (awayPlayers.size && gs.status === 'ongoing') gs.status = 'interrupted';

  batch(() => {
    waiting.value = null;
    series.value = data.series ?? null;
    if (!samePosition) drawOffer.value = null;
    finalOutcome.value = null;
    seriesTransition.value = null;
    awayNotices.value = Array.from(awayPlayers.values());
    publishMeta();
  });

  clock.set(data.timer);
  if (data.timerSync) clock.sync(data.timerSync);
  else if (gs.status !== 'ongoing') clock.stop();

  applied();
  syncMoves();
}

function onMoved(arr: unknown[]): void {
  if (!gs) return;
  const data: Moved = MovedCodec.decode(arr, gs.players);
  if (data.moveCount <= gs.moveCount) return;
  if (data.moveCount !== gs.moveCount + 1) { resubscribe(); return; }

  clearOptimistic();
  watchdog.settled();
  if (drawOffer.value) drawOffer.value = null; // the server drops an offer when a move lands
  const row = gs.board[data.y];
  if (row) row[data.x] = data.color === 'BLACK' ? 1 : 2;
  gs.currentTurn = data.nextTurn;
  gs.moveCount = data.moveCount;
  gs.moveHistory.push({ x: data.x, y: data.y, color: data.color });
  if (data.timer) clock.set(data.timer);
  if (data.timerSync) clock.sync(data.timerSync);
  if (data.gameOver) gs.status = 'finished';
  if (data.result) gs.result = data.result;

  const my = mine();
  if (!my || my.color !== data.color) sound((a) => a.playMoveSound(true));

  // Ordinary move: ONLY imperative board + clock + move list (0 Preact re-renders!).
  applied();
  syncMoves();
  if (data.gameOver) publishMeta();
}

function onSwap2State(data: Partial<TMatchGameState> & { pairingId: string; openingPhase?: string; swap2?: Partial<Swap2>; lastStone?: Cell | null; nextColor?: Color | null }): void {
  if (!gs || !current || data.pairingId !== current.pairingId) return;
  if (data.board) gs.board = data.board;
  if (typeof data.moveCount === 'number') gs.moveCount = data.moveCount;
  if (data.moveHistory) gs.moveHistory = [...data.moveHistory];
  if (data.currentTurn !== undefined) gs.currentTurn = data.currentTurn;
  if (gs.swap2) {
    if (data.openingPhase) gs.swap2.openingPhase = data.openingPhase;
    if (data.swap2) Object.assign(gs.swap2, data.swap2);
  }
  if (data.players) gs.players = data.players;
  lastStone = data.lastStone ?? null;
  nextColor = data.nextColor ?? null;
  clearOptimistic();
  watchdog.settled();
  publishMeta();
  applied();
  syncMoves();
}

function onEnded(data: {
  pairingId: string;
  result?: GameResult;
  series?: { scores?: SeriesScoreItem[]; seriesComplete?: boolean; seriesWinnerUserId?: string | null; seriesIsDraw?: boolean; absenceUntil?: number | null } | null;
}): void {
  if (!current || data.pairingId !== current.pairingId) return;
  clock.stop();
  clearOptimistic();
  awayPlayers.clear();

  if (data.result && (data.result.reason === 'tournament_cancelled' || data.result.reason === 'player_withdrawn')) {
    const tid = current.tournamentId;
    pushToast({ kind: 'info', text: t(data.result.reason === 'player_withdrawn' ? 'tmatch.player_withdrawn_message' : 'tmatch.tournament_cancelled_message') });
    tmatchElsewhere.value = null;
    navigate(tournamentPath(tid), { replace: true });
    return;
  }

  if (gs) {
    gs.status = 'finished';
    if (data.result) gs.result = data.result;
  }

  const my = mine();
  if (my && data.result && data.result.winner && data.result.winner !== 'draw') {
    sound((a) => (data.result!.winner === myId() ? a.playWinSound() : a.playLoseSound()));
  }

  const nextSeries: SeriesInfo | null = data.series
    ? { ...(series.value || {}), scores: data.series.scores ?? series.value?.scores ?? null, absenceUntil: data.series.absenceUntil ?? null }
    : series.value;

  batch(() => {
    awayNotices.value = [];
    drawOffer.value = null;
    series.value = nextSeries;
    if (data.series && data.series.seriesComplete === false && data.result) {
      seriesTransition.value = {
        result: data.result,
        scores: nextSeries?.scores || [],
        absenceUntil: data.series.absenceUntil ?? null,
        readySent: false,
      };
      finalOutcome.value = null;
    } else if (data.result) {
      const isMulti = !!(nextSeries?.seriesMode && nextSeries.seriesMode !== 'single');
      finalOutcome.value = {
        result: data.result,
        seriesOverride: isMulti && data.series
          ? { winnerUserId: data.series.seriesWinnerUserId ?? null, isDraw: !!data.series.seriesIsDraw }
          : null,
      };
      seriesTransition.value = null;
      if (tmatchElsewhere.value?.pairingId === data.pairingId) tmatchElsewhere.value = null;
    }
    publishMeta();
  });
  applied();
}

// ── Auto-queue assignment handler (#561) ────────────────────────────────────

function installAssignmentHandler(): void {
  if (!SocketClient) return;
  SocketClient.assignmentHandler = (raw: unknown) => {
    const a = raw as NextAssignment | null | undefined;
    if (!a || !a.tournamentId || !a.pairingId) return false;
    // On a live tournament-match page as a player of a different pairing: keep the player here and attach to result overlay.
    if (current && mine() && a.pairingId !== current.pairingId) {
      nextAssignment.value = a;
      return true;
    }
    // Otherwise check v1's once-per-browser dedupe, then SPA-navigate instead of hard page reload.
    const url = (GvnSession as any).assignedMatchUrl?.(a);
    if (!url) return true;
    // F642 decision 1: never pull a player out of a live casual game; the app banner offers the match instead.
    if (inCasualGame()) {
      pendingMatch.value = { tournamentId: a.tournamentId, pairingId: a.pairingId, opponentName: a.opponentName, noShowAt: a.noShowAt ?? null };
      return true;
    }
    pushToast({ kind: 'info', text: t('tournaments.match_assigned_toast', { name: a.opponentName || '' }) });
    navigate(tournamentMatchPath(a.tournamentId, a.pairingId));
    return true;
  };
}

/** Seated in an undecided casual game, on its page or away from it (room-store `elsewhere`). */
function inCasualGame(): boolean {
  if (roomElsewhere.value) return true;
  const g = roomGame.value;
  return route.value.name === 'room' && !!g && (g.status === 'ongoing' || g.status === 'interrupted')
    && g.players.some((p) => p.userId === myId());
}

function onWaitingClosed(d: { tournamentId: string; pairingId: string; state?: string; winnerUserId?: string | null }): void {
  if (!d || d.pairingId !== waitedPairingId) return;
  waitedPairingId = null;
  const key = d.winnerUserId === myId() ? 'tmatch.waiting_walkover_won'
    : d.state === 'DoubleNoShow' || d.state === 'Cancelled' ? 'tmatch.waiting_void' : 'tmatch.waiting_closed';
  pushToast({ kind: 'info', text: t(key) });
  if (current?.pairingId !== d.pairingId) return; // already sent on to the next match
  waiting.value = null;
  navigate(tournamentPath(d.tournamentId), { replace: true });
}

// ── Wire socket client ──────────────────────────────────────────────────────

onClient((c) => {
  const prevQuiet = c.quietReconnectOk;
  c.quietReconnectOk = () => (!prevQuiet || prevQuiet()) && !isPlayingMatch();

  type Init = Parameters<typeof onInit>[0];
  c.on('tmatch:init', (d: Snapshot<Init>) => onInit(unpack<Init>(d)));
  c.on('tmatch:moved2', onMoved);
  c.on('tmatch:swap2_state', onSwap2State);
  c.on('tmatch:control', (d: { pairingId?: string; controlling?: boolean }) => {
    if (!d || !current || (d.pairingId && d.pairingId !== current.pairingId)) return;
    controlling.value = d.controlling !== false;
    if (!controlling.value) clearOptimistic();
    applied();
  });
  c.on('tmatch:interrupted', (d: { pairingId: string; playerId: string; playerName: string; secondsLeft: number; timerSync?: TimerSync }) => {
    if (!current || d.pairingId !== current.pairingId) return;
    const text = t('room.disconnected', { name: d.playerName, seconds: d.secondsLeft });
    awayPlayers.set(d.playerId, text);
    if (d.timerSync) clock.sync(d.timerSync);
    syncAwayState();
  });
  c.on('tmatch:resumed', (d: { pairingId: string; playerId: string; playerName: string; timerSync?: TimerSync }) => {
    if (!current || d.pairingId !== current.pairingId) return;
    awayPlayers.delete(d.playerId);
    if (d.timerSync) clock.sync(d.timerSync);
    syncAwayState();
  });
  c.on('tmatch:timer_sync', (d: TimerSync & { pairingId: string }) => {
    if (!current || d.pairingId !== current.pairingId) return;
    clock.sync(d);
    watchdog.arm();
  });
  c.on('tmatch:draw_offered', (d: { pairingId: string; from: string; fromName?: string }) => {
    if (!current || d.pairingId !== current.pairingId) return;
    drawOffer.value = { from: d.from, fromName: d.fromName };
  });
  c.on('tmatch:draw_declined', (d: { pairingId: string }) => {
    if (!current || d.pairingId !== current.pairingId) return;
    drawOffer.value = null;
  });
  c.on('tmatch:ended', onEnded);
  c.on('tmatch:waiting', (d: TMatchWaiting) => {
    if (!current || !d || d.pairingId !== current.pairingId || gs) return;
    waitedPairingId = d.pairingId;
    waiting.value = d;
  });
  c.on('tmatch:waiting_closed', onWaitingClosed);
  c.on('tmatch:presence', (d: { pairingId: string; spectators?: TMatchSpectator[] }) => {
    if (!current || d.pairingId !== current.pairingId) return;
    spectators.value = d.spectators || [];
  });
  c.on('chat:message', (m: ChatMsg) => {
    if (!current || !m) return;
    if (m.isSystem) say(systemText(m));
    else pushChat({ sys: false, from: m.from, fromId: m.fromId, text: m.text ?? '' });
  });
  c.on('tmatch:error', (d: Coded) => {
    if (!current) return;
    // #669: a resync sent just before the game ended is answered after it; the result stays on screen.
    if (d?.code === 'NO_ACTIVE_MATCH' && (finalOutcome.value || seriesTransition.value)) return;
    pushToast({ kind: 'info', text: serverMessage(d) });
    // F642: a refused check-in (e.g. LIVE_GAME_CONFLICT) also leaves an empty page behind.
    if (d?.code === 'NO_ACTIVE_MATCH' || (!gs && !waiting.value)) {
      const tid = current.tournamentId;
      tmatchElsewhere.value = null;
      navigate(tournamentPath(tid), { replace: true });
    }
  });

  // Re-subscribe on socket reconnect (#472) & after tab-limit admission
  if (typeof c.onReconnect === 'function') {
    c.onReconnect(() => { if (current) resubscribe(); });
  }
  c.on('session:tab_limit', () => { tabLimited = true; });
  c.on('session:me', () => {
    if (tabLimited && current && !gs) c.enter({ tournamentId: current.tournamentId, pairingId: current.pairingId });
    tabLimited = false;
  });

  if (started) follow(routeTarget());
});

onDisconnect(() => {
  current = null;
  tabLimited = false;
  tmatchElsewhere.value = null;
  reset();
});

clock.onTick = () => {
  if (!gs || gs.status !== 'ongoing' || gs.currentTurn !== myId()) return;
  const side = clockSide(gs, myId());
  const left = side ? clock.values[side] : 0;
  if (side && clock.active === side && left > 0 && left <= 10) sound((a) => a.playTimerTickSound());
};

export function startTMatchStore(): void {
  started = true;
  document.addEventListener('visibilitychange', onReturn);
  window.addEventListener('focus', onReturn);
  restorePending();
  installAssignmentHandler();
  effect(() => {
    const target = routeTarget();
    untracked(() => follow(target));
  });
}
