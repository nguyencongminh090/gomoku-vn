/**
 * social.tsx — /social: friends, requests, challenges, conversations and notifications (client/social.html + social.js).
 * One difference from v1, on purpose: a conversation opens in the shell's DM drawer (socket, #592) instead of v1's own
 * HTTP-polled thread pane, so there is one chat implementation and a message sent here shows everywhere at once.
 * Deep links: #notifs (notifications view), #dm=<username> (opens that chat), #challenge (opens the dialog).
 */
import '@shared/css/social.css';
import PresenceViewModule from '@shared/js/presence-view.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ChallengeDialog } from '../challenge-dialog';
import { openDmByUsername } from '../dm-open';
import { serverMessage, t } from '../i18n';
import { href, profilePath } from '../router';
import { dmThreads, loadDmConversations, markNotifRead, notifications, notifPageOpen, notifText, notifTarget, openDm, refreshNotifications } from '../shell-store';
import { RoomInviteRow } from '../shell-ui';
import { me } from '../socket';
import type { Coded, RoomSettings } from '../types';
import { Avatar, Button, Icon, Link } from '../ui';

const ic = (n: string) => <Icon name={`ph-regular-${n}`} />;
const SEARCH_MIN = 2;
// UMD: CJS exports in a bundle, else window.PresenceView.
type PresenceApi = { describe(st: unknown): { state: string; key: string; tone: string; glyph: string } };
const PV = ((PresenceViewModule as unknown as PresenceApi | undefined)?.describe ? PresenceViewModule : (window as any).PresenceView) as PresenceApi;

interface Person { username: string; displayName: string; frameTier?: number; avatarUrl: string | null; st?: { c?: string; a?: number; k?: string } }
interface FriendsData { friends: Person[]; incoming: Person[]; outgoing: Person[] }
interface SearchRow extends Person { status?: string; canRequest?: boolean }
interface Challenge { id: string; from: Person; to: Person; rule?: string; time?: string | null; rated?: boolean; games?: number; stake?: 'none' | 'swap'; settings?: RoomSettings }
interface Challenges { incoming: Challenge[]; outgoing: Challenge[] }

const RANK: Record<string, number> = { play: 0, tour: 0, online: 1, search: 1, watch: 2, away: 3, reconnecting: 3, offline: 4 };
const presence = (p: Person) => PV.describe(p.st ?? null);

/** v1 social.js av(): the picture, plus the presence badge of a friend who is not offline. */
function Av({ url, name, d, frameTier }: { frameTier?: number; url: string | null; name: string; d: ReturnType<typeof presence> | null }) {
  const on = d && d.state !== 'offline' ? d : null;
  return (
    <span class="sc-av" data-st={on?.state}>
      <Avatar frameTier={frameTier} url={url} name={name} />
      {on && <span class={`pres-dot pres-dot--${on.tone} pres-dot--${on.glyph} sc-av__pd`} data-st={on.state} aria-hidden="true" />}
    </span>
  );
}

function PersonRow({ p, friend, sub, facts, cls, children }: { p: Person; friend?: Person; sub?: string; facts?: string[]; cls?: string; children?: preact.ComponentChildren }) {
  return (
    <div class={`sc-ci${cls ? ` ${cls}` : ''}`} data-user={p.username}>
      <Av frameTier={p.frameTier} url={p.avatarUrl} name={p.displayName} d={friend ? presence(friend) : null} />
      <div class="sc-nmbox">
        <Link to={profilePath(p.username)} class="sc-nm sc-ci__t" title={p.displayName}>{p.displayName}</Link>
        {sub && <span class="sc-nm sc-ci__m" title={sub}>{sub}</span>}
        {/* Wraps, unlike `sub`: an ellipsis must never hide a challenge's terms (#698). */}
        {facts && <div class="sc-ci__m"><div class="prow__meta">{facts.map((f, i) => <span key={i}>{f}</span>)}</div></div>}
      </div>
      {children}
    </div>
  );
}

/** Row buttons are small; the header and back buttons (`lg`) are not. */
function IconBtn({ icon, label, pri, lg, onClick, disabled }: { icon: string; label: string; pri?: boolean; lg?: boolean; onClick: () => void; disabled?: boolean }) {
  return <button type="button" class={`sc-ibtn${lg ? '' : ' sc-ibtn--sm'}${pri ? ' sc-ibtn--pri' : ''}`} aria-label={label} title={label} disabled={disabled} onClick={onClick}>{ic(icon)}</button>;
}

/** The clock of a challenge as v1 worded it: 5'+3s, or seconds per move / per game. */
function challengeClock(s: RoomSettings): string {
  const sec = s.timerSeconds ?? 60;
  if (s.timerMode === 'blitz') return `${sec % 60 === 0 ? `${sec / 60}'` : `${sec}s`}+${s.timerIncrementSeconds ?? 0}s`;
  return t(s.timerMode === 'per_game' ? 'challenge.clock_game' : 'challenge.clock_move', { s: sec });
}

/** Everything the recipient agrees to by accepting (#222); the Elo stake comes first. */
function describeChallenge(c: Challenge): string[] {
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

export function Social() {
  const member = !!me.value && !me.value.isGuest;
  const [data, setData] = useState<FriendsData>({ friends: [], incoming: [], outgoing: [] });
  const [ch, setCh] = useState<Challenges>({ incoming: [], outgoing: [] });
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchRow[] | null>(null);
  const [code, setCode] = useState('…');
  const [copied, setCopied] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [suggest, setSuggest] = useState<Person[]>([]);
  const [view, setView] = useState<'chat' | 'notifs'>(location.hash === '#notifs' ? 'notifs' : 'chat');
  const seq = useRef(0);

  const loadFriends = async (quiet = false) => {
    try {
      const res = await fetch('/api/friends', { credentials: 'same-origin' });
      if (res.status === 401 || res.status === 403) { if (!quiet) setStatus(t('social.guest')); return; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData(await res.json() as FriendsData);
      setStatus((s) => (s === t('social.error') ? '' : s));
    } catch { if (!quiet) setStatus(t('social.error')); }
  };
  const loadChallenges = async () => {
    try {
      const res = await fetch('/api/challenges', { credentials: 'same-origin' });
      if (res.ok) setCh(await res.json() as Challenges);
    } catch { /* next poll */ }
  };

  useEffect(() => {
    if (!member) { setStatus(t('social.guest')); return; }
    void loadFriends();
    void loadChallenges();
    void loadDmConversations();
    void refreshNotifications();
    fetch('/api/friends/code', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((d: { code?: string } | null) => { if (d?.code) setCode(d.code); }).catch(() => {});
    const friendsTimer = setInterval(() => void loadFriends(true), 30_000);
    const chTimer = setInterval(() => void loadChallenges(), 10_000);
    const hash = location.hash;
    const dm = /^#dm=(.+)$/.exec(hash);
    if (dm) void openDmByUsername(decodeURIComponent(dm[1]!));
    if (hash === '#challenge') setDialog(true);
    return () => { clearInterval(friendsTimer); clearInterval(chTimer); };
  }, [member]);

  // #notifs / #challenge typed or followed while the page is open (a same-document navigation does not remount).
  useEffect(() => {
    const onHash = () => {
      if (location.hash === '#notifs') setView('notifs');
      else if (location.hash === '#challenge') setDialog(true);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Search (debounced; a newer query wins).
  useEffect(() => {
    const needle = q.trim();
    const mine = ++seq.current;
    if (needle.length < SEARCH_MIN) { setResults(null); return; }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/friends/search?q=${encodeURIComponent(needle)}`, { credentials: 'same-origin' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const d = await res.json() as { results: SearchRow[] };
        if (mine === seq.current) setResults(d.results);
      } catch { if (mine === seq.current) setStatus(t('social.error')); }
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  // Nobody to suggest until the friend list is known to be empty-ish: the people online now (v1: shown when there are no chats).
  const threads = Object.values(dmThreads.value).sort((a, b) => b.lastAt - a.lastAt);
  useEffect(() => {
    if (!member || threads.length) { setSuggest([]); return; }
    let live = true;
    fetch('/api/challenges/online', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null))
      .then((d: { players?: Person[] } | null) => { if (live && d?.players) setSuggest(d.players); }).catch(() => {});
    return () => { live = false; };
  }, [member, threads.length]);

  async function friendAct(method: string, path: string, after?: () => void) {
    try {
      const res = await fetch(path, { method, credentials: 'same-origin' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as Coded;
        const key = `social.add_err_${body.code ?? ''}`;
        setStatus(body.code && t(key) !== key ? t(key) : serverMessage(body) || t('friends.error'));
        return;
      }
      setStatus('');
      await loadFriends(true);
      after?.();
    } catch { setStatus(t('friends.error')); }
  }
  async function challengeAct(c: Challenge, suffix: string, method: string) {
    try {
      const res = await fetch(`/api/challenges/${encodeURIComponent(c.id)}${suffix}`, { method, credentials: 'same-origin' });
      if (res.ok && suffix === '/accept') {
        const { roomId } = await res.json() as { roomId: string };
        const { navigate, roomPath } = await import('../router');
        navigate(roomPath(roomId));
        return;
      }
      if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
      await loadChallenges();
    } catch { setStatus(t('friends.error')); }
  }
  async function copyCode() {
    try { await navigator.clipboard.writeText(code); setCopied(true); } catch { /* clipboard blocked: the code stays selectable */ }
  }

  const friends = [...data.friends].sort((a, b) => (RANK[presence(a).state] ?? 4) - (RANK[presence(b).state] ?? 4));
  const friendOf = new Map(data.friends.map((f) => [f.username, f]));
  const known = new Set([...data.friends, ...data.incoming, ...data.outgoing].map((p) => p.username));
  const people = suggest.filter((p) => !known.has(p.username) && p.username !== undefined).slice(0, 6);
  // Friend rows carry no user id on purpose (friends-route.test: "no user ids"); the DM history route resolves it.
  const openChat = (p: Person) => { void openDmByUsername(p.username, p); };

  return (
    <main class="papp sc" role="main">
      <h1 class="sc-sr">{t('social.chat_title')}</h1>
      <div class="sc-app">
        <section class="sc-pane sc-side" aria-labelledby="sc-title">
          <div class="sc-top">
            <div class="sc-top__row">
              <h2 id="sc-title" class="sc-title">{t('social.chat_title')}</h2>
              <IconBtn icon="sword" label={t('challenge.pick_title')} lg onClick={() => setDialog(true)} disabled={!member} />
            </div>
            <form class="sc-search" role="search" autocomplete="off" onSubmit={(e) => e.preventDefault()}>
              <input type="search" maxLength={40} aria-label={t('social.add')} placeholder={t('social.search_ph')} value={q} disabled={!member}
                onInput={(e) => setQ(e.currentTarget.value)} />
            </form>
            <p class="sc-status" role="status">{status}</p>
            {results && (
              <div class="sc-results" aria-live="polite">
                {results.length === 0 && <p class="sc-status">{t('social.add_none')}</p>}
                {results.map((p) => {
                  const path = `/api/friends/${encodeURIComponent(p.username)}`;
                  const refresh = () => setQ((v) => `${v}`);
                  return (
                    <PersonRow key={p.username} p={p} friend={friendOf.get(p.username)} sub={`@${p.username}`}>
                      <div class="sc-ci__side">
                        {p.status === 'friends' ? t('social.add_friends')
                          : p.status === 'outgoing' ? t('social.add_sent')
                          : p.status === 'incoming' ? <IconBtn icon="check" label={t('friends.accept')} pri onClick={() => void friendAct('POST', `${path}/accept`, refresh)} />
                          : !p.canRequest ? t('social.add_closed')
                          : <IconBtn icon="user-plus" label={t('social.add_btn')} pri onClick={() => void friendAct('POST', path, () => setResults((r) => r && r.map((x) => (x.username === p.username ? { ...x, status: 'outgoing' } : x))))} />}
                      </div>
                    </PersonRow>
                  );
                })}
              </div>
            )}
          </div>

          <div class="sc-story" aria-label={t('social.friends')}>
            {member && <button type="button" class="sc-story__i sc-story__add" onClick={() => (document.querySelector('.sc-search input') as HTMLInputElement | null)?.focus()}>
              <span class="sc-av"><span class="pav" aria-hidden="true">+</span></span><span class="sc-nm">{t('social.story_add')}</span>
            </button>}
            {friends.map((f) => {
              const d = presence(f);
              return (
                <button key={f.username} type="button" class={`sc-story__i${d.state === 'offline' ? ' is-off' : ''}`} data-user={f.username}
                  title={`${f.displayName} — ${t(d.key)}`} onClick={() => openChat(f)}>
                  <Av frameTier={f.frameTier} url={f.avatarUrl} name={f.displayName} d={d} /><span class="sc-nm">{f.displayName}</span>
                </button>
              );
            })}
          </div>

          <div class="sc-list">
            <div class="sc-group">
              {ch.incoming.map((c) => (
                <PersonRow key={c.id} p={c.from} friend={friendOf.get(c.from.username)} facts={[t('social.ch_in'), ...describeChallenge(c)]} cls={c.stake === 'swap' ? 'sc-ci--stake' : ''}>
                  <div class="sc-ci__acts" data-challenge={c.id}>
                    <IconBtn icon="check" label={t('challenge.accept')} pri onClick={() => void challengeAct(c, '/accept', 'POST')} />
                    <IconBtn icon="x" label={t('friends.decline')} onClick={() => void challengeAct(c, '', 'DELETE')} />
                  </div>
                </PersonRow>
              ))}
              {ch.outgoing.map((c) => (
                <PersonRow key={c.id} p={c.to} friend={friendOf.get(c.to.username)} facts={[t('social.ch_out'), ...describeChallenge(c)]} cls={c.stake === 'swap' ? 'sc-ci--stake' : ''}>
                  <div class="sc-ci__acts" data-challenge={c.id}><IconBtn icon="x" label={t('friends.cancel')} onClick={() => void challengeAct(c, '', 'DELETE')} /></div>
                </PersonRow>
              ))}
            </div>
            <div class="sc-group">
              {data.incoming.map((p) => (
                <PersonRow key={p.username} p={p} sub={t('social.req_friend')} cls="sc-ci--req">
                  <div class="sc-ci__acts">
                    <IconBtn icon="check" label={t('friends.accept')} pri onClick={() => void friendAct('POST', `/api/friends/${encodeURIComponent(p.username)}/accept`)} />
                    <IconBtn icon="x" label={t('friends.decline')} onClick={() => void friendAct('DELETE', `/api/friends/${encodeURIComponent(p.username)}`)} />
                  </div>
                </PersonRow>
              ))}
            </div>
            <div class="sc-group" data-testid="sc-convs">
              {threads.map((th) => (
                <button key={th.userId} type="button" class={`sc-ci sc-conv${th.unread ? ' sc-ci--u' : ''}`} data-user={th.username} onClick={() => void openDm(th.userId)}>
                  <Av frameTier={th.frameTier} url={th.avatarUrl ?? null} name={th.displayName} d={friendOf.has(th.username ?? '') ? presence(friendOf.get(th.username ?? '')!) : null} />
                  <div class="sc-nmbox"><span class="sc-ci__t">{th.displayName}</span><span class="sc-ci__m">{th.lastPreview}</span></div>
                  {th.unread > 0 && <div class="sc-ci__side"><span class="sc-badge">{th.unread}</span></div>}
                </button>
              ))}
            </div>
            {people.length > 0 && (
              <div class="sc-group">
                <p class="sc-h3">{t('social.online_suggest')}</p>
                {people.map((p) => (
                  <PersonRow key={p.username} p={p} sub={`@${p.username}`}>
                    <IconBtn icon="user-plus" label={t('social.add_btn')} pri onClick={() => void friendAct('POST', `/api/friends/${encodeURIComponent(p.username)}`)} />
                  </PersonRow>
                ))}
              </div>
            )}
            {data.outgoing.length > 0 && (
              <div class="sc-out">
                <h3 class="sc-h3">{t('social.outgoing')}</h3>
                <div class="sc-group">
                  {data.outgoing.map((p) => (
                    <PersonRow key={p.username} p={p} sub={t('social.req_sent')}>
                      <IconBtn icon="x" label={t('friends.cancel')} onClick={() => void friendAct('DELETE', `/api/friends/${encodeURIComponent(p.username)}`)} />
                    </PersonRow>
                  ))}
                </div>
              </div>
            )}
            <div class="sc-code"><span>{t('social.my_code')}</span> <code data-testid="sc-code">{code}</code>{' '}
              <Button variant="ghost" small onClick={() => void copyCode()}>{t(copied ? 'social.copied' : 'social.copy')}</Button></div>
          </div>
        </section>

        <section class="sc-pane sc-main">
          {view === 'notifs'
            ? <Notifs onBack={() => setView('chat')} />
            : (
              <div class="sc-empty">
                <span class="sc-empty__stone" aria-hidden="true" />
                <b class="sc-empty__t">{t('social.empty_title')}</b>
                <p class="sc-empty__p">{t('social.empty_body')}</p>
                <p class="sc-empty__p"><span>{t('social.my_code')}</span>: <b>{code}</b></p>
              </div>
            )}
        </section>
      </div>
      {dialog && <ChallengeDialog onSent={() => void loadChallenges()} onClose={() => setDialog(false)} />}
    </main>
  );
}

function Notifs({ onBack }: { onBack: () => void }) {
  const items = notifications.value;
  useEffect(() => {
    notifPageOpen.value = true;
    void refreshNotifications(); // marks what it shows as seen
    return () => { notifPageOpen.value = false; };
  }, []);
  return (
    <div class="sc-notifs">
      <header class="sc-th__head">
        <IconBtn icon="arrow-left" label={t('social.back')} lg onClick={onBack} />
        <h2 class="sc-th__name">{t('notif.title')}</h2>
        {items.some((n) => !n.read) && <Button variant="ghost" small onClick={() => void markNotifRead(null)}>{t('notif.read_all')}</Button>}
      </header>
      <div class="sc-log prows prows--tickets" aria-live="polite">
        {items.length === 0 && <p class="sc-status">{t('notif.empty')}</p>}
        {items.map((n) => {
          if (n.type === 'room_invite' && n.payload?.inviteId) return <RoomInviteRow key={n.id} n={n} />;
          const target = notifTarget(n);
          return (
            <a key={n.id} class={`pbell__item${n.read ? '' : ' is-unread'}`} href={target.startsWith('/room?') ? href(target) : target}
              onClick={() => { if (!n.read) void markNotifRead(n.id); }}>{notifText(n)}</a>
          );
        })}
      </div>
    </div>
  );
}

export default Social;
