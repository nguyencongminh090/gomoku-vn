/**
 * tournament-match.tsx — Live tournament match page (/tournament-match?tournamentId=&pairingId=).
 *
 * v1's tournament-match.html DOM and class names: the room's "Arena" chrome with its own bar, no site nav (#604).
 * Board stones, clock ticks, move list appends, and series absence countdowns all run imperatively
 * outside Preact so normal moves and 1s clock ticks trigger 0 component re-renders.
 */
import '@shared/css/lobby.css';
import '@shared/css/room.css';
import '@shared/css/game.css';
import '@shared/css/tournament.css';
import '@shared/css/shell.css';
import '@shared/css/settings-panel.css';
import '@shared/css/room-arena.css';
import './room-dock.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { CONFIRM_MS, ClickModeButton, Face, isPhone, useArmed } from '../room-extras';
import { Countdown, mmss } from '../countdown';
import { lockBack, navigate, route, tournamentMatchPath, tournamentPath } from '../router';
import { dismissToast, pushToast } from '../shell-store';
import { me } from '../socket';
import { SPRITE } from '../sprite';
import { decodeChatText, RenjuOpeningUI } from '../tmatch-kit';
import * as store from '../tmatch-store';
import type { TMatchPlayer } from '../tmatch-store';
import { openGlobalSettings } from '../gset';
import { DialogButton, Icon, Link } from '../ui';
import { pieceSvg } from '../v1';

const myId = () => me.value?.userId ?? '';

// ── Seat cards and series score (= tournament-match.js renderCard / renderScorePanel) ──

function Seat({ player, slot }: { player: TMatchPlayer | undefined; slot: 'top' | 'bottom' }) {
  const card = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const side = (player && store.matchMeta.value?.sides[player.userId]) || null;
  // Layout effect: v1 fills the clock in the render that creates it; a deferred effect leaves it blank for a frame.
  useLayoutEffect(() => (side ? store.clock.bind(side, { text: text.current!, card: card.current!, turnClass: 'seatcard--turn', lowClass: 'seatcard--low' }) : undefined), [side]);
  const cls = `seatcard seatcard--${slot}`;
  if (!player) return <div key="empty" class={`${cls} seatcard--empty`} id={`seatcard-${slot}`} data-testid={`tmatch-seat-${slot}`} />;
  return (
    <div key={player.userId} ref={card} class={cls} id={`seatcard-${slot}`} data-testid={`tmatch-seat-${slot}`} aria-live="polite">
      <div class={`seatcard__av${player.userId === myId() ? ' seatcard__av--me' : ''}`} aria-hidden="true">
        <Face user={player} />
        {player.color && <span class="v2-contents" dangerouslySetInnerHTML={{ __html: pieceSvg(player.color === 'BLACK' ? 1 : 2, 'seatcard__piece') }} />}
      </div>
      <div class="seatcard__id"><div class="seatcard__name" title={player.displayName}>{player.displayName}</div></div>
      {side && <div ref={text} class="seatcard__clock" data-testid={`tmatch-clock-${side}`} />}
    </div>
  );
}

const isSeriesMatch = () => { const s = store.series.value; return !!(s?.seriesMode && s.seriesMode !== 'single'); };

/** Left score card on desktop, third sheet tab on phones (placeScore). */
function ScoreHero() {
  const s = store.series.value;
  const m = store.matchMeta.value;
  if (!m || !s || !isSeriesMatch()) return <div class="score-hero" id="score-hero" />;
  const [a, b] = s.scores || m.players.map((p) => ({ displayName: p.displayName, score: 0, frameTier: p.frameTier, avatarUrl: p.avatarUrl }));
  const side = (x: { displayName: string; frameTier?: number; avatarUrl?: string | null }) => (
    <div class="score-hero__p"><span class="score-hero__av"><Face user={x} /></span><span class="score-hero__name">{x.displayName}</span></div>
  );
  return (
    <div class="score-hero" id="score-hero" data-testid="tmatch-scorecard">
      {a && b && <div class="score-hero__top">{side(a)}<span class="score-hero__num">{Number(a.score) || 0} – {Number(b.score) || 0}</span>{side(b)}</div>}
    </div>
  );
}

function scoreTitle(): string {
  const s = store.series.value;
  if (!s || !isSeriesMatch()) return t('tmatch.score_title');
  return s.seriesMode === 'raceToMargin'
    ? t('tmatch.score_title_race_to_margin', { target: s.seriesTargetScore ?? 0 })
    : t('tmatch.score_title_fixed_count', { n: s.seriesGameCount ?? 0 });
}

// ── Opening (= renderSwap2Banner) ───────────────────────────────────────────

function RenjuControls({ html }: { html: string }) {
  const box = useRef<HTMLDivElement>(null);
  const onClick = (e: MouseEvent) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-action]');
    if (!b || !box.current?.contains(b)) return;
    if (b.dataset.action === 'swap2Choose' && b.dataset.arg) store.openingChoice(b.dataset.arg);
    if (b.dataset.action === 'rxDeclare') store.declareOffers(parseInt(box.current.querySelector<HTMLSelectElement>('.rx-declare-n')?.value ?? '', 10));
  };
  return <div ref={box} class="swap2-banner swap2-banner--rx" data-testid="tmatch-opening" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}

function OpeningBanner() {
  const m = store.matchMeta.value;
  if (!m || !m.opening || !m.swap2 || !store.controlling.value) return null;
  const sw = m.swap2;
  const mine = m.openingTurn === myId();
  if (RenjuOpeningUI.active(sw)) {
    return <RenjuControls html={RenjuOpeningUI.controlsHtml(sw, { mine, userId: myId(), t })} />;
  }
  const choosing = (sw.openingPhase === 'p2choice' || sw.openingPhase === 'p1choice') && mine;
  return (
    <div class="swap2-banner" data-testid="tmatch-opening">
      <Icon name="ph-regular-shuffle" />
      <span>{t(choosing ? 'tmatch.swap2_choice_prompt' : mine ? 'tmatch.swap2_place_prompt' : 'tmatch.swap2_waiting_opponent')}</span>
      {choosing && (
        <div class="swap2-banner__actions">
          <DialogButton kind="cancel" data-testid="tmatch-swap2-black" onClick={() => store.openingChoice('black')}>{t('tmatch.swap2_choose_black')}</DialogButton>
          <DialogButton kind="cancel" data-testid="tmatch-swap2-white" onClick={() => store.openingChoice('white')}>{t('tmatch.swap2_choose_white')}</DialogButton>
          {sw.openingPhase === 'p2choice' && (
            <DialogButton data-testid="tmatch-swap2-place" onClick={() => store.openingChoice('place')}>{t('tmatch.swap2_choose_place')}</DialogButton>
          )}
        </div>
      )}
    </div>
  );
}

// ── Toasts (view-only, away notices, draw offer, two-tap confirm) ───────────

/** 'interrupted' too: the server only blocks moves during a grace pause (#568); resign/draw stay open (v1 parity). */
const activeGame = () => { const s = store.matchMeta.value?.status; return s === 'ongoing' || s === 'interrupted'; };
const isPlayer = () => !!store.matchMeta.value?.players.some((p) => p.userId === myId());

function DrawPrompt() {
  const offer = store.drawOffer.value;
  if (!offer || !activeGame()) return null;
  const icon = <Icon name="ph-regular-handshake" />;
  if (offer.from === myId()) {
    return <div class="gtoast" data-testid="tmatch-draw-waiting">{icon}<span class="gtoast__t">{t('game.draw_waiting')}</span></div>;
  }
  const answer = (id: string, cls: string, name: string, key: string, accept: boolean) => (
    <button type="button" class={cls} data-testid={id} title={t(key)} aria-label={t(key)} onClick={() => store.answerDraw(accept)}><Icon name={name} /></button>
  );
  return (
    <div class="gtoast" role="alert" data-testid="tmatch-draw-offer">
      {icon}<span class="gtoast__t">{t('game.draw_offer', { name: offer.fromName || t('game.opponent_generic') })}</span>
      {store.controlling.value && (
        <>
          {answer('tmatch-draw-accept', 'gtoast__btn gtoast__btn--ok', 'ph-regular-check', 'game.btn_accept', true)}
          {answer('tmatch-draw-decline', 'gtoast__btn', 'ph-regular-x', 'game.btn_decline', false)}
        </>
      )}
    </div>
  );
}

function Toasts({ armed }: { armed: ReturnType<typeof useArmed>['armed'] }) {
  const left = armed ? Math.max(0, armed.until - Date.now()) : 0;
  return (
    <div class="gtoasts" id="game-toasts" aria-live="assertive">
      <div id="control-prompt-area">
        {/* View-only multi-tab takeover prompt (F573) */}
        {isPlayer() && activeGame() && !store.controlling.value && (
          <div class="gtoast" role="status" data-testid="tmatch-view-only">
            <Icon name="ph-regular-eye" /><span class="gtoast__t">{t('room.view_only_tab')}</span>
            <button type="button" class="gtoast__btn gtoast__btn--ok gtoast__btn--text" data-testid="tmatch-take-control" onClick={store.takeControl}>{t('room.btn_play_here')}</button>
          </div>
        )}
      </div>
      <div id="swap2-banner-slot"><OpeningBanner /></div>
      <div id="draw-prompt-area"><DrawPrompt /></div>
      {/* Away / disconnected grace notices (#566, #568) */}
      <div id="away-prompt-area">
        {store.awayNotices.value.map((msg, i) => (
          <div key={i} class="gtoast" role="alert" data-testid="tmatch-away-notice"><Icon name="ph-regular-warning" /><span class="gtoast__t">{msg}</span></div>
        ))}
      </div>
      {armed && (
        <div class={`gtoast${armed.what === 'resign' ? ' gtoast--danger' : ''}`} role="alert" data-testid="tmatch-confirm-prompt">
          <Icon name={`ph-regular-${armed.what === 'resign' ? 'flag' : 'handshake'}`} />
          <span class="gtoast__t">{t(armed.what === 'resign' ? 'room.confirm_resign' : 'room.confirm_draw')}</span>
          <b class="gtoast__n">{Math.ceil(left / 1000)}s</b>
          <i class="gtoast__bar" style={{ width: `${((left / CONFIRM_MS) * 100).toFixed(1)}%` }} />
        </div>
      )}
    </div>
  );
}

function MatchActions({ armed, tap }: ReturnType<typeof useArmed>) {
  const show = isPlayer() && store.controlling.value && activeGame();
  const tile = (what: 'draw' | 'resign', icon: string, label: string, send: () => void, disabled = false) => (
    <button type="button" class={`act${armed?.what === what ? ' act--confirm' : ''}`} data-testid={`tmatch-act-${what}`} disabled={disabled} onClick={() => tap(what, send)}>
      <Icon name={`ph-regular-${icon}`} /><span>{armed?.what === what ? t('room.btn_confirm') : t(label)}</span>
    </button>
  );
  return (
    <div class="game-controls" id="match-actions" data-testid={show ? 'tmatch-actions' : undefined} style={show ? undefined : { display: 'none' }}>
      {show && <>{tile('draw', 'handshake', 'room.act_draw', store.offerDraw, !!store.drawOffer.value)}{tile('resign', 'flag', 'room.act_resign', store.resign)}</>}
    </div>
  );
}

// ── Sheet panes: moves, chat, spectators ────────────────────────────────────

type Tab = 'moves' | 'chat' | 'spectators';

function MovesPane({ active }: { active: boolean }) {
  const pane = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const grid = useRef<HTMLOListElement>(null);
  useEffect(() => store.mountMoves(list.current!, pane.current!, grid.current!), []);
  return (
    <div ref={pane} class={`tab-content${active ? ' tab-content--active' : ''}`} id="tab-moves">
      <div class="v2-contents" data-testid="tmatch-moves"><ol ref={list} class="moves" id="moves-list" /><ol ref={grid} class="moves-grid" id="moves-grid" /></div>
    </div>
  );
}

function ChatPane({ active, shown }: { active: boolean; shown: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const lines = store.chat.value;
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [lines, shown]);
  return (
    <div class={`tab-content${active ? ' tab-content--active' : ''}`} id="tab-chat">
      <div class="chat-panel">
        <div ref={list} class="chat-messages" id="chat-messages" aria-live="polite" data-testid="tmatch-chat">
          {lines.map((l, i) => {
            if (l.sys) return <div key={i} class="chat-msg chat-msg--system">{l.text}</div>;
            const self = l.fromId === myId();
            return (
              <div key={i} class={`chat-msg chat-msg--${self ? 'self' : 'other'}`}>
                <div class="chat-msg__bubble">
                  {!self && <div class="chat-msg__name">{l.from}</div>}
                  <div class="chat-msg__text">{decodeChatText(l.text)}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** The input lives in the dock at both widths (placeChatInput). */
function ChatInput() {
  const [text, setText] = useState('');
  const send = (e: Event) => { e.preventDefault(); if (store.sendChat(text)) setText(''); };
  return (
    <form class="chat-input" id="chat-input-wrapper" onSubmit={send}>
      <input type="text" id="chat-input" maxLength={500} autocomplete="off" value={text} placeholder={t('room.ph_chat')} aria-label={t('room.tab_chat')} data-testid="tmatch-chat-input" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
      <button type="submit" id="btn-send" data-testid="tmatch-chat-send" disabled={!text.trim()} title={t('room.btn_send')} aria-label={t('room.btn_send')}><Icon name="ph-bold-paper-plane-tilt" /></button>
    </form>
  );
}

// ── Own bar (= tournament-match.html nav) ───────────────────────────────────

function TopBar({ tournamentId }: { tournamentId: string }) {
  const s = store.series.value;
  const label = <><Icon name="ph-regular-arrow-left" /><span class="rnav__leave-text">{t('tmatch.back')}</span></>;
  return (
    <nav class="topnav rnav" role="navigation">
      <Link to="/" class="topnav__brand rnav__brand" aria-label="Play3CR"><span class="topnav__title">Play<b>3CR</b></span></Link>
      <span class="rnav__spacer" />
      <div class="rnav__ticket tm-ticket">
        <div class="tm-meta" id="match-meta">
          {store.matchMeta.value && (
            <>
              <span class="tm-meta__lead"><Icon name="ph-regular-trophy" /><span class="tm-meta__text">{t('tmatch.in_tournament')}</span></span>
              {isSeriesMatch() && (
                <>
                  <span class="rpill">{t('tmatch.series_game_index', { n: (s!.gameIndex ?? 0) + 1 })}</span>
                  <span class="rpill tm-meta__target">
                    {s!.seriesMode === 'raceToMargin'
                      ? t('tmatch.series_race_to_margin', { target: s!.seriesTargetScore ?? 0, margin: s!.seriesMargin ?? 0 })
                      : t('tmatch.series_fixed_count', { n: s!.seriesGameCount ?? 0 })}
                  </span>
                </>
              )}
            </>
          )}
        </div>
      </div>
      <span class="rnav__spacer" />
      {/* Locked for a seated player until the pairing is decided (TODO #62/#88): a disabled button, not a styled link, so neither mouse nor keyboard can leave. */}
      {store.isLeaveLocked()
        ? <button type="button" class="topnav__btn rnav__leave detail-back detail-back--disabled" disabled data-testid="tmatch-back" title={t('tmatch.back')} aria-label={t('tmatch.back')}>{label}</button>
        : <Link to={tournamentPath(tournamentId)} class="topnav__btn rnav__leave detail-back" data-testid="tmatch-back" title={t('tmatch.back')} aria-label={t('tmatch.back')}>{label}</Link>}
      <div class="topnav__right">
        {/* v1's ⚙ (settings-panel.js mountTrigger): the global panel opens over the match, as in v1 (#604). */}
        <button type="button" id="btn-settings" class="topnav__btn topnav__btn--icon" aria-label={t('gset.title')} title={t('gset.title')}
          data-testid="tmatch-settings" onClick={() => { void openGlobalSettings(); }}>
          <svg class="icon" style={{ fontSize: '20px' }} aria-hidden="true"><use href={`${SPRITE}#ph-regular-gear-six`} /></svg>
        </button>
      </div>
    </nav>
  );
}

/** Imperative 1s countdown for #558 between-games absence window (0 Preact renders per second). */
function AbsenceCountdown({ until }: { until: number | null }) {
  const el = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node) return undefined;
    const render = () => {
      const left = until ? until - Date.now() : 0;
      if (left <= 0) { node.hidden = true; return false; }
      const s = Math.ceil(left / 1000);
      node.textContent = t('tmatch.series_absence_countdown', { time: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` });
      node.hidden = false;
      return true;
    };
    if (!render()) return undefined;
    const id = setInterval(() => { if (!render()) clearInterval(id); }, 1000);
    return () => clearInterval(id);
  }, [until]);
  return <p ref={el} class="match-result-card__sub" hidden data-testid="tmatch-absence-countdown" />;
}

function outcomeTitle(winner: string | null | undefined, isDraw: boolean, players: TMatchPlayer[]): { icon: string; title: string } {
  const mp = players.some((p) => p.userId === myId());
  if (isDraw) return { icon: 'ph-bold-handshake', title: t('tmatch.result_draw') };
  if (mp && winner === myId()) return { icon: 'ph-bold-trophy', title: t('tmatch.result_you_won') };
  if (mp) return { icon: 'ph-bold-smiley-sad', title: t('tmatch.result_you_lost') };
  const wp = players.find((p) => p.userId === winner);
  return { icon: 'ph-bold-flag-checkered', title: t('tmatch.result_winner', { name: wp?.displayName || '—' }) };
}

/** F642 decision 4: the result overlay moves on to the next assigned match by itself. */
function AutoNext({ next }: { next: store.NextAssignment }) {
  const until = useRef(Date.now() + store.NEXT_MATCH_AUTO_MS).current;
  const to = tournamentMatchPath(next.tournamentId, next.pairingId);
  return (
    <>
      <Countdown block until={until} class="match-result-card__sub" testid="tmatch-auto-next"
        text={(ms) => t('tmatch.auto_next', { seconds: Math.ceil(ms / 1000) })} onEnd={() => navigate(to)} />
      <DialogButton to={to} data-testid="tmatch-go-next">{t('tmatch.go_next_match')}</DialogButton>
    </>
  );
}

function Overlays({ tournamentId }: { tournamentId: string }) {
  const players = store.matchMeta.value?.players || [];
  const trans = store.seriesTransition.value;
  const fin = store.finalOutcome.value;
  const next = store.nextAssignment.value;
  const wait = store.waiting.value;
  const card = (id: string, icon: string, title: string, body: preact.ComponentChildren) => (
    <div class="match-result-overlay visible" role="dialog" aria-modal="true" data-testid={id}>
      <div class="match-result-card">
        <Icon name={icon} class="match-result-card__icon" />
        <div class="match-result-card__title">{title}</div>
        {body}
      </div>
    </div>
  );

  // F642: assigned auto-queue match, the opponent is not on the page yet (this page is the check-in).
  if (wait && !store.matchMeta.value) {
    return card('tmatch-waiting', 'ph-bold-hourglass-medium', t('tmatch.waiting_title'), (
      <>
        {wait.opponent && <div class="match-result-card__sub">{t('tmatch.waiting_vs', { name: wait.opponent.displayName })}</div>}
        {wait.tournamentName && <div class="match-result-card__sub">{wait.tournamentName}</div>}
        <Countdown block until={wait.noShowAt} class="match-result-card__sub" testid="tmatch-waiting-countdown"
          text={(ms) => t('tmatch.waiting_countdown', { time: mmss(ms) })} />
        <DialogButton to={tournamentPath(tournamentId)}>{t('tmatch.back_to_tournament')}</DialogButton>
      </>
    ));
  }

  if (trans) {
    const { icon, title } = outcomeTitle(trans.result.winner, trans.result.winner === 'draw', players);
    return card('tmatch-series-overlay', icon, title, (
      <>
        <div class="match-result-card__sub">{trans.scores.map((s) => `${s.displayName}: ${s.score}`).join(' — ')}</div>
        {!isPlayer()
          ? <div class="start-modal__waiting">{t('tmatch.series_ready_waiting_spectator')}</div>
          : trans.readySent
            ? <div class="start-modal__waiting" data-testid="tmatch-series-waiting">{t('tmatch.series_ready_waiting')}</div>
            : <DialogButton data-testid="tmatch-series-ready" onClick={store.readyForNextGame}>{t('tmatch.series_ready_btn')}</DialogButton>}
        <AbsenceCountdown until={trans.absenceUntil} />
      </>
    ));
  }

  if (!fin) return null;
  const isDraw = fin.seriesOverride ? fin.seriesOverride.isDraw : fin.result.winner === 'draw';
  const winnerId = fin.seriesOverride ? fin.seriesOverride.winnerUserId : fin.result.winner;
  const { icon, title } = outcomeTitle(winnerId, isDraw, players);
  let sub = '';
  if (fin.result.reason === 'resign') sub = t('tmatch.reason_resign');
  else if (fin.result.reason === 'timeout') sub = t('tmatch.reason_timeout');
  else if (fin.result.reason === 'forbidden') sub = t('tmatch.reason_forbidden', { kind: t(`tmatch.forbidden_${fin.result.forbidden || ''}`) });
  else if (fin.result.reason === 'board_full') sub = t('tmatch.reason_board_full');

  return card('tmatch-result-overlay', icon, title, (
    <>
      <div class="match-result-card__sub">{sub}</div>
      {next && <div class="match-result-card__sub" data-testid="tmatch-next-note">{t('tmatch.next_match', { name: next.opponentName || '—' })}</div>}
      {next
        ? <AutoNext key={next.pairingId} next={next} />
        : <DialogButton to={tournamentPath(tournamentId)}>{t('tmatch.back_to_tournament')}</DialogButton>}
    </>
  ));
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function TournamentMatchPage() {
  const tournamentId = route.value.query.get('tournamentId') || '';
  const pairingId = route.value.query.get('pairingId') || '';
  const host = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('chat');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const arm = useArmed();
  const ready = !!tournamentId && !!pairingId;

  useEffect(() => {
    if (!ready) navigate('/', { replace: true });
  }, [ready]);
  // room-arena.css and tournament.css are written against these body classes; the page has its own bar (app.tsx).
  useLayoutEffect(() => {
    const body = document.body.classList;
    body.add('arena-room', 'tmatch-room');
    body.remove('pl', 'pshell', 'zen-lobby', 'is-home');
    return () => { body.remove('arena-room', 'tmatch-room', 'stage-sheet-open'); body.add('pl', 'pshell'); };
  }, []);
  useEffect(() => (host.current ? store.mountBoard(host.current) : undefined), [ready]);

  const phone = isPhone.value;
  const open = phone && sheetOpen;
  const chatShown = tab === 'chat' && (!phone || open);
  // On a phone, lines that arrive while the chat is off screen are counted on the dock button.
  const lines = store.chat.value;
  const seen = useRef(lines.at(-1));
  useEffect(() => {
    const fresh = lines.slice(lines.lastIndexOf(seen.current!) + 1).filter((l) => l.sys || l.fromId !== myId()).length;
    seen.current = lines.at(-1);
    if (phone && !chatShown && fresh) setUnread((n) => n + fresh);
  }, [lines]);
  useEffect(() => { if (chatShown) setUnread(0); }, [chatShown]);
  // A closed phone sheet is off screen: keep it out of the tab order too.
  useEffect(() => { sheet.current?.toggleAttribute('inert', phone && !open); document.body.classList.toggle('stage-sheet-open', open); });
  useEffect(() => {
    if (!open) return undefined;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);

  // #610 (= room #609): a loaded match is left through the page's own controls, not the phone's Back button.
  const joined = !!store.matchMeta.value;
  useEffect(() => {
    if (!joined) return undefined;
    let hint = '';
    const release = lockBack(() => {
      dismissToast(hint);
      hint = pushToast({ kind: 'info', text: t(store.isLeaveLocked() ? 'v2.back_locked_match' : 'v2.back_locked_tmatch') });
    });
    return () => { release(); dismissToast(hint); };
  }, [joined]);

  if (!ready) return null;

  const m = store.matchMeta.value;
  const players = m?.players || [];
  const bottomPlayer = players.find((p) => p.userId === myId()) || players[0];
  const topPlayer = players.find((p) => p !== bottomPlayer);
  const series = isSeriesMatch();
  const watching = store.spectators.value;
  const tabBtn = (id: Tab, icon: string, label: string) => (
    <button type="button" role="tab" aria-selected={tab === id} class={`tab-btn${tab === id ? ' tab-btn--active' : ''}`} data-tab={`tab-${id === 'spectators' ? 'users' : id}`} data-testid={`tmatch-tab-${id}`} onClick={() => setTab(id)}>
      <Icon name={`ph-regular-${icon}`} /><span class="tab-btn__label">{label}</span>
    </button>
  );

  return (
    <>
      <TopBar tournamentId={tournamentId} />
      <main class="room v2-room" role="main" data-testid="tournament-match-page" data-status={m?.status ?? 'none'}>
        <h1 class="tm-sr" id="match-title">{players[0]?.displayName ?? '—'} vs {players[1]?.displayName ?? '—'}</h1>
        <section class="board-area-shell" id="board-area-shell">
          <div ref={host} class="board-area" id="board-area" data-testid="tmatch-board" />
        </section>

        <aside class="rail" id="rail">
          <Seat player={topPlayer} slot="top" />
          <div class="scorecard" id="scorecard" hidden={!series}>
            <div class="scorecard__title">{scoreTitle()}</div>
            {!phone && <ScoreHero />}
          </div>

          <div class="rpanel">
            <Toasts armed={arm.armed} />
            <div ref={sheet} class="rsheet" id="rsheet" data-open={String(open)}>
              <button class="rsheet__grab" id="rsheet-grab" type="button" aria-label={t('room.sheet_close')} onClick={() => setSheetOpen(false)}><span aria-hidden="true" /></button>
              <div class="sidebar-tabs ui-tabs--folder" role="tablist">
                {tabBtn('moves', 'list-numbers', t('tmatch.tab_moves'))}
                {tabBtn('chat', 'chat-circle', t('room.tab_chat'))}
                {tabBtn('spectators', 'eye', t(phone && series ? 'room.tab_scores' : 'room.tab_spectators'))}
              </div>
              <MovesPane active={tab === 'moves'} />
              <ChatPane active={tab === 'chat'} shown={chatShown} />
              <div class={`tab-content${tab === 'spectators' ? ' tab-content--active' : ''}`} id="tab-users">
                {phone && <ScoreHero />}
                <div id="users-panel" class="users-panel">
                  <ul id="users-list" class="users-list" data-testid="tmatch-spectators">
                    {watching.map((s, i) => <li key={s.userId || i}><span class="user-name">{s.displayName}</span></li>)}
                  </ul>
                </div>
              </div>
            </div>
          </div>

          <MatchActions {...arm} />
          <Seat player={bottomPlayer} slot="bottom" />

          <div class="stage" aria-hidden="true" />
          <div class="rdock" id="rdock">
            <ChatInput />
            {phone && isPlayer() ? <ClickModeButton /> : null}
            <button class="rdock__btn" id="btn-sheet" type="button" data-testid="tmatch-sheet-open" aria-expanded={open} aria-controls="rsheet" title={t('room.sheet_open')} aria-label={t('room.sheet_open')} onClick={() => setSheetOpen(!open)}>
              <Icon name="ph-regular-chat-circle" />{unread > 0 && phone && <span class="rdock__badge" id="sheet-badge">{unread > 9 ? '9+' : unread}</span>}
            </button>
          </div>
        </aside>
        {open && <div class="rsheet-scrim" id="rsheet-scrim" onClick={() => setSheetOpen(false)} />}
      </main>
      <Overlays tournamentId={tournamentId} />
    </>
  );
}
