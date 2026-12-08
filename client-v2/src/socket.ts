/**
 * socket.ts — the tab's one connection, kept across routes. It is v1's SocketClient (cookie auth, per-tab clientId,
 * liveness probe, #415 direct route, tab limit, kick/logout), so both clients speak to the server the same way.
 */
import { effect, signal } from '@preact/signals';
import { GvnSession, SocketClient, type SocketClientApi } from './v1';
import { route } from './router';
import type { User } from './types';

export const me = signal<User | null>(GvnSession.getUser());
export const online = signal(false);
let client: SocketClientApi | null = null;
const binders: Array<(c: SocketClientApi) => void> = [];

/** Register listeners. They are attached in the same tick the socket is created, so no packet is missed (#393, #574). */
export function onClient(bind: (c: SocketClientApi) => void): void {
  binders.push(bind);
  if (client) bind(client);
}

/** Open the socket if this browser believes it is signed in. Idempotent. */
export function connect(): SocketClientApi | null {
  if (client) return client;
  if (!GvnSession.hasBelievedSession()) return null;
  client = SocketClient.shared();
  const s = client.socket;
  if (!s) { client = null; return null; }
  s.on('session:me', () => { me.value = GvnSession.getUser(); online.value = true; });
  s.on('disconnect', () => { online.value = false; });
  for (const b of binders) b(client);
  // The server reads `page` from the handshake only: keep it right for the next reconnect.
  effect(() => {
    const page = route.value.name === 'room' ? 'room' : 'lobby';
    if (client?.socket) client.socket.auth = { ...(client.socket.auth as object), page };
  });
  return client;
}

export const getClient = (): SocketClientApi | null => client;

export function request(ev: string, data: object, timeoutMs: number): Promise<any> {
  return new Promise((resolve, reject) => {
    if (!client) { reject(new Error('NO_SOCKET')); return; }
    client.emitAck(ev, data, timeoutMs, (err, res) => (err ? reject(err) : resolve(res)));
  });
}

export async function logout(): Promise<boolean> {
  if (!(await GvnSession.logout())) return false;
  client?.destroy();
  client = null;
  me.value = null;
  online.value = false;
  return true;
}
