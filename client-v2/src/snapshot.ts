import { decodeMoves } from '@shared/js/moves-decode.js';
import type { GameState } from './types';

// Server socket/snapshot.js sends the complete board in row order, each cell offset by two.
// Broadcasts, older servers and histories outside the codec still use the plain JSON shape.
type BoardState = Pick<GameState, 'board' | 'boardSize' | 'moveHistory'>;
export type Snapshot<T extends BoardState> = T | (Omit<T, 'board' | 'moveHistory'> & { board: string; moveHistory: string });

export function unpack<T extends BoardState>(state: Snapshot<T>): T {
  if (typeof state.board !== 'string') return state as T;
  const { board: cells, boardSize, moveHistory } = state;
  const board = Array.from({ length: boardSize }, (_, y) =>
    Array.from(cells.slice(y * boardSize, (y + 1) * boardSize), digit => Number(digit) - 2));
  const bytes = Uint8Array.from(atob(moveHistory as string), c => c.charCodeAt(0));
  return { ...state, board, moveHistory: decodeMoves(bytes) } as T;
}
