/** home-user-card.tsx — the roster's profile card: v1 private-chat.js renderCard (#604 mimic (b)). */
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { openDm } from '../shell-store';
import { me } from '../socket';
import { Icon } from '../ui';

interface ProfileCard {
  username: string; displayName: string; avatarUrl?: string | null; isSelf?: boolean;
  friendship?: string; can?: { friend?: boolean; dm?: boolean };
  ratings?: Array<{ category: string; rating: number; provisional?: boolean; rank?: number | null }>;
  stats?: { games: number; wins: number };
}

// = private-chat.js: the roster's initials and per-person avatar hue.
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}
function hueOf(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
  return h;
}

/** Friend control; the state comes from card.friendship, the server re-checks every action. */
function FriendControls({ card, reload }: { card: ProfileCard; reload: () => void }) {
  const [pending, setPending] = useState('');
  const [failed, setFailed] = useState(false);
  const base = `/api/friends/${encodeURIComponent(card.username)}`;
  useEffect(() => { setPending(''); setFailed(false); }, [card]);
  const btn = (key: string, method: string, path = base, ghost = false) => (
    <button type="button" class={`ucard__btn${ghost ? ' ucard__btn--ghost' : ''}`} disabled={pending === key}
      onClick={async () => {
        setPending(key);
        try {
          const res = await fetch(path, { method, credentials: 'same-origin' });
          if (!res.ok) throw new Error(String(res.status));
          reload();
        } catch {
          setPending('');
          setFailed(true);
        }
      }}>{t(key)}</button>
  );
  return (
    <div class="ucard__friend">
      {card.friendship === 'friends' ? <><span class="ucard__note">{t('friends.is_friend')}</span>{btn('friends.remove', 'DELETE', base, true)}</>
        : card.friendship === 'outgoing' ? <><span class="ucard__note">{t('friends.sent')}</span>{btn('friends.cancel', 'DELETE', base, true)}</>
          : card.friendship === 'incoming' ? <>{btn('friends.accept', 'POST', `${base}/accept`)}{btn('friends.decline', 'DELETE', base, true)}</>
            : !card.can || card.can.friend ? btn('friends.add', 'POST')
              : <span class="ucard__note">{t('privacy.no_friend')}</span>}
      {failed && <span class="ucard__note ucard__note--err">{t('friends.error')}</span>}
    </div>
  );
}

export function UserCardModal({ userId, fallbackName, onClose }: { userId: string; fallbackName: string; onClose: () => void }) {
  // As v1: nothing shows until the request answers; a failed one gives the name-only card (null).
  const [card, setCard] = useState<ProfileCard | null | undefined>(undefined);
  const [rev, setRev] = useState(0);
  const actions = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/profile/card/${encodeURIComponent(userId)}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((d: ProfileCard | null) => { if (alive) setCard(d); });
    return () => { alive = false; };
  }, [userId, rev]);

  useEffect(() => { actions.current?.querySelector('button')?.focus(); }, [card]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  if (card === undefined) return null;
  const name = card?.displayName || fallbackName || userId;
  return (
    <div class="modal-overlay ucard-overlay visible" id="modal-user-card" role="dialog" aria-modal="true" aria-label={t('card.title')}
      data-testid="modal-user-card" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal ucard">
        <div class="modal__header">
          <h2 class="modal__title">{t('card.title')}</h2>
          <button type="button" class="modal__close" aria-label={t('card.close')} onClick={onClose}><Icon name="ph-bold-x" /></button>
        </div>
        <div class="modal__body ucard__body">
          <div class="ucard__who">
            <span class="online-users-list__avatar ucard__avatar" style={{ '--h': String(hueOf(userId || name)) }}>
              {card?.avatarUrl ? <img src={card.avatarUrl} alt="" /> : initials(name)}
            </span>
            <div class="ucard__names">
              <div class="ucard__name">{name}</div>
              <div class="ucard__sub">{card ? `@${card.username}` : t('nav.guest_badge')}</div>
            </div>
          </div>
          {card && (card.ratings?.length
            ? (
              <div class="ucard__ratings">
                {card.ratings.map((r) => (
                  <span key={r.category} class="ucard__chip">
                    <span class="ucard__chip-k">{t(`rankings.cat_${r.category}`)}</span>
                    <b>{r.rating}{r.provisional ? '?' : ''}</b>
                    {r.rank != null && <span class="ucard__chip-r">#{r.rank}</span>}
                  </span>
                ))}
              </div>
            )
            : <div class="ucard__note">{t('card.unrated')}</div>)}
          {card?.stats && <div class="ucard__note">{t('card.stats', { games: card.stats.games, wins: card.stats.wins })}</div>}
          <div class="ucard__actions" ref={actions}>
            {card && !card.isSelf && me.value && !me.value.isGuest && <FriendControls card={card} reload={() => setRev((n) => n + 1)} />}
            {!card || !card.can || card.can.dm
              ? (
                <button type="button" class="ucard__btn ucard__btn--primary" data-testid="ucard-dm" onClick={() => {
                  onClose();
                  void openDm(userId, { displayName: name, username: card?.username, avatarUrl: card?.avatarUrl ?? null, online: true });
                }}>{t('dm.btn')}</button>
              )
              : <span class="ucard__note">{t('privacy.no_dm')}</span>}
          </div>
          {card && <div class="ucard__hint">{t('card.dm_kept')}</div>}
        </div>
      </div>
    </div>
  );
}
