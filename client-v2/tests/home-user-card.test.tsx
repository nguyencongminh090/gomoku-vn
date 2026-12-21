/** #604 (b): the roster's profile card = v1 private-chat.js renderCard. */
import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { UserCardModal } from '../src/pages/home-user-card';
import { me } from '../src/socket';

const answer = (card: unknown) => vi.fn(async () => ({ ok: !!card, json: async () => card }) as Response);
const text = () => document.querySelector('#modal-user-card')?.textContent ?? '';
const show = (onClose = () => {}) => render(<UserCardModal userId="u2" fallbackName="Bob Lee" onClose={onClose} />, document.getElementById('app')!);

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  me.value = { userId: 'u1', displayName: 'Alice', isGuest: false };
});
afterEach(() => { render(null, document.getElementById('app')!); vi.unstubAllGlobals(); });

test('a failed request gives the name-only card: default avatar, guest tag, message button; Escape closes', async () => {
  vi.stubGlobal('fetch', answer(null));
  const onClose = vi.fn();
  show(onClose);
  await vi.waitFor(() => expect(text()).toContain('Bob Lee'));
  expect(document.querySelector('.ucard__avatar')!.textContent?.trim()).toBe('');
  expect(document.querySelector('.ucard__avatar img')?.getAttribute('src')).toContain('player-default');
  expect(document.querySelector('.ucard__friend')).toBeNull();
  expect(document.querySelector('.ucard__hint')).toBeNull();
  await vi.waitFor(() => expect(document.activeElement).toBe(document.querySelector('[data-testid=ucard-dm]')));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(onClose).toHaveBeenCalled();
});

test('friend request: POST, then the card reloads with the new state; unrated and DM-closed notes', async () => {
  let friendship = 'none';
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { friendship = 'outgoing'; return { ok: true, json: async () => ({}) } as Response; }
    return { ok: true, json: async () => ({ username: 'bob', displayName: 'Bob', friendship, ratings: [], can: { friend: true, dm: false } }) } as Response;
  });
  vi.stubGlobal('fetch', fetch);
  show();
  await vi.waitFor(() => expect(document.querySelector('.ucard__friend button')).not.toBeNull());
  expect(document.querySelector('[data-testid=ucard-dm]')).toBeNull();
  expect(document.querySelectorAll('.ucard__body > .ucard__note')).toHaveLength(1); // unrated
  (document.querySelector('.ucard__friend button') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(document.querySelector('.ucard__friend .ucard__btn--ghost')).not.toBeNull());
  expect(fetch).toHaveBeenCalledWith('/api/friends/bob', { method: 'POST', credentials: 'same-origin' });
  expect((document.querySelector('.ucard__friend button') as HTMLButtonElement).disabled).toBe(false);
});
