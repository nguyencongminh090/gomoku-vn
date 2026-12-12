import './rankings.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ChallengeDialog } from '../challenge-dialog';
import { pushToast } from '../shell-store';
import { RankAvatar } from '../rank-avatar';
import type { RankingCategory, RankingPlayer, RankingsResponse, RankingsScope } from '../../../server/contracts/rankings';
import { lang, t } from '../i18n';
import { markReady } from '../metrics';
import { href, navigate, route } from '../router';
import { me } from '../socket';
import { Icon, Seg } from '../ui';

const CATEGORIES: RankingCategory[] = ['freestyle', 'standard', 'caro', 'renju'];
const NO_FLAG_GLYPHS = /Windows/.test(navigator.userAgent); // shows two letters there, like v1
const SEARCH_DEBOUNCE_MS = 250;
const regionNames = new Map<string, Intl.DisplayNames | null>();

function regionLabel(cc: string, locale: string): string {
  if (!regionNames.has(locale)) {
    try { regionNames.set(locale, new Intl.DisplayNames([locale], { type: 'region' })); }
    catch { regionNames.set(locale, null); }
  }
  try { return regionNames.get(locale)?.of(cc) ?? cc; } catch { return cc; }
}

interface Query { category: RankingCategory; scope: RankingsScope; page: number; q: string }

export function readQuery(p: URLSearchParams): Query {
  const c = p.get('category') as RankingCategory;
  const s = p.get('scope');
  return {
    category: CATEGORIES.includes(c) ? c : 'freestyle', scope: s === 'vn' || s === 'friends' || s === 'club' ? s : 'all',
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
  const name = regionLabel(cc, lang.value);
  return (
    <span class={`rk-flag${NO_FLAG_GLYPHS ? ' rk-flag--code' : ''}`} role="img" aria-label={name} title={name}>
      {NO_FLAG_GLYPHS ? cc : String.fromCodePoint(...[...cc].map((c) => 0x1F1A5 + c.charCodeAt(0)))}
    </span>
  );
}

function Change({ value }: { value: number }) {
  return <b class={value > 0 ? 'up' : value < 0 ? 'dn' : 'muted'}>{value > 0 ? '+' : ''}{value}</b>;
}

function Name({ p }: { p: RankingPlayer }) {
  return <a class="rk-name" href={href(`/u/${encodeURIComponent(p.username)}`)} title={p.displayName}>{p.displayName}</a>;
}

function Challenge({ p }: { p: RankingPlayer }) {
  if (!p.canChallenge) return null;
  return <button type="button" class="pbtn pbtn--sm rk-play" data-challenge={p.userId}
    aria-label={`${t('challenge.btn')} ${p.displayName}`} title={t('challenge.btn')}>
    <Icon name="ph-regular-boxing-glove" /><span>{t('challenge.btn')}</span>
  </button>;
}

function Search({ query }: { query: Query }) {
  const timer = useRef<number | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const path = queryPath(query);
  useEffect(() => {
    input.current!.value = query.q;
    return () => clearTimeout(timer.current);
  }, [path]);
  return <label class="psearch"><Icon class="psearch__icon" name="ph-regular-magnifying-glass" />
    <input ref={input} id="rk-q" type="search" defaultValue={query.q} maxLength={30} placeholder={t('rankings.search_ph')} aria-label={t('rankings.search_ph')}
      onInput={(e) => {
        clearTimeout(timer.current);
        const q = e.currentTarget.value.trim();
        if (q !== query.q) timer.current = window.setTimeout(() => navigate(queryPath({ ...query, q, page: 1 })), SEARCH_DEBOUNCE_MS);
      }} />
  </label>;
}

function Standing({ nearby, viewer, scope }: { nearby: RankingPlayer[]; viewer: string; scope: RankingsScope }) {
  const mine = nearby.find(p => p.userId === viewer);
  const above = nearby.find(p => p.rank === (mine?.rank ?? 0) - 1);
  const gap = above && mine ? above.rating - mine.rating : 0;
  const goal = !mine ? t(scope === 'vn' ? 'rankings.outside' : 'rankings.join')
    : mine.provisional && !above?.provisional ? t('rankings.finish')
    : !above ? t('rankings.lead')
    : t(gap ? 'rankings.gap' : 'rankings.tie', { n: gap, rank: above.rank });
  return <>
    <section id="rk-mine" class="ppanel" role="status">
      <div class="rk-stats">
        <div>{t('rankings.you')}<strong>{mine ? `#${mine.rank}` : '—'}</strong></div>
        {mine && <><div>{t('rankings.col_rating')}<strong>{mine.rating}</strong></div>
          <div>{t('rankings.col_delta')}<strong><Change value={mine.delta7} /></strong></div></>}
      </div>
      {mine?.provisional && <small class="rk-badge">{t('rankings.placement')}</small>}
      <p class="rk-goal"><Icon name="ph-regular-target" />{goal}</p>
    </section>
    {nearby.length > 1 && <ol class="ppanel rk-rivals" aria-label={t('rankings.you')}>
      {nearby.filter(p => p !== mine).map(p => <li key={p.userId}>
        <b>#{p.rank}</b><RankAvatar player={p} /><Name p={p} /><b>{p.rating}</b><Challenge p={p} />
      </li>)}
    </ol>}
  </>;
}

function Board({ data, viewer }: { data: RankingsResponse; viewer: string | null }) {
  const podium = data.players.filter(p => !data.q && !p.provisional && p.rank <= 3);
  const rows = data.players.filter(p => !podium.includes(p));
  const canPlay = rows.some(p => p.canChallenge);
  return <div class="rk-board">
    {podium.length > 0 && <ol id="rk-pod" aria-label={t('rankings.podium')}>
      {podium.map(p => <li key={p.userId} class={`ppanel rk-medal rk-medal--${p.rank}`}>
        <b class="rk-place"><Icon name={p.rank === 1 ? 'ph-regular-crown-simple' : 'ph-regular-medal'} />{p.rank}</b>
        <RankAvatar player={p} small={false} />
        <div class="rk-id"><Flag code={p.country} /><Name p={p} /></div>
        <div class="rk-score"><strong>{p.rating}</strong><span title={t('rankings.col_delta')}><Change value={p.delta7} /></span></div>
        <Challenge p={p} />
      </li>)}
    </ol>}
    {rows.length > 0 && <div class="ptbl-wrap" id="rk-wrap">
      <table class="ptbl"><thead><tr>
        <th scope="col">#</th><th scope="col">{t('rankings.col_player')}</th>
        <th scope="col" class="num">{t('rankings.col_rating')}</th>
        <th scope="col" class="num ptbl__delta">{t('rankings.col_delta')}</th>
        <th scope="col" class="ptbl__club">{t('rankings.col_club')}</th>
        <th scope="col" class="num ptbl__games">{t('rankings.col_games')}</th>
        {canPlay && <th scope="col" aria-label={t('challenge.btn')} />}
      </tr></thead>
      <tbody>{rows.map(p => <tr key={p.userId} class={p.userId === viewer ? 'is-me' : ''}>
        <td>{p.rank}</td>
        <td><div class="rk-id"><RankAvatar player={p} /><Flag code={p.country} />
          <div class="rk-player"><Name p={p} />{p.provisional && <small class="rk-badge">{t('rankings.placement')}</small>}</div>
        </div></td>
        <td class="num"><b>{p.rating}</b></td>
        <td class="num ptbl__delta"><Change value={p.delta7} /></td>
        <td class="ptbl__club">{p.club ? <a href={href(`/c/${encodeURIComponent(p.club.slug)}`)}>{p.club.name}</a> : '—'}</td>
        <td class="num ptbl__games">{p.games}</td>
        {canPlay && <td><Challenge p={p} /></td>}
      </tr>)}</tbody></table>
    </div>}
    {!data.players.length && <p class="pnote" role="status">{data.q ? t('rankings.no_match', { q: data.q })
      : t(data.scope === 'all' ? 'rankings.empty' : `rankings.${data.scope}_empty`, { min: data.minGames })}</p>}
  </div>;
}

export default function Rankings() {
  const query = readQuery(route.value.query);
  const viewer = me.value && !me.value.isGuest ? me.value.userId : null;
  const [club, setClub] = useState<{ id: string; member: boolean } | null>(null);
  const [result, setResult] = useState<{ key: string; data: RankingsResponse | null }>();
  const [target, setTarget] = useState<RankingPlayer | null>(null);
  const checking = viewer && club?.id !== viewer;
  const scopes: RankingsScope[] = ['all', 'vn'];
  if (viewer) {
    scopes.push('friends');
    if (club?.id === viewer && club.member) scopes.push('club');
  }
  const waiting = !!checking && query.scope === 'club';
  const path = queryPath(scopes.includes(query.scope) ? query : { ...query, scope: 'all' });
  const key = JSON.stringify([path, viewer]);
  const data = result?.key === key ? result.data : undefined;
  const go = (patch: Partial<Query>) => navigate(queryPath({ ...query, page: 1, ...patch }));

  useEffect(() => {
    if (!viewer) return;
    const ac = new AbortController();
    getJson<{ clubs?: unknown[] }>('/api/clubs/mine', ac.signal).catch(() => null).then(d => {
      if (!ac.signal.aborted) setClub({ id: viewer, member: !!d?.clubs?.length });
    });
    return () => ac.abort();
  }, [viewer]);

  useEffect(() => {
    if (waiting) return;
    if (path !== queryPath(query)) navigate(path, { replace: true });
    const ac = new AbortController();
    getJson<RankingsResponse>(`/api${path}&context=1`, ac.signal).catch(() => null).then(data => {
      if (!ac.signal.aborted) setResult({ key, data });
    });
    return () => ac.abort();
  }, [key, waiting]);

  useEffect(() => { if (data) markReady('rankings'); }, [data]);
  const pages = data?.pagination;
  return <div class="rk-page" onClick={e => {
    const id = (e.target as Element).closest<HTMLElement>('[data-challenge]')?.dataset.challenge;
    if (!id || !data) return;
    const p = data.players.find(p => p.userId === id) ?? data.nearby?.find(p => p.userId === id);
    if (p?.canChallenge) setTarget(p);
  }}>
    <main class="papp">
      <div class="pintro"><h1 id="rk-h1">{t('rankings.h1')}</h1>
        <p class="muted small">{pages && t('rankings.total', { n: pages.total })}</p></div>
      <div class="rk-filters">
        <Seg label={t('rankings.rule')} active={query.category} options={CATEGORIES.map(c => [c, t(`rankings.cat_${c}`)])}
          onPick={category => go({ category: category as RankingCategory })} />
        <select class="ui-select" id="rk-scope" aria-label={t('rankings.scope')} value={query.scope}
          onChange={e => go({ scope: e.currentTarget.value as RankingsScope })}>
          {scopes.map(s => <option key={s} value={s}>{t(`rankings.scope_${s}`)}</option>)}
        </select>
        <Search query={query} />
      </div>
      {data === null && <p class="pnote" role="alert">{t('rankings.error')}</p>}
      {data === undefined && <p class="rk-loading" role="status">{t('rankings.loading')}</p>}
      {data && <div class="rk-grid">
        <aside>
          {viewer && <Standing nearby={data.nearby ?? []} viewer={viewer} scope={query.scope} />}
          <section class="ppanel rk-week">
            <h2 class="ph2"><Icon name="ph-regular-arrow-up" />{t('rankings.movers')}</h2>
            {data.movers?.length ? <ol>{data.movers.map(p => <li key={p.userId}>
              <RankAvatar player={p} /><Name p={p} /><Change value={p.delta7} />
            </li>)}</ol> : <p class="pnote">{t('rankings.quiet')}</p>}
          </section>
          <p class="pnote rk-policy">{t('rankings.policy')}</p>
        </aside>
        <div class="rk-results">
          <Board data={data} viewer={viewer} />
          {pages && pages.totalPages > 1 && <div class="ppager">
            <button type="button" class="pbtn" disabled={pages.page <= 1} onClick={() => go({ page: pages.page - 1 })}>{t('rankings.prev')}</button>
            <span>{pages.page} / {pages.totalPages}</span>
            <button type="button" class="pbtn" disabled={pages.page >= pages.totalPages} onClick={() => go({ page: pages.page + 1 })}>{t('rankings.next')}</button>
          </div>}
        </div>
      </div>}
      {target && <ChallengeDialog to={target} initialRule={query.category} onClose={() => setTarget(null)} onSent={() => pushToast({ kind: 'info', text: t('challenge.sent') })} />}
    </main>
  </div>;
}
