/** Wire shapes the prototype reads, and the surface of the shared v1 modules. */
import type { Socket } from 'socket.io-client';

export type Color = 'BLACK' | 'WHITE';
export type Side = 'black' | 'white';
export interface User { userId: string; displayName: string; isGuest: boolean; expiresAt?: string }

export interface TimerSync { black: number; white: number; activeColor: Side; deadline: number | null; serverTime: number; running: boolean }
export interface Player { userId: string; displayName: string; color: Color | null }
export interface Cell { x: number; y: number }
export interface Offer { from: string; fromName?: string; bonus?: number }
export interface GameResult { winner: string; winLine?: Cell[]; reason?: string }
export interface GameState {
  gameId: string; roomId: string; boardSize: number; board: number[][]; players: Player[];
  walls: Cell[]; portals: unknown[]; firstMoveZones: Cell[];
  currentTurn: string | null; moveHistory: Array<Cell & { color: Color }>; moveCount: number;
  status: 'ongoing' | 'interrupted' | 'finished'; result: GameResult | null; undoOffer: Offer | null;
  rated: boolean; winningRule: string; swap2?: { enabled: boolean; openingPhase: string };
  timer?: { black: number; white: number }; timerSync?: TimerSync; controlling?: boolean;
}
export interface RoomUser { userId: string; displayName: string; slot: 1 | 2 | null; ready: boolean; presence: string; avatarUrl: string | null }
export interface RoomData {
  roomId: string; roomName: string; hostId: string; users: RoomUser[]; state: string;
  readyDeadline: number | null; serverTime: number; settings: { boardSize: number };
  gameState?: GameState; timer?: { black: number; white: number }; timerSync?: TimerSync; controlling?: boolean;
}
export interface RoomPatch extends Partial<Omit<RoomData, 'users'>> { users?: { upserts?: RoomUser[]; removed?: string[] } }
export interface Moved {
  x: number; y: number; color: Color; nextTurn: string | null; moveCount: number; undoCancelled?: boolean;
  gameOver?: boolean; result?: GameResult | null; timerSync?: TimerSync; timer?: { black: number; white: number } | null;
}
export interface Coded { code?: string; message?: string; error?: string; vars?: Record<string, string | number> }

export interface SessionApi { getUser(): User | null; setUser(u: User): void; clearUser(): void; hasBelievedSession(): boolean; logout(): Promise<boolean> }
export interface SocketClientApi {
  socket: Socket | null;
  on(ev: string, cb: (...a: any[]) => void): SocketClientApi;
  emit(ev: string, data?: unknown): void;
  emitAck(ev: string, data: unknown, timeoutMs: number, cb: (err: Error | null, res?: any) => void): void;
  enter(place: { roomId: string }): void;
  detach(): void;
  destroy(): void;
  bindStatusBanner(el: HTMLElement): void;
  quietReconnectOk?: () => boolean;
  _reportPresence(force?: boolean): void;
}
export interface SocketClientCtor { new(): SocketClientApi; shared(): SocketClientApi; assignmentHandler?: (a: unknown) => boolean }
export interface BoardApi {
  svg: SVGSVGElement; optimisticStone: (Cell & { color: Color; warning?: boolean }) | null;
  setState(s: object): void; resize(): void; setOptimisticStone(s: (Cell & { color: Color }) | null): void;
  markOptimisticWarning(): void; destroy(): void;
}
export interface MovedCodecApi {
  decode(arr: unknown[], players: Player[]): Moved;
  encodeMove(m: { x: number; y: number; moveId: string; crtt?: number }): unknown[];
}
export interface TimerSyncCoreApi {
  halfRttEma(prev: number, rtt: number): number | null;
  compensatedRemainingSec(deadline: number, now: number, halfRtt: number): number;
  displayShaveSec(halfRtt: number, prev: number): number;
  clockOffsetMs(serverTime: number, now: number): number;
}
