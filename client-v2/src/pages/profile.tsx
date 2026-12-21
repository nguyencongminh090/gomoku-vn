/**
 * profile.tsx — /u/<username> parity with client/profile.html + profile.js (CV sheet: ratings, stats, chart, badges,
 * head-to-head → days → games, puzzles, clubs, friend / challenge / message actions). `/profile` alone resolves to the
 * viewer's own page (v1's bare /profile.html went to the lobby).
 */
import '@shared/css/settings-panel.css';
import '@shared/css/profile.css';
import { useEffect, useState } from 'preact/hooks';
import { ChallengeDialog } from '../challenge-dialog';
import { countryName } from '../countries';
import { lang, t } from '../i18n';
import { navigate, profilePath, replayPath, route } from '../router';
import { openDmByUsername } from '../dm-open';
import { me } from '../socket';
import { Avatar, Button, Icon, Link, type ButtonVariant } from '../ui';
import { RankAvatar } from '../rank-avatar';
import { SeedSummary } from '../seed';

const ic = (n: string) => <Icon name={`ph-regular-${n}`} />;
const CATEGORIES = ['freestyle', 'standard', 'caro', 'renju'];
const PUZZLE_LEVELS = ['easy', 'medium', 'hard', 'expert'];
// #342: the first win stands alone. The API returns all earned tiers.
function profileBadges(ids: string[]) {
  let wins = 0;
  let rank = Infinity;
  for (const id of ids) {
    if (id.startsWith('wins_')) wins = Math.max(wins, Number(id.slice(5)));
    if (id.startsWith('top_')) rank = Math.min(rank, Number(id.slice(4)));
  }
  const visible = [];
  if (ids.includes('first_win')) visible.push({ id: 'first_win', icon: 'flag-checkered', criteria: t('badge.first_hint') });
  if (wins) visible.push({ id: `wins_${wins}`, icon: 'medal', criteria: t('badge.wins_hint', { n: wins.toLocaleString(lang.value) }) });
  if (rank < Infinity) visible.push({ id: `top_${rank}`, icon: 'trophy', criteria: t(rank === 1 ? 'badge.leader_hint' : 'badge.rank_hint', { n: rank }) });
  return visible;
}

interface Rating { category: string; rating: number; games: number; rank: number | null; provisional: boolean; delta7?: number }
interface Opponent { name: string; username?: string; wins: number; losses: number; draws: number }
interface Club { slug: string; name: string; role: string; members: number; avatarUrl: string | null }
interface Profile {
  username: string; displayName: string; avatarUrl: string | null; bio: string | null; country?: string | null; city?: string | null; createdAt: string;
  isSelf: boolean; privacy?: { hideBio?: boolean }; ratings: Rating[]; stats: { games: number; wins: number; draws: number } | null;
  streak?: { current: number; best: number }; badges?: string[]; puzzles?: { solved: number; level: string | null; threshold?: number };
  clubs?: Club[]; opponents?: Opponent[]; opponentTotal?: number; friendship?: string; can?: { dm: boolean; challenge: boolean; friend: boolean };
}

const level = (r: number) => Math.max(8, Math.min(100, ((r - 1200) / 1000) * 100));
const fmtDelta = (d: number) => (d > 0 ? `+${d}` : String(d));
const tzQuery = () => `&tz=${-new Date().getTimezoneOffset() || 0}`;

function mainRating(ratings: Rating[]): Rating | null {
  let best: Rating | null = null;
  for (const c of CATEGORIES) {
    const r = ratings.find((x) => x.category === c);
    if (r && (!best || r.games > best.games)) best = r;
  }
  return best;
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    return res.ok ? await res.json() as T : null;
  } catch { return null; }
}

// ── Head-to-head: opponent → days → games ───────────────────────────────────

interface Pagination { page: number; totalPages: number }
interface Day { day: string; wins: number; losses: number; draws: number }
interface Game { id: string; endedAt?: string; result: string }

function formatDay(isoDay: string): string {
  const parts = String(isoDay || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(isoDay || '');
  return new Date(parts[0]!, parts[1]! - 1, parts[2]!).toLocaleDateString(lang.value, { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function DayRows({ username, query, d }: { username: string; query: string; d: Day }) {
  const [open, setOpen] = useState(false);
  const [games, setGames] = useState<Game[]>([]);
  const [page, setPage] = useState<Pagination | null>(null);
  const [busy, setBusy] = useState(false);
  async function load(next: number) {
    if (busy) return;
    setBusy(true);
    const data = await getJson<{ games: Game[]; pagination: Pagination }>(`/api/profile/${encodeURIComponent(username)}/games?${query}&day=${encodeURIComponent(d.day)}${tzQuery()}&page=${next}`);
    setBusy(false);
    if (!data) { if (!page) setOpen(false); return; }
    setGames((g) => [...g, ...data.games]);
    setPage(data.pagination);
  }
  const toggle = () => { const n = !open; setOpen(n); if (n && !page) void load(1); };
  return (
    <>
      <tr class="pf-day" onClick={toggle}>
        <td class="pf-day__d"><button type="button" class="pf-day__btn" aria-expanded={open}>{ic('caret-down')}<span class="num">{formatDay(d.day)}</span></button></td>
        <td class="num pf-res--win">{d.wins}</td><td class="num pf-res--loss">{d.losses}</td><td class="num pf-res--draw">{d.draws}</td>
      </tr>
      {open && games.map((g) => (
        <tr key={g.id} class="pf-game">
          <td class="pf-game__d num"><Link to={replayPath(g.id)}>{g.endedAt ? new Date(g.endedAt).toLocaleTimeString(lang.value, { hour: '2-digit', minute: '2-digit' }) : ''}</Link></td>
          <td colSpan={3} class={`pf-res pf-res--${g.result}`}>{t(`profile.${g.result}`)}</td>
        </tr>
      ))}
      {open && page && page.page < page.totalPages && (
        <tr class="pf-game-more"><td colSpan={4}><Button onClick={(e) => { e.stopPropagation(); void load(page.page + 1); }}>{t('profile.load_more')}</Button></td></tr>
      )}
    </>
  );
}

function OpponentRows({ username, o }: { username: string; o: Opponent }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<Day[]>([]);
  const [page, setPage] = useState<Pagination | null>(null);
  const [busy, setBusy] = useState(false);
  const query = o.username ? `vs=${encodeURIComponent(o.username)}` : `guest=${encodeURIComponent(o.name)}`;
  async function load(next: number) {
    if (busy) return;
    setBusy(true);
    const data = await getJson<{ days: Day[]; pagination: Pagination }>(`/api/profile/${encodeURIComponent(username)}/opponents/days?${query}${tzQuery()}&page=${next}`);
    setBusy(false);
    if (!data) { if (!page) setOpen(false); return; }
    setDays((x) => [...x, ...data.days]);
    setPage(data.pagination);
  }
  const toggle = () => { const n = !open; setOpen(n); if (n && !page) void load(1); };
  return (
    <>
      <tr class="pf-opp" onClick={toggle}>
        <td class="pf-opp__o"><button type="button" class="pf-opp__btn" aria-expanded={open}>{ic('caret-down')}<span class="pf-ell">{o.name}</span></button></td>
        <td class="num pf-res--win">{o.wins}</td><td class="num pf-res--loss">{o.losses}</td><td class="num pf-res--draw">{o.draws}</td>
      </tr>
      {open && days.map((d) => <DayRows key={d.day} username={username} query={query} d={d} />)}
      {open && page && page.page < page.totalPages && (
        <tr class="pf-day-more"><td colSpan={4}><Button onClick={(e) => { e.stopPropagation(); void load(page.page + 1); }}>{t('profile.load_more')}</Button></td></tr>
      )}
    </>
  );
}

// ── Rating chart ────────────────────────────────────────────────────────────

function Chart({ p }: { p: Profile }) {
  const cats = CATEGORIES.filter((c) => p.ratings.some((r) => r.category === c));
  const [cat, setCat] = useState(cats[0] ?? '');
  const [days] = useState(90);
  const [h, setH] = useState<{ points: Array<{ rating: number }>; hidden?: boolean; peak?: number } | null>(null);
  useEffect(() => {
    if (!cat) return;
    let live = true;
    setH(null);
    void getJson<NonNullable<typeof h>>(`/api/profile/${encodeURIComponent(p.username)}/rating-history?category=${cat}&days=${days}`).then((d) => { if (live && d && Array.isArray(d.points)) setH(d); });
    return () => { live = false; };
  }, [cat, p.username, days]);
  let note = '';
  let coords = '';
  if (!cats.length) note = t('profile.no_ratings');
  else if (h?.hidden) note = t('profile.chart_hidden');
  else if (h && h.points.length < 2) note = t('profile.chart_empty', { days });
  else if (h) {
    const vals = h.points.map((x) => x.rating);
    const lo = Math.min(...vals);
    const span = Math.max(...vals) - lo || 1;
    coords = vals.map((v, i) => `${(i / (vals.length - 1)) * 400},${110 - ((v - lo) / span) * 100}`).join(' ');
    note = t('profile.chart_caption', { days, peak: h.peak ?? Math.max(...vals) });
  }
  return (
    <section class="pf-sec">
      <h2 class="pf-h2">{t('profile.chart_title')}</h2>
      <div class="pchips" role="tablist">
        {cats.map((c) => <button key={c} type="button" class="pchip" role="tab" aria-selected={c === cat} onClick={() => setCat(c)}>{t(`rankings.cat_${c}`)}</button>)}
      </div>
      {coords && (
        <svg class="pchart" viewBox="0 0 400 120" preserveAspectRatio="none" role="img" aria-label={`${t('profile.chart_title')} ${t(`rankings.cat_${cat}`)}`}>
          <polyline points={coords} fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke" />
        </svg>
      )}
      <p class="pnote">{note}</p>
    </section>
  );
}

// ── Actions ─────────────────────────────────────────────────────────────────

function Social({ p, reload, setStatus }: { p: Profile; reload: () => void; setStatus: (s: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [sent, setSent] = useState(false);
  const base = `/api/friends/${encodeURIComponent(p.username)}`;
  async function act(method: string, path: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(path, { method, credentials: 'same-origin' });
      if (res.status === 401) { navigate('/login'); return; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      reload();
    } catch { setStatus(t('friends.error')); } finally { setBusy(false); }
  }
  const btn = (key: string, method: string, path: string, variant: ButtonVariant, icon: string) => (
    <Button variant={variant} disabled={busy} onClick={() => void act(method, path)}>{ic(icon)}{t(key)}</Button>
  );
  const can = p.can ?? { dm: true, challenge: true, friend: true };
  return (
    <div class="pactions" data-testid="pf-social">
      {can.challenge
        ? <Button variant={p.friendship === 'incoming' ? 'default' : 'primary'} data-testid="pf-challenge" onClick={() => { setSent(false); setDialog(true); }}>{ic('boxing-glove')}{t('challenge.btn')}</Button>
        : <span class="pnote">{t('privacy.no_challenge')}</span>}
      {p.friendship === 'friends' && <><span class="pnote">{t('friends.is_friend')}</span>{btn('friends.remove', 'DELETE', base, 'ghost', 'user-minus')}</>}
      {p.friendship === 'outgoing' && <><span class="pnote">{t('friends.sent')}</span>{btn('friends.cancel', 'DELETE', base, 'ghost', 'x')}</>}
      {p.friendship === 'incoming' && <>{btn('friends.accept', 'POST', `${base}/accept`, 'primary', 'check')}{btn('friends.decline', 'DELETE', base, 'ghost', 'x')}</>}
      {!['friends', 'outgoing', 'incoming'].includes(p.friendship ?? '') && (can.friend ? btn('friends.add', 'POST', base, 'default', 'user-plus') : <span class="pnote">{t('privacy.no_friend')}</span>)}
      {can.dm
        ? <Button data-testid="pf-dm" onClick={() => void openDmByUsername(p.username, { displayName: p.displayName, avatarUrl: p.avatarUrl })}>{ic('chat-circle')}{t('dm.btn')}</Button>
        : <span class="pnote">{t('privacy.no_dm')}</span>}
      {sent && <span class="pnote" role="status">{t('challenge.sent')}</span>}
      {dialog && <ChallengeDialog to={{ username: p.username, displayName: p.displayName }} onSent={() => setSent(true)} onClose={() => setDialog(false)} />}
    </div>
  );
}

function CopyLink({ username }: { username: string }) {
  const [note, setNote] = useState('');
  async function copy() {
    try { await navigator.clipboard.writeText(`${location.origin}/u/${encodeURIComponent(username)}`); setNote(t('profile.copied')); } catch { setNote(t('profile.copy_failed')); }
  }
  return (
    <div class="pactions">
      <Button to="/settings">{ic('pencil-simple')}<span>{t('profile.edit_btn')}</span></Button>
      <Button data-testid="pf-copy" onClick={() => void copy()}>{ic('copy')}<span>{t('profile.copy_link')}</span></Button>
      <span class="pnote" role="status">{note}</span>
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export function ProfilePage() {
  const asked = route.value.query.get('u');
  const [username, setUsername] = useState<string | null>(asked);
  const [p, setP] = useState<Profile | null>(null);
  const [status, setStatus] = useState('');
  const [rev, setRev] = useState(0);
  const [oppPage, setOppPage] = useState(1);
  const [opps, setOpps] = useState<Opponent[]>([]);

  // Bare /profile: the viewer's own page.
  useEffect(() => {
    if (asked) { setUsername(asked); return; }
    let live = true;
    void getJson<{ username?: string }>('/api/rankings/me').then((m) => {
      if (!live) return;
      if (m?.username) navigate(profilePath(m.username), { replace: true });
      else navigate('/login', { replace: true });
    });
    return () => { live = false; };
  }, [asked]);

  useEffect(() => {
    if (!username) return;
    let live = true;
    (async () => {
      try {
        const res = await fetch(`/api/profile/${encodeURIComponent(username)}`, { credentials: 'same-origin' });
        if (!live) return;
        if (res.status === 404) { setP(null); setStatus(t('profile.not_found')); return; }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const d = await res.json() as Profile;
        if (!live) return;
        setStatus('');
        setP(d);
        setOpps(d.opponents ?? []);
        setOppPage(1);
        document.title = t('seo.title_profile', { name: d.displayName });
      } catch { if (live) setStatus(t('profile.error')); }
    })();
    return () => { live = false; };
  }, [username, rev]);

  async function moreOpponents() {
    if (!username) return;
    const d = await getJson<{ opponents: Opponent[]; pagination: Pagination }>(`/api/profile/${encodeURIComponent(username)}/opponents?page=${oppPage + 1}`);
    if (!d) return;
    setOpps((o) => [...o, ...d.opponents]);
    setOppPage(d.pagination.page);
  }

  if (!p) return <main class="papp pprofile" role="main"><SeedSummary /><p class="pnote" role="status">{status}</p></main>;

  const main = mainRating(p.ratings);
  const countryText = p.country ? countryName(p.country, lang.value) : '';
  const where = [p.city, countryText].filter(Boolean).join(', ');
  const joined = t('profile.joined', { date: new Date(p.createdAt).toLocaleDateString(undefined, { month: '2-digit', year: 'numeric' }) });
  const s = p.stats;
  const badges = profileBadges(p.badges ?? []);
  const pz = p.puzzles && p.puzzles.solved > 0 ? p.puzzles : null;
  const clubs = p.clubs ?? [];
  const losses = s ? Math.max(0, s.games - s.wins - s.draws) : 0;
  const bio = p.bio ? p.bio : p.isSelf && p.privacy?.hideBio ? t('profile.bio_hidden') : p.bio === null ? '' : t('profile.no_bio');

  return (
    <main class="papp pprofile" role="main">
      <p class="pnote" role="status">{status}</p>
      <article class="pf-cv" data-testid="pf-content">
        <aside class="pf-side">
          <div class="pf-id">
            <RankAvatar player={{ avatarUrl: p.avatarUrl, displayName: p.displayName, rank: main?.rank ?? null, provisional: main?.provisional ?? false }} small={false} cls="pav--xl pf-av" />
            <div class="pf-id__txt">
              <p class="pf-id__name">{p.displayName}</p>
              {main && <p class="pf-tag"><span>{t('profile.tag_player', { cat: t(`rankings.cat_${main.category}`) })}</span>{main.rank ? <b class="num">#{main.rank}</b> : null}</p>}
            </div>
          </div>
          <section>
            <h3 class="pf-h3">{t('profile.contact')}</h3>
            <div class="pf-contact">
              <span class="pf-ell">{ic('user-circle')}@{p.username}</span>
              {where && <span class="pf-ell">{ic('map-pin')}{where}</span>}
              <span>{ic('calendar')}{joined}</span>
            </div>
          </section>
          <section>
            <h3 class="pf-h3">{t('profile.rating_h')}</h3>
            <div class="pf-skills" role="group" aria-label={t('profile.ratings')}>
              {!p.ratings.length && <p class="pf-side-note">{t('profile.no_ratings')}</p>}
              {CATEGORIES.map((c, i) => {
                const r = p.ratings.find((x) => x.category === c);
                if (!r) return null;
                return (
                  <div class="pf-skill" key={c}>
                    <div class="pf-skill__r"><span>{t(`rankings.cat_${c}`)}</span><b class="num">{r.rating}{r.provisional ? '?' : ''}</b></div>
                    <div class="pf-lv" role="img" aria-label={`${t(`rankings.cat_${c}`)} ${r.rating}`}><i style={{ width: `${level(r.rating)}%`, '--i': String(i) } as any} /></div>
                    <small class="pf-skill__m">
                      <span class={r.provisional ? 'pprov' : undefined}>{r.provisional ? t('profile.provisional_hint') : r.rank ? t('profile.rank', { rank: r.rank }) : t('profile.unranked_short')}</span>
                      <span class="num">{t('profile.games_n', { n: r.games })}</span>
                    </small>
                  </div>
                );
              })}
            </div>
          </section>
        </aside>

        <div class="pf-main">
          <header class="pf-top">
            <div class="pf-top__nm">
              <h1>{p.displayName}</h1>
              {main && (
                <dl class="pf-facts">
                  <div><dt>{t('profile.fact_main')}</dt><dd>{t(`rankings.cat_${main.category}`)}</dd></div>
                  {main.rank ? <div><dt>{t('profile.fact_rank')}</dt><dd class="num">#{main.rank}</dd></div> : null}
                  <div><dt>{t('profile.fact_rating')}</dt><dd class="num">{main.rating}{main.provisional ? '?' : ''}</dd></div>
                  {main.delta7 ? <div><dt>{t('profile.fact_week')}</dt><dd class={`num pf-delta ${main.delta7 > 0 ? 'up' : 'dn'}`}>{fmtDelta(main.delta7)}</dd></div> : null}
                </dl>
              )}
            </div>
            <div class="pf-acts">
              {p.isSelf ? <CopyLink username={p.username} /> : <Social p={p} reload={() => setRev((n) => n + 1)} setStatus={setStatus} />}
            </div>
          </header>

          <section class="pf-sec">
            <h2 class="pf-h2">{t('profile.bio_label')}</h2>
            <p class={`pf-sum${p.bio ? '' : ' pnote'}`}>{bio}</p>
          </section>

          <section class="pf-sec">
            <h2 class="pf-h2">{t('profile.stats_h')}</h2>
            {!s && <p class="pnote">{t('profile.history_hidden')}</p>}
            {s && (
              <>
                <dl class="pf-nums">
                  <div><dd class="num">{s.games}</dd><dt>{t('profile.stats_games')}</dt></div>
                  <div><dd class="num">{s.games ? `${Math.round((s.wins / s.games) * 100)}%` : '—'}</dd><dt>{t('profile.win_rate')}</dt></div>
                  <div><dd class="num">{s.draws}</dd><dt>{t('profile.stats_draws')}</dt></div>
                  {p.streak && p.streak.best > 0 && <><div><dd class="num">{p.streak.current}</dd><dt>{t('profile.streak')}</dt></div><div><dd class="num">{p.streak.best}</dd><dt>{t('profile.streak_best')}</dt></div></>}
                </dl>
                {s.games > 0 && (
                  <div class="pf-wdl" role="img" aria-label={t('profile.wdl_aria', { w: s.wins, d: s.draws, l: losses })}>
                    {([['w', s.wins], ['d', s.draws], ['l', losses]] as const).map(([cls, n]) => <i key={cls} class={cls} style={{ width: `${(n / s.games) * 100}%` }} />)}
                  </div>
                )}
              </>
            )}
          </section>

          <Chart p={p} key={p.username} />

          {badges.length > 0 && (
            <section class="pf-sec">
              <h2 class="pf-h2">{t('profile.awards')}</h2>
              <div class="pf-aw">
                {badges.map(({ id, icon, criteria }) => (
                  <div class="pbadge" key={id}>
                    {ic(icon)}
                    <span><b>{t(`badge.${id}`)}</b><small>{criteria}</small></span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section class="pf-sec" id="pf-games">
            <h2 class="pf-h2">{t('profile.h2h_h')}</h2>
            {!(s && opps.length) && <p class="pnote">{t(s ? 'profile.no_recent' : 'profile.history_hidden')}</p>}
            {opps.length > 0 && (
              <table class="pf-tbl">
                <thead><tr><th>{t('profile.col_opp')}</th><th>{t('profile.win')}</th><th>{t('profile.loss')}</th><th>{t('profile.draw')}</th></tr></thead>
                <tbody>{opps.map((o) => <OpponentRows key={o.username ?? `g:${o.name}`} username={p.username} o={o} />)}</tbody>
              </table>
            )}
            <div class="pf-foot">
              {opps.length < (p.opponentTotal ?? 0) && <Button data-testid="pf-more" onClick={() => void moreOpponents()}>{ic('caret-down')}<span>{t('profile.load_more')}</span></Button>}
              {opps.length > 0 && <span class="pf-ref">{t('profile.h2h_hint')}</span>}
            </div>
          </section>
        </div>

        {(pz || clubs.length > 0) && (
          <aside class="pf-org">
            {pz && (
              <section>
                <h3 class="pf-h3">{t('profile.puzzles_h')}</h3>
                <div class="pf-skill__r">
                  <span>{pz.level ? t('profile.puzzles_level_v', { level: t(`puzzles.level_${pz.level}`) }) : t('profile.puzzles_solved')}</span><b class="num">{pz.solved}</b>
                </div>
                {pz.level && PUZZLE_LEVELS.includes(pz.level)
                  ? <><div class="pf-dots" role="img">{PUZZLE_LEVELS.map((_, i) => <i key={i} class={i <= PUZZLE_LEVELS.indexOf(pz.level!) ? 'on' : ''} />)}</div><small class="pf-side-note">{t('profile.puzzles_solved')}</small></>
                  : <small class="pf-side-note">{t('profile.puzzles_level_hint', { n: pz.threshold ?? 0 })}</small>}
              </section>
            )}
            {clubs.length > 0 && (
              <section>
                <h3 class="pf-h3">{t('profile.clubs')}</h3>
                <div class="pf-clubs">
                  {clubs.map((c) => (
                    <a key={c.slug} class="pf-club" href={`/c/${encodeURIComponent(c.slug)}`}>
                      <Avatar club url={c.avatarUrl} name={c.name} cls="pav--sq pf-club__av" />
                      <span class="pf-club__b"><span class="pf-ell pf-club__n">{c.name}</span><small>{t(`clubs.role_${c.role}`)}</small></span>
                      <span class="pf-club__cnt num" title={t('clubs.members', { n: c.members })}>{c.members}</span>
                    </a>
                  ))}
                </div>
              </section>
            )}
          </aside>
        )}
      </article>
    </main>
  );
}

export default ProfilePage;
