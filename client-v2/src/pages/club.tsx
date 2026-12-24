/**
 * club.tsx — /c/<slug>: one club (client/club.html + club.js). Channels (#ch=<name>): chat, events, tournaments, board,
 * members, and for staff requests / settings / log. The chat (club-chat.tsx) and the calendar (club-calendar.tsx) are REST
 * polling like v1 (a second socket would evict the lobby's).
 */
import '@shared/js/avatar-crop.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ChallengeDialog } from '../challenge-dialog';
import { Events } from '../club-calendar';
import { Chat, type Act } from '../club-chat';
import { Crest, COLOR_KEYS, GenBanner, Rail, clubError, colorKey, useMine } from '../club-kit';
import { P, fmtWhen, ic, type ChatSet, type ClubData, type HistoryRow, type Person } from '../club-util';
import { lang, t } from '../i18n';
import { confirmDialog } from '../confirm-dialog';
import { clubPath, navigate, profilePath, route, tournamentPath } from '../router';
import { me } from '../socket';
import { Avatar, Button, Link } from '../ui';

const CATEGORIES = ['freestyle', 'standard', 'caro', 'renju'];
const CHANNELS = ['chat', 'events', 'tournaments', 'board', 'members'];
const STAFF_CHANNELS = ['requests', 'settings', 'log'];
const ALL = [...CHANNELS, ...STAFF_CHANNELS];
const ICONS: Record<string, string> = { chat: 'chat-circle', events: 'calendar', tournaments: 'flag-checkered', board: 'ranking', members: 'users-three', requests: 'user-plus', settings: 'gear-six', log: 'list-dashes' };
const TAB_ALIAS: Record<string, string | null> = { overview: null, manage: 'requests' };
const MEMBERS_PANE_MAX = 50;
function channelFromHash(staff: boolean): string {
  const m = /(?:^|[#&])(ch|tab)=([a-z]+)/.exec(location.hash);
  let name: string | null = m ? (m[1] === 'tab' ? (m[2]! in TAB_ALIAS ? TAB_ALIAS[m[2]!]! : m[2]!) : m[2]!) : null;
  if (name && STAFF_CHANNELS.includes(name) && !staff) name = null;
  return name && ALL.includes(name) ? name : 'chat';
}

function UserRow({ u, meta, children }: { u: Person; meta?: string; children?: preact.ComponentChildren }) {
  return (
    <div class="prow">
      <Link to={profilePath(u.username)} class="prow__body">
        <div class="prow__t">{u.displayName}</div>
        {meta && <div class="prow__m prow__meta"><span>{meta}</span></div>}
      </Link>
      {children}
    </div>
  );
}

function PersonAv({ m, cls }: { m: { displayName: string; frameTier?: number; avatarUrl?: string | null }; cls: string }) {
  return <Avatar cls={cls} frameTier={m.frameTier} url={m.avatarUrl ?? null} name={m.displayName} />;
}

export function Club() {
  const slug = route.value.query.get('slug') ?? '';
  const base = `/api/clubs/${encodeURIComponent(slug)}`;
  const [mine, reloadMine] = useMine();
  const [club, setClub] = useState<ClubData | null>(null);
  const [status, setStatus] = useState('');
  const [msg, setMsg] = useState('');
  const [category, setCategory] = useState('freestyle');
  const [ch, setCh] = useState(() => channelFromHash(false));
  const [challenge, setChallenge] = useState<Person | null>(null);
  const [latestOther, setLatestOther] = useState(0);
  const peek = useRef(0);
  const cat = useRef(category);
  cat.current = category;

  // = v1 syncKeyboard: an open on-screen keyboard (not pinch-zoom) folds the club chrome so stream, popup and input fit.
  const [kb, setKb] = useState({ height: 0, open: false });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const sync = () => setKb({ height: vv.height, open: vv.height * (vv.scale || 1) < 0.75 * window.innerHeight });
    vv.addEventListener('resize', sync);
    return () => vv.removeEventListener('resize', sync);
  }, []);
  const hq = kb.open ? 'cl-hq is-kbd' : 'cl-hq';

  const role = club?.myRole ?? null;
  const member = !!club && P.isMember(role);
  const staff = !!club && P.isStaff(role);

  const load = async (): Promise<void> => {
    try {
      const res = await fetch(`${base}?category=${cat.current}`, { credentials: 'same-origin' });
      if (res.status === 404) { setClub(null); setStatus(t('clubs.not_found')); return; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const c = await res.json() as ClubData;
      setStatus('');
      setClub(c);
      document.title = t('seo.title_club', { name: c.name });
    } catch { setStatus(t('clubs.error')); }
  };
  useEffect(() => { setClub(null); void load(); }, [slug, category, me.value?.userId]);
  useEffect(() => { setCh(channelFromHash(staff)); }, [staff]);
  useEffect(() => {
    const onHash = () => setCh(channelFromHash(staff));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [staff]);
  const SEEN = `gvn_club_seen_${slug}`;
  const seen = (): number => { try { return Number(localStorage.getItem(SEEN)) || 0; } catch { return 0; } };
  // Unread dot (B447): last-seen id per club on this device. First visit: history is not "unread" (written even when 0).
  useEffect(() => {
    if (!club || club.lastMessageId === undefined) return;
    try { if (localStorage.getItem(SEEN) === null) localStorage.setItem(SEEN, String(club.lastMessageId)); } catch { /* no storage */ }
    peek.current = Math.max(peek.current, club.lastMessageId);
    setLatestOther((n) => Math.max(n, club.lastMessageId!));
  }, [club?.lastMessageId, slug]);
  useEffect(() => { peek.current = 0; setLatestOther(0); }, [slug]);
  useEffect(() => {
    if (!member || !club?.chat?.unreadDot || ch === 'chat') return;
    const id = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`${base}/messages?after=${peek.current}`, { credentials: 'same-origin' });
        if (!res.ok) return;
        const list = ((await res.json()) as { messages?: Array<{ id: number; mine?: boolean }> }).messages ?? [];
        for (const m of list) { if (m.id > peek.current) peek.current = m.id; if (!m.mine) setLatestOther((n) => Math.max(n, m.id)); }
      } catch { /* next poll retries */ }
    }, 8000);
    return () => clearInterval(id);
  }, [member, club?.chat?.unreadDot, ch, slug]);
  const unread = member && !!club?.chat?.unreadDot && ch !== 'chat' && latestOther > seen();
  const show = (name: string) => { if (channelFromHash(staff) !== name) history.replaceState(null, '', `${location.pathname}${location.search}#ch=${name}`); setCh(name); setMsg(''); };

  /** v1 act(): one call, the error text beside the page. Resolves to the reply body or null. */
  const act = async (method: string, path: string, body?: unknown, confirmKey?: string, onError?: (text: string) => void): Promise<Record<string, any> | null> => {
    if (confirmKey && !(await confirmDialog({ message: t(confirmKey) }))) return null;
    const res = await fetch(base + path, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 401) { navigate('/login'); return null; }
    const data = await res.json().catch(() => null);
    const error = res.ok ? '' : clubError(data);
    setMsg(error);
    if (error) onError?.(error); // for a modal that covers the page message
    return res.ok ? (data ?? {}) : null;
  };
  const actLoad = async (...args: Parameters<typeof act>) => { const r = await act(...args); if (r) { await load(); reloadMine(); } return r; };

  if (!club) {
    return (
      <main class={hq} id="cb-app" role="main">
        <Rail mine={mine} active={slug} />
        <p id="cb-status" class="pnote cl-status" role="status">{status}</p>
      </main>
    );
  }
  const pendingN = staff ? (club.pending ?? []).length : 0;
  const visible = [...CHANNELS, ...(staff ? STAFF_CHANNELS : [])];
  const channel = visible.includes(ch) ? ch : 'chat';
  const copyLink = async () => {
    const url = `${location.origin}/c/${encodeURIComponent(slug)}`;
    try { await navigator.clipboard.writeText(url); setMsg(t('clubs.link_copied')); } catch { setMsg(url); }
  };
  const meRow = club.leaderboard.find((m) => m.mine);

  return (
    <main class={hq} id="cb-app" role="main" data-ch={channel} style={{ '--cc': `var(--club-${colorKey(club.color)})` }}>
      <Rail mine={mine} active={club.slug} current={club} />
      <p id="cb-status" class="pnote cl-status" role="status">{status}</p>
      <div id="cb-content" class="cl-content">
        <aside class="cl-chan">
          <div class="cl-banner">
            {club.bannerUrl ? <div class="cl-banner__img" id="cb-banner" style={{ backgroundImage: `url("${club.bannerUrl}")` }} /> : <span id="cb-banner-gen" class="cl-banner__gen"><GenBanner slug={club.slug} color={club.color} /></span>}
            <h1 class="cl-banner__name"><span id="cb-name" class="cl-nm">{club.name}</span><small id="cb-count">{t('clubs.members', { n: club.members })}</small></h1>
          </div>
          <nav class="cl-chans" id="cb-channels" aria-label={t('clubs.ch_nav')} onKeyDown={(e) => {
            const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
            if (!d) return;
            e.preventDefault();
            const at = visible.indexOf((document.activeElement as HTMLElement | null)?.dataset?.ch ?? channel);
            (document.getElementById(`cb-ch-${visible[(at + d + visible.length) % visible.length]}`) as HTMLElement | null)?.focus();
          }}>
            <div class="cl-grp">{t('clubs.ch_group')}</div>
            {CHANNELS.map((n) => <ChBtn key={n} n={n} on={channel === n} count={n === 'events' ? club.events.length : 0} dot={n === 'chat' && unread} onPick={show} />)}
            {staff && <div class="cl-grp" id="cb-staff-grp">{t('clubs.manage')}</div>}
            {staff && STAFF_CHANNELS.map((n) => <ChBtn key={n} n={n} on={channel === n} count={n === 'requests' ? pendingN : 0} onPick={show} />)}
          </nav>
          {meRow && member && (
            <div class="cl-me" id="cb-me">
              <span id="cb-me-av"><PersonAv m={meRow} cls="cl-av36" /></span>
              <span class="cl-me__x"><b id="cb-me-name" class="cl-nm">{meRow.displayName}</b><small id="cb-me-sub" class="cl-nm">{meRow.rating == null ? t(`clubs.role_${meRow.role}`) : t('clubs.my_rank', { n: meRow.rank })}</small></span>
              {role !== 'owner' && <button type="button" class="cl-ib" id="cb-leave" aria-label={t('clubs.leave')} title={t('clubs.leave')} onClick={async () => { if (await act('POST', '/leave', undefined, 'clubs.confirm_leave')) { await load(); reloadMine(); } }}>{ic('sign-out')}</button>}
            </div>
          )}
        </aside>
        <section class="cl-mid" aria-labelledby="cb-head-title">
          <header class="cl-head">
            <span id="cb-head-icon" class="cl-head__icon">{ic(ICONS[channel]!)}</span>
            <h2 id="cb-head-title" class="cl-head__title cl-nm">{t(`clubs.ch_${channel}`)}</h2>
            <span id="cb-head-sub" class="cl-head__sub cl-nm">{t(`clubs.chsub_${channel}`)}</span>
            <button type="button" class="cl-ib" id="cb-copy" aria-label={t('clubs.copy_link')} title={t('clubs.copy_link')} onClick={copyLink}>{ic('copy')}</button>
          </header>
          <p id="cb-msg" class="cl-msg" role="status">{msg}</p>
          {channel === 'chat' && (member ? <Chat vvHeight={kb.height} club={club} slug={slug} base={base} act={act} load={load} setMsg={setMsg} onEvents={() => show('events')} onNewest={(id) => setLatestOther((n) => Math.max(n, id))} /> : <Gate club={club} act={actLoad} />)}
          {channel === 'events' && <Events club={club} base={base} member={member} staff={staff} act={act} load={load} />}
          {channel === 'tournaments' && (
            <section class="cl-panel cl-page" id="cb-panel-tournaments">
              {staff && <div class="pform__row cl-page__top"><Button variant="primary" id="cb-tournament-new" onClick={() => { try { sessionStorage.setItem('gvn_club_tournament', slug); } catch { /* no storage */ } navigate('/tournaments'); }}>{t('clubs.tournament_new')}</Button></div>}
              <div id="cb-tournaments" class="prows prows--tickets">
                {club.tournaments.length ? club.tournaments.map((x) => {
                  const when = new Date(x.startedAt || x.createdAt).toLocaleDateString(lang.value);
                  const meta = x.format === 'team'
                    ? ['Đấu đội CLB', t(`clubs.tstatus_${x.status}`), x.teams?.length === 2 ? `${x.teams[0]!.name} đấu ${x.teams[1]!.name}` : `${x.teams?.length || 0}/2 hội nhóm`, when]
                    : [t(`clubs.tstatus_${x.status}`), `${x.players} ${t('clubs.tplayers')}`, when];
                  return <Link key={x.id} class="prow" to={tournamentPath(x.id)}><div class="prow__body"><div class="prow__t">{x.name}</div><div class="prow__m prow__meta">{meta.map((s, i) => <span key={i}>{s}</span>)}</div></div></Link>;
                }) : <p class="pnote">{t('clubs.no_tournaments')}</p>}
              </div>
            </section>
          )}
          {channel === 'board' && <Board club={club} member={member} base={base} category={category} setCategory={setCategory} />}
          {channel === 'members' && <Roster club={club} role={role} staff={staff} member={member} act={actLoad} setMsg={setMsg} onChallenge={setChallenge} />}
          {channel === 'requests' && staff && <Requests club={club} act={actLoad} base={base} setMsg={setMsg} />}
          {channel === 'settings' && staff && <Settings club={club} role={role} act={actLoad} setMsg={setMsg} base={base} onDelete={async () => { if (await act('DELETE', '', undefined, 'clubs.confirm_delete')) { reloadMine(); navigate('/clubs'); } }} />}
          {channel === 'log' && staff && <Log club={club} />}
        </section>
        <aside class="cl-mem" id="cb-mem" aria-label={t('clubs.ch_members_label')}>
          {pendingN > 0 && (
            <div id="cb-mem-pending">
              <div class="cl-grp"><span>{t('clubs.role_pending')}</span><span class="cl-count" id="cb-mem-pending-n">{pendingN}</span></div>
              {(club.pending ?? []).map((p) => <PaneRow key={p.username} m={p}>
                <button type="button" class="cl-ib cl-ib--ring" aria-label={t('clubs.approve')} title={t('clubs.approve')} onClick={() => actLoad('POST', `/members/${encodeURIComponent(p.username)}/approve`)}>{ic('check')}</button>
                <button type="button" class="cl-ib cl-ib--ring" aria-label={t('clubs.reject')} title={t('clubs.reject')} onClick={() => actLoad('DELETE', `/members/${encodeURIComponent(p.username)}`)}>{ic('x')}</button>
              </PaneRow>)}
            </div>
          )}
          <MembersPane club={club} onMore={() => show('members')} />
        </aside>
      </div>
      {challenge && <ChallengeDialog to={{ username: challenge.username, displayName: challenge.displayName }} onSent={() => setChallenge(null)} onClose={() => setChallenge(null)} />}
    </main>
  );
}

function ChBtn({ n, on, count, dot, onPick }: { n: string; on: boolean; count: number; dot?: boolean; onPick: (n: string) => void }) {
  return (
    <button type="button" class={`cl-ch${on ? ' is-on' : ''}`} id={`cb-ch-${n}`} data-ch={n} aria-current={on ? 'true' : undefined} onClick={() => onPick(n)}>
      {ic(ICONS[n]!)}<span class="cl-nm">{t(`clubs.ch_${n}`)}</span>
      {dot && <span class="cl-dot" id="cb-chat-unread"><span class="cl-sr">{t('clubs.chat_unread')}</span></span>}
      {count > 0 && <span class="cl-count" id={n === 'events' ? 'cb-events-count' : 'cb-pending-count'}>{count}</span>}
    </button>
  );
}

function PaneRow({ m, sub, children }: { m: Person; sub?: string; children?: preact.ComponentChildren }) {
  return (
    <div class="cl-u">
      <Link to={profilePath(m.username)} class="cl-u__link"><PersonAv m={m} cls="cl-av36" /><span class="cl-u__x"><b class="cl-nm">{m.displayName}</b>{sub && <small class="cl-nm">{sub}</small>}</span></Link>
      {children}
    </div>
  );
}

function MembersPane({ club, onMore }: { club: ClubData; onMore: () => void }) {
  const staff = club.leaderboard.filter((m) => m.role !== 'member');
  const plain = club.leaderboard.filter((m) => m.role === 'member');
  return (
    <>
      <div class="cl-grp"><span>{t('profile.members_admin')}</span><span class="cl-count" id="cb-staff-n">{staff.length}</span></div>
      <div id="cb-staff">{staff.map((m) => <PaneRow key={m.username} m={m} sub={t(`clubs.role_${m.role}`)} />)}</div>
      <div class="cl-grp"><span>{t('clubs.role_member_plural')}</span><span class="cl-count" id="cb-plain-n">{plain.length}</span></div>
      <div id="cb-plain">{plain.slice(0, MEMBERS_PANE_MAX).map((m) => <PaneRow key={m.username} m={m} sub={m.rating == null ? t('clubs.unrated') : t('clubs.rating_n', { n: m.rating })} />)}</div>
      {plain.length > MEMBERS_PANE_MAX && <Button small class="cl-mem__more" id="cb-mem-more" onClick={onMore}>{t('clubs.members_all', { n: plain.length })}</Button>}
    </>
  );
}

/** Visitor / invited / pending: crest, name, description, three numbers and the one primary. */
function Gate({ club, act }: { club: ClubData; act: (m: string, p: string) => Promise<unknown> }) {
  const r = club.myRole;
  const stats: Array<[string, string]> = [['clubs.members_stat', String(club.members)], ['clubs.avg_stat', club.avgRating ? String(club.avgRating) : '—'], ['clubs.rank_stat', club.rank ? `#${club.rank}` : '—']];
  return (
    <section class="cl-panel cl-panel--chat" id="cb-panel-chat">
      <div id="cb-gate" class="cl-gate-wrap">
        <div class="cl-skel" aria-hidden="true"><div class="cl-skel__pin" /><div class="cl-skel__row"><i /><span><b /><em /></span></div><div class="cl-skel__row"><i /><span><b /><em class="is-long" /></span></div><div class="cl-skel__card" /></div>
        <div class="cl-gate">
          <span id="cb-avatar"><Crest c={club} cls="cl-crest--xl" /></span>
          <h2 id="cb-gate-name" class="cl-gate__name">{club.name}</h2>
          {club.description && <p id="cb-desc" class="cl-gate__desc">{club.description}</p>}
          <dl class="cl-kv" id="cb-stats">{stats.map(([k, v]) => <div key={k}><dd>{v}</dd><dt>{t(k)}</dt></div>)}</dl>
          <span class="pbadge" id="cb-policy-badge">{t(club.joinPolicy === 'open' ? 'clubs.policy_open_short' : 'clubs.policy_invite_short')}</span>
          <div class="cl-gate__act">
            {!r && <Button variant="primary" class="cl-gate__join" id="cb-join" onClick={() => act('POST', '/join')}>{t(club.invited ? 'clubs.accept_invite' : club.joinPolicy === 'open' ? 'clubs.join' : 'clubs.request')}</Button>}
            {r === 'pending' && <><p id="cb-pending-note" class="pnote">{t('clubs.pending_note')}</p><Button id="cb-cancel" onClick={() => act('POST', '/leave')}>{t('clubs.cancel_request')}</Button></>}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── board ──────────────────────────────────────────────────────────────────

function Board({ club, member, base, category, setCategory }: { club: ClubData; member: boolean; base: string; category: string; setCategory: (c: string) => void }) {
  const [weekly, setWeekly] = useState(false);
  const [act, setAct] = useState<{ activity: Array<Person & { games: number }>; recent: Array<{ black: string; white: string; result: string; endedAt: string }> } | 'error' | null>(null);
  useEffect(() => {
    if (!member) { setAct(null); return; }
    let live = true;
    fetch(`${base}/activity`, { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('x')))).then((d) => { if (live) setAct(d); }).catch(() => { if (live) setAct('error'); });
    return () => { live = false; };
  }, [base, member]);
  const rated = club.leaderboard.filter((m) => m.rating != null).length;
  const rows = club.weekly ?? [];
  return (
    <section class="cl-panel cl-page" id="cb-panel-board">
      <p class="pnote" id="cb-rating-summary">{club.avgRating == null ? 'Chưa đủ thành viên xếp hạng để tính điểm trung bình.' : `Điểm trung bình của nhóm là ${club.avgRating} từ ${rated} thành viên đã xếp hạng${club.rank ? `, hạng #${club.rank}` : ''}.`}</p>
      <div id="cb-tabs" class="pchips" role="tablist">
        {CATEGORIES.map((c) => <button key={c} type="button" class="pchip" role="tab" aria-selected={!weekly && category === c} onClick={() => { setWeekly(false); setCategory(c); }}>{t(`rankings.cat_${c}`)}</button>)}
        <button type="button" class="pchip" role="tab" aria-selected={weekly} onClick={() => setWeekly(true)}>{t('clubs.board_week')}</button>
      </div>
      {weekly ? (rows.length ? (
        <div class="ptbl-wrap" id="cb-weekly-wrap"><table class="ptbl"><thead><tr><th scope="col">#</th><th scope="col">{t('rankings.col_player')}</th><th scope="col" class="num">{t('clubs.col_wins')}</th><th scope="col" class="num">{t('clubs.col_played')}</th></tr></thead>
          <tbody id="cb-weekly-body">{rows.map((m) => <tr key={m.username}><td>{m.rank}</td><td><PersonAv m={m} cls="pav--sm" /><Link to={profilePath(m.username)}>{m.displayName}</Link></td><td class="num">{m.wins}</td><td class="num">{m.played}</td></tr>)}</tbody></table></div>
      ) : <p id="cb-weekly-empty" class="pnote">{t('clubs.weekly_empty')}</p>) : (
        <div class="ptbl-wrap" id="cb-board-wrap"><table class="ptbl"><thead><tr><th scope="col">#</th><th scope="col">{t('rankings.col_player')}</th><th scope="col" class="num">{t('rankings.col_rating')}</th></tr></thead>
          <tbody id="cb-body">{club.leaderboard.map((m) => <tr key={m.username}><td>{m.rank}</td><td><PersonAv m={m} cls="pav--sm" /><Link to={profilePath(m.username)}>{m.displayName}</Link></td><td class="num">{m.rating == null ? '—' : m.rating}</td></tr>)}</tbody></table></div>
      )}
      {member && (
        <section class="cl-card" id="cb-activity">
          <h3 class="cl-h3">Hoạt động trong 7 ngày</h3>
          <div id="cb-activity-list" class="prows prows--tickets">
            {act === 'error' ? t('clubs.error') : act?.activity?.length ? act.activity.map((p) => <UserRow key={p.username} u={p} meta={`${p.games} ván trong tuần`} />) : <p class="pnote">Chưa có ván trong tuần.</p>}
          </div>
          <h3 class="cl-h3">Ván gần đây giữa các thành viên</h3>
          <div id="cb-recent" class="prows prows--tickets">
            {act && act !== 'error' && (act.recent?.length ? act.recent.map((g, i) => (
              <div key={i} class="prow"><div class="prow__body"><div class="prow__t">{g.black} – {g.white}</div><div class="prow__m prow__meta"><span>{g.result === 'DRAW' ? 'Hòa' : `${g.result === 'BLACK' ? g.black : g.white} thắng`}</span><span>{fmtWhen(g.endedAt)}</span></div></div></div>
            )) : <p class="pnote">Chưa có ván nội bộ.</p>)}
          </div>
        </section>
      )}
    </section>
  );
}

// ── members (roster + moderation) ───────────────────────────────────────────

function Roster({ club, role, staff, member, act, setMsg, onChallenge }: { club: ClubData; role: string | null; staff: boolean; member: boolean; act: Act; setMsg: (s: string) => void; onChallenge: (p: Person) => void }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState('rank');
  const [picked, setPicked] = useState<string[]>([]);
  const [bulk, setBulk] = useState('mute');
  const [minutes, setMinutes] = useState(60);
  const needle = q.trim().toLocaleLowerCase('vi');
  const list = club.leaderboard.filter((m) => (!filter || filter === m.role) && `${m.username} ${m.displayName}`.toLocaleLowerCase('vi').includes(needle));
  if (sort === 'name') list.sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi'));
  const enc = encodeURIComponent;
  const apply = async (e: Event) => {
    e.preventDefault();
    if (!picked.length) { setMsg('Chọn ít nhất một thành viên.'); return; }
    if (!(await confirmDialog({ message: t('clubs.confirm_bulk', { names: picked.join(', ') }) }))) return;
    if (await act('POST', '/moderation', { action: bulk, usernames: picked, minutes })) setPicked([]);
  };
  return (
    <section class="cl-panel cl-page" id="cb-panel-members">
      <div class="cl-filter">
        <label class="psearch">{ic('magnifying-glass')}<input id="cb-member-search" type="search" placeholder="Tìm thành viên" aria-label="Tìm thành viên" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <div class="pform"><div class="pform__row">
          <label>Vai trò <select id="cb-role-filter" value={filter} onChange={(e) => setFilter(e.currentTarget.value)}><option value="">Tất cả</option><option value="owner">Chủ nhiệm</option><option value="officer">Phó nhóm</option><option value="member">Thành viên</option></select></label>
          <label>Sắp xếp <select id="cb-member-sort" value={sort} onChange={(e) => setSort(e.currentTarget.value)}><option value="rank">Xếp hạng</option><option value="name">Tên A–Z</option></select></label>
        </div></div>
      </div>
      {staff && (
        <form id="cb-bulk" class="pform cl-filter__bulk" onSubmit={apply}>
          <div class="pform__row">
            <label>Tác vụ <select id="cb-bulk-action" value={bulk} onChange={(e) => setBulk(e.currentTarget.value)}><option value="mute">Tắt tiếng</option><option value="kick">Mời ra</option><option value="ban">Cấm vào nhóm</option></select></label>
            {bulk === 'mute' && <label id="cb-duration">Số phút <input id="cb-minutes" type="number" min={1} max={40320} required value={minutes} onInput={(e) => setMinutes(Number(e.currentTarget.value))} /></label>}
            <Button type="submit">Áp dụng cho người đã chọn</Button>
          </div>
        </form>
      )}
      {staff && <div id="cb-sanctions" class="prows">{(club.sanctions ?? []).map((s) => (
        <div key={s.username} class="prow"><div class="prow__body"><div class="prow__t">{s.username}</div><div class="prow__m prow__meta"><span>{s.kind === 'ban' ? 'Bị cấm' : `Tắt tiếng đến ${s.untilAt ? fmtWhen(s.untilAt) : ''}`}</span></div></div>
          <Button small onClick={() => act('POST', '/moderation', { usernames: [s.username], action: `un${s.kind}` })}>Gỡ hạn chế</Button></div>
      ))}</div>}
      <div class="ptbl-wrap"><table class="ptbl">
        <thead><tr><th scope="col">{t('rankings.col_player')}</th><th scope="col">{t('clubs.col_role')}</th>{(staff || member) && <th scope="col" id="cb-actions-th" />}</tr></thead>
        <tbody id="cb-members-body">{list.map((m) => {
          const canMod = P.canModerate(role, m.role);
          return (
            <tr key={m.username}>
              <td>
                {staff && (canMod
                  ? <input type="checkbox" value={m.username} aria-label={m.displayName} checked={picked.includes(m.username)} onChange={(e) => setPicked(e.currentTarget.checked ? [...picked, m.username] : picked.filter((u) => u !== m.username))} />
                  : <span class="cl-check-slot" />)}
                <PersonAv m={m} cls="pav--sm" /><Link to={profilePath(m.username)}>{m.displayName}</Link>
              </td>
              <td>{t(`clubs.role_${m.role}`)}</td>
              {(staff || member) && (
                <td class="num">
                  {member && !m.mine && <Button small onClick={() => onChallenge(m)}>{t('clubs.challenge')}</Button>}{' '}
                  {staff && canMod && <Button small onClick={() => act('DELETE', `/members/${enc(m.username)}`, undefined, 'clubs.confirm_kick')}>{t('clubs.kick')}</Button>}{' '}
                  {staff && role === 'owner' && m.role !== 'owner' && (
                    <>
                      <Button small onClick={() => act('PUT', `/members/${enc(m.username)}/role`, { role: m.role === 'officer' ? 'member' : 'officer' })}>{t(m.role === 'officer' ? 'clubs.demote' : 'clubs.promote')}</Button>{' '}
                      <Button small onClick={() => act('PUT', `/members/${enc(m.username)}/role`, { role: 'owner' }, 'clubs.confirm_transfer')}>{t('clubs.transfer')}</Button>
                    </>
                  )}
                </td>
              )}
            </tr>
          );
        })}</tbody>
      </table></div>
    </section>
  );
}

// ── staff: requests + invites, settings, log ────────────────────────────────

function Requests({ club, act, base, setMsg }: { club: ClubData; act: Act; base: string; setMsg: (s: string) => void }) {
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [sugg, setSugg] = useState<Person[]>([]);
  // What the player typed; a pick fills the field but empties this, so it searches nothing (#709).
  const [query, setQuery] = useState('');
  const seq = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const enc = encodeURIComponent;
  useEffect(() => {
    const needle = query.trim();
    const id = ++seq.current;
    if (needle.length < 2) { setSugg([]); return; }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/friends/search?q=${enc(needle)}`, { credentials: 'same-origin' });
        if (!res.ok) return;
        const { results } = (await res.json()) as { results?: Person[] };
        if (id === seq.current) setSugg(results ?? []); // checked after the body: a pick can land while it is read
      } catch { /* no suggestions */ }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);
  const invite = async (e: Event) => {
    e.preventDefault();
    const v = name.trim();
    if (!v) return;
    const res = await fetch(`${base}/invites/${enc(v)}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const body = await res.json().catch(() => null);
    if (res.ok) { setErr(''); setName(''); setQuery(''); setSugg([]); await act('GET', ''); } else setErr(clubError(body));
    setMsg('');
  };
  const pending = club.pending ?? [];
  return (
    <section class="cl-panel cl-page" id="cb-panel-requests">
      <h3 class="cl-h3">{t('clubs.pending')}</h3>
      <div id="cb-pending" class="prows prows--tickets">
        {pending.length ? pending.map((p) => (
          <UserRow key={p.username} u={p}>
            <Button small onClick={() => act('POST', `/members/${enc(p.username)}/approve`)}>{t('clubs.approve')}</Button>
            <Button small onClick={() => act('DELETE', `/members/${enc(p.username)}`)}>{t('clubs.reject')}</Button>
          </UserRow>
        )) : <p class="pnote">{t('clubs.no_pending')}</p>}
      </div>
      <h3 class="cl-h3">{t('clubs.invite_title')}</h3>
      {/* A pick moves focus here; a held Enter must not then submit by auto-repeat (#717). */}
      <form id="cb-invite-form" class="cb-inline" onSubmit={invite}>
        <input ref={field} id="cb-invite-name" type="text" maxLength={40} required autoComplete="off" placeholder={t('clubs.invite_ph')} aria-label={t('clubs.invite_ph')} value={name} onInput={(e) => { setName(e.currentTarget.value); setQuery(e.currentTarget.value); setErr(''); }} onKeyDown={(e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); }} />
        <Button type="submit">{t('clubs.invite_btn')}</Button>
      </form>
      <p id="cb-invite-msg" class="pnote" role="status">{err}</p>
      {sugg.length > 0 && <div id="cb-invite-sugg" class="prows cb-sugg">{sugg.slice(0, 5).map((p) => <button key={p.username} type="button" class="prow" onClick={() => { setName(p.username); setQuery(''); setSugg([]); field.current?.focus(); }}><PersonAv m={p} cls="pav--sm" /><div class="prow__body"><div class="prow__t">{p.displayName} (@{p.username})</div></div></button>)}</div>}
      <div id="cb-invites" class="prows prows--tickets">
        {(club.invites ?? []).map((p) => <UserRow key={p.username} u={p}><Button small onClick={() => act('DELETE', `/invites/${enc(p.username)}`)}>{t('clubs.revoke')}</Button></UserRow>)}
      </div>
    </section>
  );
}

const IMAGES = { avatar: { aspect: 1, outWidth: 512 }, banner: { aspect: 4, outWidth: 1920 } };
const CHAT_FLAGS = [['cmdPin', 'megaphone'], ['cmdChallenge', 'handshake'], ['cmdPoll', 'check-square'], ['cmdCalendar', 'calendar'], ['notifyMention', 'user-circle'], ['notifyAll', 'broadcast'], ['notifyPin', 'bell'], ['notifyPoll', 'bell'], ['remindEvents', 'bell'], ['unreadDot', 'circle']] as const;

function Settings({ club, role, act, setMsg, base, onDelete }: { club: ClubData; role: string | null; act: Act; setMsg: (s: string) => void; base: string; onDelete: () => void }) {
  const [desc, setDesc] = useState(club.description);
  const [ann, setAnn] = useState(club.announcement);
  const [tag, setTag] = useState(club.tag ?? '');
  const [color, setColor] = useState(club.color ?? 'blue');
  const [policy, setPolicy] = useState(club.joinPolicy);
  const [flags, setFlags] = useState<ChatSet>({ ...(club.chat ?? {}) });
  const owner = role === 'owner';
  const save = async (e: Event) => {
    e.preventDefault();
    const body: Record<string, unknown> = { description: desc, announcement: ann, tag, color };
    if (owner) body.joinPolicy = policy;
    if (club.chat) body.chatSettings = flags;
    await act('PUT', '', body);
  };
  const upload = async (kind: 'avatar' | 'banner', file: File) => {
    let blob: Blob | null = file;
    const editor = (window as any).AvatarCrop as { open(f: File, o: { aspect: number; outWidth: number; titleKey: string; onError: (m: string) => void }): Promise<Blob | null> } | undefined;
    if (editor) {
      blob = await editor.open(file, { ...IMAGES[kind], titleKey: `clubs.${kind}_crop_title`, onError: setMsg });
      if (!blob) return;
    }
    const res = await fetch(`${base}/${kind}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': blob.type || 'application/octet-stream' }, body: blob });
    if (res.status === 401) { navigate('/login'); return; }
    if (res.ok) { setMsg(''); await act('GET', ''); } else setMsg(clubError(await res.json().catch(() => null)));
  };
  return (
    <section class="cl-panel cl-page" id="cb-panel-settings">
      <section id="cb-manage">
        <div id="cb-images" class="cb-images">
          {(['avatar', 'banner'] as const).map((kind) => {
            const url = kind === 'avatar' ? club.avatarUrl : club.bannerUrl;
            return (
              <div key={kind} class="cb-images__row">
                <span class="pform__label">{t(`clubs.${kind}`)}</span>
                <label class="pbtn pbtn--sm" id={`cb-${kind}-pick`}>{t(`clubs.${kind}_change`)}
                  <input type="file" hidden id={`cb-${kind}-file`} accept="image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void upload(kind, f); }} /></label>
                {url && <Button small onClick={() => act('DELETE', `/${kind}`)}>{t('clubs.image_remove')}</Button>}
              </div>
            );
          })}
          <p class="pnote">{t('clubs.image_hint')}</p>
        </div>
        <form id="cb-form" class="pform" onSubmit={save}>
          <label for="cb-desc-input">{t('clubs.desc')}</label>
          <textarea id="cb-desc-input" maxLength={280} rows={2} placeholder={t('common.max_280')} value={desc} onInput={(e) => setDesc(e.currentTarget.value)} />
          <label for="cb-announce-input">{t('clubs.announcement')}</label>
          <textarea id="cb-announce-input" maxLength={280} rows={2} placeholder={t('clubs.announcement_ph')} value={ann} onInput={(e) => setAnn(e.currentTarget.value)} />
          <label for="cb-tag-input">{t('clubs.tag')}</label>
          <input id="cb-tag-input" type="text" maxLength={4} autoComplete="off" value={tag} onInput={(e) => setTag(e.currentTarget.value)} />
          <span class="pform__label" id="cb-color-label">{t('clubs.color')}</span>
          <div class="pswatches" id="cb-colors" role="radiogroup" aria-labelledby="cb-color-label">
            {COLOR_KEYS.map((k) => <button key={k} type="button" class={`pswatch pav--c-${k}`} role="radio" aria-checked={k === color} aria-label={t(`clubs.color_${k}`)} title={t(`clubs.color_${k}`)} onClick={() => setColor(k)} />)}
          </div>
          {owner && <><label for="cb-policy">{t('clubs.policy')}</label>
            <select id="cb-policy" value={policy} onChange={(e) => setPolicy(e.currentTarget.value)}><option value="open">{t('clubs.policy_open')}</option><option value="invite">{t('clubs.policy_invite')}</option></select></>}
          {club.chat && (
            <div class="pset cl-toggles" id="cb-chatset" role="group" aria-labelledby="cb-chatset-label">
              <span class="pform__label" id="cb-chatset-label">{t('clubs.chatset')}</span>
              {CHAT_FLAGS.map(([k, icon]) => <label key={k} class="pcheck">{ic(icon)}<span>{t(`clubs.chatset_${k}`)}</span><input type="checkbox" data-chat={k} checked={!!flags[k]} onChange={(e) => setFlags({ ...flags, [k]: e.currentTarget.checked })} /></label>)}
            </div>
          )}
          <div class="pform__row"><Button type="submit" variant="primary">{t('profile.save')}</Button></div>
        </form>
        {owner && (
          <div class="cl-danger" id="cb-danger">
            <h3 class="cl-h3">{t('clubs.danger')}</h3>
            <Button variant="danger" id="cb-delete" onClick={onDelete}>{t('clubs.delete')}</Button>
          </div>
        )}
      </section>
    </section>
  );
}

function Log({ club }: { club: ClubData }) {
  const [q, setQ] = useState('');
  const text = (e: HistoryRow) => t(`clubs.log_${e.type}`, { actor: e.actor?.displayName ?? '', target: e.target?.displayName ?? '', role: e.type === 'role' ? t(`clubs.role_${e.detail}`) : '' });
  const needle = q.trim().toLocaleLowerCase('vi');
  const rows = (club.history ?? []).filter((e) => [e.type, e.actor?.username, e.target?.username, text(e)].join(' ').toLocaleLowerCase('vi').includes(needle));
  return (
    <section class="cl-panel cl-page" id="cb-panel-log">
      <label class="psearch cl-search">{ic('magnifying-glass')}<input type="search" id="cb-log-search" placeholder="Lọc theo tên người dùng hoặc tác vụ" aria-label="Lọc nhật ký" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label>
      <div id="cb-history" class="prows prows--tickets">
        {rows.length ? rows.map((e, i) => <div key={i} class="prow"><div class="prow__body"><div class="prow__t">{text(e)}</div><div class="prow__m prow__meta"><span>{fmtWhen(e.at)}</span></div></div></div>) : <p class="pnote">{t('clubs.history_none')}</p>}
      </div>
    </section>
  );
}

export default Club;
