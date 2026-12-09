/**
 * club.tsx — /c/<slug>: one club (client/club.html + club.js). Channels (#ch=<name>): chat, events, tournaments, board,
 * members, and for staff requests / settings / log. Chat is REST polling like v1 (a second socket would evict the lobby's).
 * Not ported yet (follow-up #601): month-grid calendar, message edit / report / @mention + "/" hints, poll live preview,
 * crop dialog for the avatar / banner upload (the server re-crops).
 */
import ClubPolicyModule from '@v1/js/club-policy.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ChallengeDialog } from '../challenge-dialog';
import { Crest, COLOR_KEYS, GenBanner, Rail, clubError, colorKey, useMine, type ClubRef } from '../club-kit';
import { lang, t } from '../i18n';
import { clubPath, navigate, profilePath, route } from '../router';
import { me } from '../socket';
import { Icon, Link } from '../ui';

interface Policy {
  isMember(r: string | null): boolean; isStaff(r: string | null): boolean; canModerate(r: string | null, target: string | null): boolean;
  vnParts(at: string | number): { y: number; m: number; d: number; hh: number; mi: number } | null;
  vnToIso(p: { y: number; m: number; d: number; hh: number; mi: number }): string | null;
}
const P = ((ClubPolicyModule as unknown as Policy | undefined)?.isMember ? ClubPolicyModule : (window as any).ClubPolicy) as Policy;

interface Member { username: string; displayName: string; avatarUrl: string | null; role: string; rating: number | null; rank: number; mine?: boolean }
interface Person { username: string; displayName: string; avatarUrl?: string | null }
interface Poll { options: string[]; counts: number[]; total: number; myOption: number | null; closed: boolean; closesAt: string; canClose?: boolean }
interface Msg { id: number; kind?: string; text: string; username?: string; displayName: string; avatarUrl: string | null; createdAt: string; mine?: boolean; meta?: { rule?: string; time?: string; to?: { displayName: string } }; poll?: Poll }
interface EventRow { id: string; title: string; startsAt: string; going: number; mine?: boolean }
interface Tournament { id: string; name: string; status: string; format?: string; players: number; startedAt?: string; createdAt: string; teams?: Array<{ name: string }> }
interface HistoryRow { type: string; at: string; detail?: string; actor?: Person | null; target?: Person | null }
interface Sanction { username: string; kind: string; untilAt?: string }
interface ChatSet { [k: string]: boolean }
interface ClubData extends ClubRef {
  bannerUrl: string | null; description: string; announcement: string; joinPolicy: string; members: number; avgRating: number | null; rank: number | null;
  myRole: string | null; invited?: boolean; leaderboard: Member[]; pending?: Person[]; invites?: Person[]; history?: HistoryRow[]; sanctions?: Sanction[];
  weekly?: Array<Person & { rank: number; wins: number; played: number }>; events: EventRow[]; tournaments: Tournament[]; chat?: ChatSet; lastMessageId?: number;
}

const CATEGORIES = ['freestyle', 'standard', 'caro', 'renju'];
const CHANNELS = ['chat', 'events', 'tournaments', 'board', 'members'];
const STAFF_CHANNELS = ['requests', 'settings', 'log'];
const ALL = [...CHANNELS, ...STAFF_CHANNELS];
const ICONS: Record<string, string> = { chat: 'chat-circle', events: 'calendar', tournaments: 'flag-checkered', board: 'ranking', members: 'users-three', requests: 'user-plus', settings: 'gear-six', log: 'list-dashes' };
const TAB_ALIAS: Record<string, string | null> = { overview: null, manage: 'requests' };
const CHAT_POLL_MS = 8000;
const CHAT_PAGE = 50;
const MEMBERS_PANE_MAX = 50;
const ic = (n: string) => <Icon name={`ph-regular-${n}`} />;
const decode = (s: string) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const fmtWhen = (iso: string) => { const d = new Date(iso); return `${d.toLocaleTimeString(lang.value, { hour: '2-digit', minute: '2-digit' })}, ${d.toLocaleDateString(lang.value, { day: '2-digit', month: '2-digit' })}`; };
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

function dayLabel(iso: string): string {
  const now = new Date();
  const off = (n: number) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n).toISOString());
  const k = dayKey(iso);
  if (k === off(0)) return t('clubs.day_today');
  if (k === off(-1)) return t('clubs.day_yesterday');
  if (k === off(1)) return t('clubs.day_tomorrow');
  return new Date(iso).toLocaleDateString(lang.value, { weekday: 'long', day: '2-digit', month: '2-digit' });
}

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

function PersonAv({ m, cls }: { m: { displayName: string; avatarUrl?: string | null }; cls: string }) {
  return <span class={`pav ${cls}`} aria-hidden="true" style={m.avatarUrl ? { backgroundImage: `url("${m.avatarUrl}")` } : undefined}>{m.avatarUrl ? '' : m.displayName.trim().slice(0, 2).toUpperCase()}</span>;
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
  const cat = useRef(category);
  cat.current = category;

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
  const show = (name: string) => { if (channelFromHash(staff) !== name) history.replaceState(null, '', `${location.pathname}${location.search}#ch=${name}`); setCh(name); setMsg(''); };

  /** v1 act(): one call, the error text beside the page. Resolves to the reply body or null. */
  const act = async (method: string, path: string, body?: unknown, confirmKey?: string): Promise<Record<string, any> | null> => {
    if (confirmKey && !window.confirm(t(confirmKey))) return null;
    const res = await fetch(base + path, { method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 401) { navigate('/login'); return null; }
    const data = await res.json().catch(() => null);
    setMsg(res.ok ? '' : clubError(data));
    return res.ok ? (data ?? {}) : null;
  };
  const actLoad = async (...args: Parameters<typeof act>) => { const r = await act(...args); if (r) { await load(); reloadMine(); } return r; };

  if (!club) {
    return (
      <main class="cl-hq" id="cb-app" role="main">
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
    <main class="cl-hq" id="cb-app" role="main" data-ch={channel} style={{ '--cc': `var(--club-${colorKey(club.color)})` }}>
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
            {CHANNELS.map((n) => <ChBtn key={n} n={n} on={channel === n} count={n === 'events' ? club.events.length : 0} onPick={show} />)}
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
          {channel === 'chat' && (member ? <Chat club={club} slug={slug} base={base} act={act} load={load} setMsg={setMsg} onEvents={() => show('events')} /> : <Gate club={club} act={actLoad} />)}
          {channel === 'events' && <Events club={club} member={member} staff={staff} act={act} load={load} />}
          {channel === 'tournaments' && (
            <section class="cl-panel cl-page" id="cb-panel-tournaments">
              {staff && <div class="pform__row cl-page__top"><button type="button" class="pbtn pbtn--primary" id="cb-tournament-new" onClick={() => { try { sessionStorage.setItem('gvn_club_tournament', slug); } catch { /* no storage */ } location.href = '/index.html#tournaments'; }}>{t('clubs.tournament_new')}</button></div>}
              <div id="cb-tournaments" class="prows prows--tickets">
                {club.tournaments.length ? club.tournaments.map((x) => {
                  const when = new Date(x.startedAt || x.createdAt).toLocaleDateString(lang.value);
                  const meta = x.format === 'team'
                    ? ['Đấu đội CLB', t(`clubs.tstatus_${x.status}`), x.teams?.length === 2 ? `${x.teams[0]!.name} đấu ${x.teams[1]!.name}` : `${x.teams?.length || 0}/2 hội nhóm`, when]
                    : [t(`clubs.tstatus_${x.status}`), `${x.players} ${t('clubs.tplayers')}`, when];
                  return <a key={x.id} class="prow" href={`/tournament.html?id=${encodeURIComponent(x.id)}`}><div class="prow__body"><div class="prow__t">{x.name}</div><div class="prow__m prow__meta">{meta.map((s, i) => <span key={i}>{s}</span>)}</div></div></a>;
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

function ChBtn({ n, on, count, onPick }: { n: string; on: boolean; count: number; onPick: (n: string) => void }) {
  return (
    <button type="button" class={`cl-ch${on ? ' is-on' : ''}`} id={`cb-ch-${n}`} data-ch={n} aria-current={on ? 'true' : undefined} onClick={() => onPick(n)}>
      {ic(ICONS[n]!)}<span class="cl-nm">{t(`clubs.ch_${n}`)}</span>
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
      {plain.length > MEMBERS_PANE_MAX && <button type="button" class="pbtn pbtn--sm cl-mem__more" id="cb-mem-more" onClick={onMore}>{t('clubs.members_all', { n: plain.length })}</button>}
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
            {!r && <button type="button" class="pbtn pbtn--primary cl-gate__join" id="cb-join" onClick={() => act('POST', '/join')}>{t(club.invited ? 'clubs.accept_invite' : club.joinPolicy === 'open' ? 'clubs.join' : 'clubs.request')}</button>}
            {r === 'pending' && <><p id="cb-pending-note" class="pnote">{t('clubs.pending_note')}</p><button type="button" class="pbtn" id="cb-cancel" onClick={() => act('POST', '/leave')}>{t('clubs.cancel_request')}</button></>}
          </div>
        </div>
      </div>
    </section>
  );
}

// ── chat ───────────────────────────────────────────────────────────────────

type Act = (method: string, path: string, body?: unknown, confirmKey?: string) => Promise<Record<string, any> | null>;

function PollCard({ m, act, onChange }: { m: Msg; act: Act; onChange: (id: number, p: Poll) => void }) {
  const p = m.poll!;
  const vote = async (i: number) => {
    const res = await act('POST', `/messages/${m.id}/vote`, { option: p.myOption === i ? null : i });
    if (res?.poll) onChange(m.id, res.poll as Poll);
  };
  return (
    <div class="cb-poll" data-id={m.id} data-open={p.closed ? '0' : '1'}>
      <div class="cb-poll__opts">
        {p.options.map((text, i) => {
          const n = p.counts[i] || 0;
          return (
            <button key={i} type="button" class={`cb-poll__opt${p.myOption === i ? ' is-mine' : ''}`} disabled={p.closed} aria-pressed={p.myOption === i} style={{ '--pct': `${p.total ? Math.round((n / p.total) * 100) : 0}%` }} onClick={() => vote(i)}>
              <span class="cb-poll__label">{p.myOption === i && ic('check-circle')}{decode(text)}</span><span class="cb-poll__n">{t('clubs.poll_votes', { n })}</span>
            </button>
          );
        })}
      </div>
      <div class="cb-poll__foot">
        <span class="cl-count">{t('clubs.poll_total', { n: p.total })}</span>
        <span class={`cl-count${p.closed ? '' : ' cb-poll__open'}`}>{p.closed ? t('clubs.poll_closed') : t('clubs.poll_until', { when: fmtWhen(p.closesAt) })}</span>
        {p.canClose && <button type="button" class="cb-poll__link" onClick={async () => { const r = await act('POST', `/messages/${m.id}/close`, undefined, 'clubs.confirm_poll_close'); if (r?.poll) onChange(m.id, r.poll as Poll); }}>{t('clubs.poll_close')}</button>}
      </div>
    </div>
  );
}

function Chat({ club, slug, base, act, load, setMsg, onEvents }: { club: ClubData; slug: string; base: string; act: Act; load: () => Promise<void>; setMsg: (s: string) => void; onEvents: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [older, setOlder] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState('');
  const [pollOpen, setPollOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [delMsg, setDelMsg] = useState<Msg | null>(null);
  const cur = useRef({ msgs, busy: false });
  cur.current.msgs = msgs;
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const set = club.chat ?? {};
  const roleOf = (u?: string) => club.leaderboard.find((x) => x.username === u)?.role ?? null;
  const SEEN = `gvn_club_seen_${slug}`;

  const fetchChat = async (mode: 'newest' | 'older' | 'newer') => {
    if (cur.current.busy) return;
    cur.current.busy = true;
    try {
      const list = cur.current.msgs;
      let q = mode === 'older' ? `?before=${list[0]?.id ?? 0}` : mode === 'newer' ? `?after=${list[list.length - 1]?.id ?? 0}` : '';
      if (mode === 'newer' && list.length) {
        q += `&visible=${list.slice(-200).map((m) => m.id).join(',')}`;
        const open = list.filter((m) => m.poll && !m.poll.closed).slice(-20).map((m) => m.id);
        if (open.length) q += `&polls=${open.join(',')}`;
      }
      const res = await fetch(`${base}/messages${q}`, { credentials: 'same-origin' });
      if (!res.ok) return;
      const d = await res.json() as { messages: Msg[]; polls?: Record<string, Poll>; removed?: number[] };
      const el = scroller.current;
      stick.current = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      setMsgs((prev) => {
        let next = prev.filter((m) => !d.removed?.includes(m.id)).map((m) => (m.poll && d.polls?.[m.id] ? { ...m, poll: d.polls[m.id]! } : m));
        if (mode === 'older') next = [...d.messages, ...next];
        else if (mode === 'newer') next = [...next, ...d.messages.filter((x) => !next.some((m) => m.id === x.id))];
        else next = d.messages;
        return next;
      });
      if (mode === 'newest') { setLoaded(true); stick.current = true; }
      if (mode !== 'newer') setOlder(d.messages.length >= CHAT_PAGE);
      try { const last = d.messages[d.messages.length - 1]?.id; if (last && mode !== 'older' && last > (Number(localStorage.getItem(SEEN)) || 0)) localStorage.setItem(SEEN, String(last)); } catch { /* no storage */ }
    } catch { /* next poll retries */ } finally { cur.current.busy = false; }
  };
  useEffect(() => { void fetchChat('newest'); }, [slug]);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) void fetchChat('newer'); }, CHAT_POLL_MS);
    return () => clearInterval(id);
  }, [slug]);
  useEffect(() => { const el = scroller.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [msgs]);

  const send = async (e: Event) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    const cmd = /^\/([a-z]+)(?:\s+([\s\S]*))?$/i.exec(v);
    const word = cmd?.[1]?.toLowerCase();
    if (word && ['lich', 'calendar'].includes(word) && !cmd?.[2]?.trim() && set.cmdCalendar) { setText(''); onEvents(); return; }
    if (word && ['binhchon', 'poll'].includes(word) && set.cmdPoll) { setQuestion((cmd?.[2] ?? '').trim()); setOptions(['', '']); setPollOpen(true); setText(''); return; }
    const sent = await act('POST', '/messages', { text: v });
    if (!sent) return;
    setText('');
    stick.current = true;
    if (sent.kind === 'pin') void load();
    if (sent.kind === 'event') { await load(); onEvents(); return; }
    await fetchChat('newer');
  };
  const sendPoll = async (e: Event) => {
    e.preventDefault();
    const r = await act('POST', '/polls', { question, options });
    if (!r) return;
    setPollOpen(false);
    stick.current = true;
    await fetchChat('newer');
  };
  const del = async (m: Msg) => {
    setDelMsg(null);
    if (!(await act('DELETE', `/messages/${m.id}`))) return;
    setMsgs((p) => p.filter((x) => x.id !== m.id));
    if (m.kind === 'pin') void load();
  };
  const canDelete = (m: Msg) => !!m.mine || P.canModerate(club.myRole, roleOf(m.username));

  let prevDay = '';
  const rows = msgs.flatMap((m) => {
    const out: preact.VNode[] = [];
    const dk = dayKey(m.createdAt);
    if (dk !== prevDay) { prevDay = dk; out.push(<div key={`d${m.id}`} class="cl-day" role="separator">{dayLabel(m.createdAt)}</div>); }
    const sys = m.kind === 'pin' || m.kind === 'challenge' || m.kind === 'poll';
    const time = <time class="cb-chat__time" dateTime={m.createdAt} title={fmtWhen(m.createdAt)}>{new Date(m.createdAt).toLocaleTimeString(lang.value, { hour: '2-digit', minute: '2-digit' })}</time>;
    const tools = canDelete(m) && (
      <div class="cb-tools"><button type="button" class="cl-ib" aria-label={t('clubs.act_delete')} title={t('clubs.act_delete')} onClick={() => setDelMsg(m)}>{ic('trash')}</button></div>
    );
    out.push(
      <div key={m.id} class={`cb-chat__msg${sys ? ' cb-chat__msg--sys' : ''}`} data-id={m.id}>
        {sys ? (
          <>
            <span class="cb-chat__tile">{ic({ pin: 'megaphone', challenge: 'handshake', poll: 'check-square' }[m.kind!]!)}</span>
            <div class="cb-chat__body">
              <div class="cb-chat__sys-t">{m.kind === 'poll' ? t('clubs.sys_poll', { name: m.displayName }) : m.kind === 'pin' ? t('clubs.sys_pin', { name: m.displayName }) : t('clubs.sys_challenge', { name: m.displayName, to: m.meta?.to?.displayName ?? '' })}{time}</div>
              {m.kind === 'challenge'
                ? <div class="cb-chat__terms"><span class="cl-count">{t(`rule.${m.meta?.rule}`)}</span><span class="cl-count">{m.meta?.time ?? ''}</span><span class="cl-count">{t('clubs.sys_unrated')}</span></div>
                : <div class={`cb-chat__text${m.kind === 'poll' ? ' cb-poll__q' : ''}`}>{decode(m.text)}</div>}
              {m.kind === 'poll' && m.poll && <PollCard m={m} act={act} onChange={(id, p) => setMsgs((prev) => prev.map((x) => (x.id === id ? { ...x, poll: p } : x)))} />}
            </div>
          </>
        ) : (
          <>
            <PersonAv m={m} cls="cl-av40" />
            <div class="cb-chat__body">
              <div class="cb-chat__who">
                {m.username ? <Link to={profilePath(m.username)} class="cl-nm cb-chat__name">{m.displayName}</Link> : <b class="cl-nm cb-chat__name">{m.displayName}</b>}
                {(roleOf(m.username) === 'owner' || roleOf(m.username) === 'officer') && <span class="cl-role">{t(`clubs.role_${roleOf(m.username)}`)}</span>}
                {time}
              </div>
              <div class="cb-chat__text">{decode(m.text)}</div>
            </div>
          </>
        )}
        {tools}
      </div>,
    );
    return out;
  });

  return (
    <section class="cl-panel cl-panel--chat" id="cb-panel-chat">
      <div id="cb-chat" class="cl-chat">
        <div class="cl-stream" id="cb-stream" ref={scroller}>
          {club.announcement && <div class="cl-pinned" id="cb-announce">{ic('megaphone')}<div><b>{t('clubs.pinned')}</b><p id="cb-announce-text">{club.announcement}</p></div></div>}
          {older && <button type="button" class="pbtn pbtn--sm cl-older" id="cb-chat-older" onClick={() => void fetchChat('older')}>{t('clubs.chat_older')}</button>}
          <div id="cb-chat-log" class="cl-log" role="log" aria-live="polite">{rows}</div>
          {loaded && !msgs.length && <p id="cb-chat-empty" class="pnote cl-empty">{t('clubs.chat_empty')}</p>}
        </div>
        {pollOpen && (
          <form id="cb-poll-form" class="ppanel pform" onSubmit={sendPoll}>
            <h3 class="ph2">{t('clubs.poll_sheet_title')}</h3>
            <label for="cb-question">{t('clubs.question')}</label>
            <input id="cb-question" maxLength={140} autoComplete="off" value={question} onInput={(e) => setQuestion(e.currentTarget.value)} />
            <span class="pform__label">{t('clubs.options')}</span>
            {options.map((o, i) => <input key={i} aria-label={`${t('clubs.options')} ${i + 1}`} maxLength={50} autoComplete="off" value={o} onInput={(e) => setOptions(options.map((x, j) => (j === i ? e.currentTarget.value : x)))} />)}
            {options.length < 6 && <button type="button" class="pbtn pbtn--sm" id="cb-add-option" onClick={() => setOptions([...options, ''])}>{t('clubs.add_option')}</button>}
            <p class="cb-warn">{t('clubs.poll_note')}</p>
            <div class="pform__row"><button type="submit" class="pbtn pbtn--primary">{t('clubs.publish_poll')}</button><button type="button" class="pbtn" id="cb-poll-cancel" onClick={() => setPollOpen(false)}>{t('clubs.cancel_draft')}</button></div>
          </form>
        )}
        {delMsg && (
          <div class="ppanel" id="cb-dlg-delete" role="alertdialog" aria-labelledby="cb-dlg-delete-h">
            <h3 id="cb-dlg-delete-h" class="ph2">{t('clubs.delete_title_other', { name: delMsg.displayName })}</h3>
            <div class="cb-quote">{decode(delMsg.text)}</div>
            <p class="cb-warn">{t(delMsg.mine ? 'clubs.delete_warn_own' : 'clubs.delete_warn_staff')}</p>
            <div class="pform__row"><button type="button" class="pbtn pbtn--danger" id="cb-dlg-delete-ok" onClick={() => void del(delMsg)}>{t('clubs.delete_ok')}</button><button type="button" class="pbtn" onClick={() => setDelMsg(null)}>{t('clubs.cancel_draft')}</button></div>
          </div>
        )}
        <form id="cb-chat-form" class="cl-compose" onSubmit={send}>
          <div class="cl-compose__box">
            <input id="cb-chat-input" type="text" maxLength={500} autoComplete="off" placeholder={t('clubs.chat_placeholder')} aria-label={t('clubs.chat_placeholder')} value={text} onInput={(e) => { setText(e.currentTarget.value); setMsg(''); }} />
            {set.cmdPoll && <button type="button" class="cl-ib" id="cb-poll-new" aria-label={t('clubs.new_poll')} title={t('clubs.new_poll')} onClick={() => { setQuestion(''); setOptions(['', '']); setPollOpen(true); }}>{ic('check-square')}</button>}
            <button type="submit" class="cl-send" id="cb-chat-send" aria-label={t('clubs.chat_send')} title={t('clubs.chat_send')}>{ic('paper-plane-tilt')}</button>
          </div>
        </form>
      </div>
    </section>
  );
}

// ── events ─────────────────────────────────────────────────────────────────

/** Club times are Vietnam time (UTC+7): the form's date and time are read as VN wall time, never the viewer's zone (B450, B480). */
function Events({ club, member, staff, act, load }: { club: ClubData; member: boolean; staff: boolean; act: Act; load: () => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('20:00');
  const [err, setErr] = useState('');
  const create = async (e: Event) => {
    e.preventDefault();
    const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const tm = /^(\d{2}):(\d{2})$/.exec(time);
    const iso = d && tm ? P.vnToIso({ y: +d[1]!, m: +d[2]!, d: +d[3]!, hh: +tm[1]!, mi: +tm[2]! }) : null;
    const problem = !title.trim() ? 'title' : !d ? 'day' : !tm ? 'time' : !iso ? 'day' : Date.parse(iso) <= Date.now() ? 'past' : '';
    if (problem || !iso) { setErr(t(`clubs.event_err_${problem || 'day'}`)); return; }
    setErr('');
    if (await act('POST', '/events', { title: title.trim(), startsAt: iso })) { setAdding(false); setTitle(''); await load(); }
  };
  let prev = '';
  return (
    <section class="cl-panel cl-page" id="cb-panel-events">
      <div class="cb-cal__bar">
        {staff && <button type="button" class="pbtn pbtn--primary pbtn--sm" id="cb-event-new" onClick={() => setAdding(!adding)}>{ic('plus-circle')}<span>{t('clubs.event_new')}</span></button>}
        <span class="cb-cal__tz">{ic('globe')}<span>{t('clubs.cal_tz')}</span></span>
      </div>
      {adding && (
        <form id="cb-event-form" class="ppanel pform" onSubmit={create}>
          <label for="cb-event-title">{t('clubs.event_title')}</label>
          <input id="cb-event-title" maxLength={60} autoComplete="off" value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
          <label for="cb-event-date">{t('clubs.event_day')}</label>
          <input id="cb-event-date" type="date" value={date} onInput={(e) => setDate(e.currentTarget.value)} />
          <label for="cb-event-time">{t('clubs.event_time')}</label>
          <input id="cb-event-time" type="time" step={900} value={time} onInput={(e) => setTime(e.currentTarget.value)} />
          <p class="cb-tzline">{ic('globe')}<span>{t('clubs.event_tz_note')}</span></p>
          {err && <p class="cb-opt__err" role="alert">{err}</p>}
          <div class="pform__row"><button type="submit" class="pbtn pbtn--primary">{t('clubs.event_new')}</button><button type="button" class="pbtn" onClick={() => setAdding(false)}>{t('clubs.cancel_draft')}</button></div>
        </form>
      )}
      <div id="cb-events" class="cb-agenda__list">
        {club.events.length ? club.events.flatMap((e) => {
          const out: preact.VNode[] = [];
          const dk = dayKey(e.startsAt);
          if (dk !== prev) { prev = dk; out.push(<h3 key={`h${e.id}`} class="cb-agenda__h">{dayLabel(e.startsAt)}</h3>); }
          const at = P.vnParts(e.startsAt);
          const past = Date.parse(e.startsAt) <= Date.now();
          out.push(
            <div key={e.id} class={`cb-ev${past ? ' is-past' : ''}${e.mine ? ' is-going' : ''}`} data-event={e.id}>
              <span class="cb-ev__time">{at ? `${pad(at.hh)}:${pad(at.mi)}` : '--:--'}<small>GMT+7</small></span>
              <div class="cb-ev__body">
                <div class="cb-ev__t">{e.title}</div>
                <div class="cb-ev__m">{e.going ? t('clubs.event_going_n', { n: e.going }) : t('clubs.event_going_none')}</div>
                <div class="cb-ev__acts">
                  {past ? <span class="cl-count">{t('clubs.event_past')}</span> : member && <RsvpBtn e={e} act={act} load={load} />}
                  {staff && <button type="button" class="cl-ib" aria-label={t('clubs.delete_event')} title={t('clubs.delete_event')} onClick={async () => { if (await act('DELETE', `/events/${encodeURIComponent(e.id)}`, undefined, 'clubs.confirm_delete_event')) await load(); }}>{ic('trash')}</button>}
                </div>
              </div>
            </div>,
          );
          return out;
        }) : <p class="cb-empty">{t('clubs.cal_empty_day')}</p>}
      </div>
    </section>
  );
}

function RsvpBtn({ e, act, load }: { e: EventRow; act: Act; load: () => Promise<void> }) {
  return (
    <button type="button" class="pbtn pbtn--sm" aria-pressed={!!e.mine} title={t('clubs.event_join_hint')} onClick={async () => { if (await act(e.mine ? 'DELETE' : 'POST', `/events/${encodeURIComponent(e.id)}/rsvp`)) await load(); }}>
      {e.mine && ic('check')}{t(e.mine ? 'clubs.event_going' : 'clubs.event_join')}
    </button>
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
    if (!window.confirm(`Áp dụng tác vụ cho ${picked.join(', ')}?`)) return;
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
            <button class="pbtn" type="submit">Áp dụng cho người đã chọn</button>
          </div>
        </form>
      )}
      {staff && <div id="cb-sanctions" class="prows">{(club.sanctions ?? []).map((s) => (
        <div key={s.username} class="prow"><div class="prow__body"><div class="prow__t">{s.username}</div><div class="prow__m prow__meta"><span>{s.kind === 'ban' ? 'Bị cấm' : `Tắt tiếng đến ${s.untilAt ? fmtWhen(s.untilAt) : ''}`}</span></div></div>
          <button type="button" class="pbtn pbtn--sm" onClick={() => act('POST', '/moderation', { usernames: [s.username], action: `un${s.kind}` })}>Gỡ hạn chế</button></div>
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
                  {member && !m.mine && <button type="button" class="pbtn pbtn--sm" onClick={() => onChallenge(m)}>{t('clubs.challenge')}</button>}{' '}
                  {staff && canMod && <button type="button" class="pbtn pbtn--sm" onClick={() => act('DELETE', `/members/${enc(m.username)}`, undefined, 'clubs.confirm_kick')}>{t('clubs.kick')}</button>}{' '}
                  {staff && role === 'owner' && m.role !== 'owner' && (
                    <>
                      <button type="button" class="pbtn pbtn--sm" onClick={() => act('PUT', `/members/${enc(m.username)}/role`, { role: m.role === 'officer' ? 'member' : 'officer' })}>{t(m.role === 'officer' ? 'clubs.demote' : 'clubs.promote')}</button>{' '}
                      <button type="button" class="pbtn pbtn--sm" onClick={() => act('PUT', `/members/${enc(m.username)}/role`, { role: 'owner' }, 'clubs.confirm_transfer')}>{t('clubs.transfer')}</button>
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
  const seq = useRef(0);
  const enc = encodeURIComponent;
  useEffect(() => {
    const needle = name.trim();
    const id = ++seq.current;
    if (needle.length < 2) { setSugg([]); return; }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/friends/search?q=${enc(needle)}`, { credentials: 'same-origin' });
        if (res.ok && id === seq.current) setSugg(((await res.json()) as { results?: Person[] }).results ?? []);
      } catch { /* no suggestions */ }
    }, 250);
    return () => clearTimeout(timer);
  }, [name]);
  const invite = async (e: Event) => {
    e.preventDefault();
    const v = name.trim();
    if (!v) return;
    const res = await fetch(`${base}/invites/${enc(v)}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const body = await res.json().catch(() => null);
    if (res.ok) { setErr(''); setName(''); setSugg([]); await act('GET', ''); } else setErr(clubError(body));
    setMsg('');
  };
  const pending = club.pending ?? [];
  return (
    <section class="cl-panel cl-page" id="cb-panel-requests">
      <h3 class="cl-h3">{t('clubs.pending')}</h3>
      <div id="cb-pending" class="prows prows--tickets">
        {pending.length ? pending.map((p) => (
          <UserRow key={p.username} u={p}>
            <button type="button" class="pbtn pbtn--sm" onClick={() => act('POST', `/members/${enc(p.username)}/approve`)}>{t('clubs.approve')}</button>
            <button type="button" class="pbtn pbtn--sm" onClick={() => act('DELETE', `/members/${enc(p.username)}`)}>{t('clubs.reject')}</button>
          </UserRow>
        )) : <p class="pnote">{t('clubs.no_pending')}</p>}
      </div>
      <h3 class="cl-h3">{t('clubs.invite_title')}</h3>
      <form id="cb-invite-form" class="cb-inline" onSubmit={invite}>
        <input id="cb-invite-name" type="text" maxLength={40} required autoComplete="off" placeholder={t('clubs.invite_ph')} aria-label={t('clubs.invite_ph')} value={name} onInput={(e) => { setName(e.currentTarget.value); setErr(''); }} />
        <button type="submit" class="pbtn">{t('clubs.invite_btn')}</button>
      </form>
      <p id="cb-invite-msg" class="pnote" role="status">{err}</p>
      {sugg.length > 0 && <div id="cb-invite-sugg" class="prows cb-sugg">{sugg.slice(0, 5).map((p) => <button key={p.username} type="button" class="prow" onClick={() => { setName(p.username); setSugg([]); }}><PersonAv m={p} cls="pav--sm" /><div class="prow__body"><div class="prow__t">{p.displayName}</div></div></button>)}</div>}
      <div id="cb-invites" class="prows prows--tickets">
        {(club.invites ?? []).map((p) => <UserRow key={p.username} u={p}><button type="button" class="pbtn pbtn--sm" onClick={() => act('DELETE', `/invites/${enc(p.username)}`)}>{t('clubs.revoke')}</button></UserRow>)}
      </div>
    </section>
  );
}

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
    const res = await fetch(`${base}/${kind}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file });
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
                {url && <button type="button" class="pbtn pbtn--sm" onClick={() => act('DELETE', `/${kind}`)}>{t('clubs.image_remove')}</button>}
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
          <div class="pform__row"><button type="submit" class="pbtn pbtn--primary">{t('profile.save')}</button></div>
        </form>
        {owner && (
          <div class="cl-danger" id="cb-danger">
            <h3 class="cl-h3">{t('clubs.danger')}</h3>
            <button type="button" class="pbtn pbtn--danger" id="cb-delete" onClick={onDelete}>{t('clubs.delete')}</button>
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
