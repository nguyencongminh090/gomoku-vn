import './room.css';
import { useEffect, useRef } from 'preact/hooks';
import { EnginePanel } from '../engine-panel';
import { t } from '../i18n';
import * as store from '../room-store';
import { me } from '../socket';
import type { RoomUser, Side } from '../types';
import { Avatar } from '../ui';
import { pieceSvg } from '../v1';

const PRESENCE: Record<string, string> = { active: 'v2.presence_active', away: 'v2.presence_away', disconnected: 'v2.presence_disconnected' };

function Seat({ slot, user }: { slot: 1 | 2; user: RoomUser | undefined }) {
  const card = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const g = store.game.value;
  const color = user && g?.players.find((p) => p.userId === user.userId)?.color;
  const side: Side | null = color ? (color === 'BLACK' ? 'black' : 'white') : null;
  const isMe = user?.userId === me.value?.userId;
  const idle = !g || g.status === 'finished';
  const seated = store.room.value!.users.some((u) => u.userId === me.value?.userId && u.slot);
  // The clock writes into these two elements by itself; this component never renders for a tick or a move.
  useEffect(() => (side ? store.clock.bind(side, { text: text.current!, card: card.current! }) : undefined), [side]);
  if (!user) {
    return (
      <div class="v2-seat v2-seat--empty">
        {!seated && <button type="button" class="pbtn" data-testid={`sit-${slot}`} onClick={() => store.sit(slot)}>{t('v2.sit')} #{slot}</button>}
      </div>
    );
  }
  return (
    <div ref={card} class="v2-seat" data-testid={`seat-${slot}`} data-presence={user.presence}>
      <Avatar url={user.avatarUrl} name={user.displayName} />
      <div class="v2-seat__id">
        <b>{user.displayName}</b>
        <small>{t(PRESENCE[user.presence] ?? 'v2.presence_active')}</small>
      </div>
      {color && <span class="v2-seat__piece" dangerouslySetInnerHTML={{ __html: pieceSvg(color === 'BLACK' ? 1 : 2, '') }} />}
      {side && <span ref={text} class="v2-seat__clock" data-testid={`clock-${side}`} />}
      {isMe && idle && <button type="button" class="pbtn" onClick={store.stand}>{t('v2.stand')}</button>}
    </div>
  );
}

function StartBox({ seats }: { seats: Array<RoomUser | undefined> }) {
  const left = useRef<HTMLElement>(null);
  const deadline = store.room.value!.readyDeadline;
  useEffect(() => {
    if (!deadline) return undefined;
    const tick = () => { if (left.current) left.current.textContent = `${Math.max(0, Math.ceil((deadline - store.clock.serverNow()) / 1000))}s`; };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [deadline]);
  const mine = seats.find((u) => u?.userId === me.value?.userId);
  if (!mine || !seats[0] || !seats[1]) return null;
  return (
    <div class="v2-box">
      {mine.ready ? <p>{t('start_modal.waiting')}</p> : <button type="button" class="pbtn pbtn--primary" data-testid="ready" onClick={store.ready}>{t('start_modal.btn_start')}</button>}
      {deadline && <p>{t('start_modal.countdown_label')} <b ref={left} /></p>}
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
        if (o.from === me.value?.userId) return <p key={kind} class="v2-box">{t(`game.${kind}_waiting`)}</p>;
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

export default function Room() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => store.mountBoard(host.current!), []);
  const r = store.room.value;
  const g = store.game.value;
  const player = !!g?.players.some((p) => p.userId === me.value?.userId);
  const live = !!g && g.status !== 'finished';
  const seats = ([1, 2] as const).map((s) => r?.users.find((u) => u.slot === s));
  const winner = g?.result && g.players.find((p) => p.userId === g.result!.winner);
  return (
    <main class="v2-room" data-status={g?.status ?? 'none'} data-controlling={String(store.controlling.value)}>
      <div ref={host} class="v2-board" />
      <aside class="v2-rail">
        {!r && <p role="status">{t('room.entering')}</p>}
        {r && <>
          <header class="v2-row"><b data-testid="room-id">{r.roomId}</b>
            <button type="button" class="pbtn" data-testid="leave" onClick={() => { if (!(live && player && store.controlling.value) || confirm(t('room.confirm_leave'))) store.leaveRoom(); }}>{t('nav.leave')}</button>
          </header>
          <Seat slot={1} user={seats[0]} />
          <Seat slot={2} user={seats[1]} />
          {g?.opening && live && <p class="v2-box">{t('v2.not_ported')} <a href={`/room.html?id=${encodeURIComponent(r.roomId)}`}>{t('v2.open_v1')}</a></p>}
          {live && player && !store.controlling.value && (
            <div class="v2-box" role="alert"><p>{t('room.view_only_tab')}</p>
              <button type="button" class="pbtn pbtn--primary" data-testid="take-control" onClick={store.takeControl}>{t('room.btn_play_here')}</button></div>
          )}
          {g?.status === 'ongoing' && player && <Offers canAnswer={store.controlling.value} />}
          {live && player && store.controlling.value && (
            <button type="button" class="pbtn" data-testid="resign" onClick={() => { if (confirm(t('game.confirm_resign'))) store.resign(); }}>{t('game.btn_resign')}</button>
          )}
          {g?.status === 'finished' && <p class="v2-box" data-testid="result">{winner ? t('v2.win', { name: winner.displayName }) : t('v2.draw')}</p>}
          {!live && <StartBox seats={seats} />}
          {g?.status === 'finished' && <EnginePanel gameId={g.gameId} boardSize={store.currentGame()?.boardSize ?? 17} />}
          <ul class="v2-log" aria-live="polite">{store.log.value.map((line, i) => <li key={i}>{line}</li>)}</ul>
        </>}
      </aside>
    </main>
  );
}
