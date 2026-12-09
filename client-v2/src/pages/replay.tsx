/**
 * replay.tsx — /replay/<gameId>: replay viewer + variation tree + post-game engine analysis (F594).
 *
 * Keeps v1's imperative BoardRenderer mount (no Preact stone loops), MoveTree variations,
 * ReplayCore time/share helpers, keyboard shortcuts, deep-link ?move=N, cheat report,
 * and wires EngineManager via EnginePanel for on-demand position analysis.
 */
import '@v1/css/replay.css';
import './replay.css';
import ReplayCoreMod from '@v1/js/replay-core.js';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { EnginePanel } from '../engine-panel';
import { lang, t } from '../i18n';
import { MoveNode, MoveTree, type MoveColor, type PortalPair, type WallCell } from '../move-tree';
import { navigate, profilePath, route } from '../router';
import { me } from '../socket';
import type { BoardApi } from '../types';
import { Avatar, Icon, Link } from '../ui';
import { BoardRenderer } from '../v1';

interface ReplayCoreApi {
  moveTimes(moves: unknown[]): { has: boolean; think: Array<number | null> };
  durationMs(game: unknown): number | null;
  formatClock(ms: number): string;
  parseMoveParam(search: string, total: number): number | null;
  buildShareUrl(origin: string, gameId: string, opts?: { source?: string; move?: number }): string;
}

const ReplayCore = ((ReplayCoreMod as unknown as ReplayCoreApi | undefined)?.moveTimes
  ? ReplayCoreMod
  : (window as any).ReplayCore) as ReplayCoreApi;

interface SeatInfo {
  username: string;
  avatarUrl: string | null;
  rating: number | null;
}

interface ReplayMove {
  x: number;
  y: number;
  color: MoveColor;
  timestamp?: number;
}

interface ReplayGame {
  id: string;
  board_size: number;
  moves: ReplayMove[];
  walls?: WallCell[];
  portals?: PortalPair[];
  rule_wall?: number | boolean;
  rule_portal?: number | boolean;
  winning_rule?: string | null;
  black_player_name?: string | null;
  white_player_name?: string | null;
  winner?: string | null;
  winner_name?: string | null;
  reason?: string | null;
  started_at?: string | number | null;
  ended_at?: string | number | null;
  tournament_id?: string | number | null;
  seats?: { black?: SeatInfo | null; white?: SeatInfo | null };
}

const RULE_KEYS = new Set(['freestyle', 'standard', 'caro', 'renju']);
const SPEEDS = [1200, 600, 300] as const;
const SPEED_LABELS: Record<number, string> = { 1200: '0.5×', 600: '1×', 300: '2×' };
const ANALYSIS_PREF_KEY = 'gvn_replay_analysis';
const SPEED_KEY = 'gvn_replay_speed';

const ic = (name: string) => <Icon name={`ph-regular-${name}`} />;

function loadAnalysisPref(): boolean {
  try { return localStorage.getItem(ANALYSIS_PREF_KEY) === '1'; } catch { return false; }
}

function saveAnalysisPref(isOn: boolean): void {
  try { localStorage.setItem(ANALYSIS_PREF_KEY, isOn ? '1' : '0'); } catch { /* private mode */ }
}

function loadSpeed(): number {
  try {
    const v = Number(localStorage.getItem(SPEED_KEY));
    return (SPEEDS as readonly number[]).includes(v) ? v : 600;
  } catch { return 600; }
}

function saveSpeed(ms: number): void {
  try { localStorage.setItem(SPEED_KEY, String(ms)); } catch { /* private mode */ }
}

function loadClickMode(): 'single' | 'double' {
  try { return localStorage.getItem('gomoku_click_mode') === 'single' ? 'single' : 'double'; } catch { return 'double'; }
}

function getResultTextFull(g: ReplayGame): string {
  const reasonMap: Record<string, string> = {
    win: t('history.reason_normal'),
    agreement: t('history.reason_draw_agreement'),
    normal: t('history.reason_normal'),
    resign: t('game.btn_resign'),
    timeout: t('history.reason_timeout'),
    draw_agreement: t('history.reason_draw_agreement'),
    board_full: t('history.reason_board_full'),
    abandon: t('history.reason_abandon'),
  };
  const reason = (g.reason && reasonMap[g.reason]) || g.reason || '';
  if (!g.winner || g.winner === 'draw') {
    return t('history.draw_with_reason', { reason });
  }
  const name = g.winner_name || t('history.player_generic');
  return t('history.x_won', { name }) + (reason ? ` — ${reason}` : '');
}

function formatTime(isoStr: string | number | null | undefined, locale: string): string {
  if (!isoStr) return '—';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '—';
    const loc = locale === 'en' ? 'en-US' : 'vi-VN';
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
    }
    return `${d.toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: 'numeric' })} ${d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' })}`;
  } catch {
    return '—';
  }
}

function keepInView(box: HTMLElement | null, item: Element | null, horizontal: boolean): void {
  if (!box || !item || typeof item.getBoundingClientRect !== 'function') return;
  const b = box.getBoundingClientRect();
  const r = item.getBoundingClientRect();
  if (horizontal) {
    if (box.scrollWidth > box.clientWidth) box.scrollLeft += r.left - b.left - (b.width - r.width) / 2;
  } else if (box.scrollHeight > box.clientHeight) {
    if (r.top < b.top) box.scrollTop -= b.top - r.top + 8;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + 8;
  }
}

function syncUrl(ply: number): void {
  const params = new URLSearchParams(window.location.search);
  if (ply > 0) params.set('move', String(ply)); else params.delete('move');
  const q = params.toString();
  const next = window.location.pathname + (q ? `?${q}` : '') + window.location.hash;
  if (next !== window.location.pathname + window.location.search + window.location.hash) {
    try { window.history.replaceState(window.history.state, '', next); } catch { /* sandboxed */ }
  }
}

function PlayerRow({ id, name, seat, winnerSeat, info }: {
  id: string; name?: string | null; seat: MoveColor; winnerSeat: MoveColor | null; info?: SeatInfo | null;
}) {
  const label = name || t('history.player_generic');
  const stoneCls = `rp-stone rp-stone--${seat === 'BLACK' ? 'x' : 'o'}`;
  const glyph = seat === 'BLACK' ? '✕' : '○';
  return (
    <div id={id} class="rp-player">
      {info?.username ? (
        <>
          <span class="rp-av">
            <Avatar url={info.avatarUrl} name={label} cls="pav--rp" />
            <span class={`${stoneCls} rp-stone--badge`} aria-hidden="true">{glyph}</span>
          </span>
          <Link to={profilePath(info.username)} class="rp-name">{label}</Link>
          {info.rating != null && <span class="rp-rating" title={t('replay.rating_at_game')}>{info.rating}</span>}
        </>
      ) : (
        <>
          <span class={stoneCls} aria-hidden="true">{glyph}</span>
          <span class="rp-name">{label}</span>
        </>
      )}
      {winnerSeat === seat && (
        <span class="rp-win">{ic('trophy')}<span class="rp-win__t">{t('replay.won')}</span></span>
      )}
    </div>
  );
}

function VariationLine({ start, cur, onPick }: { start: MoveNode; cur: MoveNode; onPick: (n: MoveNode) => void }) {
  const parts: ComponentChildren[] = [];
  for (let k: MoveNode | undefined = start; k; k = k.children[0]) {
    const node = k;
    const isCur = node === cur;
    const no = `${node.depth}${node.move?.color === 'WHITE' && node === start ? '…' : '.'}`;
    parts.push(
      <button
        key={node.id}
        type="button"
        class={`rp-vmv${isCur ? ' is-cur' : ''}`}
        data-id={node.id}
        aria-current={isCur ? 'step' : undefined}
        onClick={() => onPick(node)}
      >{`${no} ${node.shortLabel}`}</button>,
    );
    for (const sub of node.children.slice(1)) {
      parts.push(<span key={`sub-${sub.id}`}>(<VariationLine start={sub} cur={cur} onPick={onPick} />)</span>);
    }
  }
  return <>{parts}</>;
}

function VariationsOf({ node, cur, onPick }: { node: MoveNode; cur: MoveNode; onPick: (n: MoveNode) => void }) {
  if (node.children.length < 2) return null;
  return (
    <>
      {node.children.slice(1).map((v) => (
        <div key={v.id} class="rp-var" role="group" aria-label={t('replay.variation')}>
          {ic('git-branch')}
          <VariationLine start={v} cur={cur} onPick={onPick} />
        </div>
      ))}
    </>
  );
}

export default function Replay() {
  const q = route.value.query;
  const gameId = q.get('id') ?? '';
  const source = q.get('source') === 'tournament' ? 'tournament' : undefined;
  const curLang = lang.value;
  const user = me.value;

  const [game, setGame] = useState<ReplayGame | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [analysisMode, setAnalysisMode] = useState<boolean>(loadAnalysisPref);
  const [speedMs, setSpeedMs] = useState<number>(loadSpeed);
  const [playing, setPlaying] = useState(false);
  const [rev, setRev] = useState(0);
  const [toastMsg, setToastMsg] = useState('');

  // Cheat report state (casual games, signed-in members only).
  const [reportOpen, setReportOpen] = useState(false);
  const [reportSide, setReportSide] = useState<MoveColor>('BLACK');
  const [reportReason, setReportReason] = useState('');
  const [reportMsg, setReportMsg] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const boardHostRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<BoardApi | null>(null);
  const movesRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  const treeRef = useRef<MoveTree | null>(null);
  const mainLineRef = useRef<MoveNode[]>([]);
  const mainPlyRef = useRef<Map<MoveNode, number>>(new Map());
  const timesRef = useRef<{ has: boolean; think: Array<number | null> }>({ has: false, think: [] });

  const autoPlayRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const analysisRef = useRef(analysisMode);
  analysisRef.current = analysisMode;
  const speedRef = useRef(speedMs);
  speedRef.current = speedMs;
  const gameRef = useRef(game);
  gameRef.current = game;

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => { setToastMsg(''); toastTimerRef.current = null; }, 2400);
  };

  const stopAutoPlay = () => {
    if (autoPlayRef.current) {
      clearInterval(autoPlayRef.current);
      autoPlayRef.current = null;
    }
    setPlaying(false);
  };

  const anchorPlyOf = (node: MoveNode | null): number => {
    const map = mainPlyRef.current;
    for (let n: MoveNode | null = node; n; n = n.parent) {
      if (n.isRoot) return 0;
      if (map.has(n)) return map.get(n)!;
    }
    return 0;
  };

  const isVariationNode = (node: MoveNode | null): boolean => !!node && !node.isRoot && !mainPlyRef.current.has(node);

  const syncBoard = (syncSearch = true) => {
    const tree = treeRef.current;
    const b = boardRef.current;
    if (!tree) return;
    const aOn = analysisRef.current;
    if (b) {
      const { board, lastMove } = tree.getBoardState();
      b.setState({
        boardSize: tree.boardSize,
        board,
        walls: tree.walls,
        portals: tree.portals,
        lastMove,
        winLine: null,
        firstMoveZones: [],
        showZones: false,
        interactive: aOn,
        isMyTurn: aOn,
        myColor: aOn ? tree.getNextColor().toLowerCase() : null,
      });
    }
    if (syncSearch) syncUrl(anchorPlyOf(tree.currentNode));
    setRev((n) => n + 1);
  };

  const navTree = (fn: () => void) => {
    if (!treeRef.current) return;
    stopAutoPlay();
    fn();
    syncBoard();
  };

  const goFirst = () => navTree(() => { treeRef.current?.goToStart(); });
  const goPrev = () => navTree(() => { treeRef.current?.goBack(); });
  const goNext = () => navTree(() => { treeRef.current?.goForward(); });
  const goLast = () => navTree(() => { treeRef.current?.goToEnd(); });
  const goToPly = (ply: number) => navTree(() => {
    const tree = treeRef.current;
    if (!tree) return;
    tree.goToNode(ply > 0 ? mainLineRef.current[ply - 1] : tree.root);
  });
  const pickNode = (node: MoveNode) => navTree(() => { treeRef.current?.goToNode(node); });

  const startAutoPlay = (ms = speedRef.current) => {
    const tree = treeRef.current;
    if (!tree) return;
    if (autoPlayRef.current) clearInterval(autoPlayRef.current);
    if (tree.currentNode.isLeaf) {
      tree.goToStart();
      syncBoard();
    }
    autoPlayRef.current = setInterval(() => {
      const tCur = treeRef.current;
      if (!tCur || !tCur.goForward()) {
        stopAutoPlay();
        return;
      }
      syncBoard();
    }, ms);
    setPlaying(true);
  };

  const toggleAutoPlay = () => {
    if (autoPlayRef.current) stopAutoPlay();
    else startAutoPlay();
  };

  const changeSpeed = (ms: number) => {
    const valid = (SPEEDS as readonly number[]).includes(ms) ? ms : 600;
    setSpeedMs(valid);
    speedRef.current = valid;
    saveSpeed(valid);
    if (autoPlayRef.current) {
      stopAutoPlay();
      startAutoPlay(valid);
    }
  };

  const toggleAnalysis = () => {
    const next = !analysisRef.current;
    analysisRef.current = next;
    setAnalysisMode(next);
    saveAnalysisPref(next);
    syncBoard(false);
  };

  const handleBoardClick = (x: number, y: number) => {
    const tree = treeRef.current;
    if (!analysisRef.current || !tree) return;
    if (!tree.isCellAvailable(x, y)) return;
    stopAutoPlay();
    tree.addMove(x, y, tree.getNextColor());
    syncBoard();
  };

  const deleteBranch = () => {
    const tree = treeRef.current;
    if (!tree || !isVariationNode(tree.currentNode)) return;
    if (!window.confirm(t('history.confirm_delete_branch'))) return;
    tree.deleteNode(tree.currentNode);
    syncBoard();
  };

  const closeReplay = () => {
    stopAutoPlay();
    const g = gameRef.current;
    if (g?.tournament_id) {
      window.location.href = `/tournament.html?id=${encodeURIComponent(String(g.tournament_id))}`;
      return;
    }
    if (window.history.length > 1) window.history.back();
    else navigate('/');
  };

  const shareLink = async () => {
    const tree = treeRef.current;
    if (!tree || !gameId) return;
    const ply = anchorPlyOf(tree.currentNode);
    const url = ReplayCore.buildShareUrl(window.location.origin, gameId, { source, move: ply });
    const done = ply > 0 ? t('replay.copied_move', { n: ply }) : t('replay.copied_start');
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(url);
      showToast(done);
    } catch {
      showToast(t('replay.copy_manual', { url }));
    }
  };

  const exportGame = async () => {
    const tree = treeRef.current;
    const g = gameRef.current;
    if (!tree || !g) return;
    const payload = JSON.stringify({
      id: g.id,
      source: source ?? 'casual',
      winningRule: g.winning_rule ?? null,
      black: g.black_player_name ?? null,
      white: g.white_player_name ?? null,
      winner: g.winner ?? null,
      reason: g.reason ?? null,
      startedAt: g.started_at ?? null,
      endedAt: g.ended_at ?? null,
      ...tree.toJSON(),
    }, null, 2);
    try {
      if (typeof URL.createObjectURL === 'function') {
        const blob = new Blob([payload], { type: 'application/json' });
        const hrefUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = hrefUrl;
        a.download = `play3cr-replay-${g.id}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(hrefUrl);
        showToast(t('v2.exported'));
        return;
      }
    } catch { /* fall through to clipboard */ }
    try {
      await navigator.clipboard.writeText(payload);
      showToast(t('v2.exported'));
    } catch { /* ignore */ }
  };

  const submitReport = async (e: Event) => {
    e.preventDefault();
    if (!gameId || reportBusy) return;
    setReportBusy(true);
    try {
      const res = await fetch(`/api/games/${encodeURIComponent(gameId)}/report`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ side: reportSide, reason: reportReason }),
      });
      const data = await res.json().catch(() => ({})) as { code?: string };
      if (res.ok) {
        setReportMsg(t('replay.report_sent'));
        setReportReason('');
      } else {
        setReportMsg(data.code ? t(`err.${data.code.toLowerCase()}`) : t('replay.report_error'));
      }
    } catch {
      setReportMsg(t('replay.report_error'));
    } finally {
      setReportBusy(false);
    }
  };

  const actionsRef = useRef({ handleBoardClick, goPrev, goNext, goFirst, goLast, toggleAutoPlay, closeReplay, toggleAnalysis, deleteBranch });
  actionsRef.current = { handleBoardClick, goPrev, goNext, goFirst, goLast, toggleAutoPlay, closeReplay, toggleAnalysis, deleteBranch };

  // Imperative BoardRenderer mount + window resize + teardown on unmount.
  useEffect(() => {
    const host = boardHostRef.current;
    if (!host) return undefined;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'replay-canvas';
    host.replaceChildren(svg);
    const b = new BoardRenderer(svg, {
      boardSize: treeRef.current?.boardSize ?? 15,
      clickMode: loadClickMode(),
      onCellClick: (x: number, y: number) => actionsRef.current.handleBoardClick(x, y),
    });
    boardRef.current = b;
    const onResize = () => b.resize();
    window.addEventListener('resize', onResize);
    const raf = requestAnimationFrame(() => {
      b.resize();
      if (treeRef.current) syncBoard(false);
    });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      if (autoPlayRef.current) { clearInterval(autoPlayRef.current); autoPlayRef.current = null; }
      if (toastTimerRef.current) { clearTimeout(toastTimerRef.current); toastTimerRef.current = null; }
      b.destroy?.();
      host.replaceChildren();
      if (boardRef.current === b) boardRef.current = null;
    };
  }, []);

  // Keyboard shortcuts matching v1 replay.js.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!treeRef.current || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (tag === 'INPUT' && (target as HTMLInputElement).type !== 'range') return;
      if ((e.key === ' ' || e.key === 'Enter') && (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY')) return;
      const act = actionsRef.current;
      switch (e.key) {
        case 'ArrowLeft': e.preventDefault(); act.goPrev(); break;
        case 'ArrowRight': e.preventDefault(); act.goNext(); break;
        case 'Home': e.preventDefault(); act.goFirst(); break;
        case 'End': e.preventDefault(); act.goLast(); break;
        case ' ': e.preventDefault(); act.toggleAutoPlay(); break;
        case 'Escape': act.closeReplay(); break;
        case 'a': case 'A': act.toggleAnalysis(); break;
        case 'Delete': if (analysisRef.current) act.deleteBranch(); break;
        default: break;
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Load game whenever gameId or source changes (aborts previous fetch and resets tree).
  useEffect(() => {
    stopAutoPlay();
    setReportOpen(false);
    setReportMsg('');
    setReportReason('');
    setReportSide('BLACK');

    if (!gameId) {
      navigate('/', { replace: true });
      return undefined;
    }

    const ac = new AbortController();
    treeRef.current = null;
    mainLineRef.current = [];
    mainPlyRef.current = new Map();
    timesRef.current = { has: false, think: [] };
    setGame(null);
    setLoadErr('');

    let raf = 0;
    const endpoint = source === 'tournament'
      ? `/api/tournament-games/${encodeURIComponent(gameId)}`
      : `/api/games/${encodeURIComponent(gameId)}`;

    void (async () => {
      let res: Response;
      let data: { game?: ReplayGame; code?: string; error?: string } | null = null;
      try {
        res = await fetch(endpoint, { credentials: 'same-origin', signal: ac.signal });
        data = await res.json().catch(() => null);
      } catch {
        if (ac.signal.aborted) return;
        setLoadErr(t('history.err_load_game_generic'));
        return;
      }
      if (ac.signal.aborted) return;
      if (!res.ok || !data?.game) {
        setLoadErr(data?.code ? t(`err.${data.code.toLowerCase()}`) : (data?.error || t('history.err_load_game')));
        return;
      }

      const g = data.game;
      const moves = Array.isArray(g.moves) ? g.moves : [];
      const tree = MoveTree.fromMoveHistory(moves, {
        boardSize: g.board_size,
        walls: g.walls || [],
        portals: g.portals || [],
      });
      const main: MoveNode[] = [];
      for (let n = tree.root; n.children.length; ) { n = n.children[0]!; main.push(n); }
      const plyMap = new Map<MoveNode, number>(main.map((n, i) => [n, i + 1]));
      const tm = ReplayCore.moveTimes(moves);

      treeRef.current = tree;
      mainLineRef.current = main;
      mainPlyRef.current = plyMap;
      timesRef.current = tm;

      const start = ReplayCore.parseMoveParam(window.location.search, main.length);
      if (start) tree.goToNode(main[start - 1]);

      const pref = loadAnalysisPref();
      analysisRef.current = pref;
      setAnalysisMode(pref);
      setGame(g);

      if (boardRef.current) {
        (boardRef.current as any).boardSize = g.board_size;
      }
      syncBoard();
      raf = requestAnimationFrame(() => {
        boardRef.current?.resize();
        syncBoard(false);
      });
    })();

    return () => {
      ac.abort();
      if (raf) cancelAnimationFrame(raf);
      stopAutoPlay();
    };
  }, [gameId, source]);

  // Keep active move visible inside list and phone strip without scrolling the page.
  useEffect(() => {
    keepInView(movesRef.current, movesRef.current?.querySelector('.is-cur') ?? null, false);
    keepInView(stripRef.current, stripRef.current?.querySelector('.is-cur') ?? null, true);
  }, [rev, game]);

  const tree = treeRef.current;
  const mainLine = mainLineRef.current;
  const times = timesRef.current;
  const curNode = tree?.currentNode ?? null;
  const total = mainLine.length;
  const depth = curNode?.depth ?? 0;
  const ply = anchorPlyOf(curNode);
  const pct = total ? (ply / total) * 100 : 0;
  const onVariation = isVariationNode(curNode);

  const winnerSeat: MoveColor | null = game?.winner === 'BLACK' || game?.winner === 'WHITE' ? game.winner : null;
  const dur = game ? ReplayCore.durationMs(game) : null;
  const leaf = mainLine.length ? mainLine[mainLine.length - 1]! : tree?.root ?? null;
  const canReport = !!game && !!user && !user.isGuest && source !== 'tournament';
  const showEngine = !!game && source !== 'tournament';
  const blackLabel = game?.black_player_name || t('history.player_generic');
  const whiteLabel = game?.white_player_name || t('history.player_generic');

  const branchTicks: number[] = [];
  if (tree && total > 0) {
    [tree.root, ...mainLine].forEach((n, i) => {
      if (n.children.length >= 2) branchTicks.push((i / total) * 100);
    });
  }

  return (
    <>
      <main id="view-replay" class={`rp rp-page${loadErr ? ' rp--error' : ''}`} role="main" aria-labelledby="rp-title">
        <div class="rp-bg rp-bg--panel" aria-hidden="true" />
        <div class="rp-bg rp-bg--card" aria-hidden="true" />
        <h1 id="rp-title" class="rp-sr">{t('replay.info')}</h1>

        <div class="rp-back">
          <button id="replay-back" class="mback" type="button" onClick={closeReplay}>
            {ic('arrow-left')}
            <span>{t('replay.back')}</span>
          </button>
        </div>

        <div class="rp-players">
          <PlayerRow id="replay-black" name={game?.black_player_name} seat="BLACK" winnerSeat={winnerSeat} info={game?.seats?.black} />
          <PlayerRow id="replay-white" name={game?.white_player_name} seat="WHITE" winnerSeat={winnerSeat} info={game?.seats?.white} />
        </div>

        <div id="rp-board" ref={boardHostRef} class="rp-board" />

        <div class="rp-ctrl">
          <div class="rp-range">
            <div class="rp-track">
              <input
                id="rp-slider"
                type="range"
                min={0}
                max={total}
                value={ply}
                step={1}
                style={{ '--pct': `${pct}%` } as any}
                aria-label={t('replay.timeline')}
                aria-valuetext={t('replay.move_of', { n: depth, total })}
                onInput={(e) => goToPly(Number((e.target as HTMLInputElement).value))}
              />
              <div id="rp-ticks" class="rp-ticks" aria-hidden="true">
                {branchTicks.map((left, idx) => <i key={idx} style={{ left: `${left}%` }} />)}
              </div>
            </div>
            <span id="move-counter" class="rp-counter"><b>{depth}</b><span>/ {total}</span></span>
          </div>
          <div class="rp-dock" role="group" aria-label={t('replay.transport')}>
            <button id="btn-first" class="rp-ib" type="button" aria-label={t('replay.first')} onClick={goFirst}>{ic('skip-back')}</button>
            <button id="btn-prev" class="rp-ib" type="button" aria-label={t('replay.prev')} onClick={goPrev}>{ic('caret-left')}</button>
            <button id="btn-play" class="rp-ib rp-ib--play" type="button" aria-label={t(playing ? 'replay.pause' : 'replay.play')} aria-pressed={playing} onClick={toggleAutoPlay}>
              {ic(playing ? 'pause' : 'play')}
            </button>
            <button id="btn-next" class="rp-ib" type="button" aria-label={t('replay.next')} onClick={goNext}>{ic('caret-right')}</button>
            <button id="btn-last" class="rp-ib" type="button" aria-label={t('replay.last')} onClick={goLast}>{ic('skip-forward')}</button>
          </div>
        </div>

        <div id="rp-strip" ref={stripRef} class="rp-strip" role="group" aria-label={t('replay.moves')}>
          {mainLine.map((n, i) => {
            const isCur = n === curNode;
            return (
              <button
                key={n.id}
                type="button"
                class={`rp-chipmv${isCur ? ' is-cur' : ''}`}
                data-id={n.id}
                aria-current={isCur ? 'step' : undefined}
                onClick={() => pickNode(n)}
              ><b>{i + 1}</b>{n.shortLabel}</button>
            );
          })}
        </div>

        <div class="rp-info">
          <p id="replay-result" class="rp-result">{game ? getResultTextFull(game) : ''}</p>
          <div id="replay-meta" class="rp-meta">
            {game && (
              <>
                <span class="rp-chip">{`${game.board_size}×${game.board_size}`}</span>
                {!!game.rule_wall && <span class="rp-chip">{t('room.rule_wall')}</span>}
                {!!game.rule_portal && <span class="rp-chip">{t('room.rule_portal')}</span>}
                {!game.rule_wall && !game.rule_portal && <span class="rp-chip">{t('lobby.rule_basic')}</span>}
                {game.winning_rule && RULE_KEYS.has(game.winning_rule) && (
                  <span class="rp-chip" title={t('replay.winning_rule')}>{t(`rule.${game.winning_rule}`)}</span>
                )}
                <span class="rp-chip">{t('replay.n_moves', { n: total })}</span>
                {times.has && dur != null && (
                  <span class="rp-chip" title={t('replay.duration')}>{ic('timer')}{ReplayCore.formatClock(dur)}</span>
                )}
                <span class="rp-chip">{formatTime(game.ended_at, curLang)}</span>
              </>
            )}
          </div>
        </div>

        <div class="rp-opts">
          <div id="rp-speed" class="pseg rp-speed" role="group" aria-label={t('replay.speed')} style={{ '--i': String(SPEEDS.indexOf(speedMs as 1200 | 600 | 300)) } as any}>
            {SPEEDS.map((ms) => {
              const active = speedMs === ms;
              return (
                <button
                  key={ms}
                  type="button"
                  class={`pseg__opt${active ? ' is-active' : ''}`}
                  data-speed={ms}
                  aria-pressed={active}
                  onClick={() => changeSpeed(ms)}
                >{SPEED_LABELS[ms]}</button>
              );
            })}
          </div>
          <button id="rp-share" type="button" class="mtbtn" title={t('replay.share_title')} onClick={() => void shareLink()}>
            {ic('link')}
            <span>{t('replay.share')}</span>
          </button>
          <button id="rp-export" type="button" class="mtbtn" data-testid="rp-export" onClick={() => void exportGame()}>
            {ic('download-simple')}
            <span>{t('v2.export')}</span>
          </button>
        </div>

        <div class="rp-listhead">
          <h2 class="rp-h">{t('replay.moves')}</h2>
          <button
            id="btn-analysis"
            type="button"
            class="rp-switch"
            role="switch"
            aria-checked={analysisMode}
            title={t('replay.analysis_title')}
            onClick={toggleAnalysis}
          >
            <span class="rp-switch__track" aria-hidden="true"><span class="rp-switch__thumb" /></span>
            <span>{t('replay.analysis')}</span>
          </button>
        </div>

        <div id="rp-moves" ref={movesRef} class="rp-moves" role="group" aria-label={t('replay.moves_list')}>
          {tree && curNode && (
            <>
              <VariationsOf node={tree.root} cur={curNode} onPick={pickNode} />
              {Array.from({ length: Math.ceil(mainLine.length / 2) }, (_, pair) => {
                const i = pair * 2;
                const b = mainLine[i]!;
                const w = mainLine[i + 1];
                const renderCell = (n: MoveNode, movePly: number) => {
                  const isCur = n === curNode;
                  const tm = times.has ? times.think[movePly - 1] : undefined;
                  return (
                    <button
                      type="button"
                      class={`rp-mv${isCur ? ' is-cur' : ''}`}
                      data-id={n.id}
                      aria-current={isCur ? 'step' : undefined}
                      onClick={() => pickNode(n)}
                    >
                      <span class="rp-mv__c">{n.shortLabel}</span>
                      {times.has && <span class="rp-mv__t">{tm == null ? '—' : ReplayCore.formatClock(tm)}</span>}
                    </button>
                  );
                };
                return (
                  <div key={b.id}>
                    <div class="rp-row">
                      <span class="rp-no">{pair + 1}</span>
                      {renderCell(b, i + 1)}
                      {w ? renderCell(w, i + 2) : <span />}
                    </div>
                    <VariationsOf node={b} cur={curNode} onPick={pickNode} />
                    {w && <VariationsOf node={w} cur={curNode} onPick={pickNode} />}
                  </div>
                );
              })}
              {leaf && leaf !== tree.root && leaf.children.length > 0 && (
                <div class="rp-var" role="group" aria-label={t('replay.variation')}>
                  {ic('git-branch')}
                  <VariationLine start={leaf.children[0]!} cur={curNode} onPick={pickNode} />
                </div>
              )}
            </>
          )}
        </div>

        {showEngine && (
          <div class="rp-engine" data-testid="rp-engine">
            {user
              ? <EnginePanel gameId={gameId} boardSize={game.board_size} ply={ply} />
              : (
                <p class="rp-engine__login" data-testid="rp-engine-login">
                  <span>{t('v2.engine_login')}</span>
                  <Link to="/login" class="pbtn">{t('login.btn_login')}</Link>
                </p>
              )}
          </div>
        )}

        <div class="rp-foot">
          <button
            id="btn-delete-branch"
            type="button"
            class="mtbtn mtbtn--danger"
            title={t('replay.delete_branch_title')}
            disabled={!onVariation}
            onClick={deleteBranch}
          >
            {ic('trash')}
            <span>{t('replay.delete_branch')}</span>
          </button>
          <div id="replay-report" class="rp-report" hidden={!canReport}>
            <button type="button" id="rr-open" class="mtbtn mtbtn--quiet" onClick={() => setReportOpen((o) => !o)}>
              {ic('flag')}
              <span>{t('replay.report_open')}</span>
            </button>
            <form id="rr-form" class="pform" hidden={!reportOpen} onSubmit={(e) => void submitReport(e)}>
              <label for="rr-side">{t('replay.report_who')}</label>
              <select id="rr-side" value={reportSide} onChange={(e) => setReportSide((e.target as HTMLSelectElement).value as MoveColor)}>
                <option id="rr-black" value="BLACK">{t('replay.report_black', { name: blackLabel })}</option>
                <option id="rr-white" value="WHITE">{t('replay.report_white', { name: whiteLabel })}</option>
              </select>
              <label for="rr-reason">{t('replay.report_reason')}</label>
              <input
                id="rr-reason"
                type="text"
                maxLength={200}
                required
                value={reportReason}
                onInput={(e) => setReportReason((e.target as HTMLInputElement).value)}
              />
              <p id="rr-msg" class="pnote" role="status" hidden={!reportMsg}>{reportMsg}</p>
              <div class="pactions">
                <button type="submit" id="rr-submit" class="pbtn pbtn--primary pbtn--sm" disabled={reportBusy}>{t('replay.report_send')}</button>
              </div>
            </form>
          </div>
        </div>

        <p id="rp-error" class="pnote rp-error" role="alert" hidden={!loadErr}>{loadErr}</p>
      </main>
      <p id="rp-toast" class="rp-toast" role="status" aria-live="polite" hidden={!toastMsg}>{toastMsg}</p>
    </>
  );
}
