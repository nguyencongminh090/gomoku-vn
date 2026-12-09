/**
 * tournament-match.tsx — Live tournament match page (/tournament-match?tournamentId=&pairingId=).
 *
 * Board stones, clock ticks, move list appends, and series absence countdowns all run imperatively
 * outside Preact so normal moves and 1s clock ticks trigger 0 component re-renders.
 */
import './tournament-match.css';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { navigate, route, tournamentPath } from '../router';
import { me } from '../socket';
import { decodeChatText, RenjuOpeningUI } from '../tmatch-kit';
import * as store from '../tmatch-store';
import type { TMatchPlayer } from '../tmatch-store';
import { Avatar, Icon, Link } from '../ui';
import { pieceSvg } from '../v1';

const myId = () => me.value?.userId ?? '';

function BoardHost() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => (host.current ? store.mountBoard(host.current) : undefined), []);
  return <div ref={host} class="v2-board" data-testid="tmatch-board" />;
}

function Seat({ player, slot }: { player: TMatchPlayer | undefined; slot: 'top' | 'bottom' }) {
  const card = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const m = store.matchMeta.value;
  const side = (player && m?.sides[player.userId]) || null;

  useEffect(() => (side && text.current && card.current ? store.clock.bind(side, { text: text.current, card: card.current }) : undefined), [side]);

  if (!player) return <div class="v2-seat v2-seat--empty" data-testid={`tmatch-seat-${slot}`} />;
  return (
    <div ref={card} class="v2-seat" data-testid={`tmatch-seat-${slot}`}>
      <Avatar url={player.avatarUrl ?? null} name={player.displayName} />
      <div class="v2-seat__id">
        <b>{player.displayName}</b>
      </div>
      {player.color && <span class="v2-seat__piece" dangerouslySetInnerHTML={{ __html: pieceSvg(player.color === 'BLACK' ? 1 : 2, '') }} />}
      {side && <span ref={text} class="v2-seat__clock" data-testid={`tmatch-clock-${side}`} />}
    </div>
  );
}

function SeriesScoreCard() {
  const s = store.series.value;
  const m = store.matchMeta.value;
  if (!m || !s || !s.seriesMode || s.seriesMode === 'single') return null;
  const scores = s.scores || m.players.map((p) => ({ displayName: p.displayName, score: 0, avatarUrl: p.avatarUrl }));
  const [a, b] = scores;
  if (!a || !b) return null;
  const title = s.seriesMode === 'raceToMargin'
    ? t('tmatch.score_title_race_to_margin', { target: s.seriesTargetScore ?? 0 })
    : t('tmatch.score_title_fixed_count', { n: s.seriesGameCount ?? 0 });
  return (
    <section class="v2-box" data-testid="tmatch-scorecard">
      <div class="small muted">{title}</div>
      <div class="v2-tm-score">
        <span>{a.displayName}</span>
        <span class="v2-tm-score__num">{Number(a.score) || 0} – {Number(b.score) || 0}</span>
        <span>{b.displayName}</span>
      </div>
    </section>
  );
}

function RenjuControls({ html }: { html: string }) {
  const box = useRef<HTMLDivElement>(null);
  const onClick = (e: MouseEvent) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-action]');
    if (!b || !box.current?.contains(b)) return;
    if (b.dataset.action === 'swap2Choose' && b.dataset.arg) store.openingChoice(b.dataset.arg);
    if (b.dataset.action === 'rxDeclare') store.declareOffers(parseInt(box.current.querySelector<HTMLSelectElement>('.rx-declare-n')?.value ?? '', 10));
  };
  return <div ref={box} class="v2-opening" data-testid="tmatch-opening" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}

function OpeningBanner() {
  const m = store.matchMeta.value;
  if (!m || !m.opening || !m.swap2 || !store.controlling.value) return null;
  const sw = m.swap2;
  const mine = m.openingTurn === myId();
  if (RenjuOpeningUI.active(sw)) {
    return <RenjuControls html={RenjuOpeningUI.controlsHtml(sw, { mine, userId: myId(), t })} />;
  }
  if ((sw.openingPhase === 'p2choice' || sw.openingPhase === 'p1choice') && mine) {
    return (
      <div class="v2-box" data-testid="tmatch-opening">
        <p>{t('tmatch.swap2_choice_prompt')}</p>
        <div class="v2-row">
          <button type="button" class="pbtn" data-testid="tmatch-swap2-black" onClick={() => store.openingChoice('black')}>{t('tmatch.swap2_choose_black')}</button>
          <button type="button" class="pbtn" data-testid="tmatch-swap2-white" onClick={() => store.openingChoice('white')}>{t('tmatch.swap2_choose_white')}</button>
          {sw.openingPhase === 'p2choice' && (
            <button type="button" class="pbtn pbtn--primary" data-testid="tmatch-swap2-place" onClick={() => store.openingChoice('place')}>{t('tmatch.swap2_choose_place')}</button>
          )}
        </div>
      </div>
    );
  }
  return (
    <p class="v2-box" data-testid="tmatch-opening">
      {mine ? t('tmatch.swap2_place_prompt') : t('tmatch.swap2_waiting_opponent')}
    </p>
  );
}

function DrawPrompt() {
  const offer = store.drawOffer.value;
  const m = store.matchMeta.value;
  if (!offer || !m || (m.status !== 'ongoing' && m.status !== 'interrupted')) return null;
  if (offer.from === myId()) {
    return <p class="v2-box" data-testid="tmatch-draw-waiting">{t('game.draw_waiting')}</p>;
  }
  return (
    <div class="v2-box" role="alert" data-testid="tmatch-draw-offer">
      <p>{t('game.draw_offer', { name: offer.fromName || t('game.opponent_generic') })}</p>
      {store.controlling.value && (
        <div class="v2-row">
          <button type="button" class="pbtn pbtn--primary" data-testid="tmatch-draw-accept" onClick={() => store.answerDraw(true)}>{t('game.btn_accept')}</button>
          <button type="button" class="pbtn" data-testid="tmatch-draw-decline" onClick={() => store.answerDraw(false)}>{t('game.btn_decline')}</button>
        </div>
      )}
    </div>
  );
}

const CONFIRM_MS = 3000;

function MatchActions() {
  const m = store.matchMeta.value;
  const isPlayer = !!m?.players.some((p) => p.userId === myId());
  const [armed, setArmed] = useState<{ what: 'draw' | 'resign'; until: number } | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!armed) return undefined;
    const id = setInterval(() => {
      if (Date.now() >= armed.until) setArmed(null);
      else setTick(Date.now());
    }, 250);
    return () => clearInterval(id);
  }, [armed]);

  // 'interrupted' too: the server only blocks moves during a grace pause (#568); resign/draw stay open (v1 parity).
  if (!m || !isPlayer || !store.controlling.value || (m.status !== 'ongoing' && m.status !== 'interrupted')) return null;

  const tap = (what: 'draw' | 'resign', send: () => void) => {
    if (armed?.what === what && Date.now() < armed.until) { setArmed(null); send(); }
    else setArmed({ what, until: Date.now() + CONFIRM_MS });
  };
  const left = armed ? Math.max(0, armed.until - Date.now()) : 0;

  return (
    <>
      <div class="v2-acts" data-testid="tmatch-actions">
        <button type="button" class={`v2-act${armed?.what === 'draw' ? ' v2-act--confirm' : ''}`} data-testid="tmatch-act-draw" disabled={!!store.drawOffer.value} onClick={() => tap('draw', store.offerDraw)}>
          <Icon name="ph-regular-handshake" /><span>{armed?.what === 'draw' ? t('room.btn_confirm') : t('room.act_draw')}</span>
        </button>
        <button type="button" class={`v2-act${armed?.what === 'resign' ? ' v2-act--confirm' : ''}`} data-testid="tmatch-act-resign" onClick={() => tap('resign', store.resign)}>
          <Icon name="ph-regular-flag" /><span>{armed?.what === 'resign' ? t('room.btn_confirm') : t('room.act_resign')}</span>
        </button>
      </div>
      {armed && (
        <p class={`v2-box${armed.what === 'resign' ? ' v2-box--danger' : ''}`} role="alert" data-testid="tmatch-confirm-prompt">
          {t(armed.what === 'resign' ? 'room.confirm_resign' : 'room.confirm_draw')} <b>{Math.ceil(left / 1000)}s</b>
        </p>
      )}
    </>
  );
}

function MovesTab({ active }: { active: boolean }) {
  const ol = useRef<HTMLOListElement>(null);
  useEffect(() => (ol.current ? store.mountMoveList(ol.current) : undefined), []);
  return <ol ref={ol} class="v2-tm-moves" hidden={!active} data-testid="tmatch-moves" />;
}

function ChatTab({ active }: { active: boolean }) {
  const list = useRef<HTMLUListElement>(null);
  const [text, setText] = useState('');
  const lines = store.chat.value;
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [lines, active]);
  const send = (e: Event) => { e.preventDefault(); if (store.sendChat(text)) setText(''); };
  return (
    <section class="v2-chat" hidden={!active}>
      <ul ref={list} class="v2-chat__list" aria-live="polite" data-testid="tmatch-chat">
        {lines.map((l, i) => {
          if (l.sys) return <li key={i} class="v2-chat__sys">{l.text}</li>;
          const self = l.fromId === myId();
          return (
            <li key={i} class={`v2-chat__msg${self ? ' is-me' : ''}`}>
              {!self && l.from && <b>{l.from}</b>}
              <span>{decodeChatText(l.text)}</span>
            </li>
          );
        })}
      </ul>
      <form class="v2-chat__form" onSubmit={send}>
        <input type="text" maxlength={500} value={text} placeholder={t('room.ph_chat')} data-testid="tmatch-chat-input" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
        <button type="submit" class="pbtn" data-testid="tmatch-chat-send" disabled={!text.trim()} aria-label={t('room.btn_send')}><Icon name="ph-bold-paper-plane-tilt" /></button>
      </form>
    </section>
  );
}

function SpectatorsTab({ active }: { active: boolean }) {
  const list = store.spectators.value;
  return (
    <ul class="v2-tm-spectators" hidden={!active} data-testid="tmatch-spectators">
      {list.length ? list.map((s, i) => <li key={s.userId || i}>{s.displayName}</li>) : <li class="muted">{t('room.tab_spectators')}: 0</li>}
    </ul>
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
  return <p ref={el} class="v2-tm-overlay__sub" hidden data-testid="tmatch-absence-countdown" />;
}

function outcomeTitle(winner: string | null | undefined, isDraw: boolean, players: TMatchPlayer[]): { icon: string; title: string } {
  const mp = players.some((p) => p.userId === myId());
  if (isDraw) return { icon: 'ph-bold-handshake', title: t('tmatch.result_draw') };
  if (mp && winner === myId()) return { icon: 'ph-bold-trophy', title: t('tmatch.result_you_won') };
  if (mp) return { icon: 'ph-bold-smiley-sad', title: t('tmatch.result_you_lost') };
  const wp = players.find((p) => p.userId === winner);
  return { icon: 'ph-bold-flag-checkered', title: t('tmatch.result_winner', { name: wp?.displayName || '—' }) };
}

function Overlays({ tournamentId }: { tournamentId: string }) {
  const m = store.matchMeta.value;
  const players = m?.players || [];
  const isPlayer = players.some((p) => p.userId === myId());
  const trans = store.seriesTransition.value;
  const fin = store.finalOutcome.value;
  const next = store.nextAssignment.value;

  if (trans) {
    const { icon, title } = outcomeTitle(trans.result.winner, trans.result.winner === 'draw', players);
    const sub = trans.scores.map((s) => `${s.displayName}: ${s.score}`).join(' — ');
    return (
      <div class="v2-tm-overlay" role="dialog" aria-modal="true" data-testid="tmatch-series-overlay">
        <div class="v2-tm-overlay__card">
          <span class="v2-tm-overlay__icon"><Icon name={icon} /></span>
          <h2 class="v2-tm-overlay__title">{title}</h2>
          {sub && <p class="v2-tm-overlay__sub">{sub}</p>}
          {isPlayer ? (
            trans.readySent
              ? <p class="v2-tm-overlay__sub" data-testid="tmatch-series-waiting">{t('tmatch.series_ready_waiting')}</p>
              : <button type="button" class="pbtn pbtn--primary" data-testid="tmatch-series-ready" onClick={store.readyForNextGame}>{t('tmatch.series_ready_btn')}</button>
          ) : (
            <p class="v2-tm-overlay__sub">{t('tmatch.series_ready_waiting_spectator')}</p>
          )}
          <AbsenceCountdown until={trans.absenceUntil} />
        </div>
      </div>
    );
  }

  if (fin) {
    const isDraw = fin.seriesOverride ? fin.seriesOverride.isDraw : fin.result.winner === 'draw';
    const winnerId = fin.seriesOverride ? fin.seriesOverride.winnerUserId : fin.result.winner;
    const { icon, title } = outcomeTitle(winnerId, isDraw, players);
    let sub = '';
    if (fin.result.reason === 'resign') sub = t('tmatch.reason_resign');
    else if (fin.result.reason === 'timeout') sub = t('tmatch.reason_timeout');
    else if (fin.result.reason === 'forbidden') sub = t('tmatch.reason_forbidden', { kind: t(`tmatch.forbidden_${fin.result.forbidden || ''}`) });
    else if (fin.result.reason === 'board_full') sub = t('tmatch.reason_board_full');

    return (
      <div class="v2-tm-overlay" role="dialog" aria-modal="true" data-testid="tmatch-result-overlay">
        <div class="v2-tm-overlay__card">
          <span class="v2-tm-overlay__icon"><Icon name={icon} /></span>
          <h2 class="v2-tm-overlay__title">{title}</h2>
          {sub && <p class="v2-tm-overlay__sub">{sub}</p>}
          {next ? (
            <>
              <p class="v2-tm-overlay__sub" data-testid="tmatch-next-note">{t('tmatch.next_match', { name: next.opponentName || '—' })}</p>
              <Link class="pbtn pbtn--primary" to={tournamentPath(next.tournamentId, { ready: next.pairingId })}>{t('tmatch.go_next_match')}</Link>
            </>
          ) : (
            <Link class="pbtn pbtn--primary" to={tournamentPath(tournamentId)}>{t('tmatch.back_to_tournament')}</Link>
          )}
        </div>
      </div>
    );
  }

  return null;
}

export default function TournamentMatchPage() {
  const tournamentId = route.value.query.get('tournamentId') || '';
  const pairingId = route.value.query.get('pairingId') || '';
  const [tab, setTab] = useState<'moves' | 'chat' | 'spectators'>('chat');

  useEffect(() => {
    if (!tournamentId || !pairingId) navigate('/', { replace: true });
  }, [tournamentId, pairingId]);

  if (!tournamentId || !pairingId) return null;

  const m = store.matchMeta.value;
  const s = store.series.value;
  const players = m?.players || [];
  const mePlayer = players.find((p) => p.userId === myId());
  const bottomPlayer = mePlayer || players[0];
  const topPlayer = players.find((p) => p !== bottomPlayer);
  const locked = store.isLeaveLocked();
  const isSeries = !!(s?.seriesMode && s.seriesMode !== 'single');
  const activeGame = !!(m && (m.status === 'ongoing' || m.status === 'interrupted'));

  return (
    <main class="v2-room" data-testid="tournament-match-page">
      <div class="v2-room__board">
        <BoardHost />
      </div>
      <aside class="v2-room__rail">
        <header class="v2-tm-bar">
          <div class="v2-tm-pills">
            <span class="v2-tm-pill"><Icon name="ph-regular-trophy" /> {t('tmatch.in_tournament')}</span>
            {isSeries && (
              <>
                <span class="v2-tm-pill">{t('tmatch.series_game_index', { n: (s!.gameIndex ?? 0) + 1 })}</span>
                <span class="v2-tm-pill">
                  {s!.seriesMode === 'raceToMargin'
                    ? t('tmatch.series_race_to_margin', { target: s!.seriesTargetScore ?? 0, margin: s!.seriesMargin ?? 0 })
                    : t('tmatch.series_fixed_count', { n: s!.seriesGameCount ?? 0 })}
                </span>
              </>
            )}
          </div>
          {/* Locked for a seated player until the pairing is decided (TODO #62/#88): a disabled button, not a styled link, so neither mouse nor keyboard can leave. */}
          {locked ? (
            <button type="button" class="pbtn v2-tm-back--locked" disabled data-testid="tmatch-back">
              <Icon name="ph-regular-arrow-left" /> {t('tmatch.back')}
            </button>
          ) : (
            <Link to={tournamentPath(tournamentId)} class="pbtn" data-testid="tmatch-back">
              <Icon name="ph-regular-arrow-left" /> {t('tmatch.back')}
            </Link>
          )}
        </header>

        <Seat player={topPlayer} slot="top" />

        <SeriesScoreCard />

        {/* View-only multi-tab takeover prompt (F573) */}
        {mePlayer && activeGame && !store.controlling.value && (
          <div class="v2-box" role="status" data-testid="tmatch-view-only">
            <p>{t('room.view_only_tab')}</p>
            <button type="button" class="pbtn pbtn--primary" data-testid="tmatch-take-control" onClick={store.takeControl}>{t('room.btn_play_here')}</button>
          </div>
        )}

        {/* Away / disconnected grace notices (#566, #568) */}
        {store.awayNotices.value.map((msg, i) => (
          <div key={i} class="v2-box v2-box--danger" role="alert" data-testid="tmatch-away-notice">
            <Icon name="ph-regular-warning" /> <span>{msg}</span>
          </div>
        ))}

        <OpeningBanner />
        <DrawPrompt />

        <div class="v2-tabs" role="tablist">
          <button type="button" role="tab" class={`pbtn${tab === 'moves' ? ' pbtn--primary' : ''}`} aria-selected={tab === 'moves'} data-testid="tmatch-tab-moves" onClick={() => setTab('moves')}>{t('tmatch.tab_moves')}</button>
          <button type="button" role="tab" class={`pbtn${tab === 'chat' ? ' pbtn--primary' : ''}`} aria-selected={tab === 'chat'} data-testid="tmatch-tab-chat" onClick={() => setTab('chat')}>{t('room.tab_chat')}</button>
          <button type="button" role="tab" class={`pbtn${tab === 'spectators' ? ' pbtn--primary' : ''}`} aria-selected={tab === 'spectators'} data-testid="tmatch-tab-spectators" onClick={() => setTab('spectators')}>
            {t('room.tab_spectators')} ({store.spectators.value.length})
          </button>
        </div>

        <MovesTab active={tab === 'moves'} />
        <ChatTab active={tab === 'chat'} />
        <SpectatorsTab active={tab === 'spectators'} />

        <MatchActions />

        <Seat player={bottomPlayer} slot="bottom" />
      </aside>

      <Overlays tournamentId={tournamentId} />
    </main>
  );
}
