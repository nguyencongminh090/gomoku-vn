/**
 * shell-ui.tsx — persistent shell chrome: notification bell + panel, DM drawer, and incoming challenge/invite toasts.
 * Mounted once in App() so all routes share one bell, one DM drawer, and one toast stack without teardown.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { challengeTerms } from './challenge-terms';
import { t } from './i18n';
import { href, navigate } from './router';
import {
  actionState, answerChallenge, answerRoomInvite, dismissToast, checkDmPresence, dmActivePeer, dmError, dmOpen, dmThreads, dmUnread,
  markNotifRead, notifOpen, notifTarget, notifText, notifUnread, notifications, openDm, panelNotifs, sendDm, toggleDmDrawer,
  toggleNotifPanel, toasts, warmDmProfanity, type NotifItem,
} from './shell-store';
import PresenceViewModule from '@shared/js/presence-view.js';
import { me } from './socket';
import { Avatar, Button, Icon } from './ui';

/** A room invite with its Accept / Decline, in the bell and in Social's #notifs. Not a link: buttons cannot nest in one. */
export function RoomInviteRow({ n }: { n: NotifItem }) {
  const id = n.payload!.inviteId!;
  const st = actionState.value[`invite:${id}`] ?? {};
  return (
    <div class={`pbell__item pbell__item--invite${n.read ? '' : ' is-unread'}`} data-testid="notif-invite">
      <span>{notifText(n)}</span>
      <div class="pbell__acts">
        {st.gone
          ? <span class="pbell__err">{t('notif.room_gone')}</span>
          : <>
              <Button variant="primary" class="pbell__act" disabled={!!st.busy}
                onClick={() => void answerRoomInvite(id, true, n.id)}>{t('notif.room_accept')}</Button>
              <Button class="pbell__act" disabled={!!st.busy}
                onClick={() => void answerRoomInvite(id, false, n.id)}>{t('notif.room_decline')}</Button>
              {st.err && <span class="pbell__err" role="status">{st.err}</span>}
            </>}
      </div>
    </div>
  );
}

function NotifRow({ n }: { n: NotifItem }) {
  const p = n.payload ?? {};
  if (n.type === 'room_invite' && p.inviteId) return <RoomInviteRow n={n} />;
  if (n.type === 'challenge' && p.challengeId) {
    const st = actionState.value[`challenge:${p.challengeId}`] ?? {};
    return (
      <div class={`pbell__item pbell__item--invite${n.read ? '' : ' is-unread'}`} data-testid="notif-challenge">
        <span>{notifText(n)}</span>
        {/* Accept sits below, so every term is here, wrapping: no ellipsis (#698, #713). */}
        <div data-testid="notif-challenge-terms">{challengeTerms(p)}</div>
        <div class="pbell__acts">
          {st.gone
            ? <span class="pbell__err">{t('v2.challenge_gone')}</span>
            : <>
                <Button variant="primary" class="pbell__act" disabled={!!st.busy}
                  onClick={() => void answerChallenge(p.challengeId!, true, n.id)}>{t('v2.challenge_accept')}</Button>
                <Button class="pbell__act" disabled={!!st.busy}
                  onClick={() => void answerChallenge(p.challengeId!, false, n.id)}>{t('v2.challenge_decline')}</Button>
                {st.err && <span class="pbell__err" role="status">{st.err}</span>}
              </>}
        </div>
      </div>
    );
  }
  if (n.type === 'dm' && p.from?.userId) {
    return (
      <button type="button" class={`pbell__item v2-bell-btn${n.read ? '' : ' is-unread'}`} onClick={() => {
        if (!n.read) void markNotifRead(n.id);
        void openDm(p.from!.userId!, { displayName: p.from!.displayName, username: p.from!.username, frameTier: p.from!.frameTier, avatarUrl: p.from!.avatarUrl });
      }}>{notifText(n)}</button>
    );
  }
  const target = notifTarget(n);
  const inApp = target.startsWith('/room?');
  return (
    <a class={`pbell__item${n.read ? '' : ' is-unread'}`} href={inApp ? href(target) : target} onClick={(e) => {
      if (!n.read) void markNotifRead(n.id);
      if (inApp) { e.preventDefault(); notifOpen.value = false; navigate(target); }
    }}>{notifText(n)}</a>
  );
}

/** Nav controls for signed-in users: DM drawer button (all signed-in) + Notification bell (members). */
export function ShellNavActions() {
  const user = me.value;
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifOpen.value && bellRef.current && !bellRef.current.contains(e.target as Node)) notifOpen.value = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (notifOpen.value) notifOpen.value = false;
      else if (dmOpen.value) dmOpen.value = false;
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
      notifOpen.value = false; // the panel goes with the nav (room, match, login): no toast may stay hidden for it (#716)
    };
  }, []);

  if (!user) return null;
  const member = !user.isGuest;
  const dUnread = dmUnread.value;
  const nUnread = notifUnread.value;
  const items = notifications.value;

  return (
    <>
      <button type="button" class="pnav__mode pbell__btn pchat__btn" data-testid="dm-toggle" aria-expanded={dmOpen.value}
        aria-label={t('v2.dm_title') + (dUnread ? ` (${dUnread})` : '')} onClick={() => toggleDmDrawer()}>
        <Icon name="ph-regular-chat-circle" />
        {dUnread > 0 && <span class="pbell__badge" data-testid="dm-badge">{dUnread > 99 ? '99+' : dUnread}</span>}
      </button>
      {member && (
        <div class="pbell" ref={bellRef}>
          <button type="button" class="pnav__mode pbell__btn" data-testid="notif-bell" aria-haspopup="true" aria-expanded={notifOpen.value}
            aria-label={t('notif.title') + (nUnread ? ` (${nUnread})` : '')}
            onClick={(e) => { e.stopPropagation(); toggleNotifPanel(); }}>
            <Icon name="ph-regular-bell" />
            {nUnread > 0 && <span class="pbell__badge" data-testid="notif-badge">{nUnread > 99 ? '99+' : nUnread}</span>}
          </button>
          {notifOpen.value && (
            <div class="pbell__panel" data-testid="notif-panel">
              <div class="pbell__head">
                <b>{t('notif.title')}</b>
                <button type="button" class="pbell__link" disabled={nUnread === 0 && items.every((n) => n.read)} onClick={() => void markNotifRead(null)}>{t('notif.read_all')}</button>
              </div>
              {items.length === 0
                ? <p class="pbell__empty">{t('notif.empty')}</p>
                : panelNotifs.value.map((n) => <NotifRow key={n.id} n={n} />)}
              <a class="pbell__all" href="/social.html#notifs">{t('notif.open_social')}</a>
            </div>
          )}
        </div>
      )}
    </>
  );
}

const PRESENCE_RECHECK_MS = 20000;
// UMD: CJS exports in a bundle, else window.PresenceView.
type PresenceApi = { describe(st: unknown): { key: string; tone: string; glyph: string } };
const PV = ((PresenceViewModule as unknown as PresenceApi | undefined)?.describe ? PresenceViewModule : (window as any).PresenceView) as PresenceApi;

/** Persistent global DM drawer (slides over from the right, stays mounted across routes). */
export function DmDrawer() {
  const [draft, setDraft] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const peerId = dmActivePeer.value;
  const threads = dmThreads.value;
  const active = peerId ? threads[peerId] : null;
  const msgCount = active?.messages.length ?? 0;

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [peerId, msgCount, dmOpen.value]);

  const open = dmOpen.value;
  useEffect(() => {
    if (!open || !peerId) return;
    const check = () => { if (!document.hidden) checkDmPresence(peerId); };
    check();
    const timer = setInterval(check, PRESENCE_RECHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [open, peerId]);

  if (!dmOpen.value || !me.value) return null;
  const sorted = Object.values(threads).sort((a, b) => b.lastAt - a.lastAt);
  // Unknown yet (no answer, no message) shows nothing rather than "offline".
  const st = active?.st ?? (active?.online === undefined ? undefined : { c: active.online ? 'on' : 'off' });
  const status = st && PV.describe(st);

  return (
    <div class="v2-dm" role="dialog" aria-label={t('v2.dm_title')} data-testid="dm-drawer">
      <header class="v2-dm__head">
        {active
          ? <Button class="v2-dm__back" onClick={() => { dmActivePeer.value = null; dmError.value = ''; }} icon="arrow-left">{t('v2.dm_back')}</Button>
          : <b>{t('v2.dm_title')}</b>}
        {active && (
          <span class="v2-dm__who">
            <span class="v2-dm__peer">{active.displayName}</span>
            {status && (
              <span class="v2-dm__status">
                <span class={`pres-dot pres-dot--${status.tone} pres-dot--${status.glyph}`} aria-hidden="true" />
                <span class="v2-dm__status-text">{t(status.key)}</span>
              </span>
            )}
          </span>
        )}
        <Button class="v2-dm__close" aria-label={t('common.close_x')} onClick={() => toggleDmDrawer(false)}>×</Button>
      </header>
      {!active ? (
        <div class="v2-dm__list">
          {sorted.length === 0
            ? <p class="muted small v2-dm__empty">{t('v2.dm_empty')}</p>
            : sorted.map((th) => (
                <button key={th.userId} type="button" class={`v2-dm__row${th.unread ? ' is-unread' : ''}`}
                  data-testid={`dm-thread-${th.userId}`}
                  onClick={() => void openDm(th.userId)}>
                  <Avatar frameTier={th.frameTier} url={th.avatarUrl ?? null} name={th.displayName} small />
                  <span class="v2-dm__row-body">
                    <b>{th.displayName}</b>
                    <small>{th.lastPreview || (th.username ? `@${th.username}` : '')}</small>
                  </span>
                  {th.unread > 0 && <span class="pbell__badge v2-dm__row-badge">{th.unread}</span>}
                </button>
              ))}
        </div>
      ) : (
        <>
          <div class="v2-dm__log" ref={logRef} data-testid="dm-log">
            {active.messages.map((m) => (
              <div key={m.id} class={`v2-dm__msg${m.mine ? ' is-self' : ''}`}>
                <span>{m.text}</span>
              </div>
            ))}
          </div>
          {dmError.value && <p class="v2-error small v2-dm__err" role="alert">{dmError.value}</p>}
          {active.online === false && me.value.isGuest && <p class="muted small v2-dm__err">{t('private_chat.status_offline')}</p>}
          <form class="v2-dm__form" onSubmit={(e) => {
            e.preventDefault();
            if (sendDm(active.userId, draft)) setDraft('');
          }}>
            <input type="text" maxLength={500} value={draft} placeholder={t('private_chat.ph_input')}
              aria-label={t('private_chat.ph_input')} onFocus={warmDmProfanity}
              onInput={(e) => setDraft(e.currentTarget.value)} />
            <Button type="submit" variant="primary" disabled={!draft.trim()}>{t('private_chat.btn_send')}</Button>
          </form>
        </>
      )}
    </div>
  );
}

/** Global toast stack: incoming challenge/invite action toasts + DM/info toasts (reaches all tabs). */
export function ToastStack() {
  // A toast with a row in the open panel would sit on top of that row (#716). It stays alive, only undrawn.
  const inPanel = new Set(notifOpen.value ? panelNotifs.value.map((n) => n.id) : []);
  const list = toasts.value.filter((x) => x.notifId === undefined || !inPanel.has(x.notifId));
  // The rest has no row to replace it (a DM, a local info toast): the stack moves off the panel instead (#719, app.css).
  const ref = useRef<HTMLDivElement>(null);
  const newest = list[list.length - 1]?.id;
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; // on a phone the moved stack is capped
  }, [newest, notifOpen.value]);
  if (!list.length) return null;
  return (
    <div ref={ref} class={`v2-toasts${notifOpen.value ? ' v2-toasts--bell' : ''}`} aria-live="polite" data-testid="toast-stack">
      {list.map((item) => {
        const busy = item.inviteId
          ? !!actionState.value[`invite:${item.inviteId}`]?.busy
          : item.challengeId ? !!actionState.value[`challenge:${item.challengeId}`]?.busy : false;
        return (
          <div key={item.id} class={`v2-toast v2-toast--${item.kind}`} role="status" data-testid={`toast-${item.kind}`}>
            <div class="v2-toast__body">
              <p class="v2-toast__text">{item.text}</p>
              {item.sub && <p class="v2-toast__sub">{item.sub}</p>}
              {item.kind === 'room_invite' && item.inviteId && (
                <div class="v2-toast__acts">
                  <Button variant="primary" disabled={busy}
                    onClick={() => void answerRoomInvite(item.inviteId!, true, item.notifId)}>{t('notif.room_accept')}</Button>
                  <Button disabled={busy}
                    onClick={() => void answerRoomInvite(item.inviteId!, false, item.notifId)}>{t('notif.room_decline')}</Button>
                </div>
              )}
              {item.kind === 'challenge' && item.challengeId && (
                <div class="v2-toast__acts">
                  <Button variant="primary" disabled={busy}
                    onClick={() => void answerChallenge(item.challengeId!, true, item.notifId)}>{t('v2.challenge_accept')}</Button>
                  <Button disabled={busy}
                    onClick={() => void answerChallenge(item.challengeId!, false, item.notifId)}>{t('v2.challenge_decline')}</Button>
                </div>
              )}
              {item.kind === 'dm' && item.peerId && (
                <div class="v2-toast__acts">
                  <Button variant="primary" onClick={() => {
                    dismissToast(item.id);
                    void openDm(item.peerId!, { displayName: item.peerName });
                  }}>{t('v2.dm_open')}</Button>
                </div>
              )}
            </div>
            <button type="button" class="v2-toast__x" aria-label={t('common.close_x')} onClick={() => dismissToast(item.id)}>×</button>
          </div>
        );
      })}
    </div>
  );
}
