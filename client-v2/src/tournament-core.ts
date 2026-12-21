/**
 * tournament-core.ts — pure tournament domain types, standings, bracket resolution,
 * day grouping, and label helpers shared by pages/tournament.tsx and its sub-views.
 */
import { lang, t } from './i18n';

export type TournamentFormat = 'swiss' | 'round_robin' | 'double_elim' | 'team';
export type TournamentStatus = 'draft' | 'active' | 'completed' | 'cancelled';

export interface TournamentRuleSet {
  boardSize?: number;
  winningRule?: string;
  ruleWall?: boolean;
  rulePortal?: boolean;
  ruleSwap2?: boolean;
  openingRule?: string | null;
  timerMode?: string;
  timerSeconds?: number;
  timerIncrementSeconds?: number;
  schedulingWindowMs?: number | null;
  playMode?: 'scheduled' | 'autoQueue';
  startsAt?: string | null;
  endsAt?: string | null;
  maxPlayers?: number | null;
  registrationClosesAt?: string | null;
  seriesMode?: 'single' | 'fixedCount' | 'raceToMargin';
  seriesGameCount?: number | null;
  seriesTargetScore?: number | null;
  seriesMargin?: number | null;
  boardCount?: number;
  teamRounds?: number;
}

export interface TournamentSummary {
  tournamentId: string;
  name: string;
  format: TournamentFormat;
  status: TournamentStatus;
  organizerId: string | null;
  organizerName?: string;
  playerCount: number;
  maxPlayers?: number | null;
  teamCount?: number;
  entryUserIds?: string[];
  registrationOpen?: boolean;
  playMode?: 'scheduled' | 'autoQueue';
  startsAt?: string | null;
  endsAt?: string | null;
  timerMode?: string;
  timerSeconds?: number;
  timerIncrementSeconds?: number;
  champion?: { name: string } | null;
}

export interface TournamentEntry {
  entryId: string;
  userId: string | null;
  displayName: string;
  avatarUrl?: string | null;
  withdrawn?: boolean;
  finalRank?: number | null;
  teamId?: string | null;
  boardNumber?: number | null;
}

export interface TeamRosterItem {
  entryId: string;
  userId: string | null;
  displayName: string;
  boardNumber: number;
  ratingAtReg?: number | null;
}

export interface TournamentTeam {
  teamId: string;
  clubSlug: string;
  clubName: string;
  clubTag?: string | null;
  clubColor?: string | null;
  captainId?: string | null;
  captainName?: string | null;
  teamOrder?: number;
  finalRank?: number | null;
  roster: TeamRosterItem[];
}

export interface BracketSlot {
  type: 'seed' | 'winner' | 'loser';
  seed?: number;
  matchId?: string;
}

export interface BracketMatchDef {
  id: string;
  slotA: BracketSlot;
  slotB: BracketSlot;
}

export interface DoubleElimBracket {
  playersBySeed: Array<string | null>;
  winners: BracketMatchDef[][];
  losers: BracketMatchDef[][];
  grandFinal?: BracketMatchDef | null;
}

export interface TournamentDetail {
  tournamentId: string;
  name: string;
  format: TournamentFormat;
  status: TournamentStatus;
  organizerId: string | null;
  organizerName?: string;
  cancelReason?: string | null;
  scheduleMode?: string;
  totalRounds?: number;
  currentRoundIndex?: number;
  ruleSet?: TournamentRuleSet;
  entries: TournamentEntry[];
  teams?: TournamentTeam[];
  bracket?: DoubleElimBracket | null;
}

export interface PairingResult {
  winnerEntryId: string | null;
  reason?: string;
}

export interface TournamentPairing {
  pairingId: string;
  tournamentId?: string;
  roundIndex?: number | null;
  bracketMatchId?: string | null;
  boardNumber?: number | null;
  player1EntryId: string;
  player2EntryId: string | null;
  state: string;
  pairedAt: string;
  startedAt?: string | null;
  endedAt?: string | null;
  deadline?: string | null;
  proposedTime?: string | null;
  reportedBy?: string | null;
  disputed?: boolean;
  agreedTime?: string | null;
  readyPlayers: string[];
  rescheduleRequest?: { requestedBy: string; newTime: string } | null;
  result?: PairingResult | null;
  seriesScore?: Record<string, number> | null;
  games?: unknown[];
}

export interface HomeMyMatch {
  tournamentId: string;
  tournamentName: string;
  pairingId: string;
  roundIndex?: number | null;
  opponent: string;
  opponentFrameTier?: number;
  state: string;
  agreedTime?: string | null;
  deadline?: string | null;
  autoQueue?: boolean;
}

export interface TournamentGameRow {
  id: string;
  pairing_id: string;
  black_player_name: string;
  white_player_name: string;
  winner: string | null;
  reason: string | null;
  ended_at: string;
}

export interface StandingRow {
  id: string;
  score: number;
  buchholz: number;
  sonnebornBerger: number;
  rank: number;
}

export interface LiveTeamStanding extends TournamentTeam {
  score: number;
  wins: number;
  draws: number;
  losses: number;
  liveRank: number;
  roster: Array<TeamRosterItem & { score: number; wins: number; draws: number; losses: number }>;
}

export interface ResolvedBracketMatch {
  a: string | null | undefined;
  b: string | null | undefined;
  winner: string | null | undefined;
  loser: string | null | undefined;
  bye?: boolean;
}

export const FINISHED_STATES = new Set(['Completed', 'Walkover', 'DoubleNoShow', 'OrganizerAdjusted', 'Cancelled']);
const ACTIONABLE_MATCH_STATES = ['InProgress', 'Ready', 'Reported', 'Negotiating', 'Paired'];
const OPEN_RANK: Record<string, number> = { InProgress: 1, Ready: 2, Reported: 3, Negotiating: 4, Paired: 4 };
const EVENING_HOUR = 20;

const pad = (n: number) => String(n).padStart(2, '0');
function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function hasTime(iso: string | null | undefined): boolean {
  return typeof iso === 'string' && iso.includes('T') && !Number.isNaN(Date.parse(iso));
}

export function localDayKey(v: string | null | undefined): string {
  if (hasTime(v)) {
    const d = new Date(v!);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return /^\d{4}-\d{2}-\d{2}/.test(v || '') ? v!.slice(0, 10) : '';
}

export function timeLabel(iso: string | null | undefined): string {
  if (!hasTime(iso)) return '';
  const d = new Date(iso!);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function whenLabel(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(d, now)) return t('tournaments.when_today', { time: hm });
  if (sameDay(d, tomorrow)) return t('tournaments.when_tomorrow', { time: hm });
  return t('tournaments.when_date', { date: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`, time: hm });
}

export function leftLabel(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const ms = Date.parse(iso) - now;
  if (!(ms > 0)) return '';
  const min = Math.ceil(ms / 60_000);
  if (min < 60) return t('tournaments.left_minutes', { n: min });
  const h = Math.round(min / 60);
  if (h < 48) return t('tournaments.left_hours', { n: h });
  return t('tournaments.left_days', { n: Math.round(h / 24) });
}

export function timeControlLabel(x: { timerMode?: string; timerSeconds?: number; timerIncrementSeconds?: number } | null | undefined): string {
  const s = x?.timerSeconds;
  if (!s) return '';
  if (x.timerMode === 'blitz') {
    const inc = x.timerIncrementSeconds || 0;
    return s % 60 === 0 ? t('tournaments.tc_blitz', { m: s / 60, inc }) : t('tournaments.tc_blitz_s', { s, inc });
  }
  if (x.timerMode === 'per_game') return s % 60 === 0 ? t('home.per_game', { m: s / 60 }) : t('home.per_game_s', { s });
  if (x.timerMode === 'per_move') return t('home.per_move', { s });
  return '';
}

export function dayParts(ymd: string | null | undefined): { date: string; weekday: string } | null {
  const key = localDayKey(ymd);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  const d = new Date(+m[1]!, +m[2]! - 1, +m[3]!);
  const locale = lang.value === 'en' ? 'en-US' : 'vi-VN';
  let weekday = d.toLocaleDateString(locale, { weekday: 'long' });
  if (locale === 'vi-VN') weekday = weekday.charAt(0).toUpperCase() + weekday.slice(1).toLowerCase();
  return { date: `${m[3]}/${m[2]}`, weekday };
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(lang.value === 'en' ? 'en-US' : 'vi-VN', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch { return iso; }
}

export function formatHoursRemaining(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return t('tdetail.deadline_overdue');
  const hours = Math.max(1, Math.round(ms / 3_600_000));
  return t('tdetail.deadline_hours', { n: hours });
}

export function formatLabel(format: string, short = false): string {
  if (format === 'swiss') return t('tournaments.format_swiss');
  if (format === 'round_robin') return t('tournaments.format_round_robin');
  if (format === 'double_elim') return t(short ? 'tournaments.format_double_elim_short' : 'tournaments.format_double_elim');
  if (format === 'team') return t('tournaments.format_team');
  return format;
}

export function statusBadgeInfo(status: string): { cls: string; label: string } {
  if (status === 'active') return { cls: 'badge--live', label: t('tournaments.filter_active') };
  if (status === 'completed') return { cls: 'badge--done', label: t('tournaments.filter_done') };
  if (status === 'cancelled') return { cls: 'badge--done', label: t('tournaments.status_cancelled') };
  return { cls: 'badge--upcoming', label: t('tournaments.filter_upcoming') };
}

export function fmtScore(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function isWalkoverReason(reason: string | undefined | null): boolean {
  return reason === 'walkover' || reason === 'withdrawn' || reason === 'noshow_cap';
}

export function isOpenRR(tour: TournamentDetail | null): boolean {
  return !!tour && tour.format === 'round_robin' && tour.scheduleMode !== 'rounds';
}

export function isAutoQueue(tour: TournamentDetail | null): boolean {
  return !!tour && tour.format !== 'team' && tour.ruleSet?.playMode === 'autoQueue';
}

export function stateRank(p: TournamentPairing): number {
  return FINISHED_STATES.has(p.state) ? 0 : (OPEN_RANK[p.state] || 5);
}

export function sortTime(p: TournamentPairing): string {
  if (FINISHED_STATES.has(p.state)) return p.endedAt || p.pairedAt || '';
  return p.agreedTime || p.proposedTime || '\uffff' + (p.pairedAt || '');
}

export function byStateThenTime(a: TournamentPairing, b: TournamentPairing): number {
  const r = stateRank(a) - stateRank(b);
  if (r) return r;
  const ta = sortTime(a), tb = sortTime(b);
  return ta < tb ? -1 : ta > tb ? 1 : 0;
}

export function pickNextMatch(matches: HomeMyMatch[] | null | undefined): HomeMyMatch | null {
  const rank: Record<string, number> = { InProgress: 0, Ready: 1, Reported: 2, Negotiating: 3, Paired: 3 };
  const when = (m: HomeMyMatch) => Date.parse((m.state === 'Ready' ? m.agreedTime : m.deadline) || '') || Infinity;
  return (matches || [])
    .filter((m) => ACTIONABLE_MATCH_STATES.includes(m.state))
    .sort((a, b) => (rank[a.state] ?? 9) - (rank[b.state] ?? 9) || when(a) - when(b))[0] || null;
}

export function sectionizeTournaments(
  list: TournamentSummary[],
  userId: string | null,
  liveByTournament: Map<string, number>,
): { mine: TournamentSummary[]; open: TournamentSummary[]; running: TournamentSummary[]; done: TournamentSummary[] } {
  const mine: TournamentSummary[] = [];
  const open: TournamentSummary[] = [];
  const running: TournamentSummary[] = [];
  const done: TournamentSummary[] = [];
  for (const x of list) {
    const isMe = !!userId && ((x.entryUserIds || []).includes(userId) || x.organizerId === userId);
    if (x.status === 'completed' || x.status === 'cancelled') done.push(x);
    else if (isMe) mine.push(x);
    else if (x.status === 'draft') open.push(x);
    else if (x.status === 'active') running.push(x);
  }
  done.sort((a, b) => String(b.endsAt || b.startsAt || '').localeCompare(String(a.endsAt || a.startsAt || '')));
  running.sort((a, b) => (liveByTournament.get(b.tournamentId) || 0) - (liveByTournament.get(a.tournamentId) || 0) || a.name.localeCompare(b.name));
  return { mine, open, running, done };
}

export function groupByDay(list: TournamentSummary[]): Array<{ day: string; items: TournamentSummary[] }> {
  const days = new Map<string, TournamentSummary[]>();
  for (const x of list) {
    const key = localDayKey(x.startsAt);
    if (!days.has(key)) days.set(key, []);
    days.get(key)!.push(x);
  }
  return Array.from(days.entries())
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map(([day, items]) => ({
      day,
      items: [...items].sort((a, b) => {
        const ta = hasTime(a.startsAt) ? Date.parse(a.startsAt!) : Infinity;
        const tb = hasTime(b.startsAt) ? Date.parse(b.startsAt!) : Infinity;
        return ta !== tb ? ta - tb : a.name.localeCompare(b.name);
      }),
    }));
}

/** Swiss / Round-Robin standings with Buchholz + Sonneborn-Berger tie-breaks (identical to v1). */
export function computeStandings(entries: TournamentEntry[], pairings: Iterable<TournamentPairing>): StandingRow[] {
  const completed: Array<{ player1: string; player2: string | null; winner: string | undefined }> = [];
  for (const p of pairings) {
    if (p.state !== 'Completed' && p.state !== 'Walkover') continue;
    completed.push({
      player1: p.player1EntryId,
      player2: p.player2EntryId,
      winner: p.result ? (p.result.winnerEntryId === null ? 'draw' : p.result.winnerEntryId) : undefined,
    });
  }
  const score = new Map<string, number>(entries.map((e) => [e.entryId, 0]));
  for (const p of completed) {
    if (p.player2 == null) {
      if (score.has(p.player1)) score.set(p.player1, score.get(p.player1)! + 1);
      continue;
    }
    if (p.winner === 'draw') {
      if (score.has(p.player1)) score.set(p.player1, score.get(p.player1)! + 0.5);
      if (score.has(p.player2)) score.set(p.player2, score.get(p.player2)! + 0.5);
    } else if (p.winner === p.player1 && score.has(p.player1)) {
      score.set(p.player1, score.get(p.player1)! + 1);
    } else if (p.winner === p.player2 && score.has(p.player2)) {
      score.set(p.player2, score.get(p.player2)! + 1);
    }
  }
  const resultsAgainst = new Map<string, Map<string, 'win' | 'loss' | 'draw'>>(entries.map((e) => [e.entryId, new Map()]));
  for (const p of completed) {
    if (p.player2 == null) continue;
    if (!resultsAgainst.has(p.player1) || !resultsAgainst.has(p.player2)) continue;
    if (p.winner === 'draw') {
      resultsAgainst.get(p.player1)!.set(p.player2, 'draw');
      resultsAgainst.get(p.player2)!.set(p.player1, 'draw');
    } else if (p.winner === p.player1) {
      resultsAgainst.get(p.player1)!.set(p.player2, 'win');
      resultsAgainst.get(p.player2)!.set(p.player1, 'loss');
    } else if (p.winner === p.player2) {
      resultsAgainst.get(p.player2)!.set(p.player1, 'win');
      resultsAgainst.get(p.player1)!.set(p.player2, 'loss');
    }
  }
  const tiebreaks = entries.map((e) => {
    let buchholz = 0, sonnebornBerger = 0;
    for (const [oppId, res] of resultsAgainst.get(e.entryId)!) {
      const oppScore = score.get(oppId) || 0;
      buchholz += oppScore;
      if (res === 'win') sonnebornBerger += oppScore;
      else if (res === 'draw') sonnebornBerger += oppScore / 2;
    }
    return { id: e.entryId, score: score.get(e.entryId) || 0, buchholz, sonnebornBerger };
  });
  tiebreaks.sort((a, b) => b.score - a.score || b.buchholz - a.buchholz || b.sonnebornBerger - a.sonnebornBerger);
  const ranked: StandingRow[] = [];
  let rank = 1;
  for (let i = 0; i < tiebreaks.length; i++) {
    const cur = tiebreaks[i]!;
    if (i > 0) {
      const prev = tiebreaks[i - 1]!;
      const tied = prev.score === cur.score && prev.buchholz === cur.buchholz && prev.sonnebornBerger === cur.sonnebornBerger;
      if (!tied) rank = i + 1;
    }
    ranked.push({ ...cur, rank });
  }
  return ranked;
}

export function computeLiveTeamStandings(tour: TournamentDetail, pairings: Iterable<TournamentPairing>): LiveTeamStanding[] {
  if (tour.format !== 'team') return [];
  const teams = Array.isArray(tour.teams) ? tour.teams : [];
  const stats = new Map<string, { score: number; wins: number; draws: number; losses: number }>();
  for (const tm of teams) {
    for (const r of tm.roster || []) stats.set(r.entryId, { score: 0, wins: 0, draws: 0, losses: 0 });
  }
  for (const p of pairings) {
    if (p.state !== 'Completed' && p.state !== 'Walkover') continue;
    if (p.player2EntryId == null) continue;
    const s1 = stats.get(p.player1EntryId);
    const s2 = stats.get(p.player2EntryId);
    const w = p.result ? p.result.winnerEntryId : undefined;
    if (w === null) {
      if (s1) { s1.score += 0.5; s1.draws += 1; }
      if (s2) { s2.score += 0.5; s2.draws += 1; }
    } else if (w === p.player1EntryId) {
      if (s1) { s1.score += 1; s1.wins += 1; }
      if (s2) s2.losses += 1;
    } else if (w === p.player2EntryId) {
      if (s2) { s2.score += 1; s2.wins += 1; }
      if (s1) s1.losses += 1;
    }
  }
  const rows = teams.map((tm) => {
    let score = 0, wins = 0, draws = 0, losses = 0;
    const roster = (tm.roster || []).map((r) => {
      const es = stats.get(r.entryId) || { score: 0, wins: 0, draws: 0, losses: 0 };
      score += es.score; wins += es.wins; draws += es.draws; losses += es.losses;
      return { ...r, ...es };
    });
    return { ...tm, score, wins, draws, losses, roster };
  });
  rows.sort((a, b) => b.score - a.score || (a.teamOrder || 0) - (b.teamOrder || 0));
  let rank = 1;
  return rows.map((row, idx) => {
    if (idx > 0 && rows[idx - 1]!.score !== row.score) rank = idx + 1;
    return { ...row, liveRank: tour.status === 'completed' && row.finalRank ? row.finalRank : rank };
  });
}

export function aroundWindow(ranked: StandingRow[], myId: string): { rows: StandingRow[]; rank: number } | null {
  const i = ranked.findIndex((r) => r.id === myId);
  if (i < 0) return null;
  const start = Math.max(0, Math.min(i - 2, ranked.length - 5));
  return { rows: ranked.slice(start, start + 5), rank: ranked[i]!.rank };
}

export function placeMarks(tour: TournamentDetail, ranked: StandingRow[]): Map<string, 'champion' | 'runner-up'> {
  const marks = new Map<string, 'champion' | 'runner-up'>();
  if (tour.status !== 'completed') return marks;
  const official = tour.entries.filter((e) => e.finalRank === 1 || e.finalRank === 2);
  if (official.length) {
    for (const e of official) marks.set(e.entryId, e.finalRank === 1 ? 'champion' : 'runner-up');
    return marks;
  }
  for (const r of ranked) {
    if (r.rank === 1) marks.set(r.id, 'champion');
    else if (r.rank === 2) marks.set(r.id, 'runner-up');
  }
  return marks;
}

export function buildPairingLookup(pairings: Iterable<TournamentPairing>): Map<string, TournamentPairing> {
  const lookup = new Map<string, TournamentPairing>();
  for (const p of pairings) {
    if (p.player2EntryId == null) continue;
    const key = p.player1EntryId < p.player2EntryId
      ? `${p.player1EntryId}|${p.player2EntryId}`
      : `${p.player2EntryId}|${p.player1EntryId}`;
    const existing = lookup.get(key);
    if (!existing || p.pairedAt > existing.pairedAt) lookup.set(key, p);
  }
  return lookup;
}

export function pairingBetween(lookup: Map<string, TournamentPairing>, a: string, b: string): TournamentPairing | null {
  const key = a < b ? `${a}|${b}` : `${b}|${a}`;
  return lookup.get(key) || null;
}

export function pairingsByMatchId(pairings: Iterable<TournamentPairing>): Map<string, TournamentPairing> {
  const map = new Map<string, TournamentPairing>();
  for (const p of pairings) {
    if (!p.bracketMatchId) continue;
    const cur = map.get(p.bracketMatchId);
    if (!cur || p.pairedAt > cur.pairedAt) map.set(p.bracketMatchId, p);
  }
  return map;
}

export function pairingWinner(p: TournamentPairing | undefined): string | null {
  if (!p || (p.state !== 'Completed' && p.state !== 'Walkover')) return null;
  return p.result ? (p.result.winnerEntryId ?? null) : null;
}

export function resolveBracketView(bracket: DoubleElimBracket, byMatch: Map<string, TournamentPairing>): Map<string, ResolvedBracketMatch> {
  const defs = new Map<string, BracketMatchDef>();
  for (const round of bracket.winners) for (const m of round) defs.set(m.id, m);
  for (const round of bracket.losers) for (const m of round) defs.set(m.id, m);
  if (bracket.grandFinal) defs.set(bracket.grandFinal.id, bracket.grandFinal);
  const cache = new Map<string, ResolvedBracketMatch>();
  const slot = (s: BracketSlot): string | null | undefined => {
    if (s.type === 'seed') return bracket.playersBySeed[(s.seed || 1) - 1] ?? null;
    const m = match(s.matchId!);
    return s.type === 'winner' ? m.winner : m.loser;
  };
  function match(id: string): ResolvedBracketMatch {
    if (cache.has(id)) return cache.get(id)!;
    const def = defs.get(id)!;
    const a = slot(def.slotA);
    const b = slot(def.slotB);
    let out: ResolvedBracketMatch;
    if (a === undefined || b === undefined) out = { a, b, winner: undefined, loser: undefined };
    else if (a === null && b === null) out = { a, b, winner: null, loser: null };
    else if (a === null || b === null) out = { a, b, winner: a ?? b, loser: null, bye: true };
    else {
      const w = pairingWinner(byMatch.get(id));
      out = { a, b, winner: w ?? undefined, loser: w ? (w === a ? b : a) : undefined };
    }
    cache.set(id, out);
    return out;
  }
  const resolved = new Map<string, ResolvedBracketMatch>();
  for (const id of defs.keys()) resolved.set(id, match(id));
  return resolved;
}

export function numberBracketMatches(bracket: DoubleElimBracket, resolved: Map<string, ResolvedBracketMatch>): Map<string, number> {
  const numbers = new Map<string, number>();
  const all = [...bracket.winners.flat(), ...bracket.losers.flat(), ...(bracket.grandFinal ? [bracket.grandFinal] : [])];
  for (const def of all) {
    const r = resolved.get(def.id);
    if (r && r.a !== null && r.b !== null) numbers.set(def.id, numbers.size + 1);
  }
  return numbers;
}

export function slotPlaceholder(s: BracketSlot, numbers: Map<string, number>): string {
  if (s.type === 'seed') return t('tdetail.bracket_bye');
  return t(s.type === 'winner' ? 'tdetail.bracket_winner_of' : 'tdetail.bracket_loser_of', { id: numbers.get(s.matchId!) ?? '?' });
}

export function roundLabelOf(tour: TournamentDetail, p: Pick<TournamentPairing, 'bracketMatchId' | 'roundIndex'>): string {
  if (tour.format === 'double_elim') {
    const id = p.bracketMatchId;
    const b = tour.bracket;
    if (id === 'GF') return t('tdetail.bracket_grand_final');
    if (id === 'GF_RESET') return t('tdetail.bracket_reset');
    if (b) {
      const wi = b.winners.findIndex((r) => r.some((m) => m.id === id));
      if (wi >= 0) return t('tdetail.de_winners_round', { n: wi + 1 });
      const li = b.losers.findIndex((r) => r.some((m) => m.id === id));
      if (li >= 0) return t('tdetail.de_losers_round', { n: li + 1 });
    }
    return '';
  }
  if (p.roundIndex == null) return '';
  return `${t('tdetail.round_word')} ${tour.format === 'round_robin' ? p.roundIndex + 1 : p.roundIndex}`;
}

export function stateLabel(tour: TournamentDetail, pairing: TournamentPairing): { cls: string; label: string } {
  if (pairing.player2EntryId === null) return { cls: 'completed', label: t('tdetail.state_bye') };
  if (pairing.disputed && pairing.state === 'Reported') return { cls: 'disputed', label: t('tdetail.state_disputed') };
  switch (pairing.state) {
    case 'Paired':
    case 'Negotiating': return { cls: 'negotiating', label: t(isAutoQueue(tour) ? 'tdetail.state_auto_waiting' : 'tdetail.state_negotiating') };
    case 'Reported': return { cls: 'reported', label: t('tdetail.state_reported') };
    case 'Ready': return { cls: 'ready', label: t('tdetail.state_ready') };
    case 'InProgress': return { cls: 'inprogress', label: t('tdetail.state_inprogress') };
    case 'Completed': return { cls: 'completed', label: t('tdetail.state_completed') };
    case 'Walkover': return { cls: 'walkover', label: t('tdetail.state_walkover') };
    case 'DoubleNoShow': return { cls: 'walkover', label: t('tdetail.state_doublenoshow') };
    case 'OrganizerAdjusted': return { cls: 'completed', label: t('tdetail.state_adjusted') };
    case 'Cancelled': return { cls: 'walkover', label: t('tdetail.state_cancelled') };
    default: return { cls: 'negotiating', label: pairing.state };
  }
}

/** Schedule picker helpers (ported from client/js/schedule-picker.js). */
export function toDateTimeParts(d: Date): { date: string; time: string } {
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

export function partsToDate(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}/.test(time || '')) return null;
  const d = new Date(`${date}T${time.slice(0, 5)}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function quickTimes(now = new Date()): Record<'now' | 'plus1h' | 'tonight' | 'plus2h' | 'tomorrow', Date | null> {
  const base = new Date(now);
  base.setSeconds(0, 0);
  const plus1h = new Date(base.getTime() + 60 * 60_000);
  plus1h.setMinutes(Math.ceil(plus1h.getMinutes() / 5) * 5);
  const plus2h = new Date(plus1h.getTime() + 60 * 60_000);
  const tonight = new Date(base);
  tonight.setHours(EVENING_HOUR, 0, 0, 0);
  const tomorrow = new Date(tonight);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const evening = tonight > base;
  return { now: base, plus1h, tonight: evening ? tonight : null, plus2h: evening ? null : plus2h, tomorrow };
}

export function describePickedTime(d: Date | null, now = new Date()): { main: string; sub: string; past: boolean } | null {
  if (!d) return null;
  const locale = lang.value === 'en' ? 'en-US' : 'vi-VN';
  let weekday = d.toLocaleDateString(locale, { weekday: 'long' });
  if (locale === 'vi-VN') weekday = weekday.charAt(0).toUpperCase() + weekday.slice(1).toLowerCase();
  const date = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const main = t('sched.preview', { weekday, date, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` });
  const ms = d.getTime() - now.getTime();
  if (ms > 60_000) return { main, sub: leftLabel(d.toISOString(), now.getTime()), past: false };
  if (ms > -2 * 60_000) return { main, sub: t('sched.right_now'), past: false };
  return { main, sub: t('sched.past'), past: true };
}
