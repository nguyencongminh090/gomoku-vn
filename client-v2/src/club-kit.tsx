/** club-kit.tsx — shared parts of the club pages (client/js/club-kit.js): crest, generated banner, my-clubs rail, error text. */
import '@shared/css/club.css';
import '@shared/css/platform.css';
import { useEffect, useState } from 'preact/hooks';
import { t } from './i18n';
import { clubPath } from './router';
import { me } from './socket';
import { Icon, Link } from './ui';

const COLORS = ['blue', 'green', 'red', 'orange', 'purple', 'teal', 'pink', 'gray'];
export const colorKey = (c: string | null | undefined): string => (c && COLORS.includes(c) ? c : 'blue');
export const COLOR_KEYS = COLORS;

export interface ClubRef { slug: string; name: string; color?: string | null; tag?: string | null; avatarUrl?: string | null }
export interface MineClub extends ClubRef { members: number; role: string }

/** Same markup as PlatformShell.avatar(url, name, 'pav cl-crest', {color, tag}): the club's own consistency rule (consistency.md). */
export function Crest({ c, cls }: { c: ClubRef; cls?: string }) {
  const url = c.avatarUrl || null;
  const text = url ? '' : (c.tag || c.name.trim().slice(0, 2).toUpperCase());
  return (
    <span class={`pav cl-crest${cls ? ` ${cls}` : ''}${!url && c.color ? ` pav--c-${c.color}` : ''}`} aria-hidden="true" style={url ? { backgroundImage: `url("${url}")` } : undefined}>{text}</span>
  );
}

/** Seeded PRNG (mulberry32): a club's banner is the same on every visit. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function GenBanner({ slug, color }: { slug: string; color: string | null | undefined }) {
  const g = rng([...String(slug)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 3));
  let d = '';
  for (let i = 0; i < 40; i++) d += `M${i * 10 + 5} 0V100`;
  for (let i = 0; i < 10; i++) d += `M0 ${i * 10 + 5}H400`;
  const stones = Array.from({ length: 26 }, () => ({ x: Math.floor(g() * 40), y: Math.floor(g() * 10), black: g() < 0.5 }));
  return (
    <svg class="cl-genb" viewBox="0 0 400 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" style={{ '--cc': `var(--club-${colorKey(color)})` }}>
      <rect width="400" height="100" class="cl-genb__bg" />
      <path d={d} class="cl-genb__ln" />
      {stones.map((s, i) => <circle key={i} cx={s.x * 10 + 5} cy={s.y * 10 + 5} r="3.8" class={s.black ? 'cl-genb__b' : 'cl-genb__w'} />)}
    </svg>
  );
}

/** A server `{code, error}` in the reader's language, as v1's errMsg. */
export function clubError(body: { code?: string; error?: string } | null | undefined): string {
  const k = `clubs.err_${body?.code}`;
  const v = t(k);
  return v && v !== k ? v : body?.error || t('clubs.error');
}

/** GET /api/clubs/mine → clubs, or null when signed out / failed (no request without a session, #319). */
export async function fetchMine(): Promise<MineClub[] | null> {
  if (!me.value || me.value.isGuest) return null;
  try {
    const res = await fetch('/api/clubs/mine', { credentials: 'same-origin' });
    if (!res.ok) return null;
    const body = await res.json() as { clubs?: MineClub[] };
    return Array.isArray(body.clubs) ? body.clubs : [];
  } catch { return null; }
}

export function useMine(): [MineClub[] | null, () => void] {
  const [mine, setMine] = useState<MineClub[] | null>(null);
  const [n, setN] = useState(0);
  const user = me.value?.userId;
  useEffect(() => { let live = true; void fetchMine().then((m) => { if (live) setMine(m); }); return () => { live = false; }; }, [user, n]);
  return [mine, () => setN((x) => x + 1)];
}

/** The my-clubs rail: my clubs, the viewed one when I am not in it, Khám phá and Tạo nhóm. */
export function Rail({ mine, active, current }: { mine: MineClub[] | null; active: string; current?: ClubRef | null }) {
  const list: ClubRef[] = (mine ?? []).map((c) => (current && c.slug === current.slug ? { ...c, color: current.color, tag: current.tag, avatarUrl: current.avatarUrl } : c));
  if (current && !list.some((c) => c.slug === current.slug)) list.push(current);
  return (
    <nav class="cl-rail" id="cb-rail" aria-label={t('clubs.rail')}>
      {list.map((c) => (
        <Link key={c.slug} to={clubPath(c.slug)} class={`cl-rail__club${c.slug === active ? ' is-on' : ''}`} aria-label={c.name} aria-current={c.slug === active ? 'page' : undefined}><Crest c={c} /></Link>
      ))}
      {list.length > 0 && <hr class="cl-rail__sep" />}
      <Link to="/clubs" class={`cl-rail__btn${active === 'discover' ? ' is-on' : ''}`} aria-label={t('clubs.discover')} aria-current={active === 'discover' ? 'page' : undefined}><Icon name="ph-regular-magnifying-glass" /></Link>
      {mine && <Link to="/clubs#create" class="cl-rail__btn" aria-label={t('clubs.create')}><Icon name="ph-regular-plus-circle" /></Link>}
    </nav>
  );
}
