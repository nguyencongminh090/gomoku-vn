/**
 * shell-store.ts — persistent shell state: notifications bell, incoming challenge/invite toasts, and global DM drawer.
 *
 * Wired to the tab's one socket via onClient/onDisconnect so everything survives route changes and resets cleanly on
 * logout/account switch. Multi-tab F573 rules:
 *   - All tabs receive DMs and notifications (bell, drawer, toasts stay in sync).
 *   - Only the ONE server-chosen preferred tab (without `silent: true`) plays a sound or shows a desktop notification.
 *   - Only the ONE server-chosen preferred tab (or the tab where the user clicked Accept) auto-redirects to a room.
 */
import { batch, computed, effect, signal } from '@preact/signals';
import { challengeTerms } from './challenge-terms';
import { askDmNotifyPermission, showDmNotification } from './dm-notify';
import { serverMessage, t } from './i18n';
import { expectRoom } from './room-store';
import { navigate, replayPath, roomPath } from './router';
import { getClient, me, onClient, onDisconnect } from './socket';
import type { Coded, RoomSettings } from './types';

export interface NotifPayload {
  from?: { userId?: string; username?: string; displayName?: string; frameTier?: number; avatarUrl?: string | null };
  club?: { slug?: string; name?: string };
  event?: { title?: string; startsAt?: string };
  roomId?: string;
  roomName?: string;
  inviteId?: string;
  challengeId?: string;
  rule?: string;
  time?: string | null;
  rated?: boolean;
  games?: number;
  settings?: RoomSettings;
  stake?: 'none' | 'swap';
  game?: { id?: string; source?: string; black?: string; white?: string };
}

export interface NotifItem {
  id: number;
  type: string;
  payload: NotifPayload;
  read: boolean;
  createdAt: string;
  unread?: number;
  silent?: boolean;
}

export interface DmMessage {
  id: string;
  fromUserId: string;
  text: string;
  mine: boolean;
  timestamp: number;
}

export interface DmThread {
  userId: string;
  username?: string;
  displayName: string;
  frameTier?: number; avatarUrl?: string | null;
  messages: DmMessage[];
  loadedHistory: boolean;
  unread: number;
  online?: boolean;
  /** Wire status, sent only for a friend (#497); wins over `online`. */
  st?: { c?: string; a?: number; k?: string };
  lastAt: number;
  lastPreview: string;
}

export interface ShellToast {
  id: string;
  kind: 'info' | 'challenge' | 'room_invite' | 'dm';
  text: string;
  sub?: string;
  challengeId?: string;
  inviteId?: string;
  notifId?: number;
  peerId?: string;
  peerName?: string;
}

export interface ActionStatus {
  busy?: boolean;
  err?: string;
  gone?: boolean;
}

export const notifications = signal<NotifItem[]>([]);
export const notifUnread = signal(0);
export const notifOpen = signal(false);
/** The rows the bell panel shows. Their toasts are not drawn while it is open (#716). */
export const panelNotifs = computed(() => notifications.value.slice(0, 8));
/** The Social #notifs view is mounted (the other place the list is shown). */
export const notifPageOpen = signal(false);
export const actionState = signal<Record<string, ActionStatus>>({});
export const toasts = signal<ShellToast[]>([]);

export const dmOpen = signal(false);
export const dmActivePeer = signal<string | null>(null);
export const dmThreads = signal<Record<string, DmThread>>({});
export const dmUnread = signal(0);
export const dmError = signal('');
export const canAdmin = signal(false);

const MAX_TOASTS = 5;
const INFO_TOAST_MS = 5000;
const INTERACTIVE_TOAST_MS = 30000;
const POLL_MS = 60000;
const PRESENCE_TIMEOUT_MS = 5000;

let pollTimer: ReturnType<typeof setInterval> | null = null;
let toastSeq = 0;
let adminCheckedFor: string | null = null;
const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();
let soundHook: (() => void) | null = null;
let audioLoading: Promise<{ playMessageSound?: () => void } | null> | null = null;
let profanity: { filterMessage(s: string): string } | null = null;
let profanityLoading: Promise<{ filterMessage(s: string): string } | null> | null = null;
let started = false;

/** Test seam for asserting F573 single-tab sound gating without WebAudio. */
export function setShellSoundPlayer(fn: (() => void) | null): void { soundHook = fn; }

export function decodeWireText(raw: string | undefined | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function playMessageChime(): void {
  if (soundHook) { soundHook(); return; }
  const w = window as any;
  if (w.audioManager && typeof w.audioManager.playMessageSound === 'function') {
    try { w.audioManager.playMessageSound(); } catch { /* autoplay blocked */ }
    return;
  }
  audioLoading ??= import('@shared/js/audio-manager.js').then((m: any) => {
    const AudioCtor = m.default ?? w.audioManager?.constructor;
    if (AudioCtor && typeof AudioCtor.MOVE_SAMPLE_URL === 'string' && !AudioCtor.MOVE_SAMPLE_URL.startsWith('/')) {
      AudioCtor.MOVE_SAMPLE_URL = '/' + AudioCtor.MOVE_SAMPLE_URL;
    }
    return w.audioManager ?? null;
  }, () => null);
  void audioLoading.then((a) => { try { a?.playMessageSound?.(); } catch { /* autoplay blocked */ } });
}

export function warmDmProfanity(): void {
  if (profanity) return;
  profanityLoading ??= import('@shared/js/profanity-filter.js').then((m: any) => {
    const f = m.default ?? (window as any).ProfanityFilter;
    profanity = typeof f?.filterMessage === 'function' ? f : null;
    return profanity;
  }, () => null);
}

const isMember = () => !!me.value && !me.value.isGuest;
const myId = () => me.value?.userId ?? '';

// ── Toasts ──────────────────────────────────────────────────────────────────

export function dismissToast(id: string): void {
  const tm = toastTimers.get(id);
  if (tm) { clearTimeout(tm); toastTimers.delete(id); }
  toasts.value = toasts.value.filter((x) => x.id !== id);
}

/** An answered challenge / invite is over, whichever control answered it: its toast must not stay or come back. */
export function dismissAnswered(key: 'challengeId' | 'inviteId', id: string): void {
  for (const x of toasts.value) if (x[key] === id) dismissToast(x.id);
}

export function pushToast(item: Omit<ShellToast, 'id'>, duration?: number): string {
  const id = `t${++toastSeq}`;
  const ms = duration ?? (item.kind === 'challenge' || item.kind === 'room_invite' ? INTERACTIVE_TOAST_MS : INFO_TOAST_MS);
  const next = [...toasts.value, { ...item, id }];
  while (next.length > MAX_TOASTS) {
    const dropped = next.shift()!;
    const tm = toastTimers.get(dropped.id);
    if (tm) { clearTimeout(tm); toastTimers.delete(dropped.id); }
  }
  toasts.value = next;
  toastTimers.set(id, setTimeout(() => dismissToast(id), ms));
  return id;
}

// ── Notifications ───────────────────────────────────────────────────────────

const CLUB_HASH: Record<string, string> = {
  club_request: '#ch=requests', club_mention: '#ch=chat', club_all: '#ch=chat',
  club_pin: '#ch=chat', club_poll: '#ch=chat', club_event: '#ch=events',
};

export function notifText(n: NotifItem): string {
  const p = n.payload ?? {};
  const vars: Record<string, string | number> = { name: p.from?.displayName ?? '' };
  if (p.club?.name) vars.club = p.club.name;
  if (p.roomName) vars.room = p.roomName;
  if (p.game) Object.assign(vars, { black: p.game.black, white: p.game.white });
  if (p.event?.title) {
    vars.event = p.event.title;
    if (p.event.startsAt) {
      vars.time = new Date(p.event.startsAt).toLocaleTimeString(document.documentElement.lang || undefined, { hour: '2-digit', minute: '2-digit' });
    }
  }
  return t(`notif.${n.type}`, vars);
}

export function notifTarget(n: NotifItem): string {
  const p = n.payload ?? {};
  if (n.type === 'friend_accepted' && p.from?.username) return `/u/${encodeURIComponent(p.from.username)}`;
  if (n.type === 'challenge_accepted' && p.roomId) return roomPath(p.roomId);
  if (n.type === 'accuracy_done' && p.game?.id) return `${replayPath(p.game.id, p.game.source === 'tournament' ? { source: 'tournament' } : {})}#accuracy`;
  if (n.type.startsWith('club_') && p.club?.slug) return `/c/${encodeURIComponent(p.club.slug)}${CLUB_HASH[n.type] ?? ''}`;
  if (n.type === 'dm' && p.from?.username) return `/social.html#dm=${encodeURIComponent(p.from.username)}`;
  return '/social.html';
}

type Bell = { items?: NotifItem[]; unread?: number; dmUnread?: number };
let bellVersion = 0;
// Pushes that arrived while the newest fetch was in flight: the response may predate them, so they are merged, not dropped.
let pushedDuringFetch: NotifItem[] = [];

function startBellFetch(): number {
  pushedDuringFetch = [];
  return ++bellVersion;
}

// States: unread (badge + highlight) → seen (list was on screen: read on the server, badge gone, row highlighted until
// the list closes) → read (no highlight). A hidden tab shows nothing, so it never marks anything seen.
const viewingNotifs = () => (notifOpen.value || notifPageOpen.value) && !document.hidden;

async function postNotifRead(id: number | null): Promise<number | null> {
  try {
    const res = await fetch('/api/notifications/read', {
      method: 'POST', credentials: 'same-origin', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id == null ? {} : { id }),
    });
    if (!res.ok) return null;
    const d = await res.json() as { unread?: number };
    bellVersion++; // an in-flight fetch may predate this read
    return typeof d.unread === 'number' ? d.unread : notifUnread.value;
  } catch { return null; /* next poll reconciles */ }
}

async function markSeenIfViewing(): Promise<void> {
  if (!isMember() || !viewingNotifs() || notifUnread.value === 0) return;
  const unread = await postNotifRead(null);
  if (unread != null) notifUnread.value = unread;
}

effect(() => {
  if (notifOpen.value || notifPageOpen.value || notifUnread.peek() > 0) return;
  if (notifications.peek().some((n) => !n.read)) notifications.value = notifications.peek().map((n) => ({ ...n, read: true }));
});

function applyBell(d: Bell, version: number): void {
  if (version !== bellVersion) return; // a newer poll or account switch won
  const late = Array.isArray(d.items) ? pushedDuringFetch.filter((p) => !d.items!.some((x) => x.id === p.id)) : [];
  pushedDuringFetch = [];
  batch(() => {
    if (Array.isArray(d.items)) {
      const fresh = new Set(viewingNotifs() ? notifications.value.filter((n) => !n.read).map((n) => n.id) : []);
      notifications.value = [...late, ...d.items.map((n) => (fresh.has(n.id) ? { ...n, read: false } : n))];
    }
    if (typeof d.unread === 'number') notifUnread.value = d.unread + late.length;
    if (typeof d.dmUnread === 'number') dmUnread.value = d.dmUnread;
  });
  void markSeenIfViewing();
}

export async function refreshNotifications(): Promise<void> {
  if (!isMember()) return;
  const version = startBellFetch();
  try {
    const res = await fetch('/api/notifications', { credentials: 'same-origin' });
    if (res.ok) applyBell(await res.json(), version);
  } catch { /* offline: keep existing */ }
}

export async function markNotifRead(id: number | null): Promise<void> {
  if (!isMember()) return;
  const unread = await postNotifRead(id);
  if (unread == null) return;
  batch(() => {
    notifications.value = notifications.value.map((n) => (id == null || n.id === id ? { ...n, read: true } : n));
    notifUnread.value = unread;
  });
}

function setAction(key: string, next: ActionStatus | null): void {
  const copy = { ...actionState.value };
  if (next) copy[key] = next;
  else delete copy[key];
  actionState.value = copy;
}

export async function answerRoomInvite(inviteId: string, accept: boolean, notifId?: number): Promise<void> {
  const key = `invite:${inviteId}`;
  setAction(key, { busy: true });
  const base = `/api/room-invites/${encodeURIComponent(inviteId)}`;
  try {
    const res = await fetch(accept ? `${base}/accept` : base, { method: accept ? 'POST' : 'DELETE', credentials: 'same-origin' });
    if (res.ok) {
      setAction(key, null);
      dismissAnswered('inviteId', inviteId);
      if (accept) {
        const body = await res.json().catch(() => ({})) as { roomId?: string };
        if (body.roomId) {
          notifOpen.value = false;
          expectRoom(body.roomId);
          navigate(roomPath(body.roomId));
        }
      }
      void refreshNotifications();
      return;
    }
    if (res.status === 404) {
      setAction(key, { gone: true });
      dismissAnswered('inviteId', inviteId);
      if (notifId != null) void markNotifRead(notifId);
      return;
    }
    const body = await res.json().catch(() => ({})) as Coded;
    setAction(key, { err: serverMessage(body) || t('notif.room_error') });
  } catch {
    setAction(key, { err: t('notif.room_error') });
  }
}

export async function answerChallenge(challengeId: string, accept: boolean, notifId?: number): Promise<void> {
  const key = `challenge:${challengeId}`;
  setAction(key, { busy: true });
  const base = `/api/challenges/${encodeURIComponent(challengeId)}`;
  try {
    const res = await fetch(accept ? `${base}/accept` : base, { method: accept ? 'POST' : 'DELETE', credentials: 'same-origin' });
    if (res.ok) {
      setAction(key, null);
      dismissAnswered('challengeId', challengeId);
      if (accept) {
        const body = await res.json().catch(() => ({})) as { roomId?: string };
        if (body.roomId) {
          notifOpen.value = false;
          expectRoom(body.roomId);
          navigate(roomPath(body.roomId));
        }
      }
      void refreshNotifications();
      return;
    }
    if (res.status === 404) {
      setAction(key, { gone: true });
      dismissAnswered('challengeId', challengeId);
      if (notifId != null) void markNotifRead(notifId);
      return;
    }
    const body = await res.json().catch(() => ({})) as Coded;
    setAction(key, { err: serverMessage(body) || t('friends.error') });
  } catch {
    setAction(key, { err: t('friends.error') });
  }
}

function onNotify(n: NotifItem): void {
  if (!n) return;
  pushedDuringFetch.push(n);
  batch(() => {
    notifications.value = [n, ...notifications.value.filter((x) => x.id !== n.id)];
    notifUnread.value = typeof n.unread === 'number' ? n.unread : notifUnread.value + 1;
  });
  void markSeenIfViewing();
  const p = n.payload ?? {};
  if (n.type === 'room_invite' && p.inviteId) {
    pushToast({ kind: 'room_invite', text: notifText(n), inviteId: p.inviteId, notifId: n.id });
    if (!n.silent) playMessageChime();
  } else if (n.type === 'challenge' && p.challengeId) {
    pushToast({ kind: 'challenge', text: notifText(n), sub: challengeTerms(p), challengeId: p.challengeId, notifId: n.id });
    if (!n.silent) playMessageChime();
  } else if (n.type === 'room_invite_declined') {
    pushToast({ kind: 'info', text: notifText(n), notifId: n.id });
  } else if (n.type === 'challenge_accepted') {
    if (p.roomId) expectRoom(p.roomId); // only the ONE preferred tab receiving room:joined from onSeated auto-navigates
    pushToast({ kind: 'info', text: notifText(n), notifId: n.id });
  }
}

// ── DM Drawer ───────────────────────────────────────────────────────────────

function recalcDmUnread(map: Record<string, DmThread>): void {
  dmUnread.value = Object.values(map).reduce((sum, th) => sum + th.unread, 0);
}

export async function loadDmConversations(): Promise<void> {
  if (!isMember()) return;
  try {
    const res = await fetch('/api/dm', { credentials: 'same-origin' });
    if (!res.ok) return;
    const d = await res.json() as {
      conversations?: Array<{
        with: { userId: string; username?: string; displayName: string; frameTier?: number; avatarUrl?: string | null };
        last?: { text?: string; createdAt?: string };
        unread?: number;
      }>;
    };
    const next = { ...dmThreads.value };
    for (const row of d.conversations ?? []) {
      const uid = row.with.userId;
      const cur = next[uid];
      const preview = decodeWireText(row.last?.text ?? '');
      const ts = row.last?.createdAt ? Date.parse(row.last.createdAt) || Date.now() : (cur?.lastAt ?? 0);
      next[uid] = {
        userId: uid,
        username: row.with.username ?? cur?.username,
        displayName: row.with.displayName || cur?.displayName || uid,
        frameTier: row.with.frameTier, avatarUrl: row.with.avatarUrl ?? cur?.avatarUrl ?? null,
        messages: cur?.messages ?? [],
        loadedHistory: cur?.loadedHistory ?? false,
        unread: dmOpen.value && dmActivePeer.value === uid ? 0 : (row.unread ?? cur?.unread ?? 0),
        online: cur?.online,
        st: cur?.st,
        lastAt: Math.max(cur?.lastAt ?? 0, ts),
        lastPreview: preview || cur?.lastPreview || '',
      };
    }
    dmThreads.value = next;
    recalcDmUnread(next);
  } catch { /* offline */ }
}

async function markDmRead(userId: string): Promise<void> {
  if (!isMember()) return;
  try {
    const res = await fetch(`/api/dm/id/${encodeURIComponent(userId)}/read`, { method: 'POST', credentials: 'same-origin' });
    if (res.ok) void refreshNotifications(); // clears the server-side `dm` bell entry immediately
  } catch { /* ignore */ }
}

/** The open thread is on screen: read what arrived while the drawer was closed or the tab hidden. */
function readActiveDm(): void {
  const uid = dmActivePeer.value;
  const th = uid && dmOpen.value && !document.hidden ? dmThreads.value[uid] : undefined;
  if (!uid || !th?.unread) return;
  const next = { ...dmThreads.value, [uid]: { ...th, unread: 0 } };
  batch(() => { dmThreads.value = next; recalcDmUnread(next); });
  void markDmRead(uid);
}

export async function openDm(userId: string, info?: { displayName?: string; username?: string; frameTier?: number; avatarUrl?: string | null; online?: boolean }): Promise<void> {
  if (!userId || userId === myId()) return;
  dmError.value = '';
  const cur = dmThreads.value[userId];
  const next: Record<string, DmThread> = {
    ...dmThreads.value,
    [userId]: {
      userId,
      username: info?.username ?? cur?.username,
      displayName: info?.displayName ?? cur?.displayName ?? userId,
      frameTier: info?.frameTier ?? cur?.frameTier, avatarUrl: info?.avatarUrl ?? cur?.avatarUrl ?? null,
      messages: cur?.messages ?? [],
      loadedHistory: cur?.loadedHistory ?? false,
      unread: 0,
      online: info?.online ?? cur?.online,
      st: cur?.st,
      lastAt: cur?.lastAt ?? Date.now(),
      lastPreview: cur?.lastPreview ?? '',
    },
  };
  batch(() => {
    dmThreads.value = next;
    recalcDmUnread(next);
    dmActivePeer.value = userId;
    dmOpen.value = true;
    notifOpen.value = false;
  });
  warmDmProfanity();
  if (!isMember()) return;
  if (cur?.loadedHistory) { void markDmRead(userId); return; } // no history fetch to learn about unread rows from
  try {
    const res = await fetch(`/api/dm/id/${encodeURIComponent(userId)}`, { credentials: 'same-origin' });
    if (!res.ok) return;
    const d = await res.json() as {
      with?: { userId?: string; username?: string; displayName?: string; frameTier?: number; avatarUrl?: string | null };
      messages?: Array<{ id: string | number; text: string; mine: boolean; read?: boolean; createdAt?: string }>;
    };
    const latest = dmThreads.value[userId];
    if (!latest) return;
    const seen = new Set(latest.messages.map((m) => m.id));
    const older: DmMessage[] = [];
    for (const m of d.messages ?? []) {
      const id = String(m.id);
      if (seen.has(id)) continue;
      seen.add(id);
      older.push({
        id,
        fromUserId: m.mine ? myId() : userId,
        text: decodeWireText(m.text),
        mine: !!m.mine,
        timestamp: m.createdAt ? Date.parse(m.createdAt) || Date.now() : Date.now(),
      });
    }
    const merged = [...older, ...latest.messages];
    const last = merged[merged.length - 1];
    dmThreads.value = {
      ...dmThreads.value,
      [userId]: {
        ...latest,
        username: d.with?.username ?? latest.username,
        displayName: d.with?.displayName ?? latest.displayName,
        frameTier: d.with ? d.with.frameTier : latest.frameTier, avatarUrl: d.with?.avatarUrl ?? latest.avatarUrl,
        messages: merged,
        loadedHistory: true,
        lastAt: last?.timestamp ?? latest.lastAt,
        lastPreview: last?.text ?? latest.lastPreview,
      },
    };
    if ((d.messages ?? []).some((m) => !m.mine && !m.read)) void markDmRead(userId);
  } catch { /* live-only fallback */ }
}

/** Ask the server for the partner's status: nothing pushes it, and a friend away from the page is not "online" (#681). */
export function checkDmPresence(userId: string): void {
  const c = getClient();
  if (!c) return;
  c.emitAck('lobby:online_query', { ids: [userId] }, PRESENCE_TIMEOUT_MS, (err, res) => {
    const th = dmThreads.value[userId];
    if (err || !Array.isArray(res?.online) || !th || c !== getClient()) return;
    dmThreads.value = { ...dmThreads.value, [userId]: { ...th, online: res.online.includes(userId), st: res.st?.[userId] } };
  });
}

export function toggleDmDrawer(open?: boolean): void {
  const next = open ?? !dmOpen.value;
  dmOpen.value = next;
  if (next) {
    notifOpen.value = false;
    readActiveDm();
    void loadDmConversations();
  }
}

export function toggleNotifPanel(open?: boolean): void {
  const next = open ?? !notifOpen.value;
  notifOpen.value = next;
  if (next) {
    dmOpen.value = false;
    void refreshNotifications();
  }
}

export function sendDm(toUserId: string, raw: string): boolean {
  const text = raw.trim();
  const c = getClient();
  if (!text || !toUserId || !c) return false;
  dmError.value = '';
  const filtered = profanity ? profanity.filterMessage(text) : text;
  askDmNotifyPermission();
  c.emit('private_message:send', { toUserId, text: filtered });
  return true;
}

interface WireDm {
  messageId?: string;
  fromUserId: string;
  fromUsername?: string;
  conversationWith?: string;
  text: string;
  timestamp?: number;
  silent?: boolean;
}

function onPrivateMessage(msg: WireDm): void {
  if (!msg || !msg.fromUserId) return;
  const self = msg.fromUserId === myId();
  const peerId = msg.conversationWith || (self ? '' : msg.fromUserId);
  if (!peerId) return;
  const id = String(msg.messageId || `${Date.now()}-${Math.random()}`);
  const decoded = decodeWireText(msg.text);
  const ts = msg.timestamp || Date.now();
  const cur = dmThreads.value[peerId];
  if (cur?.messages.some((m) => m.id === id)) return;

  const viewingThis = dmOpen.value && dmActivePeer.value === peerId && !document.hidden;
  const unreadDelta = !self && !viewingThis ? 1 : 0;
  const displayName = cur?.displayName || (!self ? msg.fromUsername : '') || peerId;
  const nextThread: DmThread = {
    userId: peerId,
    username: cur?.username,
    displayName,
    frameTier: cur?.frameTier, avatarUrl: cur?.avatarUrl ?? null,
    messages: [...(cur?.messages ?? []), { id, fromUserId: msg.fromUserId, text: decoded, mine: self, timestamp: ts }],
    loadedHistory: cur?.loadedHistory ?? false,
    unread: viewingThis ? 0 : (cur?.unread ?? 0) + unreadDelta,
    online: !self ? true : cur?.online,
    st: !self && cur?.st?.c !== 'on' ? undefined : cur?.st,
    lastAt: ts,
    lastPreview: decoded,
  };
  const nextMap = { ...dmThreads.value, [peerId]: nextThread };
  dmThreads.value = nextMap;
  if (unreadDelta) dmUnread.value += unreadDelta;

  if (!self) {
    if (viewingThis) void markDmRead(peerId);
    // F573: only the ONE preferred tab (no `silent: true`) chimes and notifies; all tabs update state & show unread.
    if (!msg.silent) {
      playMessageChime();
      showDmNotification(peerId, displayName, decoded, () => { void openDm(peerId, { displayName }); });
      if (!viewingThis) {
        pushToast({ kind: 'dm', text: `${displayName}: ${decoded.slice(0, 60)}`, peerId, peerName: displayName });
      }
    }
  }
}

// ── Socket & lifecycle wiring ───────────────────────────────────────────────

type AccountInfo = { userId: string; username?: string; frameTier?: number; avatarUrl?: string; ratings?: Record<string, { rating: number; games: number }> };
let initialAccount: { uid: string; result: Promise<AccountInfo | null> } | null = null;

// The first nav mount consumes the same /api/shell request as the bell and permissions.
// Later mounts can refresh normally. Do not retain a profile across sessions.
export async function loadAccount(uid: string): Promise<AccountInfo | null> {
  const initial = initialAccount;
  if (initial?.uid === uid) {
    initialAccount = null;
    const info = await initial.result;
    if (myId() !== uid) return null;
    if (info) return info;
  }
  const res = await fetch('/api/rankings/me', { credentials: 'same-origin' });
  return res.ok ? res.json() : null;
}

async function loadShell(uid: string): Promise<AccountInfo | null> {
  const version = startBellFetch();
  const client = getClient();
  adminCheckedFor = uid;
  try {
    const res = await fetch('/api/shell', { credentials: 'same-origin' });
    const d = res.ok && await res.json();
    if (client !== getClient() || myId() !== uid) return null;
    if (d?.me?.userId === uid && d.admin && d.notifications) {
      canAdmin.value = Array.isArray(d.admin.permissions) && d.admin.permissions.includes('admin.access');
      applyBell(d.notifications, version);
      return d.me;
    }
  } catch { /* fall back to independent endpoints */ }
  if (client === getClient() && myId() === uid) {
    adminCheckedFor = null;
    void refreshAdminAccess();
    if (version === bellVersion) void refreshNotifications();
  }
  return null;
}

async function refreshAdminAccess(): Promise<void> {
  if (!isMember()) { canAdmin.value = false; adminCheckedFor = null; return; }
  const uid = myId();
  if (!uid || adminCheckedFor === uid) return;
  adminCheckedFor = uid;
  try {
    const res = await fetch('/api/admin/me', { credentials: 'same-origin' });
    if (myId() !== uid) return;
    if (!res.ok) { canAdmin.value = false; return; }
    const d = await res.json().catch(() => null);
    if (myId() !== uid) return;
    canAdmin.value = !!(d && Array.isArray(d.permissions) && d.permissions.includes('admin.access'));
  } catch { /* silent */ }
}

function clearAll(): void {
  initialAccount = null;
  bellVersion++;
  for (const tm of toastTimers.values()) clearTimeout(tm);
  toastTimers.clear();
  adminCheckedFor = null;
  batch(() => {
    notifications.value = [];
    notifUnread.value = 0;
    notifOpen.value = false;
    actionState.value = {};
    toasts.value = [];
    dmOpen.value = false;
    dmActivePeer.value = null;
    dmThreads.value = {};
    dmUnread.value = 0;
    dmError.value = '';
    canAdmin.value = false;
  });
}

onClient((c) => {
  c.on('notify:new', onNotify);
  c.on('private_message:receive', onPrivateMessage);
  c.on('private_message:error', (d: Coded) => { dmError.value = serverMessage(d) || t('err.generic_error'); });
  const markOffline = (d: { userId?: string }) => {
    const uid = d?.userId;
    if (!uid || !dmThreads.value[uid]) return;
    dmThreads.value = { ...dmThreads.value, [uid]: { ...dmThreads.value[uid], online: false, st: undefined } };
  };
  c.on('user:status', (d: { userId?: string; status?: string }) => { if (d?.status === 'offline') markOffline(d); });
  c.on('user:disconnected', markOffline);
  // Keep the post-handshake refresh: notifications may arrive between HTTP startup and admission.
  c.on('session:me', () => { if (isMember()) { void refreshNotifications(); void refreshAdminAccess(); } });
  if (isMember()) {
    const uid = myId();
    initialAccount = { uid, result: loadShell(uid) };
  }
});

onDisconnect(clearAll);

export function startShellStore(): void {
  if (started) return;
  started = true;
  pollTimer = setInterval(() => { if (!document.hidden && isMember()) void refreshNotifications(); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && isMember()) { readActiveDm(); void refreshNotifications(); } });
}

export function _resetShellForTest(): void {
  clearAll();
  soundHook = null;
}
