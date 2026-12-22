/**
 * puzzle-kit.ts — shared puzzle types, constants, and v1 UMD bindings (Coords, PuzzleBoard) for the lazy puzzle pages (F595).
 * Only imported by pages/puzzles*.tsx so puzzle CSS/helpers stay out of the main shell entry chunk.
 */
import '@shared/css/puzzles.css';
import CoordsMod from '@shared/js/coords.js';
import PuzzleBoardMod from '@shared/js/puzzle-board.js';
import type { Cell, Color, User } from './types';

export const PUZZLE_LEVELS = ['easy', 'medium', 'hard', 'expert'] as const;
export type PuzzleLevel = (typeof PUZZLE_LEVELS)[number];

export const PUZZLE_RULES = ['freestyle', 'standard', 'caro', 'renju'] as const;
export type PuzzleRule = (typeof PUZZLE_RULES)[number];

export const PUZZLE_TAGS = ['attack', 'defense', 'trap', 'vct', 'vcf'] as const;
export type PuzzleTag = (typeof PUZZLE_TAGS)[number];

export const PUZZLE_SIZES = [15, 17, 19, 20] as const;
export type PuzzleSize = (typeof PUZZLE_SIZES)[number];

export const PUZZLE_MODES = ['sequence', 'final_move'] as const;
export type PuzzleMode = (typeof PUZZLE_MODES)[number];

export type PuzzleStatus = 'pending' | 'approved' | 'rejected';

export const MAX_TAGS = 3;
export const MAX_PORTALS = 8;

export interface PuzzleStone extends Cell {
  color: Color;
}

export interface PuzzlePortal {
  a: Cell;
  b: Cell;
}

export interface PuzzleAuthor {
  username: string;
  displayName: string;
}

export interface PuzzlePosition {
  index: number;
  total: number;
  nextId: string | null;
}

export interface PuzzleSummary {
  id: string;
  number?: number | null;
  title: string;
  prompt?: string | null;
  rule: PuzzleRule;
  boardSize: number;
  toMove: Color;
  mode: PuzzleMode;
  level: PuzzleLevel;
  status: PuzzleStatus;
  tags: string[];
  author?: PuzzleAuthor;
  createdAt?: string;
  solved?: boolean;
  reviewNote?: string | null;
}

export interface PuzzleDetail extends PuzzleSummary {
  stones: PuzzleStone[];
  walls?: Cell[];
  portals?: PuzzlePortal[];
  answers?: Cell[][];
  attemptsUsed?: number;
  attemptsLeft?: number | null;
  maxAttempts?: number;
  position?: PuzzlePosition;
  /** Set only when the viewer may report the puzzle (#666): true once they have. */
  reported?: boolean;
}

export interface PuzzlePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PuzzleListResponse {
  puzzles: PuzzleSummary[];
  pagination: PuzzlePagination;
}

export interface PuzzleLevelProgress {
  total: number;
  solved: number | null;
  nextId: string | null;
}

export interface PuzzleProgressResponse {
  total: number;
  solved: number | null;
  levels: Record<string, PuzzleLevelProgress>;
}

export interface PuzzleMineResponse {
  puzzles: PuzzleDetail[];
  pagination: PuzzlePagination;
  counts?: { pending: number; approved: number; rejected: number };
  canReview?: boolean;
}

export interface PuzzleAttempt {
  moves: Cell[];
  correct: boolean;
  createdAt?: string;
}

export interface PuzzleAttemptsResponse {
  attempts: PuzzleAttempt[];
  attemptsUsed?: number;
  attemptsLeft?: number | null;
  maxAttempts?: number;
}

export interface PuzzleSolver {
  username: string;
  displayName: string;
  tries: number;
  solvedAt?: string;
  frameTier?: number; avatarUrl: string | null;
}

export interface PuzzleSolversResponse {
  total: number;
  solvers: PuzzleSolver[];
}

export interface PuzzleSolveResponse {
  correct?: boolean;
  attemptsUsed?: number;
  attemptsLeft?: number | null;
  maxAttempts?: number;
  code?: string;
  error?: string;
}

export interface CoordsApi {
  LETTERS: string;
  label(x: number, y: number, size: number): string;
  number(x: number, y: number, size: number): number;
  parse(text: string, size: number): Cell | null;
  parseList(text: string, size: number): Cell[] | null;
  parseSetup(text: string, size: number): { stones: PuzzleStone[]; walls: Cell[]; portals: PuzzlePortal[]; bad: string[] };
}

export interface PuzzleBoardState {
  boardSize: number;
  board: number[][];
  walls: Cell[];
  portals: PuzzlePortal[];
  lastMove: Cell | null;
  winLine: Cell[] | null;
  firstMoveZones: Cell[];
  showZones: boolean;
  interactive: boolean;
  isMyTurn: boolean;
  myColor: Color;
}

export interface PuzzleBoardApi {
  state(
    size: number,
    stones: PuzzleStone[],
    toMove: Color,
    extra?: Cell[],
    opts?: { interactive?: boolean; walls?: Cell[]; portals?: PuzzlePortal[]; myColor?: Color },
  ): PuzzleBoardState;
  name(p: { title: string; number?: number | null }): string;
}

export const Coords: CoordsApi = ((CoordsMod as unknown as CoordsApi | undefined)?.parseList
  ? CoordsMod
  : (window as any).Coords) as CoordsApi;

export const PuzzleBoard: PuzzleBoardApi = ((PuzzleBoardMod as unknown as PuzzleBoardApi | undefined)?.state
  ? PuzzleBoardMod
  : (window as any).PuzzleBoard) as PuzzleBoardApi;

export function isMemberUser(u: User | null | undefined): boolean {
  return !!u && !u.isGuest && !!u.userId && !String(u.userId).startsWith('guest_');
}

export function puzzleApiError(
  data: { code?: string } | null | undefined,
  fallback: string,
  tr: (key: string) => string,
): string {
  return data && data.code ? tr(`err.${data.code.toLowerCase()}`) : fallback;
}
