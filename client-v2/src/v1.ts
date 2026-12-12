/**
 * v1.ts — the v1 modules the prototype shares instead of copying (client/ itself is not edited).
 * Order matters: io and GvnSession must exist before SocketClient is used. The two UMD files need a binding import:
 * a bare one leaves them unevaluated in a production build (see client/js/room-entry.js).
 */
import { io } from 'socket.io-client';
import '@shared/js/session.js';
import '@shared/js/socket-client.js';
import '@shared/js/board.js';
import MovedCodecModule from '@shared/js/moved-codec.js';
import TimerSyncCoreModule from '@shared/js/timer-sync-core.js';
import type { BoardApi, MovedCodecApi, SessionApi, SocketClientApi, SocketClientCtor, TimerSyncCoreApi, User } from './types';

const w = window as any;
w.io = io;

/**
 * In-memory fallback for v1's GvnSession when localStorage is blocked: both v2's connect() and v1's
 * SocketClient._connect() check window.GvnSession.hasBelievedSession(), which would otherwise stay false after login.
 */
function wrapSession(orig: SessionApi & { applyServerIdentity?: (u: User) => void }): SessionApi {
  let memUser: User | null = null;
  const liveMem = (): User | null => {
    if (!memUser) return null;
    if (memUser.expiresAt && Date.parse(memUser.expiresAt) <= Date.now()) { memUser = null; return null; }
    return memUser;
  };
  return Object.assign({}, orig, {
    getUser(): User | null { return orig.getUser() ?? liveMem(); },
    setUser(u: User): void {
      orig.setUser(u);
      memUser = !orig.getUser() && u && typeof u === 'object' && u.userId ? { ...u } : null;
    },
    clearUser(): void {
      memUser = null;
      orig.clearUser();
    },
    hasBelievedSession(): boolean {
      return orig.hasBelievedSession() || !!liveMem();
    },
    applyServerIdentity(u: User): void {
      orig.applyServerIdentity?.(u);
      if (!u || !u.userId) return;
      if (orig.getUser()) { memUser = null; return; }
      const existing = liveMem();
      memUser = { userId: u.userId, displayName: u.displayName, isGuest: !!u.isGuest, expiresAt: existing?.expiresAt };
    },
    async logout(): Promise<boolean> {
      const ok = await orig.logout();
      if (ok) memUser = null;
      return ok;
    },
  });
}

if (w.GvnSession) w.GvnSession = wrapSession(w.GvnSession);

export const GvnSession: SessionApi = w.GvnSession;
export const SocketClient: SocketClientCtor = w.SocketClient;
export const BoardRenderer: new (el: Element, opts: object) => BoardApi = w.BoardRenderer;
export const pieceSvg: (value: 1 | 2, cls: string) => string = w.boardPieceSvg;
export const MovedCodec = MovedCodecModule as unknown as MovedCodecApi;
export const TimerSyncCore = TimerSyncCoreModule as unknown as TimerSyncCoreApi;
export type { SocketClientApi };
