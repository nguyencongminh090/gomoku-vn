/**
 * tournament.tsx — Tournament List (/tournaments) and Tournament Detail (/tournament?id=...)
 * Full parity port of client/js/tournaments.js + client/tournament.html + client/js/tournament-detail.js.
 */ // before tournament.css: v1 loads lobby + shell sheets first
import './tournament.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { serverMessage, t } from '../i18n';
import { confirmDialog } from '../confirm-dialog';
import { clubPath, href, navigate, replayPath, route, tournamentMatchPath, tournamentPath } from '../router';
import { pushToast } from '../shell-store';
import { connect, getClient, me, onClient } from '../socket';
import { TournamentStandings } from '../tournament-bracket';
import { Home } from './home';
import {
  aroundWindow, byStateThenTime, computeLiveTeamStandings, computeStandings, dayParts, FINISHED_STATES,
  fmtScore, formatDateTime, formatHoursRemaining, formatLabel, groupByDay, hasTime, isAutoQueue, isOpenRR,
  isWalkoverReason, leftLabel, numberBracketMatches, pairingsByMatchId, pickNextMatch, resolveBracketView,
  roundLabelOf, sectionizeTournaments, slotPlaceholder, sortTime, stateLabel, stateRank, statusBadgeInfo,
  timeControlLabel, timeLabel, whenLabel,
  type HomeMyMatch, type TournamentDetail, type TournamentEntry, type TournamentGameRow,
  type TournamentPairing, type TournamentSummary,
} from '../tournament-core';
import { CreateTournamentModal, ReasonModal, TimePickerModal, type CreateTournamentPayload } from '../tournament-modals';
import { Avatar, Button, DialogButton, Icon, Link } from '../ui';
import { SeedSummary } from '../seed';

const READY_INTENT_KEY = 'gvn_tournament_ready_intent';
const READY_INTENT_MAX_AGE_MS = 30_000;
const STATUS_ICON: Record<string, string> = { draft: 'calendar', active: 'sword', completed: 'flag-checkered', cancelled: 'x' };
const GAME_REASON_KEY: Record<string, string> = {
  win: 'history.reason_normal', agreement: 'history.reason_draw_agreement', normal: 'history.reason_normal',
  resign: 'game.btn_resign', timeout: 'history.reason_timeout', draw_agreement: 'history.reason_draw_agreement',
  board_full: 'history.reason_board_full',
};

function storeReadyIntent(tournamentId: string, pairingId: string): void {
  try {
    sessionStorage.setItem(READY_INTENT_KEY, JSON.stringify({ tournamentId, pairingId, ts: Date.now() }));
  } catch { /* storage blocked */ }
}

function takeReadyIntent(tournamentId: string, pairingId: string | null): boolean {
  let raw: string | null = null;
  try { raw = sessionStorage.getItem(READY_INTENT_KEY); sessionStorage.removeItem(READY_INTENT_KEY); } catch { return false; }
  if (!raw || !pairingId) return false;
  try {
    const it = JSON.parse(raw) as { tournamentId?: string; pairingId?: string; ts?: number };
    const age = Date.now() - Number(it.ts);
    return it.tournamentId === tournamentId && it.pairingId === pairingId && age >= 0 && age <= READY_INTENT_MAX_AGE_MS;
  } catch { return false; }
}

function ClubAvatar({ tag, color, name, cls = 'pav--sm' }: { tag?: string | null; color?: string | null; name: string; cls?: string }) {
  const label = tag || name.trim().slice(0, 2).toUpperCase() || '?';
  return <span class={`pav ${cls}`} style={color ? { background: `var(--club-${color}, ${color})` } : undefined} aria-hidden="true">{label}</span>;
}

/** v1's body class for this view (its sheets scope on it); the platform class `pl` is not on those v1 pages. */
function useBodyClass(name: string) {
  useLayoutEffect(() => {
    const b = document.body.classList;
    b.remove('pl');
    b.add(name);
    return () => { b.remove(name); b.add('pl'); };
  }, [name]);
}

/** v1's hand-drawn ink stroke under a page title. */
const Stroke = ({ cls = '' }: { cls?: string }) => (
  <svg class={`tm4-stroke${cls}`} viewBox="0 0 220 14" aria-hidden="true"><path d="M3 9 C 40 3, 70 12, 110 7 S 180 3, 217 8" /></svg>
);

// ═══════════════════════════════════════════════════════════════════════════
// Tournament List View (/tournaments)
// ═══════════════════════════════════════════════════════════════════════════

function TournamentListView() {
  const user = me.value;
  useBodyClass('zen-lobby');
  const [list, setList] = useState<TournamentSummary[]>([]);
  const [listed, setListed] = useState(false);
  const [liveMap, setLiveMap] = useState<Map<string, number>>(new Map());
  const [myMatches, setMyMatches] = useState<HomeMyMatch[] | null>(null);
  const [pending, setPending] = useState<Map<string, 'register' | 'unregister'>>(new Map());
  const [toast, setToast] = useState<{ text: string; undoId: string | null } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [clubSlug, setClubSlug] = useState<string | null>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // #693: no answer within 10 s (dropped socket): give the button back rather than stay busy forever.
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armPendingTimeout = () => {
    if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    pendingTimerRef.current = setTimeout(() => { if (pendingRef.current.size) setPending(new Map()); }, 10_000);
  };

  // #694: the 5 s undo window pauses while the pointer or focus is on the toast (WCAG 2.2.1), and a
  // keyboard registration moves focus to Undo, then back to the row after undo (WCAG 2.4.3).
  // Refs only: the socket handlers keep the closures of the render that subscribed them.
  const toastRef = useRef<HTMLDivElement>(null);
  const toastLeftRef = useRef(0);
  const toastStartedRef = useRef(0);
  const toastHoverRef = useRef(false);
  const keyboardRef = useRef(false);
  const focusAfterRef = useRef<'undo' | { id: string } | null>(null);

  const stopToastTimer = () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = null;
  };
  const hideToast = () => {
    stopToastTimer();
    toastHoverRef.current = false; // a removed element gets no pointerleave
    setToast(null);
  };
  const pauseToast = () => {
    if (!toastTimerRef.current) return;
    stopToastTimer();
    toastLeftRef.current = Math.max(1000, toastLeftRef.current - (Date.now() - toastStartedRef.current));
  };
  const resumeToast = () => {
    const el = toastRef.current;
    if (!el || toastTimerRef.current || toastHoverRef.current || el.contains(document.activeElement)) return;
    toastStartedRef.current = Date.now();
    toastTimerRef.current = setTimeout(hideToast, toastLeftRef.current);
  };

  const showUndoToast = (text: string, undoId: string | null) => {
    stopToastTimer();
    toastLeftRef.current = 5000;
    setToast({ text, undoId }); // the layout effect below starts the timer
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') keyboardRef.current = true; };
    const onPointer = () => { keyboardRef.current = false; };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
    };
  }, []);

  useLayoutEffect(() => {
    const want = focusAfterRef.current;
    focusAfterRef.current = null;
    if (want === 'undo') {
      toastRef.current?.querySelector('button')?.focus({ preventScroll: true });
    } else if (want) {
      const row = Array.from(document.querySelectorAll<HTMLElement>('.tm4-item')).find((n) => n.dataset.tournamentId === want.id);
      (row?.querySelector<HTMLElement>('[data-action="register"]') ?? row?.querySelector<HTMLElement>('.tm4-item__link'))?.focus({ preventScroll: true });
    }
    resumeToast(); // after the focus move, so a focused Undo holds the toast
  }, [toast, list]);

  useEffect(() => {
    try {
      const slug = sessionStorage.getItem('gvn_club_tournament');
      sessionStorage.removeItem('gvn_club_tournament');
      if (slug) { setClubSlug(slug); setCreateOpen(true); }
    } catch { /* ignore */ }
    return () => {
      stopToastTimer();
      if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    };
  }, []);

  const loadMyMatches = () => {
    const u = me.value;
    if (!u || u.isGuest) { setMyMatches([]); return; }
    fetch('/api/home', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { myMatches?: HomeMyMatch[] } | null) => { if (d) setMyMatches(d.myMatches || []); })
      .catch(() => {});
  };

  useEffect(() => { loadMyMatches(); }, [user?.userId]);

  useEffect(() => {
    if (!user) return undefined;
    connect();
    let cleanupSock: (() => void) | null = null;
    const offClient = onClient((c) => {
      const sock = c.socket;
      if (!sock) return;
      const map = new Map<string, TournamentSummary>();
      const settle = () => {
        const uid = me.value?.userId;
        const cur = new Map(pendingRef.current);
        let changed = false;
        for (const [id, act] of cur) {
          const item = map.get(id);
          if (!item) { cur.delete(id); changed = true; continue; }
          const entered = !!uid && (item.entryUserIds || []).includes(uid);
          if (act === 'register' && entered) {
            cur.delete(id); changed = true;
            showUndoToast(t('tournaments.toast_registered', { name: item.name }), id);
            if (keyboardRef.current) focusAfterRef.current = 'undo';
          } else if (act === 'unregister' && !entered) {
            cur.delete(id); changed = true;
            showUndoToast(t('tournaments.toast_unregistered', { name: item.name }), null);
            if (keyboardRef.current) focusAfterRef.current = { id };
          }
        }
        if (changed) setPending(cur);
      };
      const onList = (d: { tournaments?: TournamentSummary[] }) => {
        map.clear();
        for (const x of d?.tournaments || []) map.set(x.tournamentId, x);
        settle();
        setList(Array.from(map.values()));
        setListed(true);
      };
      const onPatch = (d: { upserts?: TournamentSummary[]; removed?: string[] }) => {
        let touchesMe = false;
        const uid = me.value?.userId;
        for (const id of d?.removed || []) map.delete(id);
        for (const x of d?.upserts || []) {
          const prev = map.get(x.tournamentId);
          if (prev && prev.status !== x.status && uid && (x.entryUserIds || []).includes(uid)) touchesMe = true;
          map.set(x.tournamentId, x);
        }
        settle();
        setList(Array.from(map.values()));
        if (touchesMe) setTimeout(loadMyMatches, 800);
      };
      const onLive = (d: { matches?: Array<{ tournamentId: string }> }) => {
        const lm = new Map<string, number>();
        for (const m of d?.matches || []) lm.set(m.tournamentId, (lm.get(m.tournamentId) || 0) + 1);
        setLiveMap(lm);
      };
      const onCreated = (d: { tournamentId?: string }) => {
        if (d?.tournamentId) navigate(tournamentPath(d.tournamentId));
      };
      const onErr = (d: { code?: string; message?: string }) => {
        if (pendingRef.current.size) setPending(new Map());
        showUndoToast(serverMessage(d), null);
      };
      const onConnect = () => {
        c.emit('tournament:subscribe');
        c.emit('live_matches:subscribe');
      };
      sock.on('tournament:list', onList);
      sock.on('tournament:list_patch', onPatch);
      sock.on('live_matches:list', onLive);
      sock.on('tournament:created', onCreated);
      sock.on('tournament:error', onErr);
      sock.on('connect', onConnect);
      c.emit('tournament:subscribe');
      c.emit('live_matches:subscribe');
      cleanupSock = () => {
        sock.off('tournament:list', onList);
        sock.off('tournament:list_patch', onPatch);
        sock.off('live_matches:list', onLive);
        sock.off('tournament:created', onCreated);
        sock.off('tournament:error', onErr);
        sock.off('connect', onConnect);
        c.emit('tournament:unsubscribe');
        c.emit('live_matches:unsubscribe');
      };
    });
    return () => { cleanupSock?.(); offClient(); };
  }, [user?.userId]);

  const { mine, open, running, done } = useMemo(
    () => sectionizeTournaments(list, user?.userId ?? null, liveMap),
    [list, user?.userId, liveMap],
  );
  const nextMatch = useMemo(() => (user && !user.isGuest && myMatches ? pickNextMatch(myMatches) : null), [user, myMatches]);

  const doRegister = async (x: TournamentSummary) => {
    if (x.playMode === 'autoQueue' && !(await confirmDialog({ message: t('tdetail.auto_register_confirm') }))) return;
    const next = new Map(pending);
    next.set(x.tournamentId, 'register');
    setPending(next);
    getClient()?.emit('tournament:register', { tournamentId: x.tournamentId });
    armPendingTimeout();
  };

  const doUndoRegister = (tournamentId: string) => {
    hideToast();
    const next = new Map(pending);
    next.set(tournamentId, 'unregister');
    setPending(next);
    getClient()?.emit('tournament:unregister', { tournamentId });
    armPendingTimeout();
  };

  const doCreate = (payload: CreateTournamentPayload) => {
    getClient()?.emit('tournament:create', payload);
    setClubSlug(null);
  };

  const renderFacts = (x: TournamentSummary, extraLive = false) => {
    const tc = timeControlLabel(x);
    const showStart = x.status === 'draft' && hasTime(x.startsAt);
    const liveN = extraLive ? (liveMap.get(x.tournamentId) || 0) : 0;
    return (
      <div class="tm4-facts">
        {showStart && (
          <span class="tm4-num"><b>{timeLabel(x.startsAt)}</b>{leftLabel(x.startsAt) ? ` · ${leftLabel(x.startsAt)}` : ''}</span>
        )}
        <span><b>{formatLabel(x.format, true)}</b></span>
        {tc && <span class="tm4-num"><b>{tc}</b></span>}
        {x.format === 'team'
          ? <span>{t('tournaments.teams_count', { n: x.teamCount || 0 })}</span>
          : <span class="tm4-num"><b>{x.maxPlayers ? `${x.playerCount}/${x.maxPlayers}` : String(x.playerCount)}</b> {t('tournaments.players_suffix')}</span>}
        {liveN > 0 && <span class="tm4-live"><Icon name="ph-regular-broadcast" />{t('tournaments.live_count', { n: liveN })}</span>}
      </div>
    );
  };

  const renderDays = (items: TournamentSummary[], rightOf: (x: TournamentSummary) => preact.ComponentChildren, extraLive = false) => (
    groupByDay(items).map(({ day, items: group }, i) => {
      const p = dayParts(day);
      return (
        <div key={day || 'undated'} class="tm4-day" style={{ '--i': String(Math.min(i, 7)) }}>
          {p
            ? <div class="tm4-day__d tm4-num">{p.date}<span>{p.weekday}</span></div>
            : <div class="tm4-day__d">{t('tournaments.no_date')}</div>}
          <div class="tm4-day__items">
            {group.map((x) => (
              <div key={x.tournamentId} class="tm4-item" data-tournament-id={x.tournamentId}>
                <div class="tm4-item__t">
                  <h3><Link class="tm4-item__link" to={tournamentPath(x.tournamentId)}>{x.name}</Link></h3>
                  {rightOf(x)}
                </div>
                {renderFacts(x, extraLive)}
              </div>
            ))}
          </div>
        </div>
      );
    })
  );

  let primaryLeft = nextMatch ? 0 : 1;

  return (
    <div class="lobby-layout lobby-layout--single" data-testid="tournament-list-page">
    <main class="lobby" role="main">
      <header class="zen-hero lobby-bar">
        <div>
          <span class="zen-hero__eyebrow">{t('lobby.eyebrow_tournaments')}</span>
          <h1 class="zen-hero__title">{t('lobby.title_tournaments')}</h1>
          <Stroke cls=" tm4-stroke--hero" />
          {listed && (
            <p class="zen-hero__sub">
              {list.length === 0 ? t('lobby.hero_tournaments_empty') : t('lobby.hero_tournaments').split('{n}').flatMap((part, i) => (i ? [<b>{list.length}</b>, part] : [part]))}
            </p>
          )}
        </div>
        <div class="lobby-bar__actions">
          {user && !user.isGuest && (
            <button type="button" class="link-action link-action--primary" id="btn-create-tournament" data-testid="btn-create-tournament" onClick={() => setCreateOpen(true)}>
              <Icon name="ph-regular-plus-circle" /> <span>{t('tournaments.btn_create')}</span>
            </button>
          )}
        </div>
      </header>

      <div class="tab-panel is-active tm4" id="panel-tournaments">

      {/* Next match hero */}
      {nextMatch && (() => {
        const m = nextMatch;
        const detail = tournamentPath(m.tournamentId);
        let head = '', sub = '', primary = '', to = detail, isReady = false, pathLink = true;
        if (m.state === 'InProgress') {
          head = t('tournaments.next_live');
          primary = t('tdetail.btn_enter_match');
          to = tournamentMatchPath(m.tournamentId, m.pairingId);
        } else if (m.state === 'Ready') {
          head = m.autoQueue ? t('tdetail.auto_assigned') : (whenLabel(m.agreedTime) || t('tournaments.next_ready'));
          sub = m.autoQueue ? '' : (leftLabel(m.agreedTime) || t('tournaments.next_due'));
          primary = t('tdetail.btn_ready');
          to = tournamentPath(m.tournamentId, { ready: m.pairingId });
          isReady = true;
        } else if (m.autoQueue) {
          head = t('tdetail.auto_waiting');
          primary = t('tournaments.next_path');
          pathLink = false;
        } else if (m.state === 'Reported') {
          head = t('tournaments.next_reported');
          sub = m.deadline ? t('tournaments.next_deadline', { left: leftLabel(m.deadline) || t('tdetail.deadline_overdue') }) : '';
          primary = t('tournaments.next_view_time');
          to = tournamentPath(m.tournamentId, { pairing: m.pairingId });
        } else {
          head = t('tournaments.next_unscheduled');
          sub = m.deadline ? t('tournaments.next_deadline', { left: leftLabel(m.deadline) || t('tdetail.deadline_overdue') }) : '';
          primary = t('tdetail.btn_report');
          to = tournamentPath(m.tournamentId, { report: m.pairingId });
        }
        return (
          <section class="tm4-sec" id="t-next" data-testid="t-next">
            <div class="tm4-now">
              <div class="tm4-now__when">
                <span class="tm4-mine"><Icon name="ph-regular-sword" />{head}</span>
                {sub && <span class="tm4-sub">{sub}</span>}
              </div>
              <div class="tm4-now__vs">
                <Avatar frameTier={m.opponentFrameTier} url={null} name={m.opponent || '—'} />
                <div class="tm4-now__who">
                  <b class="tm4-name">{t('tournaments.next_vs', { name: m.opponent })}</b>
                  <span class="tm4-sub tm4-name">{m.tournamentName}</span>
                </div>
              </div>
              <div class="tm4-cta">
                <a class="pbtn pbtn--primary pbtn--lg" href={href(to)} onClick={(e) => {
                  e.preventDefault();
                  if (isReady) storeReadyIntent(m.tournamentId, m.pairingId);
                  navigate(to);
                }}>{primary}</a>
                {pathLink && <Link class="tm4-quiet" to={detail}>{t('tournaments.next_path')}</Link>}
              </div>
            </div>
          </section>
        );
      })()}

      {!nextMatch && user && !user.isGuest && myMatches && <p class="tm4-nomatch" id="t-nomatch">{t('tournaments.no_next_match')}</p>}

      {mine.length > 0 && (
        <section class="tm4-sec" id="t-mine">
          <h2>{t('tournaments.sec_mine')}</h2>
          {renderDays(mine, (x) => {
            if (x.status === 'active') return <span class="tm4-mine"><Icon name="ph-regular-sword" />{t('tournaments.filter_active')}</span>;
            if (x.organizerId === user?.userId) return <span class="tm4-mine"><Icon name="ph-regular-crown-simple" />{t('tournaments.status_organizer_short')}</span>;
            return <span class="tm4-mine"><Icon name="ph-regular-check-circle" />{t('tournaments.status_registered')}</span>;
          }, true)}
        </section>
      )}

      {open.length > 0 && (
        <section class="tm4-sec" id="t-open">
          <h2>{t('tournaments.sec_open')}</h2>
          <p class="tm4-sub">{t('tournaments.sec_open_sub')}</p>
          {renderDays(open, (x) => {
            if (x.format === 'team') {
              return x.registrationOpen !== false
                ? <Button to={tournamentPath(x.tournamentId)}>{t('tournaments.btn_choose_roster')}</Button>
                : <span class="tm4-sub">{t('tournaments.status_full')}</span>;
            }
            if (x.registrationOpen === false) {
              const full = x.maxPlayers && x.playerCount >= x.maxPlayers;
              return <span class="tm4-sub">{t(full ? 'tournaments.status_full' : 'tournaments.status_reg_closed')}</span>;
            }
            if (!user) return null;
            if (user.isGuest) return <span class="tm4-sub">{t('tournaments.guest_login_to_register')}</span>;
            const isPrimary = primaryLeft > 0;
            if (isPrimary) primaryLeft--;
            const busy = pending.get(x.tournamentId) === 'register';
            return (
              <Button
                variant={isPrimary ? 'primary' : 'default'}
                data-action="register"
                aria-disabled={busy ? 'true' : undefined}
                aria-busy={busy ? 'true' : undefined}
                onClick={() => { if (!busy) doRegister(x); }}
              >
                {t('tournaments.btn_register')}
              </Button>
            );
          })}
        </section>
      )}

      {running.length > 0 && (
        <section class="tm4-sec tm4-sec--more">
          <details class="tm4-more" id="t-running">
            <summary>
              <span>{t('tournaments.sec_running')}</span>
              <span class="tm4-more__n tm4-num">{t('tournaments.n_tournaments', { n: running.length })}</span>
            </summary>
            <div class="tm4-day__items">
              {running.map((x) => (
                <div key={x.tournamentId} class="tm4-item" data-tournament-id={x.tournamentId}>
                  <div class="tm4-item__t"><h3><Link class="tm4-item__link" to={tournamentPath(x.tournamentId)}>{x.name}</Link></h3></div>
                  {renderFacts(x, true)}
                </div>
              ))}
            </div>
          </details>
        </section>
      )}

      {done.length > 0 && (
        <section class="tm4-sec tm4-sec--more">
          <details class="tm4-more" id="t-done">
            <summary>
              <span>{t('tournaments.sec_done')}</span>
              <span class="tm4-more__n tm4-num">{t('tournaments.n_tournaments', { n: done.length })}</span>
            </summary>
            <div class="tm4-day__items">
              {done.map((x) => (
                <div key={x.tournamentId} class="tm4-item" data-tournament-id={x.tournamentId}>
                  <div class="tm4-item__t">
                    <h3><Link class="tm4-item__link" to={tournamentPath(x.tournamentId)}>{x.name}</Link></h3>
                    {x.status === 'cancelled'
                      ? <span class="tm4-sub">{t('tournaments.status_cancelled')}</span>
                      : x.champion ? <span class="tm4-champ"><Icon name="ph-regular-trophy" /><span class="tm4-name">{x.champion.name}</span></span> : null}
                  </div>
                  {renderFacts(x)}
                </div>
              ))}
            </div>
          </details>
        </section>
      )}

      {toast && (
        <div
          class="v2-tourn-toast"
          role="status"
          aria-live="polite"
          ref={toastRef}
          onPointerEnter={() => { toastHoverRef.current = true; pauseToast(); }}
          onPointerLeave={() => { toastHoverRef.current = false; resumeToast(); }}
          onFocusIn={pauseToast}
          onFocusOut={() => { setTimeout(resumeToast, 0); }}
        >
          <span>{toast.text}</span>
          {toast.undoId && <button type="button" onClick={() => doUndoRegister(toast.undoId!)}>{t('tournaments.undo')}</button>}
        </div>
      )}

      <CreateTournamentModal open={createOpen} clubSlug={clubSlug} onClose={() => { setCreateOpen(false); setClubSlug(null); }} onSubmit={doCreate} />
      {listed && list.length === 0 && (
        <div class="tm4-empty" id="tournament-list">
          <p class="tm4-empty__t">{t('tournaments.no_tournaments')}</p>
          <p class="tm4-sub">{t('tournaments.no_tournaments_sub')}</p>
        </div>
      )}
      </div>
    </main>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Team Draft & Live Scoreboard Panel (format === 'team')
// ═══════════════════════════════════════════════════════════════════════════

interface StaffClub { slug: string; name: string; tag?: string | null; color?: string | null; role: string }
interface ClubMember { username: string; displayName: string; frameTier?: number; avatarUrl: string | null; rating: number | null }

function TeamPanel({
  tour,
  pairings,
  isOrg,
}: {
  tour: TournamentDetail;
  pairings: TournamentPairing[];
  isOrg: boolean;
}) {
  const user = me.value;
  const [staffClubs, setStaffClubs] = useState<StaffClub[]>([]);
  const [selectedSlug, setSelectedSlug] = useState('');
  const [membersByKey, setMembersByKey] = useState<Record<string, ClubMember[]>>({});
  const [pickedBySlug, setPickedBySlug] = useState<Record<string, string[]>>({});
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (tour.format !== 'team' || tour.status !== 'draft' || !user || user.isGuest) return;
    let alive = true;
    fetch('/api/clubs/mine', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { clubs?: StaffClub[] } | null) => {
        if (!alive || !d) return;
        const staff = (d.clubs || []).filter((c) => c.role === 'owner' || c.role === 'officer');
        setStaffClubs(staff);
        if (staff.length) setSelectedSlug((prev) => prev || staff[0]!.slug);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [tour.format, tour.status, user?.userId]);

  const cat = tour.ruleSet?.winningRule || 'freestyle';
  const rosterKey = selectedSlug ? `${selectedSlug}|${cat}` : '';

  useEffect(() => {
    if (tour.format !== 'team' || tour.status !== 'draft' || !selectedSlug || membersByKey[rosterKey]) return;
    let alive = true;
    fetch(`/api/clubs/${encodeURIComponent(selectedSlug)}?category=${encodeURIComponent(cat)}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { leaderboard?: ClubMember[] } | null) => {
        if (!alive || !d) return;
        const members = (d.leaderboard || []).map((m) => ({
          username: m.username, displayName: m.displayName, frameTier: m.frameTier, avatarUrl: m.avatarUrl || null, rating: m.rating ?? null,
        }));
        setMembersByKey((prev) => ({ ...prev, [rosterKey]: members }));
        const existing = (tour.teams || []).find((tm) => tm.clubSlug === selectedSlug);
        if (existing?.roster?.length) {
          setPickedBySlug((prev) => {
            if (prev[selectedSlug]) return prev;
            const picked = existing.roster
              .map((r) => members.find((m) => m.displayName === r.displayName)?.username)
              .filter(Boolean) as string[];
            return picked.length ? { ...prev, [selectedSlug]: picked } : prev;
          });
        }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [tour.format, tour.status, selectedSlug, cat, rosterKey]);

  if (tour.format !== 'team') return null;

  if (tour.status !== 'draft') {
    const liveTeams = computeLiveTeamStandings(tour, pairings);
    if (liveTeams.length < 2) return null;
    const [left, right] = [...liveTeams].sort((a, b) => (a.teamOrder || 0) - (b.teamOrder || 0));
    const isCompleted = tour.status === 'completed';
    const tiedFirst = left!.score === right!.score;
    const rankPill = (tm: typeof left) => {
      if (!isCompleted) return t('tdetail.team_rank', { n: tm!.liveRank });
      if (tiedFirst) return t('tdetail.team_tied_first_n');
      return tm!.liveRank === 1 ? t('tdetail.team_champion_n') : t('tdetail.team_runner_up_n');
    };
    return (
      <section class="team-overview" id="team-scoreboard">
        <div class="team-scoreboard">
          <div class="team-scoreboard__side">
            <ClubAvatar tag={left!.clubTag} color={left!.clubColor} name={left!.clubName} cls="pav--md" />
            <div class="team-scoreboard__info">
              <Link class="team-scoreboard__name" to={clubPath(left!.clubSlug)}>{left!.clubName}</Link>
              <div class="team-scoreboard__meta">
                <span class="team-rank-pill">{rankPill(left)}</span>
                <span>{t('tdetail.team_wins', { n: left!.wins })}</span>
                <span>{t('tdetail.team_draws', { n: left!.draws })}</span>
                <span>{t('tdetail.team_losses', { n: left!.losses })}</span>
              </div>
            </div>
          </div>
          <div class="team-scoreboard__center" aria-label={t('tdetail.team_score_label')}>
            <span>{fmtScore(left!.score)}</span><span>:</span><span>{fmtScore(right!.score)}</span>
          </div>
          <div class="team-scoreboard__side team-scoreboard__side--right">
            <div class="team-scoreboard__info">
              <Link class="team-scoreboard__name" to={clubPath(right!.clubSlug)}>{right!.clubName}</Link>
              <div class="team-scoreboard__meta">
                <span class="team-rank-pill">{rankPill(right)}</span>
                <span>{t('tdetail.team_wins', { n: right!.wins })}</span>
                <span>{t('tdetail.team_draws', { n: right!.draws })}</span>
                <span>{t('tdetail.team_losses', { n: right!.losses })}</span>
              </div>
            </div>
            <ClubAvatar tag={right!.clubTag} color={right!.clubColor} name={right!.clubName} cls="pav--md" />
          </div>
        </div>
      </section>
    );
  }

  const boardCount = tour.ruleSet?.boardCount || 3;
  const teams = tour.teams || [];
  const staffSlugs = new Set(staffClubs.map((c) => c.slug));
  const eligibleClubs = staffClubs.filter((c) => teams.length < 2 || teams.some((tm) => tm.clubSlug === c.slug));
  const activeSlug = eligibleClubs.some((c) => c.slug === selectedSlug) ? selectedSlug : (eligibleClubs[0]?.slug || '');
  const members = activeSlug ? membersByKey[`${activeSlug}|${cat}`] : undefined;
  const pickedSet = new Set(pickedBySlug[activeSlug] || []);
  const q = search.trim().toLocaleLowerCase('vi');
  const filtered = (members || []).filter((m) => !q || `${m.username} ${m.displayName}`.toLocaleLowerCase('vi').includes(q));
  const orderedPreview = (members || [])
    .filter((m) => pickedSet.has(m.username))
    .sort((a, b) => (Number(b.rating != null) - Number(a.rating != null)) || ((b.rating ?? 0) - (a.rating ?? 0)) || a.username.localeCompare(b.username));
  const existingForSlug = teams.some((tm) => tm.clubSlug === activeSlug);

  const togglePick = (username: string) => {
    const cur = new Set(pickedBySlug[activeSlug] || []);
    if (cur.has(username)) cur.delete(username); else cur.add(username);
    setPickedBySlug((prev) => ({ ...prev, [activeSlug]: Array.from(cur) }));
  };

  return (
    <section class="team-overview">
      <div class="team-card" id="team-registered-panel">
        <div class="team-card__head"><h3 class="team-card__title">{t('tdetail.team_registered_title', { n: teams.length })}</h3></div>
        {teams.length ? (
          <div class="team-grid">
            {teams.map((tm) => (
              <div key={tm.clubSlug} class="team-box" data-team-slug={tm.clubSlug}>
                <div class="team-box__top">
                  <div class="team-box__club">
                    <ClubAvatar tag={tm.clubTag} color={tm.clubColor} name={tm.clubName} />
                    <Link to={clubPath(tm.clubSlug)}>{tm.clubName}</Link>
                  </div>
                  {(isOrg || staffSlugs.has(tm.clubSlug)) && (
                    <Button variant="soft-danger" small onClick={async () => {
                      if (await confirmDialog({ message: t('tdetail.team_withdraw_confirm'), danger: true })) {
                        getClient()?.emit('tournament:unregister_team', { tournamentId: tour.tournamentId, clubSlug: tm.clubSlug });
                      }
                    }}>{t('tdetail.team_withdraw')}</Button>
                  )}
                </div>
                <div class="team-box__meta">
                  <span>{t('tdetail.team_captain', { name: tm.captainName || '—' })}</span>
                  <span>{t('tdetail.team_boards_filled', { n: (tm.roster || []).length, total: boardCount })}</span>
                </div>
                <div class="team-roster-list">
                  {(tm.roster || []).map((r) => (
                    <div key={r.entryId} class="team-roster-row">
                      <div class="team-roster-row__left">
                        <span class="team-roster-row__board">{t('tdetail.team_board', { n: r.boardNumber })}</span>
                        <span class="team-roster-row__name">{r.displayName}</span>
                      </div>
                      <div class="team-roster-row__meta">
                        <span>{r.ratingAtReg != null ? t('tdetail.team_rating', { n: r.ratingAtReg }) : t('tdetail.team_player_unrated')}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : <p class="team-card__sub">{t('tdetail.team_none_registered')}</p>}
      </div>

      {eligibleClubs.length > 0 && (
        <div class="team-card" id="team-roster-builder">
          <div class="team-card__head">
            <div>
              <h3 class="team-card__title">{t('tdetail.team_builder_title')}</h3>
              <p class="team-card__sub">{t('tdetail.team_builder_sub', { n: boardCount })}</p>
            </div>
          </div>
          <div class="team-builder__controls">
            <div class="team-builder__field">
              <label for="team-club-select">{t('tdetail.team_club_label')}</label>
              <select id="team-club-select" value={activeSlug} onChange={(e) => setSelectedSlug((e.target as HTMLSelectElement).value)}>
                {eligibleClubs.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
            </div>
            <div class="team-builder__field">
              <label for="team-member-search">{t('tdetail.team_search_label')}</label>
              <input type="search" id="team-member-search" value={search} placeholder={t('tdetail.team_search_ph')} onInput={(e) => setSearch((e.target as HTMLInputElement).value)} />
            </div>
          </div>
          {!members ? (
            <p class="team-card__sub">{t('tdetail.team_loading_members')}</p>
          ) : (
            <div class="team-pick-list" id="team-member-list">
              {filtered.map((m) => {
                const checked = pickedSet.has(m.username);
                return (
                  <label key={m.username} class={`team-pick-item${checked ? ' is-checked' : ''}`}>
                    <input type="checkbox" checked={checked} onChange={() => togglePick(m.username)} />
                    <Avatar frameTier={m.frameTier} url={m.avatarUrl} name={m.displayName} small />
                    <span class="team-pick-item__body">
                      <span class="team-pick-item__name">{m.displayName}</span>
                      <span class="team-pick-item__sub">
                        <span>@{m.username}</span>
                        <span>{m.rating != null ? t('tdetail.team_rating', { n: m.rating }) : t('tdetail.team_player_unrated')}</span>
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          <div id="team-board-preview">
            <p class="team-card__sub">{t(orderedPreview.length ? 'tdetail.team_picked_order' : 'tdetail.team_picked', { n: orderedPreview.length, total: boardCount })}</p>
            {orderedPreview.length > 0 && (
              <div class="team-roster-list">
                {orderedPreview.map((m, idx) => (
                  <div key={m.username} class="team-roster-row">
                    <div class="team-roster-row__left">
                      <span class="team-roster-row__board">{t('tdetail.team_board', { n: idx + 1 })}</span>
                      <span class="team-roster-row__name">{m.displayName}</span>
                    </div>
                    <div class="team-roster-row__meta">
                      <span>@{m.username}</span>
                      <span>{m.rating != null ? t('tdetail.team_rating', { n: m.rating }) : t('tdetail.team_player_unrated')}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div class="pairing-card__actions">
            <DialogButton id="btn-submit-team-roster" disabled={orderedPreview.length !== boardCount} onClick={() => {
              getClient()?.emit('tournament:register_team', { tournamentId: tour.tournamentId, clubSlug: activeSlug, usernames: Array.from(pickedSet) });
            }}>
              {t(existingForSlug ? 'tdetail.team_update_roster' : 'tdetail.team_register_roster')}
            </DialogButton>
          </div>
        </div>
      )}
    </section>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Tournament Detail View (/tournament?id=...)
// ═══════════════════════════════════════════════════════════════════════════

type ActiveModal =
  | null
  | { kind: 'report'; pairingId: string }
  | { kind: 'dispute'; pairingId: string }
  | { kind: 'reschedule'; pairingId: string }
  | { kind: 'resolve'; pairingId: string }
  | { kind: 'adjust'; pairingId: string }
  | { kind: 'cancel' };

function TournamentDetailView({ tournamentId }: { tournamentId: string }) {
  useBodyClass('tm4-page');
  const user = me.value;
  const [tour, setTour] = useState<TournamentDetail | null>(null);
  const [pairings, setPairings] = useState<TournamentPairing[]>([]);
  const [loading, setLoading] = useState(true);
  const [regPending, setRegPending] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [dropMode, setDropMode] = useState(false);
  const [pathExpanded, setPathExpanded] = useState(false);
  const [bracketOpen, setBracketOpen] = useState<boolean | null>(null);
  const [pairingsOpen, setPairingsOpen] = useState(false);
  const [gamesOpen, setGamesOpen] = useState(false);
  const [games, setGames] = useState<TournamentGameRow[] | null>(null);
  const [gamesPage, setGamesPage] = useState<{ page: number; totalPages: number } | null>(null);
  const [gamesErr, setGamesErr] = useState(false);
  const [modal, setModal] = useState<ActiveModal>(null);

  const snapshotSeqRef = useRef(0);
  const hasSocketStateRef = useRef(false);
  const deepLinkDoneRef = useRef(false);
  const focusReadyRef = useRef<string | null>(null);
  const navigatingMatchRef = useRef(false);
  const tourRef = useRef<TournamentDetail | null>(null);
  const pairingsMapRef = useRef<Map<string, TournamentPairing>>(new Map());
  tourRef.current = tour;

  const myEntryOf = (tr: TournamentDetail | null): TournamentEntry | null => {
    const u = me.value;
    if (!u || !tr) return null;
    return tr.entries.find((e) => e.userId === u.userId) ?? null;
  };

  const checkAutoEnter = (tr: TournamentDetail, list: TournamentPairing[]) => {
    if (navigatingMatchRef.current) return;
    const mine = myEntryOf(tr);
    if (!mine) return;
    const live = list.find((p) => p.state === 'InProgress' && (p.player1EntryId === mine.entryId || p.player2EntryId === mine.entryId));
    if (live) {
      navigatingMatchRef.current = true;
      navigate(tournamentMatchPath(tr.tournamentId, live.pairingId));
    }
  };

  const handleDeepLinks = (tr: TournamentDetail, list: TournamentPairing[]) => {
    if (deepLinkDoneRef.current) return;
    deepLinkDoneRef.current = true;
    const q = route.value.query;
    const readyId = q.get('ready');
    const reportId = q.get('report');
    const focusId = q.get('pairing') || readyId || reportId;
    if (!focusId) return;
    const intent = takeReadyIntent(tr.tournamentId, readyId);
    const mine = myEntryOf(tr);
    const p = list.find((x) => x.pairingId === focusId);
    if (p && mine && (p.player1EntryId === mine.entryId || p.player2EntryId === mine.entryId)) {
      if (readyId && p.state === 'Ready' && !(p.readyPlayers || []).includes(mine.entryId)) {
        if (intent) getClient()?.emit('tournament:ready', { tournamentId: tr.tournamentId, pairingId: p.pairingId });
        else focusReadyRef.current = p.pairingId;
      } else if (reportId && !isAutoQueue(tr) && (p.state === 'Negotiating' || p.state === 'Paired')) {
        setModal({ kind: 'report', pairingId: p.pairingId });
      }
    }
    try { history.replaceState(null, '', `${location.pathname}?id=${encodeURIComponent(tr.tournamentId)}${location.hash}`); } catch { /* ignore */ }
  };

  // #686: a bare ?ready= link only focuses my check-in button, once it has rendered.
  useLayoutEffect(() => {
    const id = focusReadyRef.current;
    if (!id || !tour) return;
    focusReadyRef.current = null;
    Array.from(document.querySelectorAll<HTMLElement>('[data-action="ready"]')).find((b) => b.dataset.pairingId === id)?.focus();
  }, [tour, pairings]);

  const applySnapshot = (data: { tournament?: TournamentDetail; pairings?: TournamentPairing[]; snapshotSeq?: number }, source: 'http' | 'socket') => {
    if (!data?.tournament || data.tournament.tournamentId !== tournamentId) return;
    const seq = Number.isFinite(data.snapshotSeq) ? data.snapshotSeq! : null;
    if (source === 'http') {
      if (hasSocketStateRef.current) return;
      if (seq !== null && seq <= snapshotSeqRef.current) return;
      if (seq === null && snapshotSeqRef.current > 0) return;
    } else {
      if (seq !== null && seq < snapshotSeqRef.current) return;
      hasSocketStateRef.current = true;
    }
    if (seq !== null && seq > snapshotSeqRef.current) snapshotSeqRef.current = seq;
    const list = data.pairings || [];
    pairingsMapRef.current = new Map(list.map((p) => [p.pairingId, p]));
    setTour(data.tournament);
    setPairings(list);
    setLoading(false);
    setRegPending(false);
    checkAutoEnter(data.tournament, list);
    handleDeepLinks(data.tournament, list);
  };

  useEffect(() => {
    snapshotSeqRef.current = 0;
    hasSocketStateRef.current = false;
    deepLinkDoneRef.current = false;
    focusReadyRef.current = null;
    navigatingMatchRef.current = false;
    pairingsMapRef.current = new Map();
    setTour(null);
    setPairings([]);
    setLoading(true);
    setBracketOpen(null);
    setGames(null);
    setGamesOpen(false);

    let alive = true;
    if (!user) {
      fetch(`/api/tournaments/${encodeURIComponent(tournamentId)}/public`, { credentials: 'same-origin' })
        .then(async (res) => {
          if (!alive) return;
          if (res.status === 404) { navigate('/login', { replace: true }); return; }
          if (!res.ok) { setLoading(false); return; }
          applySnapshot(await res.json(), 'http');
        })
        .catch(() => { if (alive) setLoading(false); });
      return () => { alive = false; };
    }

    // Signed-in: HTTP snapshot in parallel with socket tournament:get (#564)
    fetch(`/api/tournaments/${encodeURIComponent(tournamentId)}`, { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => { if (alive && d) applySnapshot(d, 'http'); })
      .catch(() => {});

    connect();
    let cleanupSock: (() => void) | null = null;
    const offClient = onClient((c) => {
      const sock = c.socket;
      if (!sock) return;
      const onDetail = (d: any) => applySnapshot(d, 'socket');
      const onUpdated = (d: any) => {
        const cur = tourRef.current;
        if (!cur || d?.tournamentId !== tournamentId) return;
        hasSocketStateRef.current = true;
        const { entries, ...scalars } = d;
        let nextEntries = cur.entries;
        if (entries) {
          const map = new Map(cur.entries.map((e) => [e.entryId, e]));
          for (const id of entries.removed || []) map.delete(id);
          for (const e of entries.upserts || []) map.set(e.entryId, e);
          nextEntries = Array.from(map.values());
        }
        setTour({ ...cur, ...scalars, entries: nextEntries });
        setRegPending(false);
      };
      const onPairingsPatch = (d: { tournamentId?: string; pairings?: TournamentPairing[] }) => {
        const cur = tourRef.current;
        if (!cur || d?.tournamentId !== tournamentId) return;
        hasSocketStateRef.current = true;
        for (const p of d.pairings || []) pairingsMapRef.current.set(p.pairingId, p);
        const list = Array.from(pairingsMapRef.current.values());
        setPairings(list);
        checkAutoEnter(cur, list);
      };
      const onUnregistered = (d: { tournamentId?: string }) => {
        if (d?.tournamentId === tournamentId) c.emit('tournament:get', { tournamentId });
      };
      const onErr = (d: { code?: string; message?: string; windowMinutes?: number }) => {
        setRegPending(false);
        const key = d?.code ? `err.${d.code.toLowerCase()}` : '';
        const msg = key && t(key) !== key ? t(key, d as any) : serverMessage(d);
        pushToast({ kind: 'info', text: msg });
        if (d?.code === 'TOURNAMENT_NOT_FOUND') setLoading(false);
      };
      const onConnect = () => c.emit('tournament:get', { tournamentId });
      sock.on('tournament:detail', onDetail);
      sock.on('tournament:updated', onUpdated);
      sock.on('tournament:pairings_patch', onPairingsPatch);
      sock.on('tournament:unregistered', onUnregistered);
      sock.on('tournament:error', onErr);
      sock.on('connect', onConnect);
      c.emit('tournament:get', { tournamentId });
      cleanupSock = () => {
        sock.off('tournament:detail', onDetail);
        sock.off('tournament:updated', onUpdated);
        sock.off('tournament:pairings_patch', onPairingsPatch);
        sock.off('tournament:unregistered', onUnregistered);
        sock.off('tournament:error', onErr);
        sock.off('connect', onConnect);
        c.emit('tournament:leave_room', { tournamentId });
      };
    });
    return () => { alive = false; cleanupSock?.(); offClient(); };
  }, [tournamentId, user?.userId]);

  const loadGames = async (page = 1) => {
    setGamesErr(false);
    try {
      const res = await fetch(`/api/tournaments/${encodeURIComponent(tournamentId)}/games?page=${page}&limit=20`);
      const d = await res.json() as { games?: TournamentGameRow[]; pagination?: { page: number; totalPages: number } };
      if (!res.ok) throw new Error('fail');
      setGames(d.games || []);
      setGamesPage(d.pagination || null);
    } catch {
      setGamesErr(true);
    }
  };

  useEffect(() => {
    if (gamesOpen && games === null && !gamesErr) void loadGames(1);
  }, [gamesOpen]);

  // #685: pointerdown, not click — iOS fires no click on blank areas.
  useEffect(() => {
    if (!manageOpen) return undefined;
    const out = (e: Event) => { if (!(e.target as Element).closest?.('.manage-wrap')) setManageOpen(false); };
    document.addEventListener('pointerdown', out);
    return () => document.removeEventListener('pointerdown', out);
  }, [manageOpen]);

  const entriesById = useMemo(() => new Map((tour?.entries || []).map((e) => [e.entryId, e])), [tour?.entries]);
  const entryName = (id: string | null | undefined) => (id && entriesById.get(id)?.displayName) || '—';
  const teamForEntry = (entryId: string) => {
    if (!tour || tour.format !== 'team' || !Array.isArray(tour.teams)) return null;
    const e = entriesById.get(entryId);
    if (e?.teamId) return tour.teams.find((tm) => tm.teamId === e.teamId) || null;
    return tour.teams.find((tm) => (tm.roster || []).some((r) => r.entryId === entryId)) || null;
  };

  if (loading && !tour) {
    return <div class="lobby-layout lobby-layout--single"><main class="lobby tm4-detail" role="main"><SeedSummary /><p class="pnote">{t('history.loading')}</p></main></div>;
  }
  if (!tour) {
    return (
      <div class="lobby-layout lobby-layout--single">
      <main class="lobby tm4-detail" role="main">
        <Link to="/tournaments" class="tm4-back"><Icon name="ph-regular-arrow-left" /><span>{t('tdetail.back')}</span></Link>
        <p class="pnote">{t('err.tournament_not_found')}</p>
      </main>
      </div>
    );
  }

  const rs = tour.ruleSet || {};
  const isTeam = tour.format === 'team';
  const isAuto = isAutoQueue(tour);
  const openRR = isOpenRR(tour);
  const myEnt = myEntryOf(tour);
  const isOrg = !!user && tour.organizerId === user.userId;
  const isMinePairing = (p: TournamentPairing) => !!myEnt && (p.player1EntryId === myEnt.entryId || p.player2EntryId === myEnt.entryId);

  // v1 draftSteps(): what follows round 1, by format.
  const laterRounds: [string, string] = tour.format === 'double_elim'
    ? [t('tdetail.step_rounds_de_t'), t('tdetail.step_rounds_de')]
    : openRR && !isAuto
      ? [t('tdetail.step_rr_open_t'), t('tdetail.step_rr_open')]
      : tour.format === 'round_robin'
        ? [t('tdetail.step_rounds_next'), t('tdetail.step_rounds_rr')]
        : [(tour.totalRounds ?? 0) > 1 ? t('tdetail.step_rounds_range', { n: tour.totalRounds! }) : t('tdetail.step_rounds_next'), t('tdetail.step_rounds_swiss')];

  const openMatch = (pairingId: string) => navigate(tournamentMatchPath(tour.tournamentId, pairingId));

  const roundFact = () => {
    if (tour.format === 'double_elim' || !tour.totalRounds || tour.status === 'draft') return '';
    const displayRound = tour.format === 'round_robin' ? (tour.currentRoundIndex || 0) + 1 : (tour.currentRoundIndex || 1);
    return t('tdetail.round_label', { n: Math.min(displayRound, tour.totalRounds), total: tour.totalRounds });
  };

  const champs = tour.status === 'completed' && !isTeam ? tour.entries.filter((e) => e.finalRank === 1) : [];
  const canWithdraw = tour.status === 'active' && !!myEnt && !myEnt.withdrawn;
  const droppable = tour.status === 'active' && isOrg ? tour.entries.filter((e) => !e.withdrawn) : [];
  const canCancel = isOrg && (tour.status === 'draft' || tour.status === 'active');
  const canStartTeam = isTeam && tour.status === 'draft' && isOrg && (tour.teams || []).length === 2;
  const canStart = !isTeam && tour.status === 'draft' && isOrg && tour.entries.length >= 2;
  const hasMenu = canStart || canWithdraw || droppable.length > 0 || canCancel;

  const orgAttn = (() => {
    if (!isOrg) return null;
    const disputed = pairings.find((p) => p.disputed && p.state === 'Reported');
    if (disputed) return { type: 'organizer_dispute' as const, pairing: disputed };
    const resched = pairings.find((p) => p.rescheduleRequest);
    if (resched) return { type: 'organizer_reschedule' as const, pairing: resched };
    return null;
  })();

  const myPairingsList = (() => {
    if (!myEnt) return [];
    const mine = pairings.filter((p) => p.player1EntryId === myEnt.entryId || p.player2EntryId === myEnt.entryId);
    if (openRR) return [...mine].sort(byStateThenTime);
    return [...mine].sort((a, b) => (tour.format !== 'double_elim' && (a.roundIndex ?? 0) !== (b.roundIndex ?? 0))
      ? (a.roundIndex ?? 0) - (b.roundIndex ?? 0)
      : (a.pairedAt < b.pairedAt ? -1 : a.pairedAt > b.pairedAt ? 1 : 0));
  })();

  const myActionable = (() => {
    if (!myEnt) return null;
    const mine = openRR ? [...myPairingsList].sort(byStateThenTime) : myPairingsList;
    return mine.find((p) => p.state === 'InProgress')
      || mine.find((p) => p.state === 'Reported' && !p.disputed && p.reportedBy !== myEnt.entryId)
      || mine.find((p) => p.state === 'Ready' && !(p.readyPlayers || []).includes(myEnt.entryId))
      || mine.find((p) => p.state === 'Negotiating' || p.state === 'Paired')
      || null;
  })();

  const regBlock = (() => {
    if (rs.maxPlayers && tour.entries.length >= rs.maxPlayers) return 'tournaments.status_full';
    const lastDay = [rs.registrationClosesAt, rs.endsAt].filter(Boolean).sort()[0];
    if (lastDay && new Date().toISOString().slice(0, 10) > lastDay) return 'tournaments.status_reg_closed';
    return '';
  })();
  const closesDay = dayParts([rs.registrationClosesAt, rs.endsAt].filter(Boolean).sort()[0]);

  const handleAction = async (action: string, pairingId: string) => {
    switch (action) {
      case 'report': setModal({ kind: 'report', pairingId }); break;
      case 'confirm':
        if (await confirmDialog({ message: t('tdetail.confirm_time_prompt') })) getClient()?.emit('tournament:confirm_time', { tournamentId: tour.tournamentId, pairingId });
        break;
      case 'dispute': setModal({ kind: 'dispute', pairingId }); break;
      case 'reschedule': setModal({ kind: 'reschedule', pairingId }); break;
      case 'ready': getClient()?.emit('tournament:ready', { tournamentId: tour.tournamentId, pairingId }); break;
      case 'unready': getClient()?.emit('tournament:unready', { tournamentId: tour.tournamentId, pairingId }); break;
      case 'enter': openMatch(pairingId); break;
      case 'resolve': setModal({ kind: 'resolve', pairingId }); break;
      case 'adjust': setModal({ kind: 'adjust', pairingId }); break;
      case 'approve_reschedule':
        if (await confirmDialog({ message: t('tdetail.approve_reschedule_prompt') })) getClient()?.emit('tournament:approve_reschedule', { tournamentId: tour.tournamentId, pairingId });
        break;
      case 'deny_reschedule':
        if (await confirmDialog({ message: t('tdetail.deny_reschedule_prompt') })) getClient()?.emit('tournament:deny_reschedule', { tournamentId: tour.tournamentId, pairingId });
        break;
    }
  };

  const liveGames = tour.status === 'active'
    ? pairings.filter((p) => p.state === 'InProgress' && p.player2EntryId != null).sort((a, b) => {
      if (isTeam && a.boardNumber != null && b.boardNumber != null && a.boardNumber !== b.boardNumber) return a.boardNumber - b.boardNumber;
      const ta = a.startedAt || a.pairedAt || '', tb = b.startedAt || b.pairedAt || '';
      return ta !== tb ? (ta < tb ? -1 : 1) : a.pairingId.localeCompare(b.pairingId);
    })
    : [];

  const standings = (tour.format === 'swiss' || tour.format === 'round_robin') && tour.status !== 'draft'
    ? computeStandings(tour.entries, pairings) : [];
  const around = myEnt && standings.length ? aroundWindow(standings, myEnt.entryId) : null;

  const isDraft = tour.status === 'draft';
  const showPath = isDraft ? !isTeam : (!!myEnt && myPairingsList.length > 0);
  const effectiveBracketOpen = bracketOpen ?? !(myEnt && tour.status === 'active');

  const myResultOf = (p: TournamentPairing) => {
    if (p.player2EntryId == null) return { text: t('tdetail.res_bye'), won: true };
    if (!p.result || p.state === 'DoubleNoShow' || p.state === 'Cancelled') return { text: stateLabel(tour, p).label, won: false };
    const { winnerEntryId, reason } = p.result;
    if (winnerEntryId === null) return { text: reason === 'organizer_adjusted' ? t('tdetail.result_adjusted') : t('tdetail.result_draw'), won: false };
    const won = winnerEntryId === myEnt!.entryId;
    const walk = isWalkoverReason(reason);
    let text = t(won ? (walk ? 'tdetail.res_walkover_win' : 'tdetail.res_win') : (walk ? 'tdetail.res_walkover_loss' : 'tdetail.res_loss'));
    if (!walk && p.seriesScore && p.games && p.games.length > 1) {
      const oppId = p.player1EntryId === myEnt!.entryId ? p.player2EntryId : p.player1EntryId;
      text += ` ${fmtScore(p.seriesScore[myEnt!.entryId] || 0)}–${fmtScore(p.seriesScore[oppId] || 0)}`;
    }
    return { text, won };
  };

  const renderPairingCard = (p: TournamentPairing) => {
    const mine = isMinePairing(p);
    const st = stateLabel(tour, p);
    const p1Name = entryName(p.player1EntryId);
    const p2Name = p.player2EntryId ? entryName(p.player2EntryId) : t('tdetail.bye_opponent');
    const team1 = isTeam ? teamForEntry(p.player1EntryId) : null;
    const team2 = isTeam && p.player2EntryId ? teamForEntry(p.player2EntryId) : null;

    const p1Node = myEnt && p.player1EntryId === myEnt.entryId ? <span class="pairing-card__you">{t('tdetail.you')}</span> : p1Name;
    const p2Node = myEnt && p.player2EntryId === myEnt.entryId ? <span class="pairing-card__you">{t('tdetail.you')}</span> : p2Name;

    const orgBtns: preact.ComponentChildren[] = [];
    if (isOrg) {
      if (p.state === 'Negotiating' || p.state === 'Paired' || (p.state === 'Reported' && !p.disputed)) {
        orgBtns.push(<Button key="adj" variant="outline-danger" onClick={() => handleAction('adjust', p.pairingId)}>{t('tdetail.btn_adjust')}</Button>);
      } else if (p.state === 'Reported' && p.disputed) {
        orgBtns.push(
          <Button key="res" onClick={() => handleAction('resolve', p.pairingId)}>{t('tdetail.btn_resolve')}</Button>,
          <Button key="adj" variant="outline-danger" onClick={() => handleAction('adjust', p.pairingId)}>{t('tdetail.btn_adjust')}</Button>,
        );
      } else if (p.state === 'Ready' && p.rescheduleRequest) {
        orgBtns.push(
          <Button key="app" onClick={() => handleAction('approve_reschedule', p.pairingId)}>{t('tdetail.btn_approve')}</Button>,
          <Button key="den" variant="outline" onClick={() => handleAction('deny_reschedule', p.pairingId)}>{t('tdetail.btn_deny')}</Button>,
        );
      }
    }

    const resultText = (() => {
      if (!p.result) return '';
      const { winnerEntryId, reason } = p.result;
      if (winnerEntryId === null) return reason === 'organizer_adjusted' ? t('tdetail.result_adjusted') : t('tdetail.result_draw');
      const won = myEnt && winnerEntryId === myEnt.entryId;
      let s = won ? t('tdetail.result_you_won') : t('tdetail.result_winner', { name: entryName(winnerEntryId) });
      if (isWalkoverReason(reason)) s += ` (${t('tdetail.reason_walkover')})`;
      else if (reason === 'bye') s += ` (${t('tdetail.reason_bye')})`;
      return s;
    })();

    return (
      <div key={p.pairingId} class={`pairing-card${mine ? ' is-me' : ''}`} data-pairing-id={p.pairingId}>
        <div class="pairing-card__top">
          <div class="pairing-card__players">
            {isTeam && p.boardNumber ? <span class="pairing-card__board">{t('tdetail.team_board', { n: p.boardNumber })}</span> : null}
            {isTeam
              ? <span class="pairing-card__side"><span class="match-stone-dot match-stone-dot--black" title={t('tdetail.team_black')} />{team1 && <span class="team-club-tag">{team1.clubTag || team1.clubName}</span>}{p1Node}</span>
              : p1Node}
            <span class="pairing-card__vs">vs</span>
            {isTeam
              ? <span class="pairing-card__side"><span class="match-stone-dot match-stone-dot--white" title={t('tdetail.team_white')} />{team2 && <span class="team-club-tag">{team2.clubTag || team2.clubName}</span>}{p2Node}</span>
              : p2Node}
          </div>
          <span class={`state-pill state-pill--${st.cls}`}>{st.label}</span>
        </div>
        <div class="pairing-card__meta">
          {(p.state === 'Negotiating' || p.state === 'Paired') && !isAuto && p.deadline && <span class="pairing-card__fact"><Icon name="ph-regular-hourglass" />{formatHoursRemaining(p.deadline)}</span>}
          {p.state === 'Reported' && p.disputed && p.deadline && <span class="pairing-card__fact"><Icon name="ph-regular-hourglass" />{formatHoursRemaining(p.deadline)}</span>}
          {p.state === 'Reported' && !p.disputed && <span class="pairing-card__fact"><Icon name="ph-regular-calendar" />{t('tdetail.proposed_label')}: {formatDateTime(p.proposedTime)}</span>}
          {p.state === 'Ready' && !isAuto && <span class="pairing-card__fact"><Icon name="ph-regular-calendar" />{formatDateTime(p.agreedTime)}</span>}
          {p.state === 'Ready' && p.rescheduleRequest && (
            <span class="pairing-card__fact"><Icon name="ph-regular-arrows-clockwise" />{t('tdetail.reschedule_pending', { name: entryName(p.rescheduleRequest.requestedBy), time: formatDateTime(p.rescheduleRequest.newTime) })}</span>
          )}
          {p.state === 'Ready' && mine && myEnt && (p.readyPlayers || []).includes(myEnt.entryId) && <span class="pairing-card__fact">{t('tdetail.checked_in_waiting')}</span>}
        </div>
        {resultText && <div class="pairing-card__result">{t('tdetail.result_label')}: <span class="win">{resultText}</span></div>}
        {p.state === 'InProgress' && !mine && (
          <div class="pairing-card__actions">
            <Button variant="outline" onClick={() => openMatch(p.pairingId)}>{t('tdetail.btn_watch_match')}</Button>
          </div>
        )}
        {orgBtns.length > 0 && (
          <div class="organizer-tools">
            <span class="organizer-tools__label"><Icon name="ph-regular-crown-simple" />{t('tdetail.organizer_tools')}</span>
            {orgBtns}
          </div>
        )}
      </div>
    );
  };

  const ruleRows: Array<[string, string]> = [[t('tournaments.format_label'), formatLabel(tour.format)]];
  if (tour.totalRounds && tour.format !== 'double_elim') ruleRows.push([t('tdetail.rule_rounds'), String(tour.totalRounds)]);
  if (rs.winningRule) ruleRows.push([t('modal.win_rule'), t(`rule.${rs.winningRule}`)]);
  const tc = timeControlLabel(rs);
  if (tc) ruleRows.push([t('tdetail.rule_time'), tc]);
  if (rs.boardSize) ruleRows.push([t('tdetail.rule_board'), `${rs.boardSize} × ${rs.boardSize}`]);
  if (!isTeam) ruleRows.push([t('tournaments.play_mode_label'), t(isAuto ? 'tournaments.play_mode_auto' : 'tournaments.play_mode_scheduled')]);
  if (rs.schedulingWindowMs && !isAuto) ruleRows.push([t('tdetail.rule_window'), t('tdetail.window_hours', { n: Math.round(rs.schedulingWindowMs / 3_600_000) })]);
  if (!isTeam) {
    const s = rs.seriesMode === 'fixedCount' ? t('tdetail.series_fixed', { n: rs.seriesGameCount ?? 0 })
      : rs.seriesMode === 'raceToMargin' ? t('tdetail.series_race', { target: rs.seriesTargetScore ?? 0, margin: rs.seriesMargin ?? 0 })
        : t('tdetail.series_single');
    ruleRows.push([t('tdetail.rule_series'), s]);
  }
  if (tour.format === 'swiss' || tour.format === 'round_robin') ruleRows.push([t('tdetail.rule_tiebreak'), t('tdetail.tiebreak_bh_sb')]);
  const pFrom = dayParts(rs.startsAt), pTo = dayParts(rs.endsAt);
  const fromStr = pFrom ? (hasTime(rs.startsAt) ? `${pFrom.date} ${timeLabel(rs.startsAt)}` : pFrom.date) : null;
  if (fromStr || pTo) ruleRows.push([t('tdetail.rule_period'), fromStr && pTo ? t('tdetail.period_range', { from: fromStr, to: pTo.date }) : (fromStr || pTo!.date)]);
  const regClose = dayParts(rs.registrationClosesAt);
  if (regClose) ruleRows.push([t('tdetail.rule_reg_closes'), regClose.date]);
  if (rs.maxPlayers && !isTeam) ruleRows.push([t('tournaments.max_players_label'), String(rs.maxPlayers)]);
  ruleRows.push([t('tdetail.rule_organizer'), tour.organizerName || '—']);

  const gameMatchLabel = (g: TournamentGameRow) => {
    const p = pairingsMapRef.current.get(g.pairing_id);
    if (!p) return '—';
    return tour.format === 'double_elim' ? (p.bracketMatchId || '—') : (p.roundIndex != null ? `${t('tdetail.round_word')} ${p.roundIndex}` : '—');
  };

  const gameResultParts = (g: TournamentGameRow) => {
    const reason = g.reason && GAME_REASON_KEY[g.reason] ? t(GAME_REASON_KEY[g.reason]!) : (g.reason || '');
    if (!g.winner || g.winner === 'draw') return { main: t('history.result_draw'), reason };
    const name = g.winner === 'BLACK' ? g.black_player_name : g.white_player_name;
    return { main: t('history.x_won', { name }), reason };
  };

  return (
    <div class="lobby-layout lobby-layout--single">
    <main class="lobby tm4-detail" role="main" data-testid="tournament-detail-page">
      <Link to="/tournaments" class="tm4-back"><Icon name="ph-regular-arrow-left" /><span>{t('tdetail.back')}</span></Link>

      <header class="tm4-head">
        <div class="tm4-head__t">
          <h1 id="detail-name">{tour.name}</h1>
          <div id="detail-cancel-slot" class="tm4-head__tools">
            {canStartTeam && (
              <Button id="btn-start-team-tournament" onClick={() => getClient()?.emit('tournament:start', { tournamentId: tour.tournamentId })}>
                {t('tdetail.team_start')}
              </Button>
            )}
            {hasMenu && (
              <div class="manage-wrap">
                <Button variant="outline" class="manage-btn" id="btn-manage" aria-haspopup="menu" aria-expanded={manageOpen ? 'true' : 'false'} onClick={() => { setManageOpen((v) => !v); setDropMode(false); }}>
                  {t('tdetail.btn_manage')}<Icon name="ph-regular-caret-down" />
                </Button>
                {manageOpen && (
                  <div class="manage-menu" id="manage-menu" role="menu">
                    {!dropMode ? (
                      <>
                        {canStart && <button type="button" class="manage-menu__item" role="menuitem" id="btn-start-tournament" onClick={() => { setManageOpen(false); getClient()?.emit('tournament:start', { tournamentId: tour.tournamentId }); }}><Icon name="ph-regular-play" />{t('tournaments.btn_start')}</button>}
                        {canWithdraw && <button type="button" class="manage-menu__item" role="menuitem" id="btn-withdraw" onClick={async () => { setManageOpen(false); if (await confirmDialog({ message: t('tdetail.confirm_withdraw'), danger: true })) getClient()?.emit('tournament:withdraw', { tournamentId: tour.tournamentId }); }}><Icon name="ph-regular-sign-out" />{t('tdetail.btn_withdraw')}</button>}
                        {droppable.length > 0 && <button type="button" class="manage-menu__item" role="menuitem" id="btn-drop-player" onClick={() => setDropMode(true)}><Icon name="ph-regular-user-minus" />{t('tdetail.btn_drop_player')}</button>}
                        {canCancel && <button type="button" class="manage-menu__item" role="menuitem" id="btn-cancel-tournament" onClick={() => { setManageOpen(false); setModal({ kind: 'cancel' }); }}><Icon name="ph-regular-warning" />{t('tdetail.btn_cancel_tournament')}</button>}
                      </>
                    ) : (
                      <>
                        <div class="manage-menu__title">{t('tdetail.btn_drop_player')}</div>
                        {droppable.map((e) => (
                          <button key={e.entryId} type="button" class="manage-menu__item" role="menuitem" onClick={async () => {
                            setManageOpen(false); setDropMode(false);
                            if (await confirmDialog({ message: t('tdetail.confirm_drop_player'), danger: true })) getClient()?.emit('tournament:withdraw', { tournamentId: tour.tournamentId, entryId: e.entryId });
                          }}>{e.displayName}</button>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <Stroke />
        <div class="tm4-facts tm4-head__facts" id="detail-meta">
          <span class="tm4-status"><Icon name={`ph-regular-${STATUS_ICON[tour.status] || 'calendar'}`} /><b>{statusBadgeInfo(tour.status).label}</b></span>
          <span><b>{formatLabel(tour.format)}</b></span>
          {roundFact() && <span class="tm4-num">{roundFact()}</span>}
          {isTeam ? (
            <>
              <span>{t('tdetail.team_clubs_count', { n: (tour.teams || []).length })}</span>
              <span>{t('tdetail.team_boards_per_team', { n: rs.boardCount || 3 })}</span>
              <span>{t('tdetail.team_unrated')}</span>
            </>
          ) : (
            <span class="tm4-num"><b>{rs.maxPlayers ? `${tour.entries.length}/${rs.maxPlayers}` : tour.entries.length}</b> {t('tournaments.players_suffix')}</span>
          )}
          {tc && <span class="tm4-num">{tc}</span>}
          <span>{t('tournaments.organized_by', { name: tour.organizerName || '—' })}</span>
          {champs.length === 1 && <span class="tm4-champ"><Icon name="ph-regular-trophy" />{t('tdetail.cross_table_champion')} <b class="tm4-name">{champs[0]!.displayName}</b></span>}
        </div>
      </header>

      {/* Action / Status Banner */}
      <div id="action-banner-slot">
        {tour.status === 'cancelled' && (
          <div class="dispute-notice tm4-notice">
            <Icon name="ph-regular-warning" />
            <span>{t('tdetail.cancelled_notice')}{tour.cancelReason ? ` — ${tour.cancelReason}` : ''}</span>
          </div>
        )}
        {tour.status !== 'cancelled' && isAuto && tour.status !== 'completed' && (
          <div class="tm4-attn tm4-attn--auto" id="auto-queue-banner">
            <Icon name="ph-regular-shuffle" />
            <div class="tm4-attn__t">
              <b>{t('tdetail.auto_banner_title')}</b>
              <span class="tm4-sub">{t('tdetail.auto_banner_sub')}</span>
            </div>
          </div>
        )}
        {tour.status !== 'cancelled' && orgAttn && (
          <div class="tm4-attn">
            <Icon name="ph-regular-crown-simple" />
            <div class="tm4-attn__t">
              <b>{t(`tdetail.banner_${orgAttn.type}_title`)}</b>
              <span class="tm4-sub">{t(`tdetail.banner_${orgAttn.type}_sub`, { p1: entryName(orgAttn.pairing.player1EntryId), p2: entryName(orgAttn.pairing.player2EntryId) })}</span>
            </div>
            <Button variant="outline" onClick={() => setPairingsOpen(true)}>{t('tdetail.banner_view')}</Button>
          </div>
        )}
      </div>

      {/* Primary CTA */}
      {tour.status !== 'cancelled' && !(isTeam && isDraft) && (
        <div id="detail-primary" class="tm4-primary">
          {isDraft ? (
            myEnt ? (
              <>
                <div class="tm4-cta">
                  <span class="pbtn pbtn--lg tm4-status-btn" role="status"><Icon name="ph-regular-check-circle" />{t('tournaments.status_registered')}</span>
                  <button type="button" class="tm4-quiet" id="btn-unregister" disabled={regPending} onClick={() => { setRegPending(true); getClient()?.emit('tournament:unregister', { tournamentId: tour.tournamentId }); }}>{t('tournaments.btn_unregister')}</button>
                </div>
                <p class="tm4-primary__note">
                  {rs.maxPlayers
                    ? <span class="tm4-seats tm4-num"><b>{t('tdetail.seats_left', { n: Math.max(0, rs.maxPlayers - tour.entries.length) })}</b> <span class="tm4-sub">{t('tdetail.seats_of', { max: rs.maxPlayers })}</span></span>
                    : <span class="tm4-sub tm4-num">{t('tdetail.n_registered', { n: tour.entries.length })}</span>}
                </p>
              </>
            ) : regBlock ? (
              <p class="tm4-sub">{t(regBlock)}</p>
            ) : user?.isGuest ? (
              <p class="tm4-sub">{t('tournaments.guest_login_to_register')}</p>
            ) : user ? (
              <>
                <div class="tm4-cta">
                  <Button variant="primary" large id="btn-register" disabled={regPending} onClick={async () => {
                    if (isAuto && !(await confirmDialog({ message: t('tdetail.auto_register_confirm') }))) return;
                    setRegPending(true);
                    getClient()?.emit('tournament:register', { tournamentId: tour.tournamentId });
                  }}>{t('tournaments.btn_register')}</Button>
                  {rs.maxPlayers
                    ? <span class="tm4-seats tm4-num"><b>{t('tdetail.seats_left', { n: Math.max(0, rs.maxPlayers - tour.entries.length) })}</b> <span class="tm4-sub">{t('tdetail.seats_of', { max: rs.maxPlayers })}</span></span>
                    : <span class="tm4-sub tm4-num">{t('tdetail.n_registered', { n: tour.entries.length })}</span>}
                </div>
                {closesDay && <p class="tm4-sub tm4-primary__note">{t('tdetail.reg_closes', { date: closesDay.date })}</p>}
              </>
            ) : null
          ) : (!myEnt || tour.status === 'completed') ? (
            <div class="tm4-cta">
              <Button variant="primary" large onClick={() => { setBracketOpen(true); document.getElementById('bracket')?.scrollIntoView({ behavior: 'smooth' }); }}>
                {tour.format === 'double_elim' ? t('tdetail.btn_view_bracket') : t('tdetail.btn_view_standings')}
              </Button>
            </div>
          ) : null}
        </div>
      )}

      {/* Live Games */}
      {liveGames.length > 0 && (
        <section class="tm4-sec" id="live-games">
          <div class="tm4-live-head">
            <h2><Icon name="ph-regular-broadcast" /><span>{t('tdetail.sec_live')}</span></h2>
            <span class="tm4-more__n tm4-num">{t('tdetail.live_count', { n: liveGames.length })}</span>
          </div>
          <ul class="tm4-live-list">
            {liveGames.map((p) => {
              const mine = isMinePairing(p);
              const isSeries = rs.seriesMode === 'fixedCount' || rs.seriesMode === 'raceToMargin';
              // #689: an open round robin has no rounds.
              const meta = [
                openRR ? '' : roundLabelOf(tour, p),
                isTeam && p.boardNumber ? t('tdetail.team_board', { n: p.boardNumber }) : '',
                isSeries ? t('tdetail.live_game_num', { n: (p.games?.length || 0) + 1 }) : '',
              ].filter(Boolean);
              return (
                <li key={p.pairingId} class={`tm4-live-row${mine ? ' is-me' : ''}`} data-pairing-id={p.pairingId}>
                  <div class="tm4-live-row__info">
                    <div class="tm4-live-row__players">
                      <span>{myEnt && p.player1EntryId === myEnt.entryId ? <span class="pairing-card__you">{t('tdetail.you')}</span> : entryName(p.player1EntryId)}</span>
                      {isSeries && p.seriesScore
                        ? <span class="tm4-live-row__score tm4-num">{fmtScore(p.seriesScore[p.player1EntryId] || 0)} – {fmtScore(p.seriesScore[p.player2EntryId!] || 0)}</span>
                        : <span class="pairing-card__vs">vs</span>}
                      <span>{myEnt && p.player2EntryId === myEnt.entryId ? <span class="pairing-card__you">{t('tdetail.you')}</span> : entryName(p.player2EntryId)}</span>
                    </div>
                    {meta.length > 0 && <div class="tm4-facts tm4-live-row__meta">{meta.map((m) => <span key={m} class="tm4-num">{m}</span>)}</div>}
                  </div>
                  <Button class="tm4-live-row__btn" onClick={() => openMatch(p.pairingId)}>
                    <Icon name={mine ? 'ph-regular-sword' : 'ph-regular-eye'} />
                    {mine ? t('tdetail.btn_enter_match') : t('tdetail.btn_watch_match')}
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Team Overview (Draft registration / Active scoreboard) */}
      <TeamPanel tour={tour} pairings={pairings} isOrg={isOrg} />

      {/* My Path timeline */}
      {showPath && (
        <section class="tm4-sec" id="path">
          <h2>{isDraft ? t(myEnt ? 'tdetail.sec_path' : 'tdetail.sec_path_draft') : t('tdetail.sec_path')}</h2>
          {isDraft ? (
            <>
            {/* v1 keeps #path-sum on the page, empty while registration is open: its margin spaces the timeline. */}
            <div class="tm4-facts tm4-path__sum" />
            <ol class="tm4-tl">
              <li class={myEnt ? 'is-done' : 'is-now'}>
                <span class="tm4-node">{myEnt ? <Icon name="ph-regular-check" /> : '1'}</span>
                <div class="tm4-step">
                  <b class="tm4-step__main">{t('tdetail.step_register')}</b>
                  <span class="tm4-step__sub">{closesDay ? t('tdetail.step_register_until', { date: closesDay.date }) : t('tdetail.step_register_open')}</span>
                </div>
              </li>
              <li>
                <span class="tm4-node">2</span>
                <div class="tm4-step">
                  <b class="tm4-step__main">{openRR ? t('tdetail.step_rr_open_start') : `${t('tdetail.round_word')} 1`}</b>
                  <span class="tm4-step__sub">
                    {hasTime(rs.startsAt)
                      ? `${t('tdetail.step_start_auto', { when: whenLabel(rs.startsAt) })}${leftLabel(rs.startsAt) ? ` (${leftLabel(rs.startsAt)})` : ''}`
                      : (pFrom ? t('tdetail.step_start_on', { weekday: pFrom.weekday, date: pFrom.date }) : t('tdetail.step_start_manual'))}
                    {rs.schedulingWindowMs && !openRR && !isAuto ? ` ${t('tdetail.step_window', { n: Math.round(rs.schedulingWindowMs / 3_600_000) })}` : ''}
                  </span>
                </div>
              </li>
              <li>
                <span class="tm4-node">3</span>
                <div class="tm4-step">
                  <b class="tm4-step__main">{laterRounds[0]}</b>
                  <span class="tm4-step__sub">{laterRounds[1]}</span>
                </div>
              </li>
              <li>
                <span class="tm4-node"><Icon name="ph-regular-trophy" /></span>
                <div class="tm4-step">
                  <b class="tm4-step__main">{t('tdetail.step_end')}</b>
                  <span class="tm4-step__sub">
                    {tour.format === 'double_elim' ? t('tdetail.step_end_de') : t('tdetail.step_end_rank')}
                    {pTo ? ` ${t('tdetail.step_end_on', { date: pTo.date })}` : ''}
                  </span>
                </div>
              </li>
            </ol>
            </>
          ) : (() => {
            let w = 0, d = 0, l = 0;
            const doneIdx = myPairingsList.map((p, i) => (FINISHED_STATES.has(p.state) ? i : -1)).filter((i) => i >= 0);
            const hasOpen = myPairingsList.some((p) => !FINISHED_STATES.has(p.state));
            const older = new Set(hasOpen && doneIdx.length > 1 ? doneIdx : doneIdx.slice(0, -1));
            let filledUsed = false;

            const renderedSteps = myPairingsList.map((p, i) => {
              const oppId = p.player1EntryId === myEnt!.entryId ? p.player2EntryId : p.player1EntryId;
              const main = oppId == null ? t('tdetail.bye_opponent') : t('tournaments.next_vs', { name: entryName(oppId) });
              const smallParts = [roundLabelOf(tour, p), isTeam && p.boardNumber ? t('tdetail.team_board', { n: p.boardNumber }) : ''].filter(Boolean);
              if (FINISHED_STATES.has(p.state)) {
                const r = myResultOf(p);
                if (p.result && p.result.winnerEntryId === null && p.result.reason !== 'organizer_adjusted') d++;
                else if (r.won) w++;
                else if (p.result && p.result.winnerEntryId) l++;
                return (
                  <li key={p.pairingId} class={`is-done${older.has(i) ? ' is-older' : ''}`} data-pairing-id={p.pairingId}>
                    <span class="tm4-node"><Icon name="ph-regular-check" /></span>
                    <div class="tm4-step">
                      {smallParts.length > 0 && <small>{smallParts.map((s, k) => <span key={k}>{s}</span>)}</small>}
                      <b class="tm4-step__main">{main}</b>
                      <span class={`tm4-step__res${r.won ? ' is-won' : ''}`}>{r.text}</span>
                    </div>
                  </li>
                );
              }
              const filled = !filledUsed && myActionable?.pairingId === p.pairingId;
              let primary: [string, string] | null = null;
              const quiets: Array<[string, string]> = [];
              let note = '';
              if (p.state === 'Paired' || p.state === 'Negotiating') {
                if (!isAuto) primary = ['report', t('tdetail.btn_report')];
              } else if (p.state === 'Reported') {
                if (p.disputed) note = t('tdetail.now_disputed');
                else if (p.reportedBy === myEnt!.entryId) note = t('tdetail.now_reported_me');
                else { note = t('tdetail.now_reported_opp'); primary = ['confirm', t('tdetail.btn_confirm')]; quiets.push(['dispute', t('tdetail.btn_dispute')]); }
              } else if (p.state === 'Ready') {
                const checkedIn = (p.readyPlayers || []).includes(myEnt!.entryId);
                if (p.rescheduleRequest) note = t('tdetail.reschedule_pending', { name: entryName(p.rescheduleRequest.requestedBy), time: formatDateTime(p.rescheduleRequest.newTime) });
                else if (checkedIn) note = t('tdetail.checked_in_waiting');
                if (!checkedIn) primary = ['ready', t('tdetail.btn_ready')];
                else quiets.push(['unready', t('tdetail.btn_unready')]);
                if (!p.rescheduleRequest && !isAuto) quiets.push(['reschedule', t('tdetail.btn_request_reschedule')]);
              } else if (p.state === 'InProgress') {
                primary = ['enter', t('tdetail.btn_enter_match')];
              }
              if (primary && filled) filledUsed = true;

              return (
                <li key={p.pairingId} class="is-now" data-pairing-id={p.pairingId}>
                  <span class="tm4-node"><Icon name="ph-regular-sword" /></span>
                  <div class="tm4-step">
                    {smallParts.length > 0 && <small>{smallParts.map((s, k) => <span key={k}>{s}</span>)}</small>}
                    <b class="tm4-step__main">{main}</b>
                    <div class="tm4-step__card">
                      <div class="tm4-facts">
                        {(p.state === 'Paired' || p.state === 'Negotiating') && <span><b>{t(isAuto ? 'tdetail.auto_waiting' : 'tournaments.next_unscheduled')}</b></span>}
                        {p.state === 'Reported' && <span class="tm4-num"><b>{whenLabel(p.proposedTime)}</b></span>}
                        {p.state === 'Ready' && (isAuto
                          ? <span><b>{t('tdetail.auto_assigned')}</b></span>
                          : <>
                            <span class="tm4-num"><b>{whenLabel(p.agreedTime) || t('tournaments.next_ready')}</b></span>
                            <span>{leftLabel(p.agreedTime) || t('tournaments.next_due')}</span>
                          </>)}
                        {p.state === 'InProgress' && <span><b>{t('tournaments.next_live')}</b></span>}
                        {(p.state === 'Paired' || p.state === 'Negotiating' || p.state === 'Reported') && !isAuto && p.deadline && (
                          <span>{t('tournaments.next_deadline', { left: leftLabel(p.deadline) || t('tdetail.deadline_overdue') })}</span>
                        )}
                      </div>
                      {note && <p class="tm4-step__note">{note}</p>}
                      {(primary || quiets.length > 0) && (
                        <div class="tm4-cta">
                          {primary && (
                            <Button variant={filled ? 'primary' : 'default'} large data-action={primary[0]} data-pairing-id={p.pairingId} onClick={() => handleAction(primary![0], p.pairingId)}>
                              {primary[1]}
                            </Button>
                          )}
                          {quiets.map(([act, lbl]) => (
                            <button key={act} type="button" class="tm4-quiet" data-action={act} data-pairing-id={p.pairingId} onClick={() => handleAction(act, p.pairingId)}>{lbl}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            });

            // Double-Elim next-step prediction
            const last = myPairingsList[myPairingsList.length - 1];
            let deNext: { label: string; who: string; ifWin: boolean } | null = null;
            if (tour.status === 'active' && !myEnt!.withdrawn && tour.format === 'double_elim' && l < 2 && tour.bracket && last?.bracketMatchId) {
              const ifWin = !FINISHED_STATES.has(last.state);
              const won = ifWin || !!(last.result && last.result.winnerEntryId === myEnt!.entryId) || last.player2EntryId == null;
              const type = won ? 'winner' : 'loser';
              const defs = [...tour.bracket.winners.flat(), ...tour.bracket.losers.flat(), ...(tour.bracket.grandFinal ? [tour.bracket.grandFinal] : [])];
              const next = defs.find((def) => [def.slotA, def.slotB].some((s) => s.type === type && s.matchId === last.bracketMatchId));
              const byM = pairingsByMatchId(pairings);
              if (next && !byM.has(next.id)) {
                const res = resolveBracketView(tour.bracket, byM);
                const nums = numberBracketMatches(tour.bracket, res);
                const r = res.get(next.id)!;
                const mineA = next.slotA.type === type && next.slotA.matchId === last.bracketMatchId;
                const otherSlot = mineA ? next.slotB : next.slotA;
                const otherId = mineA ? r.b : r.a;
                deNext = {
                  label: next.id === 'GF' ? t('tdetail.bracket_grand_final') : roundLabelOf(tour, { bracketMatchId: next.id }),
                  who: t('tournaments.next_vs', { name: otherId ? entryName(otherId) : slotPlaceholder(otherSlot, nums) }),
                  ifWin,
                };
              }
            }

            // The round still to be paired (not double elimination).
            const onTheRoad = tour.status === 'active' && !myEnt!.withdrawn && tour.format !== 'double_elim';
            const curRound = tour.format === 'round_robin' ? (tour.currentRoundIndex || 0) + 1 : (tour.currentRoundIndex || 1);
            const waitRound = onTheRoad && !hasOpen && tour.totalRounds && curRound < tour.totalRounds ? curRound : null;
            // The end of the road, at most one row, in v1's order.
            const endText = myEnt!.withdrawn ? t('tdetail.withdrawn_self')
              : tour.status === 'completed' && myEnt!.finalRank ? (myEnt!.finalRank === 1 ? t('tdetail.cross_table_champion') : t('tdetail.final_rank', { n: myEnt!.finalRank }))
              : tour.format === 'double_elim' && l >= 2 ? t('tdetail.eliminated')
              : tour.status !== 'active' ? ''
              : tour.format === 'double_elim' ? (myPairingsList.some((p) => /^GF/.test(p.bracketMatchId || '')) ? '' : t('tdetail.bracket_grand_final'))
              : openRR ? t('tdetail.step_rr_open_end')
              : tour.totalRounds ? t('tdetail.step_last_round', { n: tour.totalRounds }) : '';

            const myRow = standings.find((r) => r.id === myEnt!.entryId);
            const myRank = myRow ? (tour.status === 'completed' && myEnt!.finalRank ? myEnt!.finalRank : myRow.rank) : null;

            return (
              <>
                <div class="tm4-facts tm4-path__sum">
                  {myRow && myRank && (
                    <>
                      <span class="tm4-num"><b>{t('tdetail.rank_now', { n: myRank })}</b></span>
                      <span class="tm4-num"><b>{fmtScore(myRow.score)}</b> {t('tdetail.points')}</span>
                    </>
                  )}
                  <span class="tm4-num"><b>{w}</b> {t('tdetail.n_wins')}</span>
                  {tour.format !== 'double_elim' && <span class="tm4-num"><b>{d}</b> {t('tdetail.n_draws')}</span>}
                  <span class="tm4-num"><b>{l}</b> {t('tdetail.n_losses')}</span>
                </div>
                <ol class={`tm4-tl${pathExpanded ? ' is-expanded' : ''}`}>
                  {older.size > 0 && !pathExpanded && (
                    <li class="is-more">
                      <span class="tm4-node" />
                      <div class="tm4-step">
                        <button type="button" class="tm4-quiet" onClick={() => setPathExpanded(true)}>{t('tdetail.path_more', { n: older.size })}</button>
                      </div>
                    </li>
                  )}
                  {renderedSteps}
                  {deNext && (
                    <li class="is-next">
                      <span class="tm4-node" />
                      <div class="tm4-step">
                        <small>{deNext.label}</small>
                        <b class="tm4-step__main">{deNext.who}</b>
                        <span class="tm4-step__sub">{t(deNext.ifWin ? 'tdetail.step_if_win' : 'tdetail.step_wait')}</span>
                      </div>
                    </li>
                  )}
                  {waitRound && (
                    <li class="is-next">
                      <span class="tm4-node" />
                      <div class="tm4-step">
                        <small>{`${t('tdetail.round_word')} ${waitRound + 1}`}</small>
                        <b class="tm4-step__main">{t('tdetail.next_round_wait', { n: waitRound })}</b>
                      </div>
                    </li>
                  )}
                  {endText && (
                    <li class={tour.status === 'completed' ? 'is-end is-done' : 'is-end'}>
                      <span class="tm4-node"><Icon name="ph-regular-trophy" /></span>
                      <div class="tm4-step"><b class="tm4-step__main">{endText}</b></div>
                    </li>
                  )}
                </ol>
              </>
            );
          })()}
        </section>
      )}

      {/* Around me */}
      {around && (
        <section class="tm4-sec" id="around">
          <h2>{t('tdetail.sec_around')}</h2>
          <p class="tm4-sub">{t('tdetail.around_sub', { rank: around.rank, n: tour.entries.length })}</p>
          <ol class="tm4-around">
            {around.rows.map((r) => {
              const wd = entriesById.get(r.id)?.withdrawn;
              return (
                <li key={r.id} class={myEnt && r.id === myEnt.entryId ? 'is-me' : undefined}>
                  <span class="tm4-around__rank tm4-num">{r.rank}</span>
                  <span class="tm4-name">{entryName(r.id)}{wd && <> <span class="tm4-sub">{t('tdetail.withdrawn_tag')}</span></>}</span>
                  <span class="tm4-around__pts tm4-num">{t('tdetail.around_points', { n: fmtScore(r.score) })}</span>
                </li>
              );
            })}
          </ol>
          <button type="button" class="tm4-quiet" onClick={() => { setBracketOpen(true); document.getElementById('bracket')?.scrollIntoView({ behavior: 'smooth' }); }}>
            {t('tdetail.around_full')}
          </button>
        </section>
      )}

      {/* Bracket / Standings */}
      {!isDraft && (
        <section class="tm4-sec" id="bracket">
          <details class="tm4-more tm4-more--main" id="bracket-more" open={effectiveBracketOpen} onToggle={(e) => setBracketOpen((e.currentTarget as HTMLDetailsElement).open)}>
            <summary>
              <span>{tour.format === 'double_elim' ? t('tdetail.sec_bracket') : t('tdetail.tab_standings')}</span>
              <Icon name="ph-regular-caret-down" />
            </summary>
            <div id="standings-container">
              <TournamentStandings tour={tour} pairings={pairings} me={myEnt} entryName={entryName} onOpenMatch={openMatch} />
            </div>
          </details>
        </section>
      )}

      {/* Collapsed sections: All Pairings, Games History, Rules, Entrants */}
      <section class="tm4-sec tm4-sec--more">
        {(!isDraft || pairings.length > 0) && (
          <details class="tm4-more" id="pairings-more" open={pairingsOpen} onToggle={(e) => setPairingsOpen((e.currentTarget as HTMLDetailsElement).open)}>
            <summary><span>{t('tdetail.sec_pairings')}</span><Icon name="ph-regular-caret-down" /></summary>
            <div id="pairings-container">
              {pairings.length === 0 ? (
                <div class="empty-tournaments">
                  <span class="room-list__empty-text">{t(isTeam ? 'tdetail.team_no_pairings' : 'tdetail.no_pairings')}</span>
                  <span class="room-list__empty-sub">{t(isTeam ? 'tdetail.team_no_pairings_sub' : 'tdetail.no_pairings_sub')}</span>
                </div>
              ) : tour.format === 'double_elim' ? (
                <div class="round-group">
                  <div class="round-group__title">{t('tdetail.bracket_matches')}</div>
                  <div class="pairing-list">{[...pairings].sort((a, b) => (a.pairedAt < b.pairedAt ? 1 : -1)).map(renderPairingCard)}</div>
                </div>
              ) : openRR ? (
                <div class="round-group">
                  <div class="pairing-list">
                    {[...pairings].sort((a, b) => {
                      const ra = FINISHED_STATES.has(a.state) ? 9 : stateRank(a), rb = FINISHED_STATES.has(b.state) ? 9 : stateRank(b);
                      if (ra !== rb) return ra - rb;
                      const ta = sortTime(a), tb = sortTime(b);
                      return ta < tb ? -1 : ta > tb ? 1 : 0;
                    }).map(renderPairingCard)}
                  </div>
                </div>
              ) : (() => {
                const byRound = new Map<number, TournamentPairing[]>();
                for (const p of pairings) {
                  const idx = p.roundIndex ?? 0;
                  if (!byRound.has(idx)) byRound.set(idx, []);
                  byRound.get(idx)!.push(p);
                }
                return Array.from(byRound.keys()).sort((a, b) => b - a).map((idx) => {
                  const displayNum = tour.format === 'round_robin' ? idx + 1 : idx;
                  const isCurrent = idx === tour.currentRoundIndex && tour.status === 'active';
                  const lbl = `${t('tdetail.round_word')} ${displayNum}${isCurrent ? ` (${t('tdetail.round_current')})` : (!isDraft ? ` (${t('tdetail.round_past')})` : '')}`;
                  const sorted = [...byRound.get(idx)!].sort((a, b) => (a.boardNumber && b.boardNumber ? a.boardNumber - b.boardNumber : (a.pairedAt < b.pairedAt ? -1 : 1)));
                  return (
                    <div key={idx} class="round-group">
                      <div class="round-group__title">{lbl}</div>
                      <div class="pairing-list">{sorted.map(renderPairingCard)}</div>
                    </div>
                  );
                });
              })()}
            </div>
          </details>
        )}

        {!isDraft && (
          <details class="tm4-more" id="games-more" open={gamesOpen} onToggle={(e) => setGamesOpen((e.currentTarget as HTMLDetailsElement).open)}>
            <summary><span>{t('tdetail.tab_games')}</span><Icon name="ph-regular-caret-down" /></summary>
            <div id="games-container">
              {gamesErr ? (
                <div class="empty-tournaments"><span class="room-list__empty-text">{t('tdetail.games_load_error')}</span></div>
              ) : games === null ? (
                <div class="empty-tournaments"><span class="room-list__empty-text">{t('history.loading')}</span></div>
              ) : games.length === 0 ? (
                <div class="empty-tournaments"><span class="room-list__empty-text">{t('tdetail.games_empty')}</span></div>
              ) : (
                <>
                  <table class="tm4-games">
                    <thead>
                      <tr>
                        <th scope="col">{t('tdetail.games_th_match')}</th>
                        <th scope="col">{t('tdetail.games_th_players')}</th>
                        <th scope="col">{t('tdetail.games_th_result')}</th>
                        <th scope="col">{t('tdetail.games_th_ended')}</th>
                        <th scope="col"><span class="sr-only">{t('tdetail.games_btn_replay')}</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {games.map((g) => {
                        const res = gameResultParts(g);
                        return (
                          <tr key={g.id} class="tm4-games__row">
                            <td class="tm4-games__match">{gameMatchLabel(g)}</td>
                            <td class="tm4-games__players"><span class="tm4-name">{g.black_player_name}</span> <span class="tm4-games__vs">vs</span> <span class="tm4-name">{g.white_player_name}</span></td>
                            <td class="tm4-games__result"><span class="tm4-games__out">{res.main}</span>{res.reason && <span class="tm4-games__why">{res.reason}</span>}</td>
                            <td class="tm4-games__time tm4-num">{formatDateTime(g.ended_at)}</td>
                            <td class="tm4-games__act"><Link class="tm4-games__replay" to={replayPath(g.id, { source: 'tournament' })}>{t('tdetail.games_btn_replay')}</Link></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {gamesPage && gamesPage.totalPages > 1 && (
                    <nav class="tm4-pages" aria-label={t('tdetail.games_pages_aria')}>
                      <button type="button" class="tm4-pages__step" aria-label={t('tdetail.games_prev')} disabled={gamesPage.page <= 1} onClick={() => void loadGames(gamesPage.page - 1)}>‹</button>
                      {Array.from({ length: gamesPage.totalPages }, (_, i) => i + 1).map((p) => {
                        // Over 7 pages: first, last and current ±2; each hidden run touches page 2 or the one before last, which prints its gap.
                        const { page, totalPages } = gamesPage;
                        if (totalPages > 7 && Math.abs(p - page) > 2 && p !== 1 && p !== totalPages) {
                          return p === 2 || p === totalPages - 1 ? <span key={p} class="tm4-pages__gap" aria-hidden="true">…</span> : null;
                        }
                        return <button key={p} type="button" class="tm4-num" aria-current={p === page ? 'page' : undefined} onClick={() => { if (p !== page) void loadGames(p); }}>{p}</button>;
                      })}
                      <button type="button" class="tm4-pages__step" aria-label={t('tdetail.games_next')} disabled={gamesPage.page >= gamesPage.totalPages} onClick={() => void loadGames(gamesPage.page + 1)}>›</button>
                    </nav>
                  )}
                </>
              )}
            </div>
          </details>
        )}

        <details class="tm4-more" id="rules-more">
          <summary><span>{t('tdetail.sec_rules')}</span><Icon name="ph-regular-caret-down" /></summary>
          <dl class="tm4-dl">
            {ruleRows.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </details>

        {isDraft && !isTeam && (
          <details class="tm4-more" id="entrants-more">
            <summary><span>{t('tdetail.sec_entrants')}</span><span class="tm4-more__n tm4-num">{tour.entries.length}</span></summary>
            <ul class="tm4-entrants">
              {tour.entries.map((e) => (
                <li key={e.entryId} class={myEnt && e.entryId === myEnt.entryId ? 'is-me' : undefined}>
                  <span class="tm4-name">{e.displayName}</span>
                  {myEnt && e.entryId === myEnt.entryId && <span class="tm4-sub">{t('tdetail.you')}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      {/* Modals */}
      <TimePickerModal
        open={modal?.kind === 'report'}
        title={t('tdetail.modal_report_title')}
        hint={t('tdetail.modal_report_hint')}
        label={t('tdetail.time_label')}
        confirmLabel={t('tdetail.btn_report')}
        onClose={() => setModal(null)}
        onSubmit={(iso) => {
          if (modal?.kind === 'report') getClient()?.emit('tournament:report_time', { tournamentId: tour.tournamentId, pairingId: modal.pairingId, proposedTime: iso });
        }}
      />
      <TimePickerModal
        open={modal?.kind === 'reschedule'}
        title={t('tdetail.modal_reschedule_title')}
        hint={t('tdetail.modal_reschedule_hint')}
        label={t('tdetail.time_label')}
        confirmLabel={t('tdetail.btn_request_reschedule')}
        onClose={() => setModal(null)}
        onSubmit={(iso) => {
          if (modal?.kind === 'reschedule') getClient()?.emit('tournament:request_reschedule', { tournamentId: tour.tournamentId, pairingId: modal.pairingId, newProposedTime: iso });
        }}
      />
      <TimePickerModal
        open={modal?.kind === 'resolve'}
        title={t('tdetail.modal_resolve_title')}
        label={t('tdetail.time_label_final')}
        confirmLabel={t('tdetail.btn_resolve')}
        onClose={() => setModal(null)}
        onSubmit={(iso) => {
          if (modal?.kind === 'resolve') getClient()?.emit('tournament:organizer_resolve', { tournamentId: tour.tournamentId, pairingId: modal.pairingId, finalTime: iso });
        }}
      />
      <ReasonModal
        open={modal?.kind === 'dispute'}
        title={t('tdetail.modal_dispute_title')}
        notice={t('tdetail.dispute_notice')}
        confirmLabel={t('tdetail.btn_dispute')}
        onClose={() => setModal(null)}
        onSubmit={() => {
          if (modal?.kind === 'dispute') getClient()?.emit('tournament:dispute_time', { tournamentId: tour.tournamentId, pairingId: modal.pairingId });
        }}
      />
      <ReasonModal
        open={modal?.kind === 'adjust'}
        title={t('tdetail.modal_adjust_title')}
        notice={t('tdetail.adjust_notice')}
        withReason
        danger
        confirmLabel={t('tdetail.btn_adjust_confirm')}
        onClose={() => setModal(null)}
        onSubmit={(reason) => {
          if (modal?.kind === 'adjust') getClient()?.emit('tournament:organizer_adjust', { tournamentId: tour.tournamentId, pairingId: modal.pairingId, reason });
        }}
      />
      <ReasonModal
        open={modal?.kind === 'cancel'}
        title={t('tdetail.modal_cancel_tournament_title')}
        notice={t('tdetail.cancel_tournament_notice')}
        withReason
        danger
        confirmLabel={t('tdetail.btn_cancel_tournament_confirm')}
        onClose={() => setModal(null)}
        onSubmit={(reason) => getClient()?.emit('tournament:cancel', { tournamentId: tour.tournamentId, reason })}
      />
    </main>
    </div>
  );
}

export default function TournamentPage() {
  const id = route.value.query.get('id');
  if (id) return <TournamentDetailView key={id} tournamentId={id} />;
  // v1's list is part of index.html: a visitor without a session gets the public landing (#604 E3).
  return me.value ? <TournamentListView /> : <Home />;
}
