/** challenge-terms.ts — a challenge's terms in words, shared by the toast, the bell row and /social (#713). Every page loads it. */
import { t } from './i18n';
import type { RoomSettings } from './types';

export interface ChallengeTerms { rule?: string; time?: string | null; rated?: boolean; games?: number; stake?: 'none' | 'swap'; settings?: RoomSettings }

/** The clock of a challenge as v1 worded it: 5'+3s, or seconds per move / per game. */
function challengeClock(s: RoomSettings): string {
  const sec = s.timerSeconds ?? 60;
  if (s.timerMode === 'blitz') return `${sec % 60 === 0 ? `${sec / 60}'` : `${sec}s`}+${s.timerIncrementSeconds ?? 0}s`;
  return t(s.timerMode === 'per_game' ? 'challenge.clock_game' : 'challenge.clock_move', { s: sec });
}

/** Everything the recipient agrees to by accepting (#222); the Elo stake comes first. */
export function describeChallenge(c: ChallengeTerms): string[] {
  const s = c.settings;
  const parts = c.stake === 'swap' ? [t('challenge.stake_swap')] : [];
  if (s) {
    parts.push(t(`rankings.cat_${s.winningRule}`), `${s.boardSize}×${s.boardSize}`);
    if (s.ruleSwap2) parts.push('Swap2');
    if (s.openingRule) parts.push(t(`rule.opening_${s.openingRule}`));
    if (s.ruleWall) parts.push(t('modal.rule_wall'));
    if (s.rulePortal) parts.push(t('modal.rule_portal'));
    parts.push(challengeClock(s));
  } else parts.push(c.rule ? t(`rankings.cat_${c.rule}`) : '', c.time ?? '');
  if ((c.games ?? 1) > 1) parts.push(t('challenge.best_of', { n: c.games ?? 1 }));
  parts.push((s ? s.ranked : c.rated) ? t('challenge.rated') : t('room.mode_friendly'));
  return parts.filter(Boolean);
}

/** The toast and bell line. A payload without `settings` keeps its legacy chip wording ("m30" = per move). */
export function challengeTerms(p: ChallengeTerms): string {
  if (p.settings) return describeChallenge(p).join(', ');
  const parts: string[] = [];
  if (p.rule) parts.push(t(`rankings.cat_${p.rule}`));
  if (p.time) parts.push(p.time.startsWith('m') ? t('home.per_move', { s: p.time.slice(1) }) : p.time);
  if (typeof p.rated === 'boolean') parts.push(t(p.rated ? 'room.mode_rated' : 'room.mode_friendly'));
  if (p.stake === 'swap') parts.push(t('challenge.stake_swap'));
  return parts.join(', ');
}
