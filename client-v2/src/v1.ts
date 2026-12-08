/**
 * v1.ts — the v1 modules the prototype shares instead of copying (client/ itself is not edited).
 * Order matters: io and GvnSession must exist before SocketClient is used. The two UMD files need a binding import:
 * a bare one leaves them unevaluated in a production build (see client/js/room-entry.js).
 */
import { io } from 'socket.io-client';
import '@v1/js/session.js';
import '@v1/js/socket-client.js';
import '@v1/js/board.js';
import MovedCodecModule from '@v1/js/moved-codec.js';
import TimerSyncCoreModule from '@v1/js/timer-sync-core.js';
import type { BoardApi, MovedCodecApi, SessionApi, SocketClientApi, SocketClientCtor, TimerSyncCoreApi } from './types';

const w = window as any;
w.io = io;

export const GvnSession: SessionApi = w.GvnSession;
export const SocketClient: SocketClientCtor = w.SocketClient;
export const BoardRenderer: new (el: Element, opts: object) => BoardApi = w.BoardRenderer;
export const pieceSvg: (value: 1 | 2, cls: string) => string = w.boardPieceSvg;
export const MovedCodec = MovedCodecModule as unknown as MovedCodecApi;
export const TimerSyncCore = TimerSyncCoreModule as unknown as TimerSyncCoreApi;
export type { SocketClientApi };
