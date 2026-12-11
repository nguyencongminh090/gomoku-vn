/**
 * rankings.tsx — client/rankings.html as a route: same API, markup classes, URL parameters,
 * 5 s RK17 opening intro (once per session, skipped on input / reduced motion) and LÊN/XUỐNG mover ticker.
 * The ticker lives inside .rk-arena (below #rk-h1) so revealing it after data loads causes 0 CLS (#589).
 */
import '@v1/css/rankings.css';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { RankingCategory, RankingPlayer, RankingsMeResponse, RankingsResponse, RankingsScope } from '../../../server/contracts/rankings';
import { lang, t } from '../i18n';
import { markReady } from '../metrics';
import { navigate, route } from '../router';
import { me } from '../socket';
import { Avatar } from '../ui';
import { LangLink } from '../seed';

const CATEGORIES: RankingCategory[] = ['freestyle', 'standard', 'caro', 'renju'];
const NO_FLAG_GLYPHS = /Windows/.test(navigator.userAgent); // shows two letters there, like v1
const SEARCH_DEBOUNCE_MS = 250;
const INTRO_MS = 5000;
const INTRO_KEY = 'rk-intro';
const SKIP_EVENTS = ['pointerdown', 'wheel', 'keydown', 'touchstart'] as const;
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
  const name = regionLabel(cc, lang.value);
  return (
    <span class={`rk-flag${NO_FLAG_GLYPHS ? ' rk-flag--code' : ''}`} role="img" aria-label={name} title={name}>
      {NO_FLAG_GLYPHS ? cc : String.fromCodePoint(...[...cc].map((c) => 0x1F1A5 + c.charCodeAt(0)))}
    </span>
  );
}

function Rating({ p, at }: { p: RankingPlayer; at: number }) {
  return (
    <>
      <span class="rk-sr">{p.rating}</span>
      <span class="rk-flap" aria-hidden="true">
        {[...String(p.rating)].map((d, i) => <i key={i} class="rk-dg" data-v={d} data-at={String(at + i * 90)}>{d}</i>)}
      </span>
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

function introWanted(): boolean {
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    if (sessionStorage.getItem(INTRO_KEY) === '1') return false;
    sessionStorage.setItem(INTRO_KEY, '1');
  } catch {
    return false;
  }
  return true;
}

export default function Rankings() {
  const query = readQuery(route.value.query);
  const [data, setData] = useState<RankingsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [mine, setMine] = useState<RankingsMeResponse | null>(null);
  const [hasClub, setHasClub] = useState(false);
  const [settledFor, setSettledFor] = useState<string | null>(null);
  const [qInput, setQInput] = useState(query.q);
  const [introActive, setIntroActive] = useState(false);
  const qInputRef = useRef(qInput);
  qInputRef.current = qInput;

  const introRef = useRef<{ timer: number; raf: number; on: boolean; tried: boolean }>({ timer: 0, raf: 0, on: false, tried: false });
  const finishIntro = () => {
    const st = introRef.current;
    if (!st.on) return;
    st.on = false;
    clearTimeout(st.timer);
    cancelAnimationFrame(st.raf);
    document.documentElement.classList.remove('rk-intro');
    setIntroActive(false);
    for (const d of document.querySelectorAll<HTMLElement>('.rk-dg')) {
      if (d.dataset.v != null) d.textContent = d.dataset.v;
      d.classList.remove('is-flip');
      delete d.dataset.done;
    }
    for (const ev of SKIP_EVENTS) window.removeEventListener(ev, finishIntro, true);
  };

  useEffect(() => () => finishIntro(), []);

  const userId = me.value && !me.value.isGuest ? me.value.userId : null;
  const metaSettled = !userId || settledFor === userId;
  const scopes: RankingsScope[] = mine?.userId ? ['all', 'friends', ...(hasClub ? ['club' as const] : [])] : ['all'];
  const effectiveScope: RankingsScope = metaSettled && !scopes.includes(query.scope) ? 'all' : query.scope;
  const effectiveQuery: Query = effectiveScope === query.scope ? query : { ...query, scope: effectiveScope };
  const path = queryPath(effectiveQuery);
  const waitScope = query.scope === 'club' && !metaSettled;
  const queryRef = useRef(effectiveQuery);
  queryRef.current = effectiveQuery;

  const go = (patch: Partial<Query>) => {
    finishIntro();
    navigate(queryPath({ ...queryRef.current, page: 1, ...patch }), { replace: true });
  };

  useEffect(() => {
    if (query.q !== qInputRef.current.trim().slice(0, 30)) setQInput(query.q);
  }, [query.q]);

  useEffect(() => {
    const next = qInput.trim().slice(0, 30);
    if (next === query.q) return undefined;
    const id = setTimeout(() => go({ q: next }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [qInput, query.q]);

  useEffect(() => {
    if (metaSettled && effectiveScope !== query.scope) navigate(path, { replace: true });
  }, [metaSettled, effectiveScope, query.scope, path]);

  useEffect(() => {
    if (waitScope) return undefined;
    const ac = new AbortController();
    getJson<RankingsResponse>(`/api${path}`, ac.signal)
      .then((d) => { setData(d); setFailed(!d); }, (e) => { if (e.name !== 'AbortError') setFailed(true); });
    return () => ac.abort();
  }, [path, waitScope]);

  useEffect(() => {
    if (!data) return;
    markReady('rankings');
    const st = introRef.current;
    if (st.tried || !data.players.length || !introWanted()) return;
    st.tried = true;
    st.on = true;
    document.documentElement.classList.add('rk-intro');
    setIntroActive(true);
    const digits = [...document.querySelectorAll<HTMLElement>('.rk-dg')];
    const t0 = Date.now();
    let last = 0;
    const step = () => {
      const now = Date.now();
      const ms = now - t0;
      const roll = now - last > 60;
      if (roll) last = now;
      for (const d of digits) {
        if (d.dataset.done) continue;
        if (ms >= Number(d.dataset.at || 0)) {
          d.dataset.done = '1';
          if (d.dataset.v != null) d.textContent = d.dataset.v;
          d.classList.add('is-flip');
        } else if (roll) {
          d.textContent = String(Math.floor(Math.random() * 10));
        }
      }
      if (st.on && ms < INTRO_MS) st.raf = requestAnimationFrame(step);
    };
    st.raf = requestAnimationFrame(step);
    st.timer = window.setTimeout(finishIntro, INTRO_MS);
    for (const ev of SKIP_EVENTS) window.addEventListener(ev, finishIntro, true);
  }, [data]);

  useEffect(() => {
    setMine(null);
    setHasClub(false);
    setSettledFor(null);
    if (!userId) return undefined;
    const ac = new AbortController();
    let cancelled = false;
    Promise.all([
      getJson<RankingsMeResponse>('/api/rankings/me', ac.signal).then((d) => { if (!cancelled) setMine(d); }, () => {}),
      getJson<{ clubs?: unknown[] }>('/api/clubs/mine', ac.signal).then((d) => { if (!cancelled) setHasClub(!!d?.clubs?.length); }, () => {}),
    ]).then(() => { if (!cancelled) setSettledFor(userId); });
    return () => { cancelled = true; ac.abort(); };
  }, [userId]);

  const players = data?.players ?? [];
  const podium = effectiveQuery.q ? [] : players.filter((p) => p.rank <= 3);
  const rows = players.filter((p) => !podium.includes(p));
  const movers = useMemo(
    () => players.filter((p) => p.delta7).sort((a, b) => Math.abs(b.delta7) - Math.abs(a.delta7)).slice(0, 8),
    [players],
  );
  const my = mine?.ratings?.[effectiveQuery.category];
  const pages = data?.pagination;

  return (
    <div class="rk-page">
        {movers.length > 0 && (
          <div id="rk-tick" class="rk-tick" aria-hidden="true" data-testid="rk-ticker">
            <div class="rk-tick__in">
              {[0, 1].map((dup) => movers.map((p) => (
                <span key={`${dup}-${p.userId}`} class={`rk-tk ${p.delta7 > 0 ? 'up' : 'dn'}`}>
                  <span class="rk-tk__tag">{t(p.delta7 > 0 ? 'rankings.tick_up' : 'rankings.tick_down')}</span>
                  <b class="rk-tk__nm">{p.displayName}</b>
                  <span class="rk-tk__d">{delta(p.delta7)}</span>
                </span>
              )))}
            </div>
          </div>
        )}
      <main class="papp" role="main">
        <div class="pintro">
          <h1 id="rk-h1">{t('rankings.h1')}</h1>
          <p id="rk-total" class="muted small">{pages && t('rankings.total', { n: pages.total })}</p>
          <button type="button" id="rk-skip" class="rk-skip" hidden={!introActive} onClick={finishIntro}>{t('rankings.skip')}</button>
        </div>
        <div class="rk-filters">
          <div id="rk-tabs" class="pchips" role="tablist">
            {CATEGORIES.map((c) => <button key={c} type="button" role="tab" class="pchip" aria-selected={c === effectiveQuery.category} onClick={() => go({ category: c })}>{t(`rankings.cat_${c}`)}</button>)}
          </div>
          <div class="pbar">
            <div id="rk-scope" class="ptabs" role="tablist">
              {scopes.map((s) => <button key={s} type="button" role="tab" class="ptab" aria-selected={s === effectiveQuery.scope} onClick={() => go({ scope: s })}>{t(`rankings.scope_${s}`)}</button>)}
            </div>
            <label class="psearch">
              <svg class="icon psearch__icon" width="16" height="16" aria-hidden="true"><use href="/assets/icons/phosphor-sprite.svg#ph-regular-magnifying-glass" /></svg>
              <input type="search" id="rk-q" maxLength={30} value={qInput} placeholder={t('rankings.search_ph')} aria-label={t('rankings.search_ph')}
              onInput={(e) => setQInput(e.currentTarget.value.slice(0, 30))} /></label>
          </div>
        </div>
        {failed && <p class="pnote" role="alert">{t('rankings.error')}</p>}
        {players.length > 0 && (
          <section id="rk-arena" class="rk-arena" aria-labelledby="rk-h1">
            <div class="rk-spot" aria-hidden="true" />
            {podium.length > 0 && (
              <ol id="rk-pod" class="rk-pod" aria-label="Top 3">
                {podium.map((p) => (
                  <li key={p.userId} class={`rk-c rk-c--${p.rank}${p.userId === mine?.userId ? ' is-me' : ''}`}>
                    <div class="rk-who">
                      {p.rank === 1 && <i class="rk-crown" />}
                      <Avatar url={p.avatarUrl} name={p.displayName} />
                      <div class="rk-c__id"><Flag code={p.country} /><a class="rk-c__nm" href={profile(p)}>{p.displayName}</a></div>
                      <div class="rk-c__rt"><Rating p={p} at={3700 + (p.rank - 1) * 120} /></div>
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
                  <tbody id="rk-body">
                    {rows.map((p, idx) => {
                      const k = Math.min(idx, 17);
                      return (
                        <tr key={p.userId} style={{ '--i': String(k) } as any} class={p.userId === mine?.userId ? 'is-me' : ''}>
                          <td>{p.rank}</td>
                          <td><Avatar url={p.avatarUrl} name={p.displayName} small /><Flag code={p.country} /><a href={profile(p)}>{p.displayName}</a></td>
                          <td class="num"><Rating p={p} at={700 + k * 110} /></td>
                          <td class={`num ptbl__delta${deltaCls(p.delta7)}`}>{delta(p.delta7)}</td>
                          <td class="ptbl__club">{p.club ? <a href={`/c/${encodeURIComponent(p.club.slug)}`}>{p.club.name}</a> : '—'}</td>
                          <td class="num ptbl__games">{p.games}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        {data && !players.length && <p id="rk-empty" class="pnote">{emptyText(effectiveQuery, data.minGames)}</p>}
        <div id="rk-mine" class="rk-dock" role="status">
          {my && (
            <div class="rk-dock__in">
              {my.rank
                ? <><span class="rk-dock__st"><small class="rk-dock__lbl">{t('rankings.you')}</small> <b>#{my.rank}</b> <span class="rk-dock__of">/ {my.total}</span></span>{' '}
                    <span class="rk-dock__st rk-dock__st--r"><small class="rk-dock__lbl">{t('rankings.col_rating')}</small> <b>{my.rating}</b></span></>
                : <span class="rk-dock__m">{t('rankings.not_ranked', { games: my.games, min: mine!.minGames })}</span>}
            </div>
          )}
        </div>
        <p class="pnote" id="rk-footnote">{data && t('rankings.footnote', { min: data.minGames })}</p>
        <div id="rk-pager" class="ppager">
          {pages && pages.totalPages > 1 && (
            <>
              <button type="button" class="pbtn" disabled={pages.page <= 1} onClick={() => go({ page: pages.page - 1 })}>{t('rankings.prev')}</button>
              <span>{pages.page} / {pages.totalPages}</span>
              <button type="button" class="pbtn" disabled={pages.page >= pages.totalPages} onClick={() => go({ page: pages.page + 1 })}>{t('rankings.next')}</button>
            </>
          )}
        </div>
        {data && <LangLink to="/rankings" />}
      </main>
    </div>
  );
}
