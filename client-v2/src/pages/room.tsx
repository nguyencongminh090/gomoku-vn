import './room.css';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { EnginePanel } from '../engine-panel';
import { t } from '../i18n';
import { burst } from '../room-dom';
import { Bubble, MatchEnd, Moves, Passing, QrDialog, RulesLine, ScoreHero, isPhone, isRated, onChatLine } from '../room-extras';
import * as store from '../room-store';
import { href, roomPath } from '../router';
import { me } from '../socket';
import type { RoomData, RoomSettings, RoomUser, SoundChannel } from '../types';
import { Avatar, Icon } from '../ui';
import { RenjuOpeningUI, audio, decodeChatText } from '../room-kit';
import { pieceSvg } from '../v1';

const PRESENCE: Record<string, string> = { active: 'v2.presence_active', away: 'v2.presence_away', disconnected: 'v2.presence_disconnected' };
const myId = () => me.value?.userId ?? '';

function Seat({ slot, user }: { slot: 1 | 2; user: RoomUser | undefined }) {
  const card = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const r = store.room.value!;
  const g = store.game.value;
  const color = user && g?.players.find((p) => p.userId === user.userId)?.color;
  // During an opening the colour is not decided yet, but the clocks already run (first = black, second = white).
  const side = (user && g?.sides[user.userId]) || null;
  const isMe = user?.userId === myId();
  const self = r.users.find((u) => u.userId === myId());
  // The clock writes into these two elements by itself; this component never renders for a tick or a move.
  useEffect(() => (side ? store.clock.bind(side, { text: text.current!, card: card.current! }) : undefined), [side]);
  if (!user) {
    // #365: a quick-match pair is fixed; F453: a club room says whether this viewer may sit.
    const canSit = !self?.slot && r.state !== 'playing' && !r.matchmade;
    return (
      <div class="v2-seat v2-seat--empty">
        {canSit && self?.canSit === false && <button type="button" class="pbtn" disabled title={t('err.seat_club_only')}><Icon name="ph-regular-lock" /> {t('room.seat_club_only')}</button>}
        {canSit && self?.canSit !== false && <button type="button" class="pbtn" data-testid={`sit-${slot}`} onClick={() => store.sit(slot)}>{t('room.sit')} #{slot}</button>}
        {!canSit && <small>#{slot} {t('room.slot_empty')}</small>}
      </div>
    );
  }
  return (
    <div ref={card} class="v2-seat" data-testid={`seat-${slot}`} data-presence={user.presence}>
      <Bubble userId={user.userId} decode={decodeChatText} />
      <Avatar url={user.avatarUrl} name={user.displayName} />
      <div class="v2-seat__id">
        <b>{user.displayName}</b>
        <small>{t(PRESENCE[user.presence] ?? 'v2.presence_active')}</small>
      </div>
      {color && <span class="v2-seat__piece" dangerouslySetInnerHTML={{ __html: pieceSvg(color === 'BLACK' ? 1 : 2, '') }} />}
      {side && <span ref={text} class="v2-seat__clock" data-testid={`clock-${side}`} />}
      {isMe && r.state !== 'playing' && !r.matchmade && <button type="button" class="pbtn" data-testid="stand" title={t('room.stand_up')} aria-label={t('room.stand_up')} onClick={store.stand}><Icon name="ph-regular-sign-out" /><span class="v2-seat__stand">{t('room.stand_up')}</span></button>}
    </div>
  );
}

function StartBox({ r, seats }: { r: RoomData; seats: Array<RoomUser | undefined> }) {
  const left = useRef<HTMLElement>(null);
  const deadline = r.readyDeadline;
  useEffect(() => {
    if (!deadline) return undefined;
    const tick = () => { if (left.current) left.current.textContent = `${Math.max(0, Math.ceil((deadline - store.clock.serverNow()) / 1000))}s`; };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  });
  const countdown = deadline ? <b ref={left} /> : null;
  if (r.matchmade) return <MatchEnd r={r} countdown={countdown} />;
  const mine = seats.find((u) => u?.userId === myId());
  if (!mine || !seats[0] || !seats[1]) return null;
  return (
    <div class="v2-box">
      {mine.ready ? <p>{t('start_modal.waiting')}</p> : <button type="button" class="pbtn pbtn--primary" data-testid="ready" onClick={store.ready}>{t('start_modal.btn_start')}</button>}
      {deadline && <p>{t('start_modal.countdown_label')} {countdown}</p>}
    </div>
  );
}

function Offers({ canAnswer }: { canAnswer: boolean }) {
  const all = store.offers.value;
  return (
    <>
      {(['draw', 'time', 'undo'] as const).map((kind) => {
        const o = all[kind];
        if (!o) return null;
        if (o.from === myId()) return <p key={kind} class="v2-box" data-testid={`waiting-${kind}`}>{t(`game.${kind}_waiting`)}</p>;
        return (
          <div key={kind} class="v2-box" role="alert" data-testid={`offer-${kind}`}>
            <p>{t(`game.${kind}_offer`, { name: o.fromName ?? t('game.opponent_generic'), bonus: o.bonus ?? 10 })}</p>
            {canAnswer && (
              <div class="v2-row">
                <button type="button" class="pbtn pbtn--primary" onClick={() => store.answer(kind, true)}>{t('game.btn_accept')}</button>
                <button type="button" class="pbtn" onClick={() => store.answer(kind, false)}>{t('game.btn_decline')}</button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

// ── Actions: undo / time / draw / resign, two taps for draw and resign (#216) ─

const CONFIRM_MS = 3000;
type Armable = 'draw' | 'resign';

function Tile({ id, icon, label, disabled, armed, onClick }: { id: string; icon: string; label: string; disabled?: boolean; armed?: boolean; onClick: () => void }) {
  return (
    <button type="button" class={`v2-act${armed ? ' v2-act--confirm' : ''}`} data-testid={`act-${id}`} disabled={disabled} onClick={onClick}>
      <Icon name={`ph-regular-${icon}`} /><span>{armed ? t('room.btn_confirm') : label}</span>
    </button>
  );
}

function UndoTile() {
  return <Tile id="undo" icon="arrow-counter-clockwise" label={t('room.act_undo')} disabled={!!store.offers.value.undo} onClick={() => store.request('undo')} />;
}

function Actions() {
  const g = store.game.value!;
  const [armed, setArmed] = useState<{ what: Armable; until: number } | null>(null);
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!armed) return undefined;
    const id = setInterval(() => { if (Date.now() >= armed.until) setArmed(null); else setNow(Date.now()); }, 250);
    return () => clearInterval(id);
  }, [armed]);
  const tap = (what: Armable, send: () => void) => {
    if (armed?.what === what && Date.now() < armed.until) { setArmed(null); send(); }
    else setArmed({ what, until: Date.now() + CONFIRM_MS });
  };
  const offers = store.offers.value;
  const left = armed ? Math.max(0, armed.until - Date.now()) : 0;
  return (
    <>
      <div class="v2-acts">
        {!g.rated && <UndoTile />}
        {!g.rated && <Tile id="time" icon="hourglass" label={t('room.act_time')} disabled={!!offers.time} onClick={() => store.request('time')} />}
        <Tile id="draw" icon="handshake" label={t('room.act_draw')} disabled={!!offers.draw} armed={armed?.what === 'draw'} onClick={() => tap('draw', () => store.request('draw'))} />
        <Tile id="resign" icon="flag" label={t('room.act_resign')} armed={armed?.what === 'resign'} onClick={() => tap('resign', store.resign)} />
      </div>
      {armed && (
        <p class={`v2-box${armed.what === 'resign' ? ' v2-box--danger' : ''}`} role="alert" data-testid="confirm-prompt">
          {t(armed.what === 'resign' ? 'room.confirm_resign' : 'room.confirm_draw')} <b>{Math.ceil(left / 1000)}s</b>
        </p>
      )}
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
  return <div ref={box} class="v2-opening" data-testid="opening" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Opening() {
  const g = store.game.value!;
  const sw = g.swap2!;
  const mine = g.openingTurn === myId();
  const choice = (arg: string, key: string) => <button key={arg} type="button" class="pbtn" data-testid={`choice-${arg}`} onClick={() => store.openingChoice(arg)}>{t(key)}</button>;
  let body;
  if (RenjuOpeningUI.active(sw)) body = <RenjuControls html={RenjuOpeningUI.controlsHtml(sw, { mine, userId: myId(), t })} />;
  else {
    const placing = sw.openingPhase === 'place3' || sw.openingPhase === 'place2';
    const hint = (key: string) => <p class="v2-box" data-testid="opening">{t(key)}</p>;
    if (placing) body = hint(mine ? 'game.swap2_place_title' : 'game.swap2_opponent_placing');
    else if (sw.openingPhase === 'p2choice') {
      body = sw.secondPlayerId === myId()
        ? <div class="v2-row" data-testid="opening">{choice('white', 'game.swap2_go_white')}{choice('black', 'game.swap2_go_black')}{choice('place', 'game.swap2_place_two_more')}</div>
        : hint('game.swap2_opponent_choosing');
    } else if (sw.openingPhase === 'p1choice') {
      body = sw.firstPlayerId === myId()
        ? <div class="v2-row" data-testid="opening">{choice('black', 'game.swap2_choose_black')}{choice('white', 'game.swap2_choose_white')}</div>
        : hint('game.swap2_opponent_choosing_color');
    }
  }
  const player = g.players.some((p) => p.userId === myId());
  // Undo stays open to either player through the whole opening (#128).
  return <>{body}{player && !g.rated && <div class="v2-acts"><UndoTile /></div>}</>;
}

// ── Chat ────────────────────────────────────────────────────────────────────

function ChatForm() {
  const [text, setText] = useState('');
  const send = (e: Event) => { e.preventDefault(); if (store.sendChat(text)) setText(''); };
  return (
    <form class="v2-row v2-chatform" onSubmit={send}>
      <input class="v2-chat__input" data-testid="chat-input" type="text" maxLength={300} value={text} placeholder={t(isPhone.value ? 'room.ph_comment' : 'room.ph_chat')} aria-label={t('room.tab_chat')}
        onFocus={store.warmChat} onInput={(e) => setText((e.target as HTMLInputElement).value)} />
      {(!isPhone.value || !!text) && <button type="submit" class="pbtn pbtn--primary" data-testid="chat-send">{t('room.btn_send')}</button>}
      <button type="button" class="pbtn v2-reactbtn" data-testid="react" title={t('room.react')} aria-label={t('room.react')} onClick={store.react}><span aria-hidden="true">👏</span></button>
    </form>
  );
}

function Chat({ visible }: { visible: boolean }) {
  const list = useRef<HTMLUListElement>(null);
  const lines = store.chat.value;
  const users = store.room.value!.users;
  const myName = me.value?.displayName;
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [lines, visible]);
  return (
    <section class="v2-chat">
      <ul ref={list} class="v2-chat__list" aria-live="polite" data-testid="chat">
        {lines.map((l, i) => {
          if (l.sys) return <li key={i} class="v2-chat__sys">{l.text}</li>;
          // The server puts the display name in `from` (ChatHandler.js); own lines are matched on it, as v1 does.
          const self = l.from === myName;
          const seated = !!users.find((u) => u.userId === l.fromId)?.slot;
          return (
            <li key={i} class={self ? 'v2-chat__self' : ''}>
              {!self && <b>{l.from}{seated && <span class="v2-chat__tag">{t('room.player_tag')}</span>}</b>}
              <span>{decodeChatText(l.text)}</span>
            </li>
          );
        })}
      </ul>
      {!isPhone.value && <ChatForm />}
    </section>
  );
}

// ── Spectators and scores ───────────────────────────────────────────────────

function People({ r, hero }: { r: RoomData; hero: ComponentChildren }) {
  // #373: only viewers on the room page right now.
  const watching = r.users.filter((u) => !u.slot && (u.presence || 'active') === 'active');
  const host = r.hostId === myId() && r.state !== 'playing' && store.controlling.value;
  const rows = store.scoreRows(r);
  const history = r.scoreHistory ?? [];
  return (
    <section class="v2-people">
      {hero}
      {rows.length > 0 && (
        <table class="v2-score" data-testid="score">
          <caption>{t('room.score_title')}</caption>
          <tbody>{rows.map((e, i) => <tr key={i}><td>{e.name || '—'}</td><td>{e.win ?? 0}</td><td>{e.loss ?? 0}</td><td>{e.draw ?? 0}</td></tr>)}</tbody>
        </table>
      )}
      {history.length > 0 && (
        <div data-testid="score-history"><b>{t('room.score_history')}</b>
          <ul class="v2-list">{history.slice().reverse().map(({ players: [a, b] }, i) => (
            <li key={i}><span>{a?.name || '—'}</span> <b>{a?.win ?? 0}–{b?.win ?? 0}{a?.draw ? ` (${a.draw}=)` : ''}</b> <span>{b?.name || '—'}</span></li>
          ))}</ul>
        </div>
      )}
      {rows.length === 0 && history.length === 0 && <p class="v2-muted">{t('room.score_empty')}</p>}
      <b>{t('room.tab_spectators')} ({watching.length})</b>
      <ul class="v2-list" data-testid="spectators">
        {watching.map((u) => (
          <li key={u.userId}>
            <span>{u.displayName}</span>
            {host && u.userId !== myId() && <button type="button" class="pbtn" data-testid={`kick-${u.userId}`} onClick={() => store.kick(u.userId)}>{t('room.kick')}</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Settings: the host edits the room outside a game; everyone sets their own volumes ─

const openingOf = (s: RoomSettings) => s.openingRule || (s.ruleSwap2 ? 'swap2' : 'none');
const RULES = ['freestyle', 'standard', 'caro', 'renju'];

function summary(s: RoomSettings): string {
  const rules = [t(`rule.${s.winningRule || 'freestyle'}`)];
  if (s.ruleWall) rules.push(t('room.rule_wall'));
  if (s.rulePortal) rules.push(t('room.rule_portal'));
  if (s.ruleSwap2) rules.push('Swap2');
  if (s.openingRule) rules.push(t(`rule.opening_${s.openingRule}`));
  const key = ({ per_move: 'settings.timer_move_low', per_game: 'settings.timer_game_low', blitz: 'settings.timer_blitz_low' } as Record<string, string>)[s.timerMode ?? ''] ?? 'settings.timer_move_low';
  return t('settings.summary', { board: `${s.boardSize}×${s.boardSize}`, rules: rules.join(', '), timer: t(key, { n: s.timerSeconds ?? 60, inc: s.timerIncrementSeconds ?? 0 }) });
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
  const val = (e: Event) => (e.target as HTMLInputElement).value;
  const on = (e: Event) => (e.target as HTMLInputElement).checked;
  return (
    <div class="v2-form" data-testid="settings-form">
      <label>{t('modal.board_size')}
        <select value={String(s.boardSize)} data-testid="set-board" onChange={(e) => save({ boardSize: parseInt(val(e), 10) })}>
          {[15, 17, 19, 20].map((n) => <option key={n} value={n}>{n}×{n}</option>)}
        </select></label>
      <label>{t('modal.win_rule')}
        <select value={s.winningRule || 'freestyle'} data-testid="set-rule" onChange={(e) => save({ winningRule: val(e) })}>
          {RULES.map((k) => <option key={k} value={k}>{t(`rule.${k}`)}</option>)}
        </select></label>
      <label class="v2-check"><input type="checkbox" checked={!!s.ruleWall} disabled={opening} onChange={(e) => save({ ruleWall: on(e) })} />{t('modal.rule_wall')}</label>
      <label class="v2-check"><input type="checkbox" checked={!!s.rulePortal} disabled={opening} onChange={(e) => save({ rulePortal: on(e) })} />{t('modal.rule_portal')}</label>
      <label>{t('modal.opening')}
        <select value={openingOf(s)} data-testid="set-opening" onChange={(e) => save({ opening: val(e) })}>
          <option value="none">{t('rule.none')}</option>
          <option value="swap2">Swap2</option>
          <option value="taraguchi10" disabled={!renju15}>{t('rule.opening_taraguchi10')}</option>
          <option value="yamaguchi" disabled={!renju15}>{t('rule.opening_yamaguchi')}</option>
        </select></label>
      {s.winningRule === 'renju' && !renju15 && <small class="v2-muted">{t('modal.opening_renju_hint')}</small>}
      <label class="v2-check"><input type="checkbox" checked={s.ranked !== false} disabled={rankedBlocked} onChange={(e) => save({ ranked: on(e) })} />
        {t('room.ranked')}{rankedBlocked && <small> ({t('room.ranked_guest_hint')})</small>}</label>
      <label>{t('modal.timer_mode')}
        <select value={s.timerMode} onChange={(e) => save({ timerMode: val(e) })}>
          <option value="per_move">{t('modal.per_move')}</option>
          <option value="per_game">{t('modal.per_game')}</option>
          <option value="blitz">{t('modal.blitz')}</option>
        </select></label>
      <label>{t('modal.time_label')}
        <input type="number" min={5} max={3600} step={5} value={s.timerSeconds} data-testid="set-timer" onChange={(e) => save({ timerSeconds: parseInt(val(e), 10) })} /> {t('modal.time_unit')}</label>
      <label>{t('modal.time_plus')}
        <input type="number" min={0} max={600} step={1} value={s.timerIncrementSeconds ?? 0} disabled={s.timerMode !== 'blitz'} onChange={(e) => save({ timerIncrementSeconds: parseInt(val(e), 10) })} /> {t('modal.time_unit')}</label>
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
          <label key={ch}>{t(key)}
            <input type="range" min={0} max={100} step={5} value={pct} data-testid={`vol-${ch}`}
              onInput={(e) => { a.setChannelVolume(ch, Number((e.target as HTMLInputElement).value) / 100); bump((n) => n + 1); }}
              onChange={() => a.preview(ch)} /> <output>{pct}%</output>
          </label>
        );
      })}
    </>
  );
}

function Settings({ r }: { r: RoomData }) {
  const host = r.hostId === myId() && r.state !== 'playing';
  return (
    <section class="v2-settings">
      <h4>{t('settings.group_room')} <small class="v2-muted">{t(host ? 'settings.group_room_hint_host' : 'settings.group_room_hint_guest')}</small></h4>
      {host ? <RoomForm r={r} /> : <p data-testid="settings-summary">{summary(r.settings)}</p>}
      <h4>{t('settings.group_personal')} <small class="v2-muted">{t('settings.group_personal_hint')}</small></h4>
      <div class="v2-form"><Volumes /></div>
    </section>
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
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => { live = false; document.removeEventListener('keydown', key); };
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
    <div class="v2-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="v2-dialog" role="dialog" aria-modal="true" aria-label={t('room.invite_title')} data-testid="invite">
        <header class="v2-row"><h2>{t('room.invite_title')}</h2><button type="button" class="pbtn" aria-label={t('common.close_x')} onClick={onClose}>×</button></header>
        <input type="search" autoFocus value={q} placeholder={t('room.invite_search')} aria-label={t('room.invite_search')} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        {line && <p role="status">{line}</p>}
        {err && <p role="alert" class="v2-err">{err}</p>}
        <ul class="v2-list">{shown.map((p) => (
          <li key={p.username}><span>{p.displayName} <small class="v2-muted">@{p.username}</small></span>
            <button type="button" class="pbtn pbtn--primary" disabled={sent.has(p.username) || busy === p.username} onClick={() => invite(p)}>
              {t(sent.has(p.username) ? 'room.invite_sent' : 'room.invite_btn')}</button></li>
        ))}</ul>
        <p class="v2-muted">{t('room.invite_hint')}</p>
      </div>
    </div>
  );
}

type Tab = 'moves' | 'chat' | 'people' | 'settings';

export default function Room() {
  const host = useRef<HTMLDivElement>(null);
  const reacts = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>('chat');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [inviting, setInviting] = useState(false);
  const [qr, setQr] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => store.mountBoard(host.current!), []);
  useEffect(() => store.bindReactions((kind) => burst(reacts.current!, kind)), []);
  const phone = isPhone.value;
  const open = phone && sheetOpen;
  const chatVisible = tab === 'chat' && (!phone || open);
  const seen = useRef(chatVisible);
  seen.current = chatVisible;
  useEffect(() => onChatLine((l) => { if (!l.sys && !seen.current) setUnread((n) => n + 1); }), []);
  useEffect(() => { if (chatVisible) setUnread(0); }, [chatVisible]);
  // A closed phone sheet is off screen: keep it out of the tab order too.
  useEffect(() => { sheet.current?.toggleAttribute('inert', phone && !open); });
  useEffect(() => {
    if (!open) return undefined;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);
  const r = store.room.value;
  const g = store.game.value;
  const player = !!g?.players.some((p) => p.userId === myId());
  const live = !!g && g.status !== 'finished';
  const control = store.controlling.value;
  const seats = ([1, 2] as const).map((s) => r?.users.find((u) => u.slot === s));
  // = room-ui.js renderPlayerCards: the opponent first, you second (a spectator: seat #2, then #1).
  const mySlot = r?.users.find((u) => u.userId === myId())?.slot;
  const order: Array<1 | 2> = mySlot === 2 ? [1, 2] : [2, 1];
  const hero = r && <ScoreHero r={r} left={seats[order[0]! - 1]} right={seats[order[1]! - 1]} />;
  // = room-ui.js: the site links leave the room, so a seated player loses them mid-game (#191).
  const locked = g?.status === 'ongoing' && !!mySlot;
  const winner = g?.result && g.players.find((p) => p.userId === g.result!.winner);
  const canInvite = !!r && r.hostId === myId() && !me.value?.isGuest;
  const url = r ? location.origin + href(roomPath(r.roomId)) : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* no clipboard */ }
  };
  const tabBtn = (id: Tab, key: string) => (
    <button type="button" role="tab" aria-selected={tab === id} class={`v2-tab${tab === id ? ' is-on' : ''}`} data-testid={`tab-${id}`} onClick={() => setTab(id)}>{t(key)}</button>
  );
  return (
    <main class="v2-room" data-status={g?.status ?? 'none'} data-controlling={String(control)} data-locked={String(locked)}>
      <div class="v2-stage">
        <div ref={host} class="v2-board" />
        <div ref={reacts} class="v2-reacts" aria-hidden="true" data-testid="reacts" />
        {r && <Passing chatHidden={!chatVisible} decode={decodeChatText} />}
      </div>
      <aside class="v2-rail">
        {!r && <p role="status">{t('room.entering')}</p>}
        {r && <>
          <header class="v2-row"><b data-testid="room-id" title={r.roomName}>{r.roomId}</b>
            <span class="v2-row">
              <button type="button" class="pbtn" data-testid="qr-open" title={t('room.qr_title')} aria-label={t('room.qr_title')} onClick={() => setQr(true)}><Icon name="ph-regular-qr-code" /></button>
              <button type="button" class="pbtn" data-testid="copy-link" onClick={copy}>{t(copied ? 'room.invite_copied' : 'room.invite_copy')}</button>
              {canInvite && <button type="button" class="pbtn" data-testid="invite-open" onClick={() => setInviting(true)}>{t('room.invite_player')}</button>}
              <button type="button" class="pbtn" data-testid="leave" onClick={() => { if (!(live && player && control) || confirm(t('room.confirm_leave'))) store.leaveRoom(); }}>{t('nav.leave')}</button>
            </span>
          </header>
          <RulesLine r={r} rated={isRated(r, g && g.status !== 'finished' ? g.rated : undefined)} />
          <div class="v2-seats">
            {order.map((n) => <Seat key={n} slot={n} user={seats[n - 1]} />)}
          </div>
          {!phone && hero}
          {live && player && !control && (
            <div class="v2-box" role="alert"><p>{t('room.view_only_tab')}</p>
              <button type="button" class="pbtn pbtn--primary" data-testid="take-control" onClick={store.takeControl}>{t('room.btn_play_here')}</button></div>
          )}
          {g?.opening && g.status === 'ongoing' && control && <Opening />}
          {g?.status === 'ongoing' && player && <Offers canAnswer={control} />}
          {g?.status === 'ongoing' && !g.opening && player && control && <Actions />}
          {g?.status === 'finished' && <p class="v2-box" data-testid="result">{winner ? t('v2.win', { name: winner.displayName }) : t('v2.draw')}</p>}
          {!live && <StartBox r={r} seats={seats} />}
          {g?.status === 'finished' && <EnginePanel gameId={g.gameId} boardSize={store.currentGame()?.boardSize ?? 17} />}
          {open && <div class="v2-scrim" data-testid="sheet-scrim" onClick={() => setSheetOpen(false)} />}
          <div ref={sheet} class={`v2-sheet${open ? ' is-open' : ''}`} data-testid="sheet">
            <nav class="v2-tabs" role="tablist">{tabBtn('moves', 'room.tab_moves')}{tabBtn('chat', 'room.tab_chat')}{tabBtn('people', phone ? 'room.tab_scores' : 'room.tab_spectators')}{tabBtn('settings', 'room.tab_settings')}</nav>
            {tab === 'moves' && <Moves />}
            {tab === 'chat' && <Chat visible={chatVisible} />}
            {tab === 'people' && <People r={r} hero={phone ? hero : null} />}
            {tab === 'settings' && <Settings r={r} />}
          </div>
          {phone && (
            <div class="v2-dock">
              <ChatForm />
              <button type="button" class="pbtn v2-sheetbtn" data-testid="sheet-open" aria-expanded={open} title={t('room.sheet_open')} aria-label={t('room.sheet_open')} onClick={() => { if (!open && unread > 0) setTab('chat'); setSheetOpen(!open); }}>
                <Icon name="ph-regular-chat-circle" />{unread > 0 && <span class="v2-badge" data-testid="unread">{unread > 9 ? '9+' : unread}</span>}
              </button>
            </div>
          )}
          {inviting && <InviteDialog roomId={r.roomId} onClose={() => setInviting(false)} />}
          {qr && <QrDialog code={r.roomId} url={url} onClose={() => setQr(false)} />}
        </>}
      </aside>
    </main>
  );
}
