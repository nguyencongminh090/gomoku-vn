/** club-util.tsx — types and small helpers shared by the club page modules (club.tsx, club-chat.tsx, club-calendar.tsx). */
import ClubPolicyModule from '@shared/js/club-policy.js';
import type { ClubRef } from './club-kit';
import { lang, t } from './i18n';
import { Icon } from './ui';

export interface Policy {
  available(r: string | null, settings: Record<string, boolean>): Array<{ kind: string; words: string[] }>;
  find(word: string): { kind: string } | undefined;
  parseEventArg(arg: string): { startsAt?: string; title?: string; error?: string };
  isMember(r: string | null): boolean; isStaff(r: string | null): boolean; canModerate(r: string | null, target: string | null): boolean;
  vnParts(at: string | number): { y: number; m: number; d: number; hh: number; mi: number } | null;
  vnToIso(p: { y: number; m: number; d: number; hh: number; mi: number }): string | null;
}
export const P = ((ClubPolicyModule as unknown as Policy | undefined)?.isMember ? ClubPolicyModule : (window as any).ClubPolicy) as Policy;

export interface Member { username: string; displayName: string; frameTier?: number; avatarUrl: string | null; role: string; rating: number | null; rank: number; mine?: boolean }
export interface Person { username: string; displayName: string; frameTier?: number; avatarUrl?: string | null }
export interface Poll { options: string[]; counts: number[]; total: number; myOption: number | null; closed: boolean; closesAt: string; canClose?: boolean }
export interface Msg { id: number; kind?: string; text: string; username?: string; displayName: string; frameTier?: number; avatarUrl: string | null; createdAt: string; mine?: boolean; editedAt?: string | null; mentioned?: string[]; meta?: { rule?: string; time?: string; to?: { displayName: string } }; poll?: Poll }
export interface EventRow { id: string; title: string; startsAt: string; going: number; mine?: boolean }
export interface Tournament { id: string; name: string; status: string; format?: string; players: number; startedAt?: string; createdAt: string; teams?: Array<{ name: string }> }
export interface HistoryRow { type: string; at: string; detail?: string; actor?: Person | null; target?: Person | null }
export interface Sanction { username: string; kind: string; untilAt?: string }
export interface ChatSet { [k: string]: boolean }
export interface ClubData extends ClubRef {
  bannerUrl: string | null; description: string; announcement: string; joinPolicy: string; members: number; avgRating: number | null; rank: number | null;
  myRole: string | null; invited?: boolean; leaderboard: Member[]; pending?: Person[]; invites?: Person[]; history?: HistoryRow[]; sanctions?: Sanction[];
  weekly?: Array<Person & { rank: number; wins: number; played: number }>; events: EventRow[]; tournaments: Tournament[]; chat?: ChatSet; lastMessageId?: number;
}


export const ic = (n: string) => <Icon name={`ph-regular-${n}`} />;
export const decode = (s: string) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>');
export const fmtWhen = (iso: string) => { const d = new Date(iso); return `${d.toLocaleTimeString(lang.value, { hour: '2-digit', minute: '2-digit' })}, ${d.toLocaleDateString(lang.value, { day: '2-digit', month: '2-digit' })}`; };
export const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

export function dayLabel(iso: string): string {
  const now = new Date();
  const off = (n: number) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n).toISOString());
  const k = dayKey(iso);
  if (k === off(0)) return t('clubs.day_today');
  if (k === off(-1)) return t('clubs.day_yesterday');
  if (k === off(1)) return t('clubs.day_tomorrow');
  return new Date(iso).toLocaleDateString(lang.value, { weekday: 'long', day: '2-digit', month: '2-digit' });
}

