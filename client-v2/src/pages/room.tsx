import '@shared/css/lobby.css';
import '@shared/css/room.css';
import '@shared/css/shell.css';
import '@shared/css/game.css';
import '@shared/css/settings-panel.css';
import '@shared/css/room-arena.css';
import './room-dock.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { t } from '../i18n';
import { confirmDialog } from '../confirm-dialog';
import type { Armed } from '../room-extras';
import { burst } from '../room-dom';
import { Bubble, CONFIRM_MS, ClickModeButton, Face, Moves, Passing, Pills, QrDialog, RulesBody, ScoreHero, activeRules, buildCross, isPhone, isRated, onChatLine, useArmed } from '../room-extras';
import { bindRoomKeyboard } from '../room-keyboard';
import { getClickMode, setClickMode } from '../click-mode';
import * as store from '../room-store';
import { href, lockBack, navigate, roomPath } from '../router';
import { dismissToast, pushToast } from '../shell-store';
import { me } from '../socket';
import type { RoomData, RoomSettings, RoomUser, SoundChannel } from '../types';
import { DialogButton, Icon, Link, Modal, Seg, SelectField, TextField, ToggleRow } from '../ui';
import { RenjuOpeningUI, audio, decodeChatText } from '../room-kit';
import { pieceSvg } from '../v1';

const myId = () => me.value?.userId ?? '';

// ── Player cards (= room-ui.js renderCard) ──────────────────────────────────

const PRESENCE: Record<string, [string, string, string, string]> = {
  disconnected: ['room.status_disconnected', 'bad', 'gap', '--disconnected'], away: ['room.status_away', 'warn', 'half', '--away'],
  playing: ['room.status_active', 'ok', 'fill', '--active'], waiting: ['room.status_waiting', 'idle', 'fill', ''],
};

function Seat({ slot, user, top }: { slot: 1 | 2; user: RoomUser | undefined; top: boolean }) {
  const card = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const r = store.room.value!;
  const g = store.game.value;
  const color = user && g?.players.find((p) => p.userId === user.userId)?.color;
  // During an opening the colour is not decided yet, but the clocks already run (first = black, second = white).
  const side = (user && g?.sides[user.userId]) || null;
  const isMe = user?.userId === myId();
  const self = r.users.find((u) => u.userId === myId());
  // The clock writes into these two elements by itself; this component never renders for a tick or a move.
  // Layout effect: v1 fills the clock in the render that creates it; a deferred effect leaves it blank for a frame.
  useLayoutEffect(() => (side ? store.clock.bind(side, { text: text.current!, card: card.current!, turnClass: 'seatcard--turn', lowClass: 'seatcard--low' }) : undefined), [side]);
  const cls = `seatcard seatcard--${top ? 'top' : 'bottom'}`;
  if (!user) {
    // F453: a club room says whether this viewer may sit.
    const canSit = !self?.slot && r.state !== 'playing';
    return (
      <div key="empty" class={`${cls} seatcard--empty`} id={`seatcard-${top ? 'top' : 'bottom'}`} data-slot={slot}>
        {canSit && self?.canSit === false && <button type="button" class="seatcard__sit seatcard__sit--locked" disabled title={t('err.seat_club_only')}><Icon name="ph-regular-lock" /><span>{t('room.seat_club_only')}</span><span class="seatcard__no" aria-hidden="true">#{slot}</span></button>}
        {canSit && self?.canSit !== false && <button type="button" class="seatcard__sit" data-testid={`sit-${slot}`} aria-label={`${t('room.sit')} #${slot}`} onClick={() => store.sit(slot)}><span>{t('room.sit')}</span><span class="seatcard__no" aria-hidden="true">#{slot}</span></button>}
        {!canSit && <><span class="seatcard__seat">#{slot}</span><span class="seatcard__empty">{t('room.slot_empty')}</span></>}
      </div>
    );
  }
  // #491 precedence: gone > away > playing > waiting.
  const state = user.presence === 'disconnected' ? 'disconnected' : user.presence === 'away' ? 'away' : r.state === 'playing' ? 'playing' : 'waiting';
  const [key, tone, glyph, mod] = PRESENCE[state]!;
  return (
    <div key={user.userId} ref={card} data-clock={side ?? undefined} class={cls} id={`seatcard-${top ? 'top' : 'bottom'}`} data-slot={slot} data-testid={`seat-${slot}`} data-presence={user.presence}>
      <div class={`seatcard__av${isMe ? ' seatcard__av--me' : ''}`} aria-hidden="true">
        <Face user={user} />
        {color && <span class="v2-contents" dangerouslySetInnerHTML={{ __html: pieceSvg(color === 'BLACK' ? 1 : 2, 'seatcard__piece') }} />}
      </div>
      <div class="seatcard__id">
        <div class="seatcard__name" title={user.displayName}>{user.displayName}</div>
        <div class="seatcard__meta"><span class={`ready-dot ready-dot${mod} pres-dot pres-dot--${tone} pres-dot--${glyph}`} role="img" aria-label={t(key)} title={t(key)} />
          {/* The clock sets .seatcard--turn by itself, so both texts exist and room-dock.css shows one (no render per move). */}
          {side && <span class="seatcard__turn">{t(isMe ? 'room.your_move' : 'room.to_move')}</span>}
          {self?.slot && !isMe && <span class="seatcard__role">{t('game.opponent_generic')}</span>}</div>
      </div>
      {isMe && r.state !== 'playing' && <button type="button" class="seatcard__stand" data-testid="stand" title={t('room.stand_up')} aria-label={t('room.stand_up')} onClick={store.stand}><Icon name="ph-regular-x" /></button>}
      {side && <div ref={text} class="seatcard__clock" data-testid={`clock-${side}`} />}
    </div>
  );
}

// ── Start window and quick-match end (= room-ui.js renderStartModal) ────────

function StartModal({ r, seats }: { r: RoomData; seats: Array<RoomUser | undefined> }) {
  const left = useRef<HTMLSpanElement>(null);
  const deadline = r.readyDeadline;
  useEffect(() => {
    if (!deadline) return undefined;
    const tick = () => { if (left.current) left.current.textContent = String(Math.max(0, Math.ceil((deadline - store.clock.serverNow()) / 1000))); };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  });
  const self = r.users.find((u) => u.userId === myId());
  // The room's own state can trail game:init: a running game closes the window by itself.
  const g = store.game.value;
  const idle = r.state !== 'playing' && (!g || g.status === 'finished');
  const visible = !!self?.slot && !!seats[0] && !!seats[1] && idle;
  return (
    <div class={`start-modal${visible ? ' visible' : ''}`} id="start-modal">
      {visible && (
        <div class="start-modal__card">
          <div class="start-modal__icon"><Icon name="ph-bold-play-circle" /></div>
          <div class="start-modal__title" id="start-modal-title">{t('start_modal.title')}</div>
          {deadline && <div class="start-modal__countdown"><span>{t('start_modal.countdown_label')}</span> <span ref={left} />s</div>}
          <div class="start-modal__divider" />
          {!self!.ready && <DialogButton id="start-modal-btn" data-testid="ready" onClick={store.ready}>{t('start_modal.btn_start')}</DialogButton>}
          {self!.ready && <div class="start-modal__waiting">{t('start_modal.waiting')}</div>}
        </div>
      )}
    </div>
  );
}

// ── Requests as toasts (= game-ui.js gtoast) ────────────────────────────────

const V1_KIND = { draw: 'Draw', time: 'Time', undo: 'Undo' } as const; // data-action names, see V1_ACTION

function Toasts({ armed, offersOn, canAnswer, viewOnly }: { armed: Armed; offersOn: boolean; canAnswer: boolean; viewOnly: boolean }) {
  const all = store.offers.value;
  const left = armed ? Math.max(0, armed.until - Date.now()) : 0;
  const answer = (cls: string, icon: string, key: string, action: string, on: () => void) => (
    <button type="button" class={cls} data-action={action} title={t(key)} aria-label={t(key)} onClick={on}><Icon name={`ph-regular-${icon}`} /><span class="rsr">{t(key)}</span></button>
  );
  return (
    <div class="gtoasts" id="game-toasts" aria-live="assertive">
      <div id="control-prompt-area">
        {viewOnly && (
          <div class="gtoast" role="alert"><Icon name="ph-regular-eye" /><span class="gtoast__t">{t('room.view_only_tab')}</span>
            <button type="button" class="gtoast__btn gtoast__btn--ok gtoast__btn--text" data-testid="take-control" data-action="takeControl" onClick={store.takeControl}>{t('room.btn_play_here')}</button></div>
        )}
      </div>
      {(['draw', 'time', 'undo'] as const).map((kind) => {
        const o = offersOn ? all[kind] : undefined;
        const area = (toast: ComponentChildren) => <div key={kind} id={`${kind}-prompt-area`}>{toast}</div>;
        if (!o) return area(null);
        const icon = <Icon name={`ph-regular-${kind === 'draw' ? 'handshake' : kind === 'time' ? 'hourglass' : 'arrow-counter-clockwise'}`} />;
        if (o.from === myId()) return area(<div class="gtoast" role="alert" data-testid={`waiting-${kind}`}>{icon}<span class="gtoast__t">{t(`game.${kind}_waiting`)}</span></div>);
        return area(
          <div class="gtoast" role="alert" data-testid={`offer-${kind}`}>
            {icon}<span class="gtoast__t">{t(`game.${kind}_offer`, { name: o.fromName ?? t('game.opponent_generic'), bonus: o.bonus ?? 10 })}</span>
            {canAnswer && <>
              {answer('gtoast__btn gtoast__btn--ok', 'check', 'game.btn_accept', `do${V1_KIND[kind]}Accept`, () => store.answer(kind, true))}
              {answer('gtoast__btn', 'x', 'game.btn_decline', `do${V1_KIND[kind]}Decline`, () => store.answer(kind, false))}
            </>}
          </div>
        );
      })}
      <div id="confirm-prompt-area">
        {armed && (
          <div class={`gtoast${armed.what === 'resign' ? ' gtoast--danger' : ''}`} role="alert" data-testid="confirm-prompt">
            <Icon name={`ph-regular-${armed.what === 'resign' ? 'flag' : 'handshake'}`} />
            <span class="gtoast__t">{t(armed.what === 'resign' ? 'room.confirm_resign' : 'room.confirm_draw')}</span>
            <b class="gtoast__n">{Math.ceil(left / 1000)}s</b>
            <i class="gtoast__bar" style={{ width: `${((left / CONFIRM_MS) * 100).toFixed(1)}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}

// ── Action tiles: undo / time / draw / resign (= game-ui.js renderGameControls) ─

// data-action: v1's tile names (game-ui.js), what the e2e specs click on both UIs (#599).
const V1_ACTION: Record<string, string> = { undo: 'doUndoRequest', time: 'doRequestTime', draw: 'doDrawOffer', resign: 'doResign' };

function Tile({ id, icon, label, disabled, armed, onClick }: { id: string; icon: string; label: string; disabled?: boolean; armed?: boolean; onClick: () => void }) {
  return (
    <button type="button" class={`act${armed ? ' act--confirm' : ''}`} data-testid={`act-${id}`} data-action={V1_ACTION[id]} disabled={disabled} onClick={onClick}>
      <Icon name={`ph-regular-${icon}`} /><span>{armed ? t('room.btn_confirm') : label}</span>
    </button>
  );
}

function UndoTile() {
  return <Tile id="undo" icon="arrow-counter-clockwise" label={t('room.act_undo')} disabled={!!store.offers.value.undo} onClick={() => store.request('undo')} />;
}

function Actions({ armed, tap }: ReturnType<typeof useArmed>) {
  const g = store.game.value!;
  const offers = store.offers.value;
  return (
    <>
      {!g.rated && <UndoTile />}
      {!g.rated && <Tile id="time" icon="hourglass" label={t('room.act_time')} disabled={!!offers.time} onClick={() => store.request('time')} />}
      <Tile id="draw" icon="handshake" label={t('room.act_draw')} disabled={!!offers.draw} armed={armed?.what === 'draw'} onClick={() => tap('draw', () => store.request('draw'))} />
      <Tile id="resign" icon="flag" label={t('room.act_resign')} armed={armed?.what === 'resign'} onClick={() => tap('resign', store.resign)} />
    </>
  );
}

// ── Opening: Swap2 and Renju Taraguchi-10 / Yamaguchi (= GameUI.renderSwap2) ──

function RenjuControls({ html }: { html: string }) {
  const box = useRef<HTMLDivElement>(null);
  // renju-opening-ui.js builds the step's hint and buttons (escaped there); clicks are read off data-action here.
  const onClick = (e: MouseEvent) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-action]');
    if (!b || !box.current?.contains(b)) return;
    if (b.dataset.action === 'swap2Choose' && b.dataset.arg) store.openingChoice(b.dataset.arg);
    if (b.dataset.action === 'rxDeclare') store.declareOffers(parseInt(box.current.querySelector<HTMLSelectElement>('.rx-declare-n')?.value ?? '', 10));
  };
  return <div ref={box} class="v2-contents" data-testid="opening" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Opening() {
  const g = store.game.value!;
  const sw = g.swap2!;
  const mine = g.openingTurn === myId();
  const choice = (arg: string, key: string) => <button key={arg} type="button" class="btn-game" data-testid={`choice-${arg}`} onClick={() => store.openingChoice(arg)}>{t(key)}</button>;
  let body;
  if (RenjuOpeningUI.active(sw)) body = <RenjuControls html={RenjuOpeningUI.controlsHtml(sw, { mine, userId: myId(), t })} />;
  else {
    const placing = sw.openingPhase === 'place3' || sw.openingPhase === 'place2';
    const hint = (key: string) => <div class="swap2-hint" data-testid="opening">{t(key)}</div>;
    if (placing) body = hint(mine ? 'game.swap2_place_title' : 'game.swap2_opponent_placing');
    else if (sw.openingPhase === 'p2choice') {
      body = sw.secondPlayerId === myId()
        ? <div class="swap2-choice" data-testid="opening">{choice('white', 'game.swap2_go_white')}{choice('black', 'game.swap2_go_black')}{choice('place', 'game.swap2_place_two_more')}</div>
        : hint('game.swap2_opponent_choosing');
    } else if (sw.openingPhase === 'p1choice') {
      body = sw.firstPlayerId === myId()
        ? <div class="swap2-choice" data-testid="opening">{choice('black', 'game.swap2_choose_black')}{choice('white', 'game.swap2_choose_white')}</div>
        : hint('game.swap2_opponent_choosing_color');
    }
  }
  const player = g.players.some((p) => p.userId === myId());
  // Undo stays open to either player through the whole opening (#128).
  return <>{body}{player && !g.rated && <div class="swap2-undo-row"><UndoTile /></div>}</>;
}

// ── Chat (= chat-ui.js appendChatMessage) ───────────────────────────────────

function ChatInput() {
  const [text, setText] = useState('');
  const send = (e: Event) => { e.preventDefault(); if (store.sendChat(text)) setText(''); };
  return (
    <form class="chat-input" id="chat-input-wrapper" onSubmit={send}>
      <input type="text" id="chat-input" data-testid="chat-input" maxLength={500} autocomplete="off" value={text} placeholder={t('room.ph_comment')} aria-label={t('room.tab_chat')}
        onFocus={store.warmChat} onInput={(e) => setText((e.target as HTMLInputElement).value)} />
      <button type="submit" id="btn-send" data-testid="chat-send" title={t('room.btn_send')} aria-label={t('room.btn_send')}><Icon name="ph-bold-paper-plane-tilt" /></button>
    </form>
  );
}

function Chat({ visible }: { visible: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const lines = store.chat.value;
  const users = store.room.value!.users;
  const myName = me.value?.displayName;
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [lines, visible]);
  return (
    <div class="chat-panel">
      <div ref={list} class="chat-messages" id="chat-messages" aria-live="polite" data-testid="chat">
        {lines.map((l, i) => {
          if (l.sys) return <div key={i} class="chat-msg chat-msg--system">{l.text}</div>;
          // The server puts the display name in `from` (ChatHandler.js); own lines are matched on it, as v1 does.
          const self = l.from === myName;
          const named = !self || !isPhone.value; // the desktop dock lists every line as "name text"
          const sender = users.find((u) => u.userId === l.fromId);
          const seated = !!sender?.slot;
          return (
            <div key={i} class={`chat-msg chat-msg--${self ? 'self' : 'other'}${seated ? ' chat-msg--player' : ''}`}>
              {!self && <span class="chat-msg__av" aria-hidden="true"><Face user={sender ?? { displayName: l.from }} /></span>}
              <div class="chat-msg__bubble">
                {named && <div class="chat-msg__name">{l.from}{seated && <span class="chat-msg__tag">{t('room.player_tag')}</span>}</div>}
                <div class="chat-msg__text">{decodeChatText(l.text)}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Scores, spectators (= room-ui.js renderScoreTable / renderUsersList) ────

const watchers = (r: RoomData) => r.users.filter((u) => !u.slot && (u.presence || 'active') === 'active'); // #373
const canKick = (r: RoomData) => r.hostId === myId() && r.state !== 'playing' && store.controlling.value;

function Scores({ r }: { r: RoomData }) {
  const rows = store.scoreRows(r);
  const history = r.scoreHistory ?? [];
  const watching = watchers(r);
  return (
    <>
      <div class="score-panel" id="score-panel" hidden={!rows.length && !history.length}>
        <div class="score-panel__title">{t('room.score_title')}</div>
        <table class="score-table" data-testid="score">
          <thead><tr><th>{t('room.th_name')}</th><th>{t('room.th_win')}</th><th>{t('room.th_loss')}</th><th>{t('room.th_draw')}</th></tr></thead>
          <tbody id="score-body">{rows.map((e, i) => <tr key={i}><td>{e.name || '—'}</td><td>{e.win ?? 0}</td><td>{e.loss ?? 0}</td><td>{e.draw ?? 0}</td></tr>)}</tbody>
        </table>
        {history.length > 0 && (
          <div class="score-history" id="score-history" data-testid="score-history">
            <div class="score-panel__title">{t('room.score_history')}</div>
            <ul class="score-history__list">{history.slice().reverse().map(({ players: [a, b] }, i) => (
              <li key={i}><span>{a?.name || '—'}</span><b>{a?.win ?? 0}–{b?.win ?? 0}{a?.draw ? ` (${a.draw}=)` : ''}</b><span>{b?.name || '—'}</span></li>
            ))}</ul>
          </div>
        )}
      </div>
      <p class="score-empty">{t('room.score_empty')}</p>
      <div id="users-panel" class="users-panel" hidden={!watching.length}>
        <ul id="users-list" class="users-list" data-testid="spectators">
          {watching.map((u) => (
            <li key={u.userId}>
              <span class="user-name-group"><span class="user-name">{u.displayName}</span></span>
              {canKick(r) && u.userId !== myId() && <button type="button" class="btn-kick" data-testid={`kick-${u.userId}`} onClick={() => store.kick(u.userId)}>{t('room.kick')}</button>}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/** #368/#369: spectators as an avatar stack in the dock; tap for names. */
function Audience({ r }: { r: RoomData }) {
  const [open, setOpen] = useState(false);
  const list = watchers(r);
  useEffect(() => {
    if (!open) return undefined;
    const out = (e: Event) => { if (!(e.target as Element).closest('#aud-pop, #aud-stack')) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', key); };
  }, [open]);
  const label = t('room.audience_count', { n: list.length });
  return (
    <>
      <button class="aud" id="aud-stack" type="button" aria-expanded={open} aria-controls="aud-pop" aria-label={label} title={label} hidden={!list.length} onClick={() => setOpen(!open)}>
        <span class="aud__live" aria-hidden="true" />
        {list.slice(0, 3).map((u) => <span key={u.userId} class="aud__av"><Face user={u} /></span>)}
        {list.length > 3 && <span class="aud__more">+{list.length - 3}</span>}
        <span class="aud__label" aria-hidden="true">{label}</span>
        <span class="aud__eye" aria-hidden="true"><Icon name="ph-regular-eye" /><b>{list.length}</b></span>
      </button>
      <div class="aud-pop" id="aud-pop" hidden={!open || !list.length}>
        <div class="aud-pop__title"><Icon name="ph-regular-eye" />{label}</div>
        <ul class="aud-pop__list">{list.map((u) => (
          <li key={u.userId}><span class="aud__av"><Face user={u} /></span><span class="aud-pop__name">{u.displayName}</span>
            {canKick(r) && u.userId !== myId() && <button type="button" class="btn-kick" onClick={() => store.kick(u.userId)}>{t('room.kick')}</button>}</li>
        ))}</ul>
      </div>
    </>
  );
}

// ── Settings: the host edits the room outside a game; everyone sets their own volumes ─

const openingOf = (s: RoomSettings) => s.openingRule || (s.ruleSwap2 ? 'swap2' : 'none');
const RULES = ['freestyle', 'standard', 'caro', 'renju'];

function timeControl(s: RoomSettings): string {
  const key = ({ per_move: 'settings.timer_move_low', per_game: 'settings.timer_game_low', blitz: 'settings.timer_blitz_low' } as Record<string, string>)[s.timerMode ?? ''] ?? 'settings.timer_move_low';
  return t(key, { n: s.timerSeconds ?? 60, inc: s.timerIncrementSeconds ?? 0 });
}

function summary(s: RoomSettings): string {
  const rules = [t(`rule.${s.winningRule || 'freestyle'}`)];
  if (s.ruleWall) rules.push(t('room.rule_wall'));
  if (s.rulePortal) rules.push(t('room.rule_portal'));
  if (s.ruleSwap2) rules.push('Swap2');
  if (s.openingRule) rules.push(t(`rule.opening_${s.openingRule}`));
  return t('settings.summary', { board: `${s.boardSize}×${s.boardSize}`, rules: rules.join(', '), timer: timeControl(s) });
}

/** A save not yet echoed by the server; a second change made before the echo builds on it, not on the old set. */
const PENDING_MS = 3000;
const sameSettings = (a: RoomSettings, b: RoomSettings) => (Object.keys(a) as Array<keyof RoomSettings>).every((k) => (a[k] ?? null) === (b[k] ?? null));

function RoomForm({ r }: { r: RoomData }) {
  const pending = useRef<{ settings: RoomSettings; at: number } | null>(null);
  const current = () => {
    const p = pending.current;
    if (p && (Date.now() - p.at > PENDING_MS || sameSettings(p.settings, r.settings))) pending.current = null;
    return pending.current?.settings ?? r.settings;
  };
  const s = current();
  const renju15 = s.winningRule === 'renju' && s.boardSize === 15;
  const opening = s.ruleSwap2 || !!s.openingRule;
  const rankedBlocked = r.users.some((u) => u.slot && u.isGuest); // a seated guest can't be rated (#182)
  // = room-ui.js updateSettings: every change sends the whole set.
  const save = (patch: Partial<RoomSettings> & { opening?: string }) => {
    const base = current(); // read at the click: an earlier save may not have re-rendered this form yet
    const { opening: o = openingOf(base), ...rest } = patch;
    const next = { ...base, ...rest };
    const out: RoomSettings = {
      boardSize: next.boardSize, winningRule: next.winningRule || 'freestyle', ruleWall: !!next.ruleWall, rulePortal: !!next.rulePortal,
      ruleSwap2: o === 'swap2', openingRule: o === 'taraguchi10' || o === 'yamaguchi' ? o : null, ranked: next.ranked !== false,
      timerMode: next.timerMode, timerSeconds: Number(next.timerSeconds) || 60,
      timerIncrementSeconds: next.timerMode === 'blitz' ? Number(next.timerIncrementSeconds) || 0 : 0,
    };
    pending.current = { settings: out, at: Date.now() };
    store.saveSettings(out);
  };
  const select = (label: string, value: string, testid: string | undefined, onChange: (v: string) => void, options: Array<[string, string] | [string, string, boolean]>, hint?: string) => (
    <SelectField skin="setting" label={label} value={value} data-testid={testid} onValue={onChange} options={options} hint={hint} />
  );
  const number = (label: string, value: number, min: number, max: number, step: number, testid: string | undefined, onChange: (n: number) => void, disabled = false) => (
    <TextField skin="setting" type="number" label={label} value={String(value)} min={min} max={max} step={step} disabled={disabled} dim={disabled}
      data-testid={testid} unit={t('modal.time_unit')} onCommit={(v) => onChange(parseInt(v, 10))} />
  );
  return (
    <div class="v2-contents" data-testid="settings-form">
      {select(t('modal.board_size'), String(s.boardSize), 'set-board', (v) => save({ boardSize: parseInt(v, 10) }), [15, 17, 19, 20].map((n): [string, string] => [String(n), `${n}×${n}`]))}
      {select(t('modal.win_rule'), s.winningRule || 'freestyle', 'set-rule', (v) => save({ winningRule: v }), RULES.map((k): [string, string] => [k, t(`rule.${k}`)]))}
      <div class="setting-row">
        <ToggleRow label={t('modal.rule_wall')} checked={!!s.ruleWall} disabled={opening} onChange={(on) => save({ ruleWall: on })} />
        <ToggleRow label={t('modal.rule_portal')} checked={!!s.rulePortal} disabled={opening} onChange={(on) => save({ rulePortal: on })} />
      </div>
      {select(t('modal.opening'), openingOf(s), 'set-opening', (v) => save({ opening: v }), [
        ['none', t('rule.none')], ['swap2', 'Swap2'],
        ['taraguchi10', t('rule.opening_taraguchi10'), !renju15], ['yamaguchi', t('rule.opening_yamaguchi'), !renju15],
      ], s.winningRule === 'renju' && !renju15 ? t('modal.opening_renju_hint') : undefined)}
      <div class="setting-row">
        <ToggleRow label={t('room.ranked')} checked={s.ranked !== false} disabled={rankedBlocked} onChange={(on) => save({ ranked: on })}>
          {rankedBlocked && <small> ({t('room.ranked_guest_hint')})</small>}
        </ToggleRow>
      </div>
      {select(t('modal.timer_mode'), s.timerMode ?? 'per_move', undefined, (v) => save({ timerMode: v as RoomSettings['timerMode'] }), [
        ['per_move', t('modal.per_move')], ['per_game', t('modal.per_game')], ['blitz', t('modal.blitz')],
      ])}
      {number(t('modal.time_label'), s.timerSeconds ?? 60, 5, 3600, 5, 'set-timer', (n) => save({ timerSeconds: n }))}
      {number(t('modal.time_plus'), s.timerIncrementSeconds ?? 0, 0, 600, 1, undefined, (n) => save({ timerIncrementSeconds: n }), s.timerMode !== 'blitz')}
    </div>
  );
}

const VOLUMES: Array<[SoundChannel, string]> = [['move', 'settings.vol_move'], ['tick', 'settings.vol_tick'], ['message', 'settings.vol_message']];

function Volumes() {
  const [, bump] = useState(0);
  const a = audio;
  if (!a) return null;
  return (
    <>
      {VOLUMES.map(([ch, key]) => {
        const pct = Math.round(a.getChannelVolume(ch) * 100);
        return (
          <div key={ch} class="setting-row setting-row--volume">
            <label class="setting-label">{t(key)}</label>
            <span class="gset-range-wrap">
              <input type="range" class="gset-range" aria-label={t(key)} min={0} max={100} step={5} value={pct} data-testid={`vol-${ch}`}
                onInput={(e) => { a.setChannelVolume(ch, Number((e.target as HTMLInputElement).value) / 100); bump((n) => n + 1); }}
                onChange={() => a.preview(ch)} />
              <output class="gset-range__val">{pct}%</output>
            </span>
          </div>
        );
      })}
    </>
  );
}

// The two look/input choices a player changes mid-game; colours and the rest stay in Settings (#611).
function QuickLook() {
  const [, bump] = useState(0);
  const prefs = (window as any).BoardPrefs;
  const row = (label: string, options: Array<[string, string]>, active: string, onPick: (v: string) => void) => (
    <div class="setting-row">
      <span class="setting-label">{label}</span>
      <Seg variant="track" label={label} options={options} active={active} onPick={(v) => { onPick(v); bump((n) => n + 1); }} />
    </div>
  );
  return (
    <>
      {row(t('board.theme'), [['paper', t('board.theme_paper')], ['stone', t('board.theme_stone')]], prefs.get().theme, (theme) => prefs.set({ theme }))}
      {row(t('gset.click_mode_default'), [['single', t('settings.click_single')], ['double', t('settings.click_double')]], getClickMode(), setClickMode)}
    </>
  );
}

function Settings({ r }: { r: RoomData }) {
  const host = r.hostId === myId() && r.state !== 'playing';
  const group = (title: string, hint: string, body: preact.ComponentChildren) => (
    <section class="settings-group">
      <header class="settings-group__head"><h4 class="settings-group__title">{t(title)}</h4><span class="settings-group__hint">{t(hint)}</span></header>
      <div class="settings-group__body">{body}</div>
    </section>
  );
  return (
    <div id="settings-panel" class="settings-panel">
      <div class="settings-panel__body open" id="settings-body">
        {group('settings.group_room', host ? 'settings.group_room_hint_host' : 'settings.group_room_hint_guest',
          host ? <RoomForm r={r} /> : <p class="settings-summary" data-testid="settings-summary">{summary(r.settings)}</p>)}
        {group('settings.group_personal', 'settings.group_personal_hint', <>
          <QuickLook />
          <Link class="board-look-link" to={`/settings?return=${encodeURIComponent(roomPath(r.roomId))}#look`}>
            <span class="board-look-link__t"><b>{t('room.board_look')}</b><small>{t('room.board_look_hint')}</small></span>
            <Icon name="ph-regular-caret-right" />
          </Link>
          <Volumes />
        </>)}
      </div>
    </div>
  );
}

// ── Invite (= room-invite.js): online players, one POST each ────────────────

interface Online { username: string; displayName: string }

function InviteDialog({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const [players, setPlayers] = useState<Online[] | null>(null);
  const [status, setStatus] = useState(t('room.invite_loading'));
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/api/room-invites/online', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((d) => { if (live) setPlayers(Array.isArray(d.players) ? d.players : []); })
      .catch(() => { if (live) setStatus(t('room.invite_error')); });
    return () => { live = false; };
  }, []);
  const invite = async (p: Online) => {
    setBusy(p.username);
    setErr('');
    let res: Response | null = null;
    try {
      res = await fetch('/api/room-invites', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: p.username, roomId }) });
    } catch { /* offline */ }
    setBusy(null);
    if (res?.ok) { setSent((s) => new Set(s).add(p.username)); return; }
    const body = res ? await res.json().catch(() => ({})) : {};
    setErr(body.error || t('room.invite_error'));
  };
  const needle = q.trim().toLowerCase();
  const shown = (players ?? []).filter((p) => `${p.displayName} ${p.username}`.toLowerCase().includes(needle));
  const line = !players ? status : !players.length ? t('room.invite_none') : !shown.length ? t('room.invite_no_match') : '';
  return (
    <Modal title={t('room.invite_title')} closeLabel={t('common.close_x')} onClose={onClose} class="rinv" testid="invite">
      <input class="rinv__search" type="search" autoFocus value={q} placeholder={t('room.invite_search')} aria-label={t('room.invite_search')} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      {line && <p class="rinv__status" role="status">{line}</p>}
      {err && <p class="rinv__err" role="alert">{err}</p>}
      <ul class="rinv__list">{shown.map((p) => (
        <li key={p.username} class="rinv__row"><div class="rinv__who"><span class="rinv__dn">{p.displayName}</span><span class="rinv__un">@{p.username}</span></div>
          <DialogButton class="rinv__btn" disabled={sent.has(p.username) || busy === p.username} onClick={() => invite(p)}>
            {t(sent.has(p.username) ? 'room.invite_sent' : 'room.invite_btn')}</DialogButton></li>
      ))}</ul>
      <p class="rinv__hint">{t('room.invite_hint')}</p>
    </Modal>
  );
}

// ── The ticket in the top bar and its menu (= room.html .rnav, room-ui.js #376) ─

const SITE: Array<[string, string, string]> = [
  ['/', 'play', 'shell.lobby'], ['/#rooms', 'grid-four', 'shell.rooms'], ['/tournaments', 'trophy', 'tabs.tournaments'],
  ['/rankings', 'ranking', 'lobby.rankings'], ['/clubs', 'users-three', 'lobby.clubs'], ['/puzzles', 'target', 'shell.learn'],
];

function TopBar({ r, rated, locked, canInvite, url, onLeave, onInvite, onSettings, onQr }: {
  r: RoomData | null; rated: boolean; locked: boolean; canInvite: boolean; url: string;
  onLeave: () => void; onInvite: () => void; onSettings: () => void; onQr: () => void;
}) {
  const [pop, setPop] = useState<'menu' | 'rules' | null>(null);
  const [copied, setCopied] = useState<'' | 'code' | 'link'>('');
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!pop) return undefined;
    const out = (e: Event) => { if (!(e.target as Element).closest('#room-menu, #rules-pop, #btn-room-menu, #btn-room-rules, #btn-menu-rules')) setPop(null); };
    // #692: closing hides the focused element, so hand the focus back first. Rules opened from the menu go to the nav button too.
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const [panel, opener] = pop === 'menu' ? ['#room-menu', '#btn-room-menu'] : ['#rules-pop', '#btn-room-rules'];
      if (nav.current!.querySelector(panel)!.contains(document.activeElement)) nav.current!.querySelector<HTMLElement>(opener)!.focus();
      setPop(null);
    };
    document.addEventListener('click', out);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('click', out); document.removeEventListener('keydown', key); };
  }, [pop]);
  const copy = async (what: 'code' | 'link', value: string) => {
    try { await navigator.clipboard.writeText(value); setCopied(what); setTimeout(() => setCopied(''), 1800); } catch { /* no clipboard */ }
  };
  const list = r ? activeRules(r.settings) : [];
  const mode = t(rated ? 'room.mode_rated' : 'room.mode_friendly');
  const toggle = (what: 'menu' | 'rules') => {
    // The desktop popover starts under the rules line; the phone sheet ignores this.
    if (what === 'rules') nav.current?.querySelector<HTMLElement>('#rules-pop')?.style.setProperty('--rules-x', `${Math.max(8, (nav.current.querySelector<HTMLElement>('#btn-room-rules')?.offsetLeft ?? 0) - 8)}px`);
    setPop(pop === what ? null : what);
  };
  // #711: opening the rules hides the menu, so focus inside it moves to the nav rules button first.
  const rulesFromMenu = () => {
    if (nav.current!.querySelector('#room-menu')!.contains(document.activeElement)) nav.current!.querySelector<HTMLElement>('#btn-room-rules')!.focus();
    toggle('rules');
  };
  const item = (id: string, testid: string, icon: string, label: string, on: () => void) => (
    <button id={id} class="rmenu__item" type="button" data-testid={testid} onClick={on}><Icon name={`ph-regular-${icon}`} /><span>{label}</span></button>
  );
  return (
    <>
      <nav ref={nav} class="topnav rnav" role="navigation">
        <Link to="/" class="topnav__brand rnav__brand" aria-label="Play3CR"><span class="topnav__title">Play<b>3CR</b></span></Link>
        <span class="rnav__spacer" />
        <div class="rnav__ticket">
          {r && (
            <span id="room-id-nav" class="rnav__code" role="button" tabIndex={0} title={`${r.roomName ?? r.roomId} — ${t('room.link_copy')}`} onClick={() => copy('code', r.roomId)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void copy('code', r.roomId); } }}>
              <span class="rnav__code-text" data-testid="room-id">{r.roomId}</span><Icon name={copied === 'code' ? 'ph-regular-check' : 'ph-regular-copy'} class="rnav__copy" />
            </span>
          )}
          <button id="btn-room-rules" class="rnav__meta" type="button" data-testid="rules-open" aria-haspopup="dialog" aria-expanded={pop === 'rules'} aria-controls="rules-pop" title={t('room.rules_open')} onClick={() => toggle('rules')}>
            {r && <span id="room-mode-badge" class={`mode-badge mode-badge--${rated ? 'rated' : 'friendly'}`} title={mode} data-testid="mode"><Icon name={`ph-regular-${rated ? 'trophy' : 'handshake'}`} /><span>{mode}</span></span>}
            <span id="room-rules-text" class="rnav__rules">
              {r && <><span class="rnav__rules-full"><Pills names={list.map((x) => x.name)} /></span>
                <span class="rnav__rules-short" aria-hidden="true">{list[0]!.name}{list.length > 1 ? ` +${list.length - 1}` : ''}</span></>}
            </span>
            <Icon name="ph-regular-info" class="rnav__info" />
          </button>
        </div>
        <span class="rnav__spacer" />
        <button id="btn-leave" class="topnav__btn rnav__leave" type="button" data-testid="leave" title={t('nav.leave')} aria-label={t('nav.leave')} onClick={onLeave}>
          <Icon name="ph-regular-sign-out" /><span class="rnav__leave-text">{t('nav.leave')}</span>
        </button>
        <button id="btn-room-menu" class="topnav__btn rnav__menu" type="button" data-testid="room-menu" aria-haspopup="true" aria-expanded={pop === 'menu'} aria-controls="room-menu" title={t('room.menu')} aria-label={t('room.menu')} onClick={() => toggle('menu')}>
          <Icon name="ph-regular-list" class="rnav__menu-open" /><Icon name="ph-regular-x" class="rnav__menu-close" />
        </button>

        <div id="room-menu" class="rmenu" hidden={pop !== 'menu'}>
          <div id="room-menu-title" class="rmenu__title">
            {r && <><span class="rmenu__code">{t('room.table_label', { code: r.roomId })}</span><span class="rsr">, </span><span class={`rpill rpill--${rated ? 'rated' : 'friendly'}`}>{mode}</span></>}
          </div>
          <button id="btn-menu-rules" class="rmenu__item rmenu__item--rules" type="button" onClick={rulesFromMenu}>
            <Icon name="ph-regular-info" /><span>{t('rules.title')}</span>
            <span id="room-menu-rules" class="rmenu__sub">{r && <Pills names={list.length > 1 ? [list[0]!.name, `+${list.length - 1}`] : [list[0]!.name]} />}</span>
          </button>
          {r && item('btn-room-qr', 'qr-open', 'qr-code', t('room.qr_title'), () => { setPop(null); onQr(); })}
          {r && item('btn-room-invite', 'copy-link', 'copy', t(copied === 'link' ? 'room.invite_copied' : 'room.invite_copy'), () => void copy('link', url))}
          {canInvite && item('btn-room-invite-player', 'invite-open', 'user-plus', t('room.invite_player'), () => { setPop(null); onInvite(); })}
          {item('btn-room-settings', 'room-settings', 'gear-six', t('gset.title'), () => { setPop(null); onSettings(); })}
          {!locked && (
            <nav id="room-site-links" class="rmenu__go" aria-label={t('shell.nav')}>
              <div class="rmenu__head">{t('room.go_to')}</div>
              <div class="rmenu__grid">{SITE.map(([to, icon, key]) => (
                <a key={to} href={href(to)} onClick={(e) => { e.preventDefault(); navigate(to); }}><Icon name={`ph-regular-${icon}`} /><span>{t(key)}</span></a>
              ))}</div>
            </nav>
          )}
        </div>

        <div id="rules-pop" class="rules-pop" role="dialog" aria-labelledby="rules-pop-title" hidden={pop !== 'rules'} data-testid={pop === 'rules' ? 'rules' : undefined}>
          <h2 id="rules-pop-title" class="rules-pop__title">{t('rules.title')}</h2>
          {r && pop === 'rules' && <RulesBody settings={r.settings} />}
        </div>
      </nav>
      <div id="rnav-scrim" class="rnav-scrim" hidden={!pop} onClick={() => setPop(null)} />
    </>
  );
}

// ── Desktop right dock (#658, mock B): score line and Focus Mode ────────────

/** Round, head-to-head of the two seats, time control. The line opens the crosstable (ScoreHero), which has no other place on desktop. */
function DockHead({ r, left, right, live, children }: { r: RoomData; left: RoomUser | undefined; right: RoomUser | undefined; live: boolean; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  const log = r.gameLog ?? [];
  const { rows, cells } = buildCross(r);
  if (!live && !log.length && !rows.length) return null;
  const last = log[log.length - 1]?.n ?? log.length; // the log is capped: its length is not the round
  const cell = left && right ? cells.get(`${left.userId}|${right.userId}`) : undefined;
  return (
    <>
      <button type="button" class="dock-head" data-testid="dock-head" aria-expanded={open} aria-controls="dock-score" title={t('room.score_title')} onClick={() => setOpen(!open)}>
        <span>{t('room.game_no', { n: live ? last + 1 : Math.max(1, last) })}</span>
        <b>{cell?.w ?? 0} – {cell?.l ?? 0}</b>
        <span>{timeControl(r.settings)}</span>
      </button>
      <div id="dock-score" class="dock-score" hidden={!open}>{children}</div>
    </>
  );
}

/** Esc leaves Focus Mode, unless it has something nearer to close: a dialog, the menu or the rules. Capture: runs before they close. */
const ESC_FIRST = '.modal-overlay [role="dialog"], .modal-overlay[role="dialog"], #room-menu:not([hidden]), #rules-pop:not([hidden])';

// ── Page (= room.html) ──────────────────────────────────────────────────────

type Tab = 'moves' | 'chat' | 'people' | 'settings';

/** Covers the empty room until room:joined, then fades out; the timer covers a missing animationend (hidden tab). */
function EntryOverlay({ done }: { done: boolean }) {
  const [gone, setGone] = useState(done);
  useEffect(() => {
    if (!done) { setGone(false); return undefined; }
    const id = setTimeout(() => setGone(true), 300);
    return () => clearTimeout(id);
  }, [done]);
  if (done && gone) return null;
  return (
    <div class={`game-overlay visible${done ? ' leaving' : ''}`} id="room-entry-overlay" onAnimationEnd={(e) => { if (e.target === e.currentTarget) setGone(true); }}>
      <div class="game-overlay__card">
        <div class="game-overlay__icon"><Icon name="ph-regular-hourglass" /></div>
        <div class="game-overlay__result" role="status">{t('room.entering')}</div>
        <div class="game-overlay__slow">{t('conn.lagging')}</div>
      </div>
    </div>
  );
}

export default function Room() {
  const host = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const reacts = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('chat');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [inviting, setInviting] = useState(false);
  const [qr, setQr] = useState(false);
  const arm = useArmed();
  // room-arena.css is written against this body class, and the room has its own bar instead of the site's (app.tsx).
  useLayoutEffect(() => {
    const body = document.body.classList;
    body.add('arena-room', 'room-side');
    body.remove('pl', 'pshell', 'zen-lobby', 'is-home');
    return () => { body.remove('arena-room', 'room-side', 'stage-sheet-open'); body.add('pl', 'pshell'); };
  }, []);
  useEffect(() => store.mountBoard(host.current!), []);
  // The gutters beside the board take the board's own colour.
  useLayoutEffect(() => {
    const paint = () => { const p = (window as any).BoardPrefs.get(); main.current!.style.setProperty('--board-bg', p[p.theme].bg); };
    paint();
    window.addEventListener('boardprefschange', paint);
    return () => window.removeEventListener('boardprefschange', paint);
  }, []);
  useEffect(bindRoomKeyboard, []);
  useEffect(() => store.bindReactions((kind) => burst(reacts.current!, kind)), []);
  const phone = isPhone.value;
  const open = phone && sheetOpen;
  const g = store.game.value;
  const player = !!g?.players.some((p) => p.userId === myId());
  const live = !!g && g.status !== 'finished';
  const control = store.controlling.value;
  // #658 Focus Mode: the dock shrinks to the two clocks. CSS only hides things, so the clocks and the board stay mounted.
  // A player in an opening needs the dock's choice buttons, so it stays open until the opening is over.
  const [wantFocus, setFocus] = useState(false);
  const canFocus = !phone && g?.status !== 'finished' && !(g?.opening && player && control);
  const focus = canFocus && wantFocus;
  useEffect(() => { setFocus(false); }, [live, g?.gameId]);
  // Layout effect: the listener is there in the frame that shows the collapsed dock, so a quick Esc is not lost.
  useLayoutEffect(() => {
    if (!focus) return undefined;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector(ESC_FIRST)) setFocus(false); };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      const moves = document.getElementById('tab-moves'); // a hidden list loses its scroll position
      if (moves) moves.scrollTop = moves.scrollHeight;
    };
  }, [focus]);
  const chatVisible = tab === 'chat' && (phone ? open : !focus);
  const seen = useRef(chatVisible);
  seen.current = chatVisible;
  useEffect(() => onChatLine((l) => { if (!l.sys && !seen.current) setUnread((n) => n + 1); }), []);
  useEffect(() => { if (chatVisible) setUnread(0); }, [chatVisible]);
  // A closed phone sheet is off screen: keep it out of the tab order too.
  useEffect(() => { sheet.current?.toggleAttribute('inert', phone && !open); document.body.classList.toggle('stage-sheet-open', open); });
  useEffect(() => {
    if (!open) return undefined;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);
  const r = store.room.value;
  // #609: once in a room (seated or watching), only the room's own controls leave it, not the phone's Back button.
  const joined = !!r;
  useEffect(() => {
    if (!joined) return undefined;
    let hint = '';
    const release = lockBack(() => { dismissToast(hint); hint = pushToast({ kind: 'info', text: t('v2.back_locked') }); });
    return () => { release(); dismissToast(hint); };
  }, [joined]);
  const seats = ([1, 2] as const).map((s) => r?.users.find((u) => u.slot === s));
  // = room-ui.js renderPlayerCards: the opponent on top, you at the bottom (a spectator: seat #2, then #1).
  const mySlot = r?.users.find((u) => u.userId === myId())?.slot;
  const order: Array<1 | 2> = mySlot === 2 ? [1, 2] : [2, 1];
  const hero = r && <ScoreHero r={r} left={seats[order[0]! - 1]} right={seats[order[1]! - 1]} />;
  // = room-ui.js: the site links leave the room, so a seated player loses them mid-game (#191).
  const locked = g?.status === 'ongoing' && !!mySlot;
  const winner = g?.result && g.players.find((p) => p.userId === g.result!.winner);
  const url = r ? location.origin + href(roomPath(r.roomId)) : '';
  const ongoing = g?.status === 'ongoing';
  const tabBtn = (id: Tab, icon: string, label: preact.ComponentChildren, hidden = false) => (
    <button type="button" role="tab" aria-selected={tab === id} class={`tab-btn${tab === id ? ' tab-btn--active' : ''}`} data-tab={`tab-${id === 'people' ? 'users' : id}`} data-testid={`tab-${id}`} hidden={hidden} onClick={() => setTab(id)}>
      <Icon name={`ph-regular-${icon}`} />{label}
    </button>
  );
  const pane = (id: Tab, body: preact.ComponentChildren) => (
    <div class={`tab-content${tab === id ? ' tab-content--active' : ''}`} id={`tab-${id === 'people' ? 'users' : id}`}>{tab === id && body}</div>
  );
  // = room-stage.js: unread lines open the sheet on Chat; a swipe up on the stage under the board opens it too.
  const openSheet = () => { if (unread > 0) setTab('chat'); setSheetOpen(true); };
  const sheetButton = () => { if (open) setSheetOpen(false); else openSheet(); };
  const swipeY = useRef<number | null>(null);
  return (
    <>
      <EntryOverlay done={!!r} />
      <TopBar r={r} rated={!!r && isRated(r, live ? g!.rated : undefined)} locked={locked} canInvite={!!r && r.hostId === myId() && !me.value?.isGuest} url={url}
        onLeave={async () => { if (!(live && player && control) || await confirmDialog({ title: t('room.leave_title'), message: t('room.confirm_leave'), confirmLabel: t('room.leave_btn'), danger: true })) store.leaveRoom(); }}
        onInvite={() => setInviting(true)} onQr={() => setQr(true)} onSettings={() => { setTab('settings'); setFocus(false); if (phone) setSheetOpen(true); }} />
      <main ref={main} class={`room v2-room${focus ? ' room--focus' : ''}`} role="main" data-status={g?.status ?? 'none'} data-controlling={String(control)} data-locked={String(locked)}>
        <section class="board-area-shell" id="board-area-shell">
          <div ref={host} class="board-area" id="board-area" />
          {r && <StartModal r={r} seats={seats} />}
        </section>

        <aside class="rail" id="rail" data-tab={tab} aria-label={t('room.tab_moves')}>
          {r && <Seat key="top" slot={order[0]!} user={seats[order[0]! - 1]} top />}
          <div class="scorecard" id="scorecard">
            {!phone && r && (
              <DockHead r={r} left={seats[order[0]! - 1]} right={seats[order[1]! - 1]} live={live}>
                {hero}
                <p class="scorecard__empty">{t('room.score_empty')}</p>
              </DockHead>
            )}
          </div>

          <div class="rpanel">
            <Toasts armed={arm.armed} offersOn={ongoing && player} canAnswer={control} viewOnly={live && player && !control} />
            <div ref={sheet} class="rsheet" id="rsheet" data-testid="sheet" data-open={String(open)}>
              <button class="rsheet__grab" id="rsheet-grab" type="button" aria-label={t('room.sheet_close')} onClick={() => setSheetOpen(false)}><span aria-hidden="true" /></button>
              <div class="sidebar-tabs ui-tabs--folder" role="tablist">
                {tabBtn('moves', 'list-numbers', <span class="tab-btn__label">{t('room.tab_moves')}</span>)}
                {tabBtn('chat', 'chat-circle', <span class="tab-btn__label">{t('room.tab_chat')}</span>)}
                {tabBtn('people', phone ? 'trophy' : 'eye', <span class="tab-btn__label">{t(phone ? 'room.tab_scores' : 'room.tab_spectators')}</span>,
                  !phone && !!r && !watchers(r).length && !store.scoreRows(r).length)}
                {tabBtn('settings', 'gear-six', <span class="tab-btn__label">{t('room.tab_settings')}</span>)}
              </div>
              {pane('moves', <Moves />)}
              {pane('chat', r && <Chat visible={chatVisible} />)}
              {pane('people', r && <>{phone && hero}<Scores r={r} /></>)}
              {pane('settings', r && <Settings r={r} />)}
            </div>
          </div>

          <div class="game-controls" id="game-controls">
            {g?.opening && ongoing && control && <Opening />}
            {ongoing && !g!.opening && player && control && <Actions {...arm} />}
            {g?.status === 'finished' && <p class="swap2-hint" data-testid="result">{winner ? t('v2.win', { name: winner.displayName }) : t('v2.draw')}</p>}
          </div>

          {r && <Seat key="bottom" slot={order[1]!} user={seats[order[1]! - 1]} top={false} />}

          <div class="stage" id="stage" aria-hidden="true" onPointerDown={(e) => { swipeY.current = e.clientY; }} onPointerCancel={() => { swipeY.current = null; }}
            onPointerUp={(e) => { if (swipeY.current !== null && swipeY.current - e.clientY > 30 && phone) openSheet(); swipeY.current = null; }}>
            {r && <Passing chatHidden={!chatVisible} decode={decodeChatText} />}
            <div ref={reacts} class="stage__reacts" id="stage-reacts" data-testid="reacts" />
          </div>
          {r && (
            <div class="rdock" id="rdock">
              <Audience r={r} />
              <ChatInput />
              {phone && mySlot ? <ClickModeButton /> : null}
              <button class="rdock__btn rdock__btn--react" id="btn-react" type="button" data-testid="react" title={t('room.react')} aria-label={t('room.react')} onClick={store.react}><span aria-hidden="true">👏</span></button>
              <button class="rdock__btn" id="btn-sheet" type="button" data-testid="sheet-open" aria-expanded={open} aria-controls="rsheet" title={t('room.sheet_open')} aria-label={t('room.sheet_open')} onClick={sheetButton}>
                <Icon name="ph-regular-chat-circle" />{unread > 0 && phone && <span class="rdock__badge" id="sheet-badge" data-testid="unread">{unread > 9 ? '9+' : unread}</span>}
              </button>
            </div>
          )}
        </aside>
        {canFocus && (
          <button type="button" id="dock-toggle" class="dock-toggle" data-testid="dock-toggle" aria-expanded={!focus} aria-controls="rail"
            title={t(focus ? 'room.dock_restore' : 'room.dock_focus')} aria-label={t(focus ? 'room.dock_restore' : 'room.dock_focus')} onClick={() => setFocus(!focus)}>
            <Icon name={focus ? 'ph-regular-caret-left' : 'ph-regular-caret-right'} />
          </button>
        )}
        {open && <div class="rsheet-scrim" id="rsheet-scrim" data-testid="sheet-scrim" onClick={() => setSheetOpen(false)} />}
      </main>
      {/* On desktop the chat sits under the cards: a bubble would repeat the line and cover the buttons. */}
      {r && (phone || !(focus || chatVisible)) && (
        <div class="speech-layer" id="speech-layer" aria-hidden="true">
          <Bubble userId={seats[order[0]! - 1]?.userId ?? ''} top decode={decodeChatText} />
          <Bubble userId={seats[order[1]! - 1]?.userId ?? ''} top={false} decode={decodeChatText} />
        </div>
      )}
      {inviting && r && <InviteDialog roomId={r.roomId} onClose={() => setInviting(false)} />}
      {qr && r && <QrDialog code={r.roomId} url={url} onClose={() => setQr(false)} />}
    </>
  );
}

