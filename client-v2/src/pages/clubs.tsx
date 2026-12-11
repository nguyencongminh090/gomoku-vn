/** clubs.tsx — /clubs: discover and create clubs (client/clubs.html + clubs.js). API: /api/clubs. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { navigate, clubPath } from '../router';
import { t } from '../i18n';
import { Crest, GenBanner, Rail, clubError, colorKey, useMine, type MineClub } from '../club-kit';
import { Icon, Link } from '../ui';
import { LangLink } from '../seed';

interface ClubRow { slug: string; name: string; color: string; tag?: string | null; avatarUrl?: string | null; members: number; avgRating?: number | null; description?: string; joinPolicy: string; rank?: number | null }
interface Page { clubs: ClubRow[]; pagination: { page: number; totalPages: number } }
const FEATURED = 3;

function Row({ c, joined }: { c: ClubRow; joined: boolean }) {
  return (
    <Link to={clubPath(c.slug)} class="prow" style={{ '--cc': `var(--club-${colorKey(c.color)})` }}>
      <Crest c={c} />
      <div class="prow__body">
        <div class="prow__t">{c.name}</div>
        <div class="prow__m prow__meta"><span>{t('clubs.members', { n: c.members })}</span>{c.avgRating ? <span>{t('clubs.avg', { n: c.avgRating })}</span> : null}</div>
        {c.description && <div class="prow__m prow__desc">{c.description}</div>}
      </div>
      <span class="cl-side">
        {c.rank ? <span class="pbadge">{t('clubs.rank_badge', { n: c.rank })}</span> : null}
        {c.joinPolicy !== 'open' && <span class="pbadge">{t('clubs.policy_invite_short')}</span>}
        {joined ? <span class="cl-pill">{t('clubs.joined')}</span> : <span class="cl-act">{t(c.joinPolicy === 'open' ? 'clubs.visit' : 'clubs.ask')}</span>}
      </span>
    </Link>
  );
}

function CreateForm({ onDone }: { onDone: (slug: string) => void }) {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [policy, setPolicy] = useState('open');
  const [err, setErr] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const submit = async (e: Event) => {
    e.preventDefault();
    setErr('');
    const res = await fetch('/api/clubs', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, description: desc, joinPolicy: policy }) });
    const body = await res.json().catch(() => null) as { slug?: string; code?: string; error?: string } | null;
    if (res.ok && body?.slug) { onDone(body.slug); return; }
    setErr(clubError(body));
    input.current?.focus();
  };
  return (
    <section class="ppanel" id="cl-create-panel">
      <h2 class="ph2">{t('clubs.create')}</h2>
      <form id="cl-form" class="pform" onSubmit={submit}>
        <label for="cl-name">{t('clubs.name')}</label>
        <input id="cl-name" ref={input} maxLength={30} required value={name} aria-invalid={err ? 'true' : undefined} aria-describedby={err ? 'cl-form-msg' : undefined} onInput={(e) => { setName(e.currentTarget.value); setErr(''); }} />
        <label for="cl-desc">{t('clubs.desc')}</label>
        <textarea id="cl-desc" maxLength={280} rows={2} placeholder={t('common.max_280')} value={desc} onInput={(e) => setDesc(e.currentTarget.value)} />
        <label for="cl-policy">{t('clubs.policy')}</label>
        <select id="cl-policy" value={policy} onChange={(e) => setPolicy(e.currentTarget.value)}>
          <option value="open">{t('clubs.policy_open')}</option>
          <option value="invite">{t('clubs.policy_invite')}</option>
        </select>
        <div class="pform__row">
          <button type="submit" class="pbtn pbtn--primary">{t('clubs.create_btn')}</button>
          <span id="cl-form-msg" class="pnote pnote--error" role="alert">{err && <><Icon name="ph-regular-warning" />{err}</>}</span>
        </div>
      </form>
    </section>
  );
}

export function Clubs() {
  const [mine, reloadMine] = useMine();
  const [tab, setTab] = useState<'discover' | 'mine'>('discover');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [status, setStatus] = useState('');
  const [create, setCreate] = useState(location.hash === '#create');
  const seq = useRef(0);
  void reloadMine;

  useEffect(() => {
    const id = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/clubs?page=${page}&q=${encodeURIComponent(q)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const d = await res.json() as Page;
        if (id !== seq.current) return;
        setData(d);
        setStatus(d.clubs.length ? '' : t('clubs.empty'));
      } catch { // #320: never leave a stale list under a new query
        if (id !== seq.current) return;
        setData(null);
        setStatus(t('clubs.error'));
      }
    }, q ? 250 : 0);
    return () => clearTimeout(timer);
  }, [q, page]);
  useEffect(() => {
    const onHash = () => { if (location.hash === '#create') setCreate(true); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const joined = new Set((mine ?? []).map((c) => c.slug));
  const clubs = data?.clubs ?? [];
  const showFeat = tab === 'discover' && page === 1 && !q && clubs.length >= FEATURED;
  const pg = data?.pagination;
  const tabs: Array<['discover' | 'mine', string]> = [['discover', t('clubs.tab_discover')]];
  if (mine) tabs.push(['mine', t('clubs.mine')]);
  const canCreate = !!mine;

  return (
    <main class="cl-hq cl-hq--dir" id="cl-app" role="main">
      <Rail mine={mine} active="discover" />
      <section class="cl-mid">
        <div class="cl-dir"><div class="cl-dir__in">
          <h1 class="cl-dir__title">{t('clubs.dir_title')}</h1>
          <p class="cl-lead">{t('clubs.dir_lead')}</p>
          {create && canCreate && <CreateForm onDone={(slug) => navigate(clubPath(slug))} />}
          {tab === 'discover' && (
            <label class="psearch"><Icon name="ph-regular-magnifying-glass" class="psearch__icon" />
              <input type="search" id="cl-q" maxLength={30} placeholder={t('clubs.search_ph')} aria-label={t('clubs.search_ph')} onInput={(e) => { setQ(e.currentTarget.value.trim()); setPage(1); }} /></label>
          )}
          <div class="cl-dir__bar">
            <div class="cl-chips" id="cl-tabs" role="tablist" aria-label={t('clubs.chip_filter')}>
              {tabs.map(([id, label]) => <button key={id} type="button" class="ptab" role="tab" data-tab={id} aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
            </div>
            {canCreate && <button type="button" class="pbtn" id="cl-create-toggle" aria-expanded={create} onClick={() => setCreate(!create)}><Icon name="ph-regular-plus-circle" /><span>{t('clubs.create_open')}</span></button>}
          </div>
          <p id="cl-status" class="pnote" role="status">{status}</p>
          {showFeat && (
            <div class="cl-feat" id="cl-feat" role="list" aria-label={t('clubs.featured')}>
              {clubs.slice(0, FEATURED).map((c, i) => (
                <Link key={c.slug} to={clubPath(c.slug)} class="cl-fc" style={{ '--cc': `var(--club-${colorKey(c.color)})`, '--i': String(i) }}>
                  <GenBanner slug={c.slug} color={c.color} />
                  <div class="cl-fc__in">
                    <h3 class="cl-fc__name"><Crest c={c} /><span class="cl-nm">{c.name}</span></h3>
                    <span class="cl-fc__meta">{t('clubs.members', { n: c.members })}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
          {tab === 'discover' && <div id="cl-list" class="cl-list">{clubs.map((c) => <Row key={c.slug} c={c} joined={joined.has(c.slug)} />)}</div>}
          {tab === 'mine' && (
            <div id="cl-mine" class="cl-list">
              {mine && mine.length ? mine.map((c: MineClub) => (
                <Link key={c.slug} to={clubPath(c.slug)} class="prow">
                  <Crest c={c} />
                  <div class="prow__body"><div class="prow__t">{c.name}</div><div class="prow__m">{t('clubs.members', { n: c.members })}</div></div>
                  <span class="cl-side"><span class="cl-pill">{t(`clubs.role_${c.role}`)}</span></span>
                </Link>
              )) : <p class="pnote">{t('clubs.no_mine')}</p>}
            </div>
          )}
          {tab === 'discover' && pg && pg.totalPages > 1 && (
            <div id="cl-pager" class="ppager">
              <button type="button" class="pbtn" disabled={pg.page <= 1} onClick={() => setPage(page - 1)}>{t('rankings.prev')}</button>
              <span>{pg.page} / {pg.totalPages}</span>
              <button type="button" class="pbtn" disabled={pg.page >= pg.totalPages} onClick={() => setPage(page + 1)}>{t('rankings.next')}</button>
            </div>
          )}
          {data && <LangLink to="/clubs" />}
        </div></div>
      </section>
    </main>
  );
}

export default Clubs;
