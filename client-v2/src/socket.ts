/**
 * socket.ts — the tab's one connection, kept across routes. It is v1's SocketClient (cookie auth, per-tab clientId,
 * liveness probe, #415 direct route, tab limit, kick/logout), so both clients speak to the server the same way.
 */
import { effect, signal } from '@preact/signals';
import { GvnSession, SocketClient, type SocketClientApi } from './v1';
import { route, type RouteName } from './router';
import type { User } from './types';

export const me = signal<User | null>(GvnSession.getUser());
export const online = signal(false);
// v1's lobby sheets paint the guest landing unless <html> says signed in (v1: landing-gate.js, B608).
effect(() => { document.documentElement.classList.toggle('gvn-session', !!me.value); });
let client: SocketClientApi | null = null;
let stopPageEffect: (() => void) | null = null;
const binders: Array<(c: SocketClientApi) => void> = [];
const cleanups: Array<() => void> = [];

/** Register listeners. They are attached in the same tick the socket is created, so no packet is missed (#393, #574). */
export function onClient(bind: (c: SocketClientApi) => void): () => void {
  binders.push(bind);
  if (client) bind(client);
  return () => { const i = binders.indexOf(bind); if (i >= 0) binders.splice(i, 1); };
}

/** Register cleanup run whenever the socket is torn down (logout or re-login as another account). */
export function onDisconnect(cb: () => void): () => void {
  cleanups.push(cb);
  return () => { const i = cleanups.indexOf(cb); if (i >= 0) cleanups.splice(i, 1); };
}

/** F586: server page-type allowlist (`server/contracts/room.js` pageSetSchema). */
export function pageForRoute(name: RouteName): 'lobby' | 'room' | 'tournament' | 'tmatch' {
  if (name === 'room') return 'room';
  if (name === 'tournament') return 'tournament';
  if (name === 'tournament-match') return 'tmatch';
  return 'lobby';
}

/** Open the socket if this browser believes it is signed in. Idempotent. */
export function connect(): SocketClientApi | null {
  if (client) return client;
  if (!me.value && !GvnSession.hasBelievedSession()) return null;
  // Kicked: the session is revoked. A socket here would be refused and reload login.html, losing the notice (v1's login opens none).
  try { if (sessionStorage.getItem('gvn_kicked_notice')) return null; } catch { /* storage blocked */ }
  client = SocketClient.shared();
  const s = client.socket;
  if (!s) { client = null; return null; }
  // Ticket issuance is asynchronous. Advertise before the first connection and keep it on retries.
  s.auth = { ...(s.auth as object), snapshot: 1 };
  s.on('session:me', (u?: User | null) => {
    const current = GvnSession.getUser() ?? u;
    me.value = current && u?.userId === current.userId && u.accuracyEnabled
      ? { ...current, accuracyEnabled: true } : current ?? null;
    online.value = true;
  });
  s.on('disconnect', () => { online.value = false; });
  for (const b of binders) b(client);
  // The handshake `page` is read on (re)connect; page:set (F586) updates the live socket on each route change.
  stopPageEffect?.();
  let sent: string | null = null;
  let dirty = false;
  let first = true;
  let currentPage: string = pageForRoute(route.value.name);
  stopPageEffect = effect(() => {
    const page = pageForRoute(route.value.name);
    currentPage = page;
    const sock = client?.socket;
    if (!sock) return;
    sock.auth = { ...(sock.auth as object), page };
    if (sock.connected) {
      if (page !== sent) { sent = page; dirty = false; sock.emit('page:set', { page }); }
    } else if (!first) {
      dirty = true;
    }
    first = false;
  });
  s.on('connect', () => {
    const sock = client?.socket;
    if (dirty && sock) { sent = currentPage; dirty = false; sock.emit('page:set', { page: currentPage }); }
    else { sent = currentPage; }
  });
  return client;
}

export const getClient = (): SocketClientApi | null => client;

/** Drop any stale #415 direct-route nonce cookie so another account never reuses or falls back through it. */
export function clearDirectRouteCookie(): void {
  try {
    const sec = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `gvn_sock=; Path=/; Max-Age=0; SameSite=Strict${sec}`;
  } catch { /* cookies blocked */ }
}

/** Refresh the #415 direct-route nonce cookie for the current HttpOnly session before opening a new socket. */
export async function refreshDirectRoute(): Promise<void> {
  clearDirectRouteCookie();
  try { await fetch('/v2/direct-route', { credentials: 'same-origin', cache: 'no-store' }); } catch { /* CF fallback */ }
}

/** Tear down the current socket and reset session-scoped subscribers (room-store, engine). */
export function disconnect(): void {
  stopPageEffect?.();
  stopPageEffect = null;
  const c = client;
  client = null;
  online.value = false;
  c?.destroy();
  if (c) {
    // v1 SocketClient.destroy() assumes a page reload and leaves its banner timer + window 'langchange'
    // listener attached; clear its banner state so a destroyed client can never overwrite #status-banner.
    const raw = c as any;
    clearTimeout(raw._bannerTimer);
    raw._bannerTimer = null;
    raw._statusEl = null;
    raw._tabLimit = null;
    raw._lastStatus = null;
  }
  if (c && (window as any).__gvnSharedClient === c) (window as any).__gvnSharedClient = null;
  clearDirectRouteCookie();
  for (const cb of cleanups) cb();
}

export function request(ev: string, data: object, timeoutMs: number): Promise<any> {
  return new Promise((resolve, reject) => {
    if (!client) { reject(new Error('NO_SOCKET')); return; }
    client.emitAck(ev, data, timeoutMs, (err, res) => (err ? reject(err) : resolve(res)));
  });
}

export async function logout(): Promise<boolean> {
  if (!(await GvnSession.logout())) return false;
  me.value = null;
  disconnect();
  return true;
}
