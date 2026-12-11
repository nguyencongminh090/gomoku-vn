/**
 * home.tsx — full client/index.html parity: public landing (signed out), active game banner,
 * quick-match + challenge picker, live games + news, 3-char room code, create-room modal,
 * paged/searchable/filterable room list, and ranked online users mirror with profile card + DM.
 */
import './home.css'; // v1's lobby sheets, in v1's order
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ChallengeDialog, type ChallengeTarget } from '../challenge-dialog';
import { C2About, HomeC2 } from './home-c2';
import { HomeChallenge } from './home-challenge';
import { attachRooms } from './home-rooms';
import { UserCardModal } from './home-user-card';
import { HomeScreen, QM_AUTO, type HomeLiveGame, type HomePayload, type QmPick } from './home-screen';
import { lang, serverMessage, t } from '../i18n';
import { createRoom, elsewhere } from '../room-store';
import { navigate, route } from '../router';
import { connect, getClient, me, onClient, refreshDirectRoute } from '../socket';
import type { Coded, RoomSettings, User } from '../types';
import { Icon, Link } from '../ui';
import { LangLink } from '../seed';
import { GvnSession } from '../v1';

// ── Constants & helpers ─────────────────────────────────────────────────────

const RULES = ['freestyle', 'caro', 'standard', 'renju'] as const;
type RuleId = typeof RULES[number];
const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{3}$/;
const SAFE_LINK_RE = /^\/(?![/\\])[^\s\\]*$/;
const RENJU_OPENINGS = ['taraguchi10', 'yamaguchi'];
const RULE_KEY = 'gvn_rooms_rule';
const QM_KEY = 'gvn_quickmatch';
const LAST_SETTINGS_KEY = 'gvn_room_last_settings';
interface OnlineUser {
  userId: string; displayName: string; username?: string; avatarUrl?: string | null; isGuest?: boolean;
  ratings?: Record<string, [number, number | null, boolean]>;
}
export function parseRoomCode(raw: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const bare = s.replace(/^#/, '').toUpperCase();
  if (ROOM_CODE_RE.test(bare)) return `#${bare}`;
  return null;
}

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

// ── Subcomponents ───────────────────────────────────────────────────────────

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
    // v1's #modal-create markup (client/index.html) and its hint logic (client/js/lobby.js), #604 mimic (b).
    <div id="modal-create" class="modal-overlay visible" role="dialog" aria-modal="true" aria-labelledby="modal-title" data-testid="modal-create-room"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form class="modal" onSubmit={submit}>
        <div class="modal__header">
          <h2 id="modal-title" class="modal__title">{t('modal.title')}</h2>
          <button id="modal-close" class="modal__close" type="button" aria-label={t('modal.close')} onClick={onClose}><Icon name="ph-bold-x" /></button>
        </div>
        <div class="modal__body">
          <div class="setting-row">
            <label class="setting-label" for="room-name">{t('modal.room_name')}</label>
            <div class="timer-input timer-input--block">
              <input type="text" id="room-name" maxLength={30} value={form.roomName} placeholder={t('modal.ph_room_name')}
                onInput={(e) => patch({ roomName: e.currentTarget.value })} />
            </div>
          </div>

          <div class="setting-row">
            <label class="setting-label" for="rm-select">{t('modal.mode')}</label>
            <select class="setting-select" id="rm-select" name="roomMode" value={form.ranked === false || isGuest ? 'friendly' : 'rated'} disabled={isGuest}
              onChange={(e) => patch({ ranked: e.currentTarget.value !== 'friendly' })}>
              <option value="rated">{t('room.mode_rated')}</option>
              <option value="friendly">{t('room.mode_friendly')}</option>
            </select>
            <p class="setting-hint" id="rm-hint">{t(form.ranked === false || isGuest ? 'modal.mode_friendly_desc' : 'modal.mode_rated_desc')}</p>
            <p class="setting-hint">{t('modal.mode_guest_note')}</p>
          </div>

          <div class="setting-row">
            <label class="setting-label" for="ps-select">{t('modal.player_scope')}</label>
            <select class="setting-select" id="ps-select" name="playerScope" aria-describedby="ps-hint" value={scopeAllowed ? form.playerScope : 'all'}
              onChange={(e) => patch({ playerScope: e.currentTarget.value === 'clubs' ? 'clubs' : 'all' })}>
              <option value="all">{t('modal.scope_all')}</option>
              <option value="clubs" disabled={!scopeAllowed}>{t('modal.scope_clubs')}</option>
            </select>
            <p class="setting-hint" id="ps-hint">{t(!scopeAllowed ? (isGuest ? 'modal.scope_need_account' : 'modal.scope_need_club')
              : form.playerScope === 'clubs' ? 'modal.scope_clubs_desc' : 'modal.scope_all_desc')}</p>
          </div>

          <div class="setting-row">
            <label class="setting-label" for="bs-select">{t('modal.board_size')}</label>
            <select class="setting-select" id="bs-select" name="boardSize" value={String(form.boardSize)} onChange={(e) => patch({ boardSize: Number(e.currentTarget.value) })}>
              <option value="15">15×15</option>
              <option value="17">17×17</option>
              <option value="19">19×19</option>
              <option value="20">20×20</option>
            </select>
          </div>

          <div class="setting-row">
            <span class="setting-label">{t('modal.special_rules')}</span>
            <div class="toggle-row" style={plainOpening ? { opacity: 0.45 } : undefined}>
              <span class="toggle-name">{t('modal.rule_wall')}</span>
              <label class="toggle-switch">
                <input type="checkbox" id="rule-wall" aria-label={t('modal.rule_wall')} checked={!plainOpening && !!form.ruleWall} disabled={plainOpening}
                  onChange={(e) => patch({ ruleWall: e.currentTarget.checked })} />
                <span class="toggle-slider" />
              </label>
            </div>
            <div class="toggle-row" style={plainOpening ? { opacity: 0.45 } : undefined}>
              <span class="toggle-name">{t('modal.rule_portal')}</span>
              <label class="toggle-switch">
                <input type="checkbox" id="rule-portal" aria-label={t('modal.rule_portal')} checked={!plainOpening && !!form.rulePortal} disabled={plainOpening}
                  onChange={(e) => patch({ rulePortal: e.currentTarget.checked })} />
                <span class="toggle-slider" />
              </label>
            </div>
          </div>

          <div class="setting-row">
            <label class="setting-label" for="tm-select">{t('modal.timer_mode')}</label>
            <select class="setting-select" id="tm-select" name="timerMode" value={form.timerMode} onChange={(e) => patch({ timerMode: e.currentTarget.value })}>
              <option value="per_move">{t('modal.per_move')}</option>
              <option value="per_game">{t('modal.per_game')}</option>
              <option value="blitz">{t('modal.blitz')}</option>
            </select>
          </div>

          <div class="setting-row setting-row--pair">
            <div>
              <label class="setting-label" for="timer-seconds">{t('modal.time_label')}</label>
              <div class="timer-input">
                <input type="number" id="timer-seconds" min={5} max={3600} step={5} value={form.timerSeconds}
                  onInput={(e) => patch({ timerSeconds: Number(e.currentTarget.value) })} />
                <span class="unit">{t('modal.time_unit')}</span>
              </div>
            </div>
            <div id="timer-increment-row" style={isBlitz ? undefined : { opacity: 0.45 }}>
              <label class="setting-label" for="timer-increment">{t('modal.time_plus')}</label>
              <div class="timer-input">
                <input type="number" id="timer-increment" min={0} max={600} step={1} value={isBlitz ? form.timerIncrementSeconds : 0} disabled={!isBlitz}
                  onInput={(e) => patch({ timerIncrementSeconds: Number(e.currentTarget.value) })} />
                <span class="unit">{t('modal.time_unit')}</span>
              </div>
            </div>
          </div>

          <div class="setting-row">
            <label class="setting-label" for="wr-select">{t('modal.win_rule')}</label>
            <select class="setting-select" id="wr-select" name="winRule" value={form.winningRule} onChange={(e) => patch({ winningRule: e.currentTarget.value })}>
              <option value="freestyle">{t('rule.freestyle')}</option>
              <option value="standard">{t('rule.standard')}</option>
              <option value="caro">{t('rule.caro')}</option>
              <option value="renju">{t('rule.renju')}</option>
            </select>
          </div>

          <div class="setting-row">
            <label class="setting-label" for="or-select">{t('modal.opening')}</label>
            <select class="setting-select" id="or-select" name="openRule" value={effectiveOpen} onChange={(e) => patch({ openRule: e.currentTarget.value })}>
              <option value="none">{t('rule.none')}</option>
              <option value="swap2">Swap2</option>
              <option value="taraguchi10" disabled={!renju15}>{t('rule.opening_taraguchi10')}</option>
              <option value="yamaguchi" disabled={!renju15}>{t('rule.opening_yamaguchi')}</option>
            </select>
            <p class="setting-hint" id="or-renju-hint" hidden={renju15 || form.winningRule !== 'renju'}>{t('modal.opening_renju_hint')}</p>
          </div>

          <div class="modal__actions">
            <button id="modal-cancel" class="btn btn-cancel" type="button" onClick={onClose}>{t('modal.btn_cancel')}</button>
            <button id="modal-confirm" class="btn btn-confirm" type="submit" data-testid="modal-create-submit">{t('modal.btn_confirm')}</button>
          </div>
        </div>
      </form>
    </div>
  );
}


/** #623: desktop Trang chủ is the C2 slides (home-c2.tsx); phones keep v1's home screen. No matchMedia (jsdom) = phone. */
const DESKTOP_MQ = '(min-width: 861px)';
function useDesktop(): boolean {
  const mq = typeof window.matchMedia === 'function' ? window.matchMedia(DESKTOP_MQ) : null;
  const [on, setOn] = useState(() => !!mq?.matches);
  useEffect(() => {
    if (!mq?.addEventListener) return undefined;
    const sync = () => setOn(mq.matches);
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return on;
}

// #613: what a signed-out visitor asked for. Module level and plain data: the landing also shows on /tournaments and
// /#rooms, so the Home that runs it after the guest login can be a different instance from the one that was clicked.
type GuestAsk = 'play' | 'create' | { path: string };
let asked: GuestAsk | null = null;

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
  // v1 HomeChallenge (popover/sheet) → "Tuỳ chọn khác" → ChallengeDialog (#604 mimic (b)).
  const [challengeParts, setChallengeParts] = useState<string[] | null>(null);
  const [moreTo, setMoreTo] = useState<ChallengeTarget | null | false>(false);

  // Room code + Create modal
  const [code, setCode] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [createModalRule, setCreateModalRule] = useState<RuleId | null | false>(false);

  const [selectedUser, setSelectedUser] = useState<OnlineUser | null>(null);
  const closeUserCard = useCallback(() => setSelectedUser(null), []);
  // v1's two views of the lobby: '' is Trang chủ, '#rooms' is Phòng (#604). Signed out, both are the landing.
  const rooms = !!user && route.value.hash === '#rooms';
  const roomsHost = useRef<HTMLDivElement>(null);
  const desktop = useDesktop();
  const c2 = desktop && !rooms;

  // Load /api/home + 60 s fallback poll
  useEffect(() => {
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

  // Socket subscriptions: the home feed and quick match on Trang chủ, rooms-h (home-rooms.ts) on Phòng.
  useEffect(() => {
    if (!user) return undefined;
    let leave: (() => void) | null = null;
    const offClient = onClient((c) => {
      leave?.();
      leave = null;
      const s = c.socket;
      if (!s) return;
      const onStats = (st: HomePayload['stats']) => setHomeData((d) => ({ ...(d ?? {}), stats: st }));
      const onLive = (live: HomeLiveGame[]) => setHomeData((d) => ({ ...(d ?? {}), live: Array.isArray(live) ? live : [] }));
      const onMatchStatus = (st: { waiting?: boolean; inBucket?: number } | null) => {
        if (st?.waiting) {
          setQmBucket(st.inBucket ?? 0);
          setQmSearching((was) => { if (!was) setQmStartedAt(Date.now()); return true; });
        } else {
          setQmSearching(false);
        }
      };
      const onMatchError = (e: Coded) => { setQmError(serverMessage(e)); setQmSearching(false); };
      let online: ((n: number) => void) | null = null;
      const onlineIds = new Set<string>();
      const report = (total?: number) => online?.(Math.max(onlineIds.size, total ?? 0));
      const onOnlineUsers = (users: OnlineUser[]) => { onlineIds.clear(); for (const u of users ?? []) onlineIds.add(u.userId); report(); };
      const onOnlinePatch = (patch: { joined?: OnlineUser[]; left?: string[]; total?: number } | null) => {
        for (const id of patch?.left ?? []) onlineIds.delete(id);
        for (const u of patch?.joined ?? []) onlineIds.add(u.userId);
        report(patch?.total);
      };
      const subscribe = () => { if (!document.hidden && !rooms) c.emit('home:subscribe'); };
      const onVis = () => { if (document.hidden) c.emit('home:unsubscribe'); else subscribe(); };

      s.on('home:stats', onStats);
      s.on('home:live', onLive);
      s.on('match:status', onMatchStatus);
      s.on('match:error', onMatchError);
      s.on('lobby:online_users', onOnlineUsers);
      s.on('lobby:online_patch', onOnlinePatch);
      s.on('connect', subscribe);
      document.addEventListener('visibilitychange', onVis);
      subscribe();
      // #613: only now are the guest's listeners on, so quick match's reply is heard.
      const ask = rooms ? null : asked;
      if (ask) { asked = null; run(ask); }
      const screen = rooms && roomsHost.current
        ? attachRooms(roomsHost.current, c, { openCreate: (rule) => setCreateModalRule(rule as RuleId | null), openUser: (u) => setSelectedUser(u) })
        : null;
      if (screen) online = screen.setOnline;

      leave = () => {
        s.off?.('home:stats', onStats);
        s.off?.('home:live', onLive);
        s.off?.('match:status', onMatchStatus);
        s.off?.('match:error', onMatchError);
        s.off?.('lobby:online_users', onOnlineUsers);
        s.off?.('lobby:online_patch', onOnlinePatch);
        s.off?.('connect', subscribe);
        document.removeEventListener('visibilitychange', onVis);
        if (!rooms) c.emit('home:unsubscribe');
        screen?.detach();
      };
    });
    return () => { leave?.(); offClient(); };
  }, [user?.userId, rooms]);

  // v1's lobby sheets hang off these body classes; the platform class `pl` is not on v1's lobby.
  useLayoutEffect(() => {
    const b = document.body.classList;
    b.remove('pl');
    b.add('zen-lobby');
    b.toggle('is-home', !rooms); // v1 puts it on the signed-out landing too
    // skin-preload.js marks /#rooms to hide the home screen; the landing is that screen (#613).
    if (!user) document.documentElement.removeAttribute('data-lobby-start');
    // Always back to the platform class: opened fresh, the server's home shell had no `pl` to remember (#604).
    return () => { b.remove('zen-lobby', 'is-home'); b.add('pl'); };
  }, [!!user, rooms]);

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

  function guestFailed(message: string) {
    asked = null;
    setGuestErr(message);
    setQmError(message); // the first screen's line; #pland-err is below the fold
  }

  function run(ask: GuestAsk) {
    if (ask === 'play') startQuickMatch();
    else if (ask === 'create') setCreateModalRule(null);
    else navigate(ask.path);
  }

  /** Signed out, an action that needs a session signs in as a guest first (#613). */
  function asGuest(ask: GuestAsk) {
    if (user) { run(ask); return; }
    if (guestBusy) return;
    asked = ask;
    void guestLogin();
  }

  async function guestLogin() {
    if (guestBusy) return;
    setGuestBusy(true);
    setGuestErr('');
    try {
      const res = await fetch('/api/auth/guest', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await res.json() as { user?: User };
      if (!res.ok || !data.user) { guestFailed(t('login.err_guest_fail')); return; }
      await refreshDirectRoute();
      GvnSession.setUser(data.user);
      // The action runs on the home screen: leave /tournaments or /#rooms in the same update that signs in (#613).
      if (asked && (route.value.name !== 'home' || route.value.hash)) navigate('/');
      me.value = data.user;
      connect();
    } catch {
      guestFailed(t('login.err_network'));
    } finally {
      setGuestBusy(false);
    }
  }

  // Queue waiting count & ETA for current QM pick
  let qmWaiting = 0;
  for (const [k, n] of Object.entries(homeData?.queue ?? {})) {
    const [r, tm] = k.split('|');
    if (r === qm.rule && (qm.time === QM_AUTO || tm === QM_AUTO || tm === qm.time)) qmWaiting += n;
  }
  const qmEta = homeData?.queueEta?.[`${qm.rule}|${qm.time}`] ?? 0;

  // ── v1's lobby frame, one of its two views. Signed out (#613) it is the home screen plus the intro below,
  // which server/v2/shell.js landingHtml mirrors. ──
  return (
    <>
    <div class={`lobby-layout lobby-layout--single${c2 ? ' c2-layout' : user ? '' : ' lp-first'}`}>
      <main class={c2 ? 'lobby c2-main' : 'lobby'} role="main" data-testid={user ? 'rooms-section' : undefined}>
        {rooms ? <div key="rooms" ref={roomsHost} style={{ display: 'contents' }} /> : c2 ? (
          <HomeC2 key="c2" data={homeData} displayName={user?.displayName ?? null} member={isMember} landing={!user} elsewhere={elsewhere.value}
            enter={(path) => asGuest({ path })} busy={guestBusy} error={guestErr} />
        ) : (
          <HomeScreen
            key="home" data={homeData} displayName={user?.displayName ?? null} member={isMember} landing={!user} qm={qm} update={updateQm}
            searching={qmSearching} elapsed={qmElapsed} inBucket={qmBucket} waiting={qmWaiting} eta={qmEta} error={qmError} notice={qmNotice}
            elsewhere={elsewhere.value} play={() => asGuest('play')} cancel={() => getClient()?.emit('match:leave')} challenge={(parts) => setChallengeParts((cur) => (cur ? null : parts))}
            challengePanel={challengeParts && (
              <HomeChallenge pick={qm} ruleParts={challengeParts}
                onSent={(name) => { setQmError(''); setQmNotice(t('home.ch_sent', { name })); }}
                onMore={(to) => setMoreTo(to)}
                onClose={(focus) => { setChallengeParts(null); if (focus) document.getElementById('qm-challenge')?.focus(); }} />
            )}
            create={() => asGuest('create')} parseCode={parseRoomCode}
            enter={(path) => asGuest({ path })} />
        )}
      </main>
      {createModalRule !== false && (
        <CreateRoomModal isGuest={!isMember} initialRule={createModalRule} onClose={() => setCreateModalRule(false)} />
      )}
      {moreTo !== false && (
        <ChallengeDialog to={moreTo ?? undefined} onClose={() => setMoreTo(false)}
          onSent={(name) => { setQmError(''); setQmNotice(name ? t('home.ch_sent', { name }) : t('home.ch_sent_any')); }} />
      )}
      {selectedUser && (
        <UserCardModal key={selectedUser.userId} userId={selectedUser.userId} fallbackName={selectedUser.displayName} onClose={closeUserCard} />
      )}
    </div>
    {!user && c2 && <C2About />}
    {!user && !c2 && <LandingIntro busy={guestBusy} error={guestErr} guest={() => void guestLogin()} />}
    </>
  );
}

/** #613: the indexed text of `/`, below the home screen. Same elements as server/v2/shell.js landingHtml. */
function LandingIntro({ busy, error, guest }: { busy: boolean; error: string; guest: () => void }) {
  const gp = lang.value === 'en' ? '/en' : '';
  return (
    <section id="public-landing" class="lp-about" aria-labelledby="pland-title" data-testid="public-landing">
      <h1 class="lp-title" id="pland-title">{t('landing.title')}</h1>
      <p class="lp-pitch">{t('landing.pitch')}</p>
      <ul class="lp-features">
        <li><h2><Link to="/#rooms">{t('landing.f_rooms_t')}</Link></h2><p>{t('landing.f_rooms_d')}</p></li>
        <li><h2><Link to="/rankings">{t('landing.f_ranked_t')}</Link></h2><p>{t('landing.f_ranked_d')}</p></li>
        <li><h2><Link to="/puzzles">{t('landing.f_puzzles_t')}</Link></h2><p>{t('landing.f_puzzles_d')}</p></li>
        <li><h2><Link to="/clubs">{t('landing.f_clubs_t')}</Link></h2><p>{t('landing.f_clubs_d')}</p></li>
      </ul>
      <div class="lp-cta">
        <button type="button" class="pland__guest" id="pland-guest" data-testid="landing-guest" disabled={busy} onClick={guest}>{t('landing.cta_guest')}</button>
        <Link to="/login" class="pland__signin">{t('landing.cta_signin')}</Link>
      </div>
      <p class="pland__err" id="pland-err" role="alert" hidden={!error}>{error}</p>
      <nav class="lp-guides" aria-label={t('landing.guides_nav')}>
        <a href={`${gp}/rules`}>{t('landing.guides_all')}</a>
        <a href={`${gp}/guides/caro-rules`}>{t('landing.guides_caro')}</a>
        <a href={`${gp}/guides/renju`}>{t('landing.guides_renju')}</a>
        <a href={`${gp}/guides/wall-portal`}>{t('landing.guides_wp')}</a>
      </nav>
      <LangLink to="/" />
    </section>
  );
}

export default Home;
