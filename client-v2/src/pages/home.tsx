/**
 * home.tsx — full client/index.html parity: public landing (signed out), active game banner,
 * quick-match + challenge picker, live games + news, 3-char room code, create-room modal,
 * paged/searchable/filterable room list, and ranked online users mirror with profile card + DM.
 */
import './home.css';
import '../modal.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { serverMessage, t } from '../i18n';
import { createRoom, elsewhere } from '../room-store';
import { navigate, roomPath, tournamentMatchPath, tournamentPath } from '../router';
import { openDm } from '../shell-store';
import { connect, getClient, me, onClient, refreshDirectRoute } from '../socket';
import type { Coded, RoomSettings, User } from '../types';
import { Avatar, Link } from '../ui';
import { GvnSession } from '../v1';

// ── Constants & helpers ─────────────────────────────────────────────────────

const QUICK_SETTINGS = { ruleWall: false, rulePortal: false, timerMode: 'per_game', timerSeconds: 600 };
const RULES = ['freestyle', 'caro', 'standard', 'renju'] as const;
type RuleId = typeof RULES[number];
const SORTS = ['state', 'rank', 'time'] as const;
type SortId = typeof SORTS[number];
const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{3}$/;
const SAFE_LINK_RE = /^\/(?![/\\])[^\s\\]*$/;
const RENJU_OPENINGS = ['taraguchi10', 'yamaguchi'];
const RULE_KEY = 'gvn_rooms_rule';
const QM_KEY = 'gvn_quickmatch';
const LAST_SETTINGS_KEY = 'gvn_room_last_settings';
const QM_AUTO = 'auto';
const QM_TIMES = [QM_AUTO, 'm45', 'm30', '1+1', '3+2', '5+3'] as const;
const QM_PRESETS: Record<string, [string, number, number]> = {
  '1+0': ['blitz', 60, 0], '1+1': ['blitz', 60, 1], '3+2': ['blitz', 180, 2], '5+3': ['blitz', 300, 3],
  '7+3': ['blitz', 420, 3], '10+0': ['blitz', 600, 0], m60: ['per_move', 60, 0], m45: ['per_move', 45, 0],
  m30: ['per_move', 30, 0], m5: ['per_move', 5, 0],
};

interface HomeThumb { cols: number; rows: number; cells: string; last: number }
interface HomeLiveGame { roomId: string; roomName?: string; black: string; white: string; viewers?: number; moves?: number; thumb?: HomeThumb | null }
interface HomeMyGame { roomId: string; roomName?: string; state: string; opponent?: string | null; myTurn?: boolean; winningRule?: string; timerMode?: string; timerSeconds?: number; timerIncrementSeconds?: number }
interface HomeMyMatch { tournamentId: string; tournamentName: string; pairingId: string; roundIndex?: number | null; opponent: string; state: string }
interface HomeNews { id: number; body: string; link?: string | null; createdAt?: string }
interface HomePayload {
  myGame?: HomeMyGame | null;
  myMatches?: HomeMyMatch[];
  live?: HomeLiveGame[];
  queue?: Record<string, number>;
  queueEta?: Record<string, number>;
  stats?: { online: number; playing: number; searching: number };
  news?: HomeNews[];
}

interface LobbySeat { userId?: string; displayName: string; avatarUrl?: string | null; isGuest?: boolean; rating?: number | null; provisional?: boolean }
export interface LobbyRoom {
  roomId: string; roomName?: string; state: string; winningRule: string; ranked?: boolean; scope?: string;
  playerCount: number; userCount?: number; timerMode?: string; timerSeconds?: number; timerIncrementSeconds?: number;
  players?: Array<LobbySeat | null>;
}
interface LobbyStats { rooms?: number; playing?: number; byRule?: Record<string, { total: number }> }
interface OnlineUser {
  userId: string; displayName: string; username?: string; avatarUrl?: string | null; isGuest?: boolean;
  ratings?: Record<string, [number, number | null, boolean]>;
}
interface ProfileCard {
  userId?: string; username: string; displayName: string; avatarUrl?: string | null; isSelf?: boolean;
  friendship?: string; can?: { friend?: boolean; dm?: boolean };
  ratings?: Array<{ category: string; rating: number; provisional?: boolean; rank?: number | null }>;
  stats?: { games: number; wins: number };
}

export function parseRoomCode(raw: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const bare = s.replace(/^#/, '').toUpperCase();
  if (ROOM_CODE_RE.test(bare)) return `#${bare}`;
  return null;
}

function loadSavedRule(): RuleId {
  try {
    const r = localStorage.getItem(RULE_KEY) as RuleId;
    return RULES.includes(r) ? r : 'freestyle';
  } catch { return 'freestyle'; }
}

interface QmPick { rule: 'freestyle' | 'caro'; wall: boolean; portal: boolean; time: string; rated: boolean }
function loadQmPick(): QmPick {
  const def: QmPick = { rule: 'freestyle', wall: true, portal: false, time: QM_AUTO, rated: true };
  try {
    const s = JSON.parse(localStorage.getItem(QM_KEY) || 'null');
    if (!s || typeof s !== 'object') return def;
    return {
      rule: s.rule === 'caro' ? 'caro' : 'freestyle',
      wall: typeof s.wall === 'boolean' ? s.wall : true,
      portal: s.portal === true,
      time: typeof s.time === 'string' && s.time ? s.time : QM_AUTO,
      rated: typeof s.rated === 'boolean' ? s.rated : true,
    };
  } catch { return def; }
}

function saveQmPick(p: QmPick): void {
  try { localStorage.setItem(QM_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}

function qmTimeLabel(v: string): string {
  if (v === QM_AUTO) return t('qm.time_auto');
  return v.startsWith('m') ? t('home.per_move', { s: v.slice(1) }) : v;
}

function roomTimeText(r: { timerMode?: string; timerSeconds?: number; timerIncrementSeconds?: number }): string {
  const s = Number(r.timerSeconds);
  if (!Number.isFinite(s) || s <= 0) return '';
  const amt = (x: number) => (x % 60 === 0 ? t('rooms.min', { n: x / 60 }) : t('rooms.sec', { n: x }));
  if (r.timerMode === 'per_move') return t('rooms.per_move', { t: amt(s) });
  const inc = r.timerMode === 'blitz' ? Number(r.timerIncrementSeconds) || 0 : 0;
  return inc ? t('rooms.plus', { a: amt(s), b: t('rooms.sec', { n: inc }) }) : amt(s);
}

function cardKind(r: LobbyRoom): 'live' | 'ready' | 'open' {
  if (r.state === 'playing') return 'live';
  return r.playerCount >= 2 ? 'ready' : 'open';
}

function eloText(p: LobbySeat): string {
  if (p.isGuest) return t('rooms.guest');
  if (!Number.isFinite(p.rating)) return t('rooms.elo_new');
  return p.provisional ? `${p.rating}?` : String(p.rating);
}

function standingOf(u: OnlineUser, rule: RuleId) {
  if (u.isGuest || !u.ratings) return null;
  const s = u.ratings[rule];
  return Array.isArray(s) ? { rating: s[0], rank: s[1], prov: !!s[2] } : null;
}

function groupOf(u: OnlineUser, rule: RuleId): 'r' | 'n' | 'g' {
  if (u.isGuest) return 'g';
  const s = standingOf(u, rule);
  return s && s.rank != null ? 'r' : 'n';
}

// ── Subcomponents ───────────────────────────────────────────────────────────

function MiniBoard({ th }: { th?: HomeThumb | null }) {
  if (!th || th.cols <= 0 || th.rows <= 0 || th.cells.length !== th.cols * th.rows) return null;
  const P = 10;
  const W = th.cols * P;
  const H = th.rows * P;
  const c = (i: number) => i * P + P / 2;
  let d = '';
  for (let x = 0; x < th.cols; x++) d += `M${c(x)} 0V${H}`;
  for (let y = 0; y < th.rows; y++) d += `M0 ${c(y)}H${W}`;
  const stones = [];
  for (let i = 0; i < th.cells.length; i++) {
    const ch = th.cells[i];
    if (ch !== 'b' && ch !== 'w') continue;
    stones.push({ i, cx: c(i % th.cols), cy: c(Math.floor(i / th.cols)), fill: ch === 'b' ? '#1c1c1c' : '#f7f7f4' });
  }
  return (
    <svg class="v2-live-mini" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <path d={d} />
      {stones.map((s) => (
        <circle key={s.i} cx={s.cx} cy={s.cy} r={4} fill={s.fill} stroke={s.i === th.last ? '#e53935' : 'none'} stroke-width={s.i === th.last ? 1 : 0} />
      ))}
    </svg>
  );
}

interface CreateFormState extends RoomSettings { roomName: string; playerScope: 'all' | 'clubs'; openRule: string }
const DEFAULT_CREATE: CreateFormState = {
  roomName: '', boardSize: 19, winningRule: 'freestyle', ranked: true, playerScope: 'all',
  ruleWall: true, rulePortal: false, ruleSwap2: false, openingRule: null, openRule: 'none',
  timerMode: 'per_move', timerSeconds: 60, timerIncrementSeconds: 0,
};

function readInitialCreate(isGuest: boolean, initialRule?: RuleId | null): CreateFormState {
  let saved: Partial<CreateFormState> = {};
  if (isGuest) {
    try { saved = JSON.parse(localStorage.getItem(LAST_SETTINGS_KEY) || '{}') || {}; } catch { saved = {}; }
  }
  const winningRule = initialRule || saved.winningRule || DEFAULT_CREATE.winningRule;
  const boardSize = initialRule === 'renju' ? 15 : (saved.boardSize || DEFAULT_CREATE.boardSize);
  return {
    ...DEFAULT_CREATE,
    ...saved,
    roomName: '',
    winningRule,
    boardSize,
    ranked: isGuest ? false : (saved.ranked !== false),
    playerScope: isGuest ? 'all' : (saved.playerScope === 'clubs' ? 'clubs' : 'all'),
    openRule: saved.openingRule || (saved.ruleSwap2 ? 'swap2' : 'none'),
  };
}

function CreateRoomModal({
  isGuest, initialRule, onClose,
}: {
  isGuest: boolean; initialRule: RuleId | null; onClose: () => void;
}) {
  const [form, setForm] = useState<CreateFormState>(() => readInitialCreate(isGuest, initialRule));
  const [hasClubs, setHasClubs] = useState(false);
  const touched = useRef(false);

  useEffect(() => {
    if (isGuest) return;
    const ac = new AbortController();
    fetch('/api/profile/prefs', { credentials: 'same-origin', signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { roomDefaults?: Partial<CreateFormState>; hasClubs?: boolean } | null) => {
        if (!j) return;
        setHasClubs(!!j.hasClubs);
        if (!touched.current && j.roomDefaults) {
          const d = j.roomDefaults;
          setForm((prev) => ({
            ...prev,
            ...d,
            winningRule: initialRule || d.winningRule || prev.winningRule,
            boardSize: initialRule === 'renju' ? 15 : (d.boardSize || prev.boardSize),
            openRule: d.openingRule || (d.ruleSwap2 ? 'swap2' : 'none'),
            playerScope: j.hasClubs && d.playerScope === 'clubs' ? 'clubs' : 'all',
          }));
        }
      })
      .catch(() => {});
    return () => ac.abort();
  }, [isGuest, initialRule]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const renju15 = form.winningRule === 'renju' && form.boardSize === 15;
  const effectiveOpen = !renju15 && RENJU_OPENINGS.includes(form.openRule) ? 'none' : form.openRule;
  const plainOpening = effectiveOpen === 'swap2' || RENJU_OPENINGS.includes(effectiveOpen);
  const isBlitz = form.timerMode === 'blitz';
  const scopeAllowed = !isGuest && hasClubs;

  function patch(p: Partial<CreateFormState>) {
    touched.current = true;
    setForm((cur) => {
      const next = { ...cur, ...p };
      if (p.winningRule === 'renju' && cur.winningRule !== 'renju') next.boardSize = 15;
      if (next.winningRule !== 'renju' || next.boardSize !== 15) {
        if (RENJU_OPENINGS.includes(next.openRule)) next.openRule = 'none';
      }
      if (next.openRule === 'swap2' || RENJU_OPENINGS.includes(next.openRule)) {
        next.ruleWall = false;
        next.rulePortal = false;
      }
      if (next.timerMode !== 'blitz') next.timerIncrementSeconds = 0;
      return next;
    });
  }

  function submit(e: Event) {
    e.preventDefault();
    const ruleSwap2 = effectiveOpen === 'swap2';
    const openingRule = RENJU_OPENINGS.includes(effectiveOpen) && renju15 ? effectiveOpen : null;
    const settings = {
      roomName: form.roomName.trim(),
      boardSize: Number(form.boardSize) || 19,
      winningRule: form.winningRule || 'freestyle',
      ranked: isGuest ? false : form.ranked !== false,
      playerScope: scopeAllowed && form.playerScope === 'clubs' ? 'clubs' : 'all',
      ruleWall: plainOpening ? false : !!form.ruleWall,
      rulePortal: plainOpening ? false : !!form.rulePortal,
      ruleSwap2,
      openingRule,
      timerMode: form.timerMode || 'per_move',
      timerSeconds: Math.max(5, Math.min(3600, Number(form.timerSeconds) || 60)),
      timerIncrementSeconds: isBlitz ? Math.max(0, Math.min(600, Number(form.timerIncrementSeconds) || 0)) : 0,
    };
    try { localStorage.setItem(LAST_SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
    onClose();
    createRoom(settings);
  }

  return (
    <div class="v2-modal-bg" role="dialog" aria-modal="true" aria-labelledby="v2-create-title" data-testid="modal-create-room"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form class="v2-modal" onSubmit={submit}>
        <div class="v2-modal__head">
          <h2 id="v2-create-title">{t('modal.title')}</h2>
          <button type="button" class="pbtn" aria-label={t('modal.close')} onClick={onClose}>×</button>
        </div>

        <label class="v2-modal__field">{t('modal.room_name')}
          <input type="text" maxLength={30} value={form.roomName} placeholder={t('modal.ph_room_name')}
            onInput={(e) => patch({ roomName: e.currentTarget.value })} />
        </label>

        <div class="v2-modal__pair">
          <label class="v2-modal__field">{t('modal.mode')}
            <select name="roomMode" value={form.ranked === false || isGuest ? 'friendly' : 'rated'} disabled={isGuest}
              onChange={(e) => patch({ ranked: e.currentTarget.value !== 'friendly' })}>
              <option value="rated">{t('room.mode_rated')}</option>
              <option value="friendly">{t('room.mode_friendly')}</option>
            </select>
          </label>
          <label class="v2-modal__field">{t('modal.player_scope')}
            <select name="playerScope" value={scopeAllowed ? form.playerScope : 'all'}
              onChange={(e) => patch({ playerScope: e.currentTarget.value === 'clubs' ? 'clubs' : 'all' })}>
              <option value="all">{t('modal.scope_all')}</option>
              <option value="clubs" disabled={!scopeAllowed}>{t('modal.scope_clubs')}</option>
            </select>
          </label>
        </div>

        <div class="v2-modal__pair">
          <label class="v2-modal__field">{t('modal.board_size')}
            <select name="boardSize" value={String(form.boardSize)} onChange={(e) => patch({ boardSize: Number(e.currentTarget.value) })}>
              <option value="15">15×15</option>
              <option value="17">17×17</option>
              <option value="19">19×19</option>
              <option value="20">20×20</option>
            </select>
          </label>
          <label class="v2-modal__field">{t('modal.win_rule')}
            <select name="winRule" value={form.winningRule} onChange={(e) => patch({ winningRule: e.currentTarget.value })}>
              <option value="freestyle">{t('rule.freestyle')}</option>
              <option value="standard">{t('rule.standard')}</option>
              <option value="caro">{t('rule.caro')}</option>
              <option value="renju">{t('rule.renju')}</option>
            </select>
          </label>
        </div>

        <label class="v2-modal__field">{t('modal.opening')}
          <select name="openRule" value={effectiveOpen} onChange={(e) => patch({ openRule: e.currentTarget.value })}>
            <option value="none">{t('rule.none')}</option>
            <option value="swap2">Swap2</option>
            <option value="taraguchi10" disabled={!renju15}>{t('rule.opening_taraguchi10')}</option>
            <option value="yamaguchi" disabled={!renju15}>{t('rule.opening_yamaguchi')}</option>
          </select>
          {form.winningRule === 'renju' && !renju15 && <span class="muted small">{t('modal.opening_renju_hint')}</span>}
        </label>

        <div class="v2-row">
          <label class="v2-modal__check">
            <input type="checkbox" checked={!plainOpening && !!form.ruleWall} disabled={plainOpening}
              onChange={(e) => patch({ ruleWall: e.currentTarget.checked })} />
            <span>{t('modal.rule_wall')}</span>
          </label>
          <label class="v2-modal__check">
            <input type="checkbox" checked={!plainOpening && !!form.rulePortal} disabled={plainOpening}
              onChange={(e) => patch({ rulePortal: e.currentTarget.checked })} />
            <span>{t('modal.rule_portal')}</span>
          </label>
        </div>

        <label class="v2-modal__field">{t('modal.timer_mode')}
          <select name="timerMode" value={form.timerMode} onChange={(e) => patch({ timerMode: e.currentTarget.value })}>
            <option value="per_move">{t('modal.per_move')}</option>
            <option value="per_game">{t('modal.per_game')}</option>
            <option value="blitz">{t('modal.blitz')}</option>
          </select>
        </label>

        <div class="v2-modal__pair">
          <label class="v2-modal__field">{t('modal.time_label')} ({t('modal.time_unit')})
            <input type="number" min={5} max={3600} step={5} value={form.timerSeconds}
              onInput={(e) => patch({ timerSeconds: Number(e.currentTarget.value) })} />
          </label>
          <label class="v2-modal__field">{t('modal.time_plus')} ({t('modal.time_unit')})
            <input type="number" min={0} max={600} step={1} value={isBlitz ? form.timerIncrementSeconds : 0} disabled={!isBlitz}
              onInput={(e) => patch({ timerIncrementSeconds: Number(e.currentTarget.value) })} />
          </label>
        </div>

        <div class="v2-modal__acts">
          <button type="button" class="pbtn" onClick={onClose}>{t('modal.btn_cancel')}</button>
          <button type="submit" class="pbtn pbtn--primary" data-testid="modal-create-submit">{t('modal.btn_confirm')}</button>
        </div>
      </form>
    </div>
  );
}

interface ChallengePerson { username: string; displayName: string; avatarUrl?: string | null; friend: boolean; online: boolean }

function ChallengeModal({ pick, onSent, onClose }: { pick: QmPick; onSent: (name: string) => void; onClose: () => void }) {
  const [people, setPeople] = useState<ChallengePerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'all' | 'friends' | 'online'>('all');
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState<ChallengePerson | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const ac = new AbortController();
    Promise.allSettled([
      fetch('/api/friends', { credentials: 'same-origin', signal: ac.signal }).then((r) => (r.ok ? r.json() : { friends: [] })),
      fetch('/api/challenges/online', { credentials: 'same-origin', signal: ac.signal }).then((r) => (r.ok ? r.json() : { players: [] })),
    ]).then(([f, o]) => {
      const byName = new Map<string, ChallengePerson>();
      const friends = f.status === 'fulfilled' ? (f.value.friends ?? []) : [];
      const online = o.status === 'fulfilled' ? (o.value.players ?? []) : [];
      for (const x of friends) byName.set(x.username, { username: x.username, displayName: x.displayName, avatarUrl: x.avatarUrl, friend: true, online: !!(x.st?.c === 'on' && !x.st?.a) });
      for (const x of online) {
        const cur = byName.get(x.username);
        if (cur) cur.online = true;
        else byName.set(x.username, { username: x.username, displayName: x.displayName, avatarUrl: x.avatarUrl, friend: false, online: true });
      }
      setPeople([...byName.values()].sort((a, b) => (Number(b.friend) - Number(a.friend)) || (Number(b.online) - Number(a.online)) || a.displayName.localeCompare(b.displayName)));
      setLoading(false);
    });
    return () => ac.abort();
  }, []);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return people.filter((p) => (tab === 'friends' ? p.friend : tab === 'online' ? p.online : true)
      && (!needle || p.displayName.toLowerCase().includes(needle) || p.username.toLowerCase().includes(needle)));
  }, [people, tab, q]);

  async function send() {
    if (!chosen || busy) return;
    setBusy(true);
    setErr('');
    const [timerMode, timerSeconds, timerIncrementSeconds] = QM_PRESETS[pick.time] ?? QM_PRESETS.m60!;
    try {
      const res = await fetch('/api/challenges', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: chosen.username,
          settings: {
            boardSize: 17, winningRule: pick.rule, ranked: pick.rated,
            ruleSwap2: false, ruleWall: pick.wall, rulePortal: pick.portal,
            timerMode, timerSeconds, timerIncrementSeconds,
          },
          games: 1, stake: 'none',
        }),
      });
      const body = await res.json().catch(() => ({})) as Coded;
      if (!res.ok) { setErr(serverMessage(body) || t('friends.error')); return; }
      onSent(chosen.displayName);
      onClose();
    } catch {
      setErr(t('friends.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="v2-modal-bg" role="dialog" aria-modal="true" aria-labelledby="v2-ch-title" data-testid="modal-challenge"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="v2-modal">
        <div class="v2-modal__head">
          <h2 id="v2-ch-title">{t('home.ch_title')}</h2>
          <button type="button" class="pbtn" aria-label={t('modal.close')} onClick={onClose}>×</button>
        </div>
        <label class="v2-modal__field">
          <input type="search" value={q} placeholder={t('home.ch_search')} aria-label={t('home.ch_search')}
            onInput={(e) => setQ(e.currentTarget.value)} />
        </label>
        <div class="v2-row">
          {(['all', 'friends', 'online'] as const).map((k) => (
            <button key={k} type="button" class={`pbtn${tab === k ? ' pbtn--primary' : ''}`} onClick={() => setTab(k)}>{t(`home.ch_${k}`)}</button>
          ))}
        </div>
        {loading ? <p class="muted small">{t('challenge.loading')}</p> : (
          <ul class="v2-modal__list">
            {shown.length === 0
              ? <li class="muted small">{q.trim() ? t('challenge.no_match') : t('home.ch_empty')}</li>
              : shown.map((p) => (
                  <li key={p.username}>
                    <button type="button" class="v2-modal__pick" aria-pressed={chosen?.username === p.username} onClick={() => setChosen(p)}>
                      <Avatar url={p.avatarUrl ?? null} name={p.displayName} small />
                      <span class="v2-roster__name">{p.displayName}</span>
                      <span class="muted small">{p.online ? t('challenge.online') : t('challenge.offline')}</span>
                    </button>
                  </li>
                ))}
          </ul>
        )}
        {err && <p class="v2-error small" role="alert">{err}</p>}
        <div class="v2-modal__acts">
          <button type="button" class="pbtn" onClick={onClose}>{t('modal.btn_cancel')}</button>
          <button type="button" class="pbtn pbtn--primary" disabled={!chosen || busy} onClick={() => void send()}>
            {chosen ? t('home.ch_send', { name: chosen.displayName }) : t('home.ch_pick')}
          </button>
        </div>
      </div>
    </div>
  );
}

function UserCardModal({ user, onClose }: { user: OnlineUser; onClose: () => void }) {
  const [card, setCard] = useState<ProfileCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [rev, setRev] = useState(0);

  useEffect(() => {
    const ac = new AbortController();
    fetch(`/api/profile/card/${encodeURIComponent(user.userId)}`, { credentials: 'same-origin', signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: ProfileCard | null) => setCard(d))
      .catch(() => {});
    return () => ac.abort();
  }, [user.userId, rev]);

  async function friendAct(method: string, suffix = '') {
    if (!card || busy) return;
    setBusy(true);
    setErr('');
    try {
      const res = await fetch(`/api/friends/${encodeURIComponent(card.username)}${suffix}`, { method, credentials: 'same-origin' });
      if (!res.ok) throw new Error(String(res.status));
      setRev((n) => n + 1);
    } catch {
      setErr(t('friends.error'));
    } finally {
      setBusy(false);
    }
  }

  const name = card?.displayName || user.displayName;
  const isMember = !!me.value && !me.value.isGuest;
  return (
    <div class="v2-modal-bg" role="dialog" aria-modal="true" aria-labelledby="v2-ucard-title" data-testid="modal-user-card"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="v2-modal">
        <div class="v2-modal__head">
          <h2 id="v2-ucard-title">{t('card.title')}</h2>
          <button type="button" class="pbtn" aria-label={t('card.close')} onClick={onClose}>×</button>
        </div>
        <div class="v2-row">
          <Avatar url={card?.avatarUrl ?? user.avatarUrl ?? null} name={name} />
          <div>
            <b>{name}</b>
            <div class="muted small">{card ? `@${card.username}` : t('nav.guest_badge')}</div>
          </div>
        </div>
        {card?.ratings && card.ratings.length > 0 && (
          <div class="v2-row">
            {card.ratings.map((r) => (
              <span key={r.category} class="v2-home__stat">
                <span>{t(`rankings.cat_${r.category}`)}</span>
                <b>{r.rating}{r.provisional ? '?' : ''}</b>
                {r.rank != null && <span>#{r.rank}</span>}
              </span>
            ))}
          </div>
        )}
        {card?.stats && <p class="muted small">{t('card.stats', { games: card.stats.games, wins: card.stats.wins })}</p>}
        {err && <p class="v2-error small" role="alert">{err}</p>}
        <div class="v2-row">
          {card && !card.isSelf && isMember && (
            card.friendship === 'friends'
              ? <button type="button" class="pbtn" disabled={busy} onClick={() => void friendAct('DELETE')}>{t('friends.remove')}</button>
              : card.friendship === 'outgoing'
                ? <button type="button" class="pbtn" disabled={busy} onClick={() => void friendAct('DELETE')}>{t('friends.cancel')}</button>
                : card.friendship === 'incoming'
                  ? <><button type="button" class="pbtn pbtn--primary" disabled={busy} onClick={() => void friendAct('POST', '/accept')}>{t('friends.accept')}</button>
                      <button type="button" class="pbtn" disabled={busy} onClick={() => void friendAct('DELETE')}>{t('friends.decline')}</button></>
                  : (!card.can || card.can.friend)
                    ? <button type="button" class="pbtn" disabled={busy} onClick={() => void friendAct('POST')}>{t('friends.add')}</button>
                    : <span class="muted small">{t('privacy.no_friend')}</span>
          )}
          {(!card || !card.can || card.can.dm) && (
            <button type="button" class="pbtn pbtn--primary" data-testid="ucard-dm" onClick={() => {
              onClose();
              void openDm(user.userId, { displayName: name, username: card?.username, avatarUrl: card?.avatarUrl ?? user.avatarUrl, online: true });
            }}>{t('dm.btn')}</button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main Home component ─────────────────────────────────────────────────────

export function Home() {
  const user = me.value;
  const isMember = !!user && !user.isGuest;

  // Signed-out quick guest login
  const [guestBusy, setGuestBusy] = useState(false);
  const [guestErr, setGuestErr] = useState('');

  // Home dashboard (/api/home + home:stats + home:live)
  const [homeData, setHomeData] = useState<HomePayload | null>(null);

  // Quick match
  const [qm, setQm] = useState<QmPick>(() => loadQmPick());
  const [qmSearching, setQmSearching] = useState(false);
  const [qmStartedAt, setQmStartedAt] = useState(0);
  const [qmElapsed, setQmElapsed] = useState(0);
  const [qmBucket, setQmBucket] = useState(0);
  const [qmError, setQmError] = useState('');
  const [qmNotice, setQmNotice] = useState('');
  const [challengeOpen, setChallengeOpen] = useState(false);

  // Room code + Create modal
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [createModalRule, setCreateModalRule] = useState<RuleId | null | false>(false);

  // Rooms list (lobby:subscribe / update / patch / rooms_query)
  const [rule, setRule] = useState<RuleId>(() => loadSavedRule());
  const ruleRef = useRef<RuleId>(rule);
  ruleRef.current = rule;
  const [sort, setSort] = useState<SortId>('state');
  const sortRef = useRef<SortId>(sort);
  sortRef.current = sort;
  const [stateFilter, setStateFilter] = useState<'all' | 'open' | 'live'>('all');
  const [roomSearch, setRoomSearch] = useState('');
  const [rooms, setRooms] = useState<LobbyRoom[]>([]);
  const [lobbyStats, setLobbyStats] = useState<LobbyStats | null>(null);
  const [matchedRooms, setMatchedRooms] = useState<number | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const [awaitingRooms, setAwaitingRooms] = useState(true);
  const roomQuerySeq = useRef(0);

  // Online users mirror (lobby:online_users / online_patch / online_query)
  const [onlineTotal, setOnlineTotal] = useState(0);
  const [rosterUsers, setRosterUsers] = useState<OnlineUser[]>([]);
  const [rosterMatched, setRosterMatched] = useState(0);
  const [rosterQ, setRosterQ] = useState('');
  const rosterQRef = useRef('');
  rosterQRef.current = rosterQ;
  const [rosterBusy, setRosterBusy] = useState(false);
  const rosterSeq = useRef(0);
  const rosterExtra = useRef(false);
  const [selectedUser, setSelectedUser] = useState<OnlineUser | null>(null);

  // Load /api/home + 60 s fallback poll
  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    const load = () => {
      fetch('/api/home', { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: HomePayload | null) => { if (alive && d) setHomeData(d); })
        .catch(() => {});
    };
    load();
    const id = setInterval(() => { if (!document.hidden) load(); }, 60000);
    const onVis = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [user?.userId]);

  // Quick-match elapsed ticker
  useEffect(() => {
    if (!qmSearching) { setQmElapsed(0); return undefined; }
    const id = setInterval(() => setQmElapsed(Math.max(0, Math.floor((Date.now() - qmStartedAt) / 1000))), 1000);
    return () => clearInterval(id);
  }, [qmSearching, qmStartedAt]);

  function queryRooms(offset: number, targetRule = ruleRef.current, targetSort = sortRef.current, retry = true) {
    const c = getClient();
    if (!c) return;
    const seq = ++roomQuerySeq.current;
    if (offset > 0) setMoreBusy(true);
    const payload: Record<string, unknown> = { rule: targetRule, offset };
    if (targetSort !== 'state') payload.sort = targetSort;
    c.emitAck('lobby:rooms_query', payload, 5000, (err, res: { error?: string; rooms?: LobbyRoom[]; stats?: LobbyStats; matched?: number } | undefined) => {
      if (seq !== roomQuerySeq.current || targetRule !== ruleRef.current) return;
      setMoreBusy(false);
      if (!err && res?.error === 'RATE_LIMITED' && retry) {
        setTimeout(() => { if (seq === roomQuerySeq.current) queryRooms(offset, targetRule, targetSort, false); }, 300);
        return;
      }
      if (err || !res || !Array.isArray(res.rooms)) return;
      if (res.stats) setLobbyStats(res.stats);
      setMatchedRooms(targetSort !== 'state' && Number.isFinite(res.matched) ? res.matched! : null);
      if (offset === 0) {
        setAwaitingRooms(false);
        setRooms(res.rooms.filter((r) => r.winningRule === targetRule));
      } else {
        setRooms((cur) => {
          const seen = new Set(cur.map((x) => x.roomId));
          return [...cur, ...res.rooms!.filter((r) => r.winningRule === targetRule && !seen.has(r.roomId))];
        });
      }
    });
  }

  function loadRoster(offset: number, targetRule = ruleRef.current, q = rosterQRef.current, retry = true) {
    const c = getClient();
    if (!c) return;
    const seq = ++rosterSeq.current;
    setRosterBusy(true);
    c.emitAck('lobby:online_query', { rule: targetRule, q, offset }, 5000, (err, res: { error?: string; users?: OnlineUser[]; total?: number; matched?: number } | undefined) => {
      if (seq !== rosterSeq.current || targetRule !== ruleRef.current) return;
      setRosterBusy(false);
      if (!err && res?.error === 'RATE_LIMITED' && retry) {
        setTimeout(() => { if (seq === rosterSeq.current) loadRoster(offset, targetRule, q, false); }, 300);
        return;
      }
      if (err || !res || !Array.isArray(res.users)) return;
      rosterExtra.current = offset > 0;
      setRosterUsers((cur) => {
        if (offset === 0) return res.users!;
        const seen = new Set(cur.map((x) => x.userId));
        return [...cur, ...res.users!.filter((u) => !seen.has(u.userId))];
      });
      if (typeof res.total === 'number' && !q) setOnlineTotal((prev) => Math.max(prev, res.total!));
      setRosterMatched(Number.isFinite(res.matched) ? res.matched! : res.users.length);
    });
  }

  // Socket subscriptions for Home + Lobby + QuickMatch + Online Users Mirror
  useEffect(() => {
    if (!user) return undefined;
    let rosterTimer: ReturnType<typeof setTimeout> | null = null;
    let onlineList: OnlineUser[] = [];
    const scheduleRoster = () => {
      if (rosterExtra.current || rosterQRef.current) return;
      if (rosterTimer) clearTimeout(rosterTimer);
      rosterTimer = setTimeout(() => loadRoster(0), 1200);
    };

    let detachSocket: (() => void) | null = null;
    const offClient = onClient((c) => {
      detachSocket?.();
      detachSocket = null;
      const s = c.socket;
      if (!s) return;
      const subscribeAll = () => {
        c.emit('home:subscribe');
        c.emit('lobby:subscribe', { rule: ruleRef.current });
      };
      const onStats = (st: HomePayload['stats']) => setHomeData((d) => ({ ...(d ?? {}), stats: st }));
      const onLive = (live: HomeLiveGame[]) => setHomeData((d) => ({ ...(d ?? {}), live: Array.isArray(live) ? live : [] }));
      const onMatchStatus = (st: { waiting?: boolean; inBucket?: number; rated?: boolean } | null) => {
        if (st?.waiting) {
          setQmBucket(st.inBucket ?? 0);
          setQmSearching((was) => { if (!was) setQmStartedAt(Date.now()); return true; });
        } else {
          setQmSearching(false);
        }
      };
      const onMatchError = (e: Coded) => { setQmError(serverMessage(e)); setQmSearching(false); };
      const onLobbyUpdate = (data: { rooms?: LobbyRoom[]; stats?: LobbyStats } | null) => {
        if (data?.stats) setLobbyStats(data.stats);
        if (sortRef.current !== 'state') {
          queryRooms(0);
        } else {
          setAwaitingRooms(false);
          setRooms((data?.rooms ?? []).filter((r) => r.winningRule === ruleRef.current));
        }
        loadRoster(0);
      };
      const onLobbyPatch = (data: { removed?: string[]; upserts?: LobbyRoom[]; stats?: LobbyStats } | null) => {
        if (!data) return;
        if (data.stats) setLobbyStats(data.stats);
        const rem = new Set(data.removed ?? []);
        const upserts = (data.upserts ?? []).filter((r) => r.winningRule === ruleRef.current);
        if (rem.size || upserts.length) {
          setRooms((cur) => {
            const map = new Map(cur.map((r) => [r.roomId, r]));
            for (const id of rem) map.delete(id);
            for (const r of upserts) {
              if (map.has(r.roomId) || sortRef.current === 'state') map.set(r.roomId, r);
            }
            return [...map.values()];
          });
        }
      };
      const onOnlineUsers = (users: OnlineUser[]) => {
        onlineList = Array.isArray(users) ? users : [];
        setOnlineTotal(onlineList.length);
        scheduleRoster();
      };
      const onOnlinePatch = (patch: { joined?: OnlineUser[]; left?: string[]; total?: number } | null) => {
        const byId = new Map(onlineList.map((u) => [u.userId, u]));
        for (const id of patch?.left ?? []) byId.delete(id);
        for (const u of patch?.joined ?? []) byId.set(u.userId, u);
        onlineList = [...byId.values()];
        setOnlineTotal(typeof patch?.total === 'number' && patch.total > onlineList.length ? patch.total : onlineList.length);
        scheduleRoster();
      };
      const onConnect = () => { if (!document.hidden) subscribeAll(); };

      s.on('home:stats', onStats);
      s.on('home:live', onLive);
      s.on('match:status', onMatchStatus);
      s.on('match:error', onMatchError);
      s.on('lobby:update', onLobbyUpdate);
      s.on('lobby:patch', onLobbyPatch);
      s.on('lobby:online_users', onOnlineUsers);
      s.on('lobby:online_patch', onOnlinePatch);
      s.on('connect', onConnect);
      subscribeAll();

      detachSocket = () => {
        s.off?.('home:stats', onStats);
        s.off?.('home:live', onLive);
        s.off?.('match:status', onMatchStatus);
        s.off?.('match:error', onMatchError);
        s.off?.('lobby:update', onLobbyUpdate);
        s.off?.('lobby:patch', onLobbyPatch);
        s.off?.('lobby:online_users', onOnlineUsers);
        s.off?.('lobby:online_patch', onOnlinePatch);
        s.off?.('connect', onConnect);
      };
    });

    const onVis = () => {
      const c = getClient();
      if (!c) return;
      if (document.hidden) { c.emit('home:unsubscribe'); c.emit('lobby:unsubscribe'); }
      else { c.emit('home:subscribe'); c.emit('lobby:subscribe', { rule: ruleRef.current }); }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      if (rosterTimer) clearTimeout(rosterTimer);
      document.removeEventListener('visibilitychange', onVis);
      detachSocket?.();
      offClient();
      const c = getClient();
      c?.emit('home:unsubscribe');
      c?.emit('lobby:unsubscribe');
    };
  }, [user?.userId]);

  // Debounced roster search
  useEffect(() => {
    if (!user) return undefined;
    const id = setTimeout(() => loadRoster(0, ruleRef.current, rosterQ.trim().slice(0, 40)), 250);
    return () => clearTimeout(id);
  }, [rosterQ, user?.userId]);

  function selectRule(next: RuleId) {
    if (next === rule) return;
    setRule(next);
    ruleRef.current = next;
    try { localStorage.setItem(RULE_KEY, next); } catch { /* ignore */ }
    setRooms([]);
    setMatchedRooms(null);
    setAwaitingRooms(true);
    setRosterUsers([]);
    rosterExtra.current = false;
    getClient()?.emit('lobby:subscribe', { rule: next });
  }

  function selectSort(next: SortId) {
    setSort(next);
    sortRef.current = next;
    setRooms([]);
    setMatchedRooms(null);
    setAwaitingRooms(true);
    queryRooms(0, ruleRef.current, next);
  }

  function updateQm(patch: Partial<QmPick>) {
    setQm((cur) => {
      const next = { ...cur, ...patch };
      saveQmPick(next);
      return next;
    });
    setQmError('');
    setQmNotice('');
  }

  function startQuickMatch() {
    const c = getClient();
    if (!c) { navigate('/login'); return; }
    setQmError('');
    setQmNotice('');
    c.emit('match:join', { rule: qm.rule, time: qm.time, rated: isMember && qm.rated, wall: qm.wall, portal: qm.portal });
  }

  async function guestLogin() {
    if (guestBusy) return;
    setGuestBusy(true);
    setGuestErr('');
    try {
      const res = await fetch('/api/auth/guest', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await res.json() as { user?: User };
      if (!res.ok || !data.user) { setGuestErr(t('login.err_guest_fail')); return; }
      await refreshDirectRoute();
      GvnSession.setUser(data.user);
      me.value = data.user;
      connect();
    } catch {
      setGuestErr(t('login.err_network'));
    } finally {
      setGuestBusy(false);
    }
  }

  function submitCode(e: Event) {
    e.preventDefault();
    const raw = code.trim();
    if (!raw) return;
    const parsed = parseRoomCode(raw);
    if (!parsed && !/^[A-Za-z0-9#_-]{3,20}$/.test(raw)) {
      setCodeErr(t('lobby.join_code_invalid'));
      return;
    }
    setCodeErr('');
    navigate(roomPath(parsed ?? raw));
  }

  // Visible rooms after local search + state filter
  const visibleRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return rooms.filter((r) => {
      const kind = cardKind(r);
      if (stateFilter === 'open' && kind !== 'open') return false;
      if (stateFilter === 'live' && kind !== 'live') return false;
      if (!q) return true;
      const inCode = r.roomId.toLowerCase().includes(q) || (r.roomName ?? '').toLowerCase().includes(q);
      const inPlayers = (r.players ?? []).some((p) => p?.displayName.toLowerCase().includes(q));
      return inCode || inPlayers;
    });
  }, [rooms, stateFilter, roomSearch]);

  const totalServerRooms = sort !== 'state' ? matchedRooms : (lobbyStats?.rooms ?? null);
  const moreRoomsLeft = totalServerRooms != null ? Math.max(0, totalServerRooms - rooms.length) : 0;
  const moreRosterLeft = Math.max(0, rosterMatched - rosterUsers.length);

  // Queue waiting count & ETA for current QM pick
  let qmWaiting = 0;
  for (const [k, n] of Object.entries(homeData?.queue ?? {})) {
    const [r, tm] = k.split('|');
    if (r === qm.rule && (qm.time === QM_AUTO || tm === QM_AUTO || tm === qm.time)) qmWaiting += n;
  }
  const qmEta = homeData?.queueEta?.[`${qm.rule}|${qm.time}`] ?? 0;

  const displayOnline = Math.max(onlineTotal, homeData?.stats?.online ?? 0);
  const displayPlaying = lobbyStats?.playing ?? homeData?.stats?.playing ?? 0;
  const displaySearching = homeData?.stats?.searching ?? 0;
  const myGame = homeData?.myGame;
  const myMatches = homeData?.myMatches ?? [];
  const newsItems = (homeData?.news ?? []).filter((n) => n?.body);
  const liveGames = (homeData?.live ?? []).filter((g) => g?.black && g?.white);

  // ── Signed-out public landing (server/v2/shell.js landingHtml mirrors it) ─────────────────────────────────────────────
  if (!user) {
    return (
      <main class="papp v2-home">
        <section class="v2-land" data-testid="public-landing">
          <span class="v2-land__eyebrow">{t('landing.eyebrow')}</span>
          <h1 class="v2-land__title">{t('landing.title')}</h1>
          <p class="v2-land__pitch">{t('landing.pitch')}</p>
          <div class="v2-row">
            <button type="button" class="pbtn pbtn--primary" data-testid="landing-guest" disabled={guestBusy} onClick={() => void guestLogin()}>
              {t('landing.cta_guest')}
            </button>
            <Link to="/login" class="pbtn">{t('landing.cta_signin')}</Link>
          </div>
          {guestErr && <p class="v2-error small" role="alert">{guestErr}</p>}
          <ul class="v2-land__grid">
            <li><h2>{t('landing.f_rooms_t')}</h2><p>{t('landing.f_rooms_d')}</p></li>
            <li><h2>{t('landing.f_ranked_t')}</h2><p>{t('landing.f_ranked_d')}</p></li>
            <li><h2>{t('landing.f_puzzles_t')}</h2><p>{t('landing.f_puzzles_d')}</p></li>
            <li><h2>{t('landing.f_clubs_t')}</h2><p>{t('landing.f_clubs_d')}</p></li>
          </ul>
        </section>
      </main>
    );
  }

  // ── Signed-in full lobby / home ───────────────────────────────────────────
  return (
    <main class="papp v2-home">
      <div class="v2-home__head">
        <h1>Play3CR</h1>
        <div class="v2-home__stats" data-testid="home-stats">
          <span class="v2-home__stat"><i class="v2-dot" aria-hidden="true" /><b>{displayOnline}</b> {t('rooms.online')}</span>
          <span class="v2-home__stat"><b>{displaySearching}</b> {t('home.s_search')}</span>
          <span class="v2-home__stat"><i class="v2-dot v2-dot--live" aria-hidden="true" /><b>{displayPlaying}</b> {t('rooms.playing')}</span>
        </div>
      </div>

      {/* Admin news strip */}
      {newsItems.length > 0 && (
        <section class="v2-news" data-testid="home-news">
          {newsItems.map((n) => (
            SAFE_LINK_RE.test(n.link || '')
              ? <a key={n.id} class="v2-news__item" href={n.link!}><span class="v2-news__tag">{t('home.news')}</span><span>{n.body}</span></a>
              : <p key={n.id} class="v2-news__item"><span class="v2-news__tag">{t('home.news')}</span><span>{n.body}</span></p>
          ))}
        </section>
      )}

      {/* Active game & tournament matches banner */}
      {(myGame || myMatches.length > 0 || elsewhere.value) && (
        <section class="v2-active-banner" data-testid="active-game-banner" aria-label={t('home.my_games')}>
          <h2>{t('home.my_games')}</h2>
          {myGame && (
            <div class="v2-active-row">
              <div>
                <b>{myGame.opponent ? t('home.vs', { name: myGame.opponent }) : (myGame.roomName || myGame.roomId)}</b>
                <div class="v2-active-row__meta">
                  {myGame.winningRule && <span>{t(`rankings.cat_${myGame.winningRule}`)}</span>}
                  {roomTimeText(myGame) && <span>{roomTimeText(myGame)}</span>}
                  <span>{myGame.state === 'playing' ? t(myGame.myTurn ? 'home.your_turn' : 'home.opp_turn') : t('home.waiting')}</span>
                </div>
              </div>
              <button type="button" class="pbtn pbtn--primary" data-testid="resume-my-game" onClick={() => navigate(roomPath(myGame.roomId))}>
                {t('home.go_game')}
              </button>
            </div>
          )}
          {!myGame && elsewhere.value && (
            <div class="v2-active-row">
              <b>{t('v2.back_to_game')}</b>
              <button type="button" class="pbtn pbtn--primary" onClick={() => navigate(roomPath(elsewhere.value!))}>{t('v2.back')}</button>
            </div>
          )}
          {myMatches.map((m) => (
            <div key={m.pairingId} class="v2-active-row">
              <div>
                <b>{m.tournamentName}</b>
                <div class="v2-active-row__meta">
                  {m.roundIndex != null && <span>{t('home.round', { n: m.roundIndex + 1 })}</span>}
                  <span>{t('home.vs', { name: m.opponent })}</span>
                  <span>{t(`home.match_${m.state}`)}</span>
                </div>
              </div>
              {m.state === 'InProgress'
                ? <Link class="pbtn pbtn--primary" to={tournamentMatchPath(m.tournamentId, m.pairingId)}>{t('tdetail.btn_enter_match')}</Link>
                : <Link class="pbtn" to={tournamentPath(m.tournamentId)}>{t('home.details')}</Link>}
            </div>
          ))}
        </section>
      )}

      {/* Quick Match + Create + Room Code */}
      <section class="v2-qm" data-testid="quick-match">
        <div class="v2-qm__controls">
          <select class="v2-qm__select" aria-label={t('qm.pick_rule')} disabled={qmSearching}
            value={qm.rule + (qm.wall ? '+wall' : '')}
            onChange={(e) => {
              const v = e.currentTarget.value;
              const wall = v.endsWith('+wall');
              updateQm({ rule: (wall ? v.slice(0, -5) : v) as 'freestyle' | 'caro', wall });
            }}>
            <option value="freestyle">{t('rankings.cat_freestyle')}</option>
            <option value="freestyle+wall">{t('rankings.cat_freestyle')} ({t('room.rule_wall')})</option>
            <option value="caro">{t('rankings.cat_caro')}</option>
            <option value="caro+wall">{t('rankings.cat_caro')} ({t('room.rule_wall')})</option>
          </select>

          <select class="v2-qm__select" aria-label={t('qm.pick_time')} disabled={qmSearching}
            value={qm.time} onChange={(e) => updateQm({ time: e.currentTarget.value })}>
            {QM_TIMES.map((tm) => <option key={tm} value={tm}>{qmTimeLabel(tm)}</option>)}
          </select>

          {isMember ? (
            <select class="v2-qm__select" aria-label={t('qm.pick_mode')} disabled={qmSearching}
              value={qm.rated ? 'rated' : 'casual'} onChange={(e) => updateQm({ rated: e.currentTarget.value === 'rated' })}>
              <option value="rated">{t('qm.find_rated')}</option>
              <option value="casual">{t('qm.find_casual')}</option>
            </select>
          ) : (
            <span class="muted small">{t('qm.blank_casual')}</span>
          )}

          {!qmSearching ? (
            <>
              <button type="button" class="pbtn pbtn--primary" data-testid="qm-play" onClick={startQuickMatch}>{t('qm.play')}</button>
              {isMember && (
                <button type="button" class="pbtn" data-testid="qm-challenge" onClick={() => setChallengeOpen(true)}>{t('qm.challenge')}</button>
              )}
            </>
          ) : (
            <div class="v2-qm__searching" data-testid="qm-searching" role="status">
              <span>{t(qm.rated && isMember ? 'qm.searching_rated' : 'qm.searching_casual', {
                t: `${Math.floor(qmElapsed / 60)}:${String(qmElapsed % 60).padStart(2, '0')}`,
              })}</span>
              {qmBucket > 1 && <span>{t('qm.in_queue', { n: qmBucket })}</span>}
              <button type="button" class="pbtn" data-testid="qm-cancel" onClick={() => getClient()?.emit('match:leave')}>{t('qm.cancel')}</button>
            </div>
          )}
        </div>

        {(qmError || qmNotice || qmWaiting > 0 || qmEta > 0 || !isMember) && (
          <p class="v2-qm__meta" aria-live="polite">
            {qmError ? <span class="v2-error">{qmError}</span>
              : qmNotice ? <span>{qmNotice}</span>
              : <>
                  {qmWaiting > 0 && <span>{t('qm.in_queue', { n: qmWaiting })}</span>}
                  {qmEta > 0 && <span>{t('qm.eta', { s: qmEta })}</span>}
                  {!isMember && <span>{t('qm.guest_casual_only')} — <Link to="/login">{t('qm.guest_login_rated')}</Link></span>}
                </>}
          </p>
        )}

        <div class="v2-home__bar">
          <div class="v2-row">
            <button type="button" class="pbtn pbtn--primary" data-testid="create" disabled={qmSearching}
              onClick={() => createRoom({ ...QUICK_SETTINGS, ranked: false })}>{t('v2.create')}</button>
            <button type="button" class="pbtn" data-testid="create-rated" disabled={qmSearching}
              onClick={() => createRoom({ ...QUICK_SETTINGS, ranked: true })}>{t('v2.create_rated')}</button>
            <button type="button" class="pbtn" data-testid="open-create-modal" disabled={qmSearching}
              onClick={() => setCreateModalRule(null)}>{t('rooms.new')}</button>
          </div>
          <form class="v2-code-form" onSubmit={submitCode} novalidate>
            <input value={code} placeholder={t('v2.room_code')} aria-label={t('v2.room_code')} maxLength={16}
              onInput={(e) => { setCode(e.currentTarget.value); setCodeErr(''); }} />
            <button type="submit" class="pbtn">{t('v2.join')}</button>
          </form>
        </div>
        {codeErr && <p class="v2-error small" role="alert">{codeErr}</p>}
      </section>

      {/* Live featured games */}
      {liveGames.length > 0 && (
        <ul class="v2-live-strip" data-testid="home-live-list">
          {liveGames.map((g) => (
            <li key={g.roomId}>
              <button type="button" class="v2-live-card" onClick={() => navigate(roomPath(g.roomId))}>
                <MiniBoard th={g.thumb} />
                <span class="v2-live-card__info">
                  <b>{g.black} vs {g.white}</b>
                  <span class="muted">{t('home.moves', { n: g.moves ?? 0 })} · 👁 {g.viewers ?? 0}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Rooms list + Online users mirror */}
      <div class="v2-lobby-grid">
        <section class="v2-rooms" data-testid="rooms-section" aria-label={t('lobby.title_rooms')}>
          <div class="v2-rooms__tabs" role="tablist" aria-label={t('rooms.tabs_aria')}>
            {RULES.map((r) => (
              <button key={r} type="button" role="tab" class="v2-rooms__tab" data-testid={`rule-tab-${r}`}
                aria-selected={rule === r} onClick={() => selectRule(r)}>
                <span>{t(`rule.${r}`)}</span>
                <span class="v2-rooms__tab-n">{lobbyStats?.byRule?.[r]?.total ?? 0}</span>
              </button>
            ))}
          </div>

          <div class="v2-rooms__tools">
            <label class="v2-rooms__search">
              <input type="search" value={roomSearch} placeholder={t('v2.search_rooms')} aria-label={t('v2.search_rooms')}
                data-testid="rooms-search" onInput={(e) => setRoomSearch(e.currentTarget.value)} />
            </label>
            <div class="v2-row" role="group">
              {(['all', 'open', 'live'] as const).map((f) => (
                <button key={f} type="button" class={`pbtn${stateFilter === f ? ' pbtn--primary' : ''}`}
                  data-testid={`filter-${f}`} onClick={() => setStateFilter(f)}>{t(`v2.filter_${f}`)}</button>
              ))}
            </div>
            <select class="v2-qm__select" aria-label={t('rooms.sort')} data-testid="rooms-sort"
              value={sort} onChange={(e) => selectSort(e.currentTarget.value as SortId)}>
              {SORTS.map((s) => <option key={s} value={s}>{t(`rooms.sort_${s}`)}</option>)}
            </select>
          </div>

          {visibleRooms.length > 0 ? (
            <div class="v2-rooms__grid" data-testid="room-list">
              {visibleRooms.map((rm) => {
                const kind = cardKind(rm);
                const codeStr = rm.roomId.startsWith('#') ? rm.roomId : `#${rm.roomId}`;
                const watchers = Math.max(0, (rm.userCount ?? 0) - (rm.playerCount ?? 0));
                const seats = Array.isArray(rm.players) ? rm.players : [null, null];
                const tm = roomTimeText(rm);
                return (
                  <article key={rm.roomId} class="v2-room-card" data-room-id={rm.roomId}>
                    <header class="v2-room-card__top">
                      <span class="v2-room-card__code">{codeStr}</span>
                      <span class={`v2-room-card__st is-${kind}`}>{t(`rooms.st_${kind}`)}</span>
                      {watchers > 0 && <span class="v2-room-card__eye">👁 {watchers}</span>}
                      <button type="button" class={`pbtn v2-room-card__join${kind === 'open' ? ' pbtn--primary' : ''}`}
                        onClick={() => navigate(roomPath(rm.roomId))}>{t('lobby.btn_join')}</button>
                    </header>
                    <ul class="v2-room-card__seats">
                      {[0, 1].map((idx) => {
                        const seat = seats[idx];
                        if (!seat) return <li key={idx} class="v2-room-card__seat is-empty">{t('lobby.seat_empty')}</li>;
                        return (
                          <li key={idx} class="v2-room-card__seat">
                            <Avatar url={seat.avatarUrl ?? null} name={seat.displayName} small />
                            <span class="v2-room-card__seat-n">{seat.displayName}</span>
                            <span class="v2-room-card__elo">{eloText(seat)}</span>
                          </li>
                        );
                      })}
                    </ul>
                    <footer class="v2-room-card__foot">
                      {tm && <span>{tm}</span>}
                      <span>{t(rm.ranked === false ? 'rooms.mode_friendly' : 'rooms.mode_rated')}</span>
                      {rm.scope === 'clubs' && <span>{t('rooms.scope_clubs')}</span>}
                    </footer>
                  </article>
                );
              })}
            </div>
          ) : !awaitingRooms && (
            <div class="v2-rooms__empty" data-testid="rooms-empty">
              <b>{t('rooms.empty', { rule: t(`rule.${rule}`) })}</b>
              <span class="small">{t('rooms.empty_sub')}</span>
              <button type="button" class="pbtn pbtn--primary" onClick={() => setCreateModalRule(rule)}>
                {t('rooms.create_rule', { rule: t(`rule.${rule}`) })}
              </button>
            </div>
          )}

          {moreRoomsLeft > 0 && (
            <button type="button" class="pbtn" data-testid="rooms-more" disabled={moreBusy}
              onClick={() => queryRooms(rooms.length)}>{t('lobby.rooms_more', { n: moreRoomsLeft })}</button>
          )}
        </section>

        <aside class="v2-roster" data-testid="online-roster" aria-label={t('rooms.rail_title')}>
          <header class="v2-roster__head">
            <h2>{t('rooms.rail_title')}</h2>
            <span class="muted small">{t('rooms.rail_sub', { n: displayOnline, rule: t(`rule.${rule}`) })}</span>
          </header>
          <label class="v2-rooms__search">
            <input type="search" value={rosterQ} placeholder={t('rooms.search')} aria-label={t('rooms.search')}
              data-testid="roster-search" onInput={(e) => setRosterQ(e.currentTarget.value)} />
          </label>
          <ul class="v2-roster__list">
            {rosterUsers.length === 0 && !rosterBusy && (
              <li class="muted small">{t(rosterQ.trim() ? 'rooms.search_none' : 'lobby.no_one_online')}</li>
            )}
            {(() => {
              let lastGroup: 'r' | 'n' | 'g' = 'r';
              const rows = [];
              for (const u of rosterUsers) {
                const g = groupOf(u, rule);
                if (g !== lastGroup) {
                  rows.push(
                    <li key={`grp-${g}`} class="v2-roster__group" role="presentation">
                      {g === 'n' ? t('rooms.group_none', { rule: t(`rule.${rule}`) }) : t('rooms.group_guest')}
                    </li>,
                  );
                  lastGroup = g;
                }
                const s = standingOf(u, rule);
                const mine = u.userId === user.userId;
                rows.push(
                  <li key={u.userId}>
                    <button type="button" class={`v2-roster__row${mine ? ' is-me' : ''}`} disabled={mine}
                      data-user-id={u.userId} onClick={() => { if (!mine) setSelectedUser(u); }}>
                      <Avatar url={u.avatarUrl ?? null} name={u.displayName} small />
                      <span class="v2-roster__name">{u.displayName}{mine ? ` (${t('rooms.you')})` : ''}</span>
                      {s && <span class="v2-roster__rank">{s.rating}{s.prov ? '?' : ''}</span>}
                      <span class="v2-roster__rank">
                        {g === 'g' ? t('rooms.guest') : g === 'n' ? t('rooms.no_rank') : `#${s!.rank}${s!.prov ? '?' : ''}`}
                      </span>
                    </button>
                  </li>,
                );
              }
              return rows;
            })()}
          </ul>
          {moreRosterLeft > 0 && (
            <button type="button" class="pbtn" data-testid="roster-more" disabled={rosterBusy}
              onClick={() => loadRoster(rosterUsers.length)}>{t('rooms.roster_more', { n: Math.min(50, moreRosterLeft) })}</button>
          )}
        </aside>
      </div>

      {createModalRule !== false && (
        <CreateRoomModal isGuest={!isMember} initialRule={createModalRule} onClose={() => setCreateModalRule(false)} />
      )}
      {challengeOpen && (
        <ChallengeModal pick={qm} onSent={(name) => setQmNotice(t('home.ch_sent', { name }))} onClose={() => setChallengeOpen(false)} />
      )}
      {selectedUser && (
        <UserCardModal user={selectedUser} onClose={() => setSelectedUser(null)} />
      )}
    </main>
  );
}

export default Home;
