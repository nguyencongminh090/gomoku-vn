/** rankings.tsx — client/rankings.html as a route: same API, markup classes and URL parameters. No intro or ticker. */
import '@v1/css/rankings.css';
import { useEffect, useState } from 'preact/hooks';
import type { RankingCategory, RankingPlayer, RankingsMeResponse, RankingsResponse, RankingsScope } from '../../../server/contracts/rankings';
import { lang, t } from '../i18n';
import { markReady } from '../metrics';
import { navigate, route } from '../router';
import { me } from '../socket';
import { Avatar } from '../ui';

const CATEGORIES: RankingCategory[] = ['freestyle', 'standard', 'caro', 'renju'];
const NO_FLAG_GLYPHS = /Windows/.test(navigator.userAgent); // shows two letters there, like v1

interface Query { category: RankingCategory; scope: RankingsScope; page: number; q: string }

export function readQuery(p: URLSearchParams): Query {
  const c = p.get('category') as RankingCategory;
  const s = p.get('scope');
  return {
    category: CATEGORIES.includes(c) ? c : 'freestyle', scope: s === 'friends' || s === 'club' ? s : 'all',
    page: Math.max(1, parseInt(p.get('page') ?? '', 10) || 1), q: (p.get('q') ?? '').slice(0, 30),
  };
}

export function queryPath(q: Query): string {
  const p = new URLSearchParams({ category: q.category });
  if (q.scope !== 'all') p.set('scope', q.scope);
  if (q.page > 1) p.set('page', String(q.page));
  if (q.q) p.set('q', q.q);
  return `/rankings?${p}`;
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  const res = await fetch(url, { credentials: 'same-origin', signal });
  return res.ok ? await res.json() as T : null;
}

function Flag({ code }: { code: string }) {
  const cc = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return null;
  const name = new Intl.DisplayNames([lang.value], { type: 'region' }).of(cc) ?? cc;
  return (
    <span class={`rk-flag${NO_FLAG_GLYPHS ? ' rk-flag--code' : ''}`} role="img" aria-label={name} title={name}>
      {NO_FLAG_GLYPHS ? cc : String.fromCodePoint(...[...cc].map((c) => 0x1F1A5 + c.charCodeAt(0)))}
    </span>
  );
}

function Rating({ p }: { p: RankingPlayer }) {
  return (
    <>
      <span class="rk-sr">{p.rating}</span>
      <span class="rk-flap" aria-hidden="true">{[...String(p.rating)].map((d, i) => <i key={i} class="rk-dg">{d}</i>)}</span>
      {p.provisional && <span class="ptbl__prov">?</span>}
    </>
  );
}

const delta = (d: number) => (d > 0 ? `+${d}` : String(d));
const deltaCls = (d: number) => (d > 0 ? ' up' : d < 0 ? ' dn' : '');
const profile = (p: RankingPlayer) => `/u/${encodeURIComponent(p.username)}`; // v1 page

function emptyText(q: Query, min: number): string {
  if (q.q) return t('rankings.no_match', { q: q.q });
  return t(q.scope === 'all' ? 'rankings.empty' : `rankings.${q.scope}_empty`, { min });
}

export default function Rankings() {
  const query = readQuery(route.value.query);
  const path = queryPath(query);
  const [data, setData] = useState<RankingsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [mine, setMine] = useState<RankingsMeResponse | null>(null);
  const [hasClub, setHasClub] = useState(false);
  const userId = me.value && !me.value.isGuest ? me.value.userId : null;
  const go = (patch: Partial<Query>) => navigate(queryPath({ ...query, page: 1, ...patch }), { replace: true });

  useEffect(() => {
    const ac = new AbortController();
    getJson<RankingsResponse>(`/api${path}`, ac.signal)
      .then((d) => { setData(d); setFailed(!d); }, (e) => { if (e.name !== 'AbortError') setFailed(true); });
    return () => ac.abort();
  }, [path]);

  useEffect(() => { if (data) markReady('rankings'); }, [data]);

  useEffect(() => {
    setMine(null);
    setHasClub(false);
    if (!userId) return undefined;
    const ac = new AbortController();
    getJson<RankingsMeResponse>('/api/rankings/me', ac.signal).then(setMine, () => {});
    getJson<{ clubs?: unknown[] }>('/api/clubs/mine', ac.signal).then((d) => setHasClub(!!d?.clubs?.length), () => {});
    return () => ac.abort();
  }, [userId]);

  const players = data?.players ?? [];
  const podium = query.q ? [] : players.filter((p) => p.rank <= 3);
  const rows = players.filter((p) => !podium.includes(p));
  const my = mine?.ratings[query.category];
  const scopes: RankingsScope[] = mine?.userId ? ['all', 'friends', ...(hasClub ? ['club' as const] : [])] : ['all'];
  const pages = data?.pagination;

  return (
    <div class="rk-page">
      <main class="papp">
        <div class="pintro">
          <h1 id="rk-h1">{t('rankings.h1')}</h1>
          <p class="muted small">{pages && t('rankings.total', { n: pages.total })}</p>
        </div>
        <div class="rk-filters">
          <div class="pchips" role="tablist">
            {CATEGORIES.map((c) => <button key={c} type="button" role="tab" class="pchip" aria-selected={c === query.category} onClick={() => go({ category: c })}>{t(`rankings.cat_${c}`)}</button>)}
          </div>
          <div class="pbar">
            <div class="ptabs" role="tablist">
              {scopes.map((s) => <button key={s} type="button" role="tab" class="ptab" aria-selected={s === query.scope} onClick={() => go({ scope: s })}>{t(`rankings.scope_${s}`)}</button>)}
            </div>
            <label class="psearch"><input type="search" maxLength={30} value={query.q} placeholder={t('rankings.search_ph')} aria-label={t('rankings.search_ph')}
              onInput={(e) => go({ q: e.currentTarget.value.slice(0, 30) })} /></label>
          </div>
        </div>
        {failed && <p class="pnote" role="alert">{t('rankings.error')}</p>}
        {players.length > 0 && (
          <section class="rk-arena" aria-labelledby="rk-h1">
            {podium.length > 0 && (
              <ol class="rk-pod" aria-label="Top 3">
                {podium.map((p) => (
                  <li key={p.userId} class={`rk-c rk-c--${p.rank}${p.userId === mine?.userId ? ' is-me' : ''}`}>
                    <div class="rk-who">
                      {p.rank === 1 && <i class="rk-crown" />}
                      <Avatar url={p.avatarUrl} name={p.displayName} />
                      <div class="rk-c__id"><Flag code={p.country} /><a class="rk-c__nm" href={profile(p)}>{p.displayName}</a></div>
                      <div class="rk-c__rt"><Rating p={p} /></div>
                      <div class={`rk-d num${deltaCls(p.delta7)}`}>{delta(p.delta7)}</div>
                    </div>
                    <div class="rk-step" aria-hidden="true">{p.rank}</div>
                  </li>
                ))}
              </ol>
            )}
            {rows.length > 0 && (
              <div class="ptbl-wrap" id="rk-wrap">
                <table class="ptbl">
                  <thead><tr>
                    <th scope="col">#</th><th scope="col">{t('rankings.col_player')}</th><th scope="col" class="num">{t('rankings.col_rating')}</th>
                    <th scope="col" class="num ptbl__delta">{t('rankings.col_delta')}</th><th scope="col" class="ptbl__club">{t('rankings.col_club')}</th>
                    <th scope="col" class="num ptbl__games">{t('rankings.col_games')}</th>
                  </tr></thead>
                  <tbody>
                    {rows.map((p) => (
                      <tr key={p.userId} class={p.userId === mine?.userId ? 'is-me' : ''}>
                        <td>{p.rank}</td>
                        <td><Avatar url={p.avatarUrl} name={p.displayName} small /><Flag code={p.country} /><a href={profile(p)}>{p.displayName}</a></td>
                        <td class="num"><Rating p={p} /></td>
                        <td class={`num ptbl__delta${deltaCls(p.delta7)}`}>{delta(p.delta7)}</td>
                        <td class="ptbl__club">{p.club ? <a href={`/c/${encodeURIComponent(p.club.slug)}`}>{p.club.name}</a> : '—'}</td>
                        <td class="num ptbl__games">{p.games}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        {data && !players.length && <p class="pnote">{emptyText(query, data.minGames)}</p>}
        {my && (
          <div class="rk-dock" role="status"><div class="rk-dock__in">
            {my.rank
              ? <><span class="rk-dock__st"><small class="rk-dock__lbl">{t('rankings.you')}</small> <b>#{my.rank}</b> <span class="rk-dock__of">/ {my.total}</span></span>{' '}
                  <span class="rk-dock__st rk-dock__st--r"><small class="rk-dock__lbl">{t('rankings.col_rating')}</small> <b>{my.rating}</b></span></>
              : <span class="rk-dock__m">{t('rankings.not_ranked', { games: my.games, min: mine!.minGames })}</span>}
          </div></div>
        )}
        {data && <p class="pnote">{t('rankings.footnote', { min: data.minGames })}</p>}
        {pages && pages.totalPages > 1 && (
          <div class="ppager">
            <button type="button" class="pbtn" disabled={pages.page <= 1} onClick={() => go({ page: pages.page - 1 })}>{t('rankings.prev')}</button>
            <span>{pages.page} / {pages.totalPages}</span>
            <button type="button" class="pbtn" disabled={pages.page >= pages.totalPages} onClick={() => go({ page: pages.page + 1 })}>{t('rankings.next')}</button>
          </div>
        )}
      </main>
    </div>
  );
}
