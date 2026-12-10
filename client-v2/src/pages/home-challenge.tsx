/**
 * home-challenge.tsx — v1's Home "Thách đấu" picker (client/js/home-challenge.js, #361), same DOM and classes (#604 mimic (b)):
 * a popover under the button in .hq-go, a bottom sheet on a phone or when there is no room below. Opponents = friends +
 * visibly-online members, merged by username; one game with the quick-match pick's settings. "Tuỳ chọn khác" hands
 * over to the full ChallengeDialog. Styles: v1 shell.css (body.zen-lobby .hch).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import PresenceViewModule from '@v1/js/presence-view.js';
import type { ChallengeTarget } from '../challenge-dialog';
import { serverMessage, t } from '../i18n';
import type { Coded } from '../types';
import { Avatar } from '../ui';
import type { QmPick } from './home-screen';

type Desc = { state: string; key: string; tone: string; glyph: string };
type PresenceApi = { describe(st: unknown): Desc; stOfRow(row: unknown): unknown; isOnline(row: unknown): boolean };
const PV = ((PresenceViewModule as unknown as PresenceApi | undefined)?.describe ? PresenceViewModule : (window as any).PresenceView) as PresenceApi | undefined;

interface Row { username: string; displayName: string; avatarUrl?: string | null; st?: unknown }
export interface Person extends Row { friend: boolean; online: boolean }

const SHEET_MQ = '(max-width: 860px)';
const POPOVER_MIN_H = 460;
/** Quick-match time keys → clock (server MatchQueue.PRESETS; 'auto' plays m60). */
const PRESETS: Record<string, [string, number, number]> = {
  '1+0': ['blitz', 60, 0], '1+1': ['blitz', 60, 1], '3+2': ['blitz', 180, 2], '5+3': ['blitz', 300, 3],
  '7+3': ['blitz', 420, 3], '10+0': ['blitz', 600, 0],
  m60: ['per_move', 60, 0], m45: ['per_move', 45, 0], m30: ['per_move', 30, 0], m5: ['per_move', 5, 0],
};

/** v1 util.settings: the same game a quick match with this pick would seat. */
export function pickSettings(pick: QmPick) {
  const [timerMode, timerSeconds, timerIncrementSeconds] = PRESETS[pick.time] ?? PRESETS.m60!;
  return { boardSize: 17, winningRule: pick.rule, ranked: pick.rated === true, ruleSwap2: false, ruleWall: pick.wall === true, rulePortal: pick.portal === true, timerMode, timerSeconds, timerIncrementSeconds };
}

const onlineOf = (p: Row) => (PV ? PV.isOnline(p) : false);
/** v1 util.merge: friends first (online before offline), then online non-friends. */
export function mergePeople(friends: Row[], online: Row[]): Person[] {
  const by = new Map<string, Person>();
  for (const f of friends) by.set(f.username, { ...f, friend: true, online: onlineOf(f) });
  for (const o of online) { const had = by.get(o.username); if (had) had.online = true; else by.set(o.username, { ...o, friend: false, online: true }); }
  return [...by.values()].sort((a, b) => Number(b.friend) - Number(a.friend) || Number(b.online) - Number(a.online) || a.displayName.localeCompare(b.displayName));
}
function statusOf(p: Person): { desc: Desc; label: string } {
  const desc = PV ? PV.describe(PV.stOfRow(p))
    : (p.online ? { state: 'online', key: 'challenge.online', tone: 'ok', glyph: 'fill' } : { state: 'offline', key: 'challenge.offline', tone: 'off', glyph: 'hollow' });
  return { desc, label: desc.state === 'offline' ? t('challenge.offline') : t(desc.key) };
}

export function HomeChallenge({ pick, ruleParts, onSent, onMore, onClose }: {
  pick: QmPick; ruleParts: string[];
  onSent: (name: string) => void;
  onMore: (to: ChallengeTarget | null) => void;
  /** focusAnchor: Escape / ✕ / sent give focus back to the Thách đấu button. */
  onClose: (focusAnchor: boolean) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<'all' | 'friends' | 'online'>('all');
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState<Person | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);

  // Popover under the button when there is room for search + rows + send, else a bottom sheet (v1).
  useLayoutEffect(() => {
    const anchor = document.getElementById('qm-challenge');
    const el = panel.current;
    if (!anchor || !el) return;
    const below = innerHeight - anchor.getBoundingClientRect().bottom - 24;
    const asSheet = !!matchMedia?.(SHEET_MQ).matches || below < POPOVER_MIN_H;
    setSheet(asSheet);
    if (!asSheet) { el.style.setProperty('--ch-x', `${Math.max(0, anchor.offsetLeft)}px`); el.style.setProperty('--ch-max', `${below}px`); }
    search.current?.focus();
  }, []);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const anchor = document.getElementById('qm-challenge');
      if (panel.current?.contains(e.target as Node) || anchor?.contains(e.target as Node)) return;
      // Sheet: the tap lands on the scrim — it only closes, never also activates what is under it.
      if (panel.current?.classList.contains('hch--sheet')) document.addEventListener('click', (c) => { c.preventDefault(); c.stopPropagation(); }, { capture: true, once: true });
      onClose(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    const ac = new AbortController();
    const get = (u: string) => fetch(u, { credentials: 'same-origin', signal: ac.signal }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
    Promise.allSettled([get('/api/friends'), get('/api/challenges/online')]).then(([f, o]) => {
      if (ac.signal.aborted) return;
      if (f.status === 'rejected' && o.status === 'rejected') { setFailed(true); return; }
      setPeople(mergePeople(f.status === 'fulfilled' ? f.value.friends ?? [] : [], o.status === 'fulfilled' ? o.value.players ?? [] : []));
    });
    return () => { document.removeEventListener('pointerdown', onDown, true); ac.abort(); };
  }, []);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (people ?? []).filter((p) => (tab === 'friends' ? p.friend : tab === 'online' ? p.online : true)
      && (!needle || p.displayName.toLowerCase().includes(needle) || p.username.toLowerCase().includes(needle)));
  }, [people, tab, q]);
  const pickNow = chosen && shown.includes(chosen) ? chosen : null;
  const note = failed ? t('friends.error') : people === null ? t('challenge.loading') : shown.length ? ''
    : q.trim() ? t('challenge.no_match') : tab === 'friends' ? t('social.none_friends') : tab === 'online' ? t('home.ch_empty_online') : t('home.ch_empty');

  async function send() {
    if (!pickNow || busy) return;
    const who = pickNow;
    setBusy(true);
    setStatus('');
    try {
      const res = await fetch('/api/challenges', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: who.username, settings: pickSettings(pick), games: 1, stake: 'none' }),
      });
      const body = await res.json().catch(() => ({})) as Coded;
      if (!res.ok) { setStatus(res.status === 403 && !body.error ? t('challenge.members_only') : (serverMessage(body) || t('friends.error'))); return; }
      onClose(true);
      onSent(who.displayName);
    } catch { setStatus(t('friends.error')); } finally { setBusy(false); }
  }

  return (
    <div ref={panel} id="home-ch" class={`hch${sheet ? ' hch--sheet' : ''}`} role="dialog" aria-labelledby="home-ch-title" data-testid="modal-challenge"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(true); } }}>
      <div class="hch__head">
        <h2 class="hch__title" id="home-ch-title">{t('home.ch_title')}</h2>
        <button type="button" class="hch__x" aria-label={t('modal.close')} onClick={() => onClose(true)}>✕</button>
      </div>
      <input ref={search} type="search" class="hch__search" placeholder={t('home.ch_search')} aria-label={t('home.ch_search')} value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      <div class="hch__tabs" role="group" aria-label={t('home.ch_filter_aria')}>
        {(['all', 'friends', 'online'] as const).map((k) => (
          <button key={k} type="button" class="hch__tab" data-tab={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t(`home.ch_${k}`)}</button>
        ))}
      </div>
      <p class="hch__note" hidden={!note}>{note}</p>
      <ul class="hch__list" aria-label={t('home.ch_list_aria')}>
        {shown.map((p) => {
          const s = statusOf(p);
          return (
            <li key={p.username}>
              <button type="button" class="hch__row" data-u={p.username} aria-pressed={pickNow === p} onClick={() => { setChosen(p); setStatus(''); }}>
                <span class={`hch__av${p.online ? ' is-on' : ''}`}>
                  <Avatar url={p.avatarUrl ?? null} name={p.displayName} small />
                  {s.desc.state !== 'offline' && <span class={`pres-dot pres-dot--${s.desc.tone} pres-dot--${s.desc.glyph} hch__pd`} aria-hidden="true" />}
                </span>
                <span class="hch__name"><span class="hch__dn">{p.displayName}</span><span class="hch__st">{s.label}</span></span>
                {p.friend && <span class="hch__tag">{t('home.ch_friend_tag')}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <p class="hch__rules"><span class="hch__rules-l">{t('home.ch_with')}</span>{ruleParts.map((r) => <span key={r} class="rtag">{r}</span>)}</p>
      <p class="hch__status" role="status">{status}</p>
      <button type="button" class="hch__send" disabled={!pickNow || busy} onClick={() => void send()}>
        {pickNow ? t('home.ch_send', { name: pickNow.displayName }) : t('home.ch_pick')}
      </button>
      <div class="hch__foot">
        <button type="button" class="link-action hch__more" onClick={() => {
          onClose(true); // focus back on Thách đấu first: the dialog returns focus to whatever was focused when it opened
          onMore(pickNow ? { username: pickNow.username, displayName: pickNow.displayName, avatarUrl: pickNow.avatarUrl } : null);
        }}>{t('home.ch_more')}</button>
        <span class="hch__ttl">{t('home.ch_ttl')}</span>
      </div>
    </div>
  );
}
