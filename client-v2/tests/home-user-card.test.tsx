/** #604 (b): the roster's profile card = v1 private-chat.js renderCard. */
import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { UserCardModal } from '../src/pages/home-user-card';
import { me } from '../src/socket';
import { t } from '../src/i18n';
import * as shell from '../src/shell-store';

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

// ── #672: v1 user-card (B220) ───────────────────────────────────────────────

const BOB = { username: 'bob', displayName: 'Bob', friendship: 'none', can: { dm: true, friend: true },
  ratings: [{ category: 'caro', rating: 1500, rank: 7, provisional: false }], stats: { games: 10, wins: 4 } };
const friendButtons = () => [...document.querySelectorAll('.ucard__friend button')].map((b) => b.textContent);

test('name, rating chip with rank, and stats; names are text, never markup', async () => {
  vi.stubGlobal('fetch', answer({ ...BOB, displayName: '<img src=x onerror=alert(1)>' }));
  show();
  await vi.waitFor(() => expect(document.querySelector('.ucard__name')).not.toBeNull());
  expect(document.querySelector('.ucard__name')!.textContent).toBe('<img src=x onerror=alert(1)>');
  expect(document.querySelector('.ucard__name img')).toBeNull();
  expect(document.querySelector('.ucard__sub')!.textContent).toBe('@bob');
  expect(document.querySelector('.ucard__chip')!.textContent).toMatch(/1500#7/);
  expect(text()).toContain(t('card.stats', { games: 10, wins: 4 }));
});

test.each([
  ['friends', ['friends.remove']],
  ['incoming', ['friends.accept', 'friends.decline']],
  ['outgoing', ['friends.cancel']],
])('friendship=%s shows its buttons', async (friendship, keys) => {
  vi.stubGlobal('fetch', answer({ ...BOB, friendship }));
  show();
  await vi.waitFor(() => expect(friendButtons()).toEqual(keys.map((k) => t(k))));
});

test('no friend permission shows a note; a guest viewer gets no friend control', async () => {
  vi.stubGlobal('fetch', answer({ ...BOB, can: { dm: true, friend: false } }));
  show();
  await vi.waitFor(() => expect(text()).toContain(t('privacy.no_friend')));
  expect(friendButtons()).toEqual([]);
  render(null, document.getElementById('app')!);
  me.value = { userId: 'g1', displayName: 'G', isGuest: true };
  show();
  await vi.waitFor(() => expect(document.querySelector('[data-testid=ucard-dm]')).not.toBeNull());
  expect(document.querySelector('.ucard__friend')).toBeNull();
});

test('Message closes the card and opens that player’s thread', async () => {
  vi.stubGlobal('fetch', answer(BOB));
  const openDm = vi.spyOn(shell, 'openDm').mockResolvedValue(undefined as never);
  const onClose = vi.fn();
  show(onClose);
  await vi.waitFor(() => expect(document.querySelector('[data-testid=ucard-dm]')).not.toBeNull());
  (document.querySelector('[data-testid=ucard-dm]') as HTMLButtonElement).click();
  expect(onClose).toHaveBeenCalled();
  expect(openDm).toHaveBeenCalledWith('u2', expect.objectContaining({ displayName: 'Bob', username: 'bob' }));
  openDm.mockRestore();
});

// v1 asked for desktop-notification permission here and on the first send (B159/B220).
test.each([['default', 1], ['granted', 0], ['denied', 0]])('#695: Message asks for desktop-notification permission only while it is still "default" (%s)', async (permission, asked) => {
  const request = vi.fn(async () => 'granted');
  vi.stubGlobal('Notification', Object.assign(function N() {}, { permission, requestPermission: request }));
  vi.stubGlobal('fetch', answer(BOB));
  const openDm = vi.spyOn(shell, 'openDm').mockResolvedValue(undefined as never);
  show();
  await vi.waitFor(() => expect(document.querySelector('[data-testid=ucard-dm]')).not.toBeNull());
  expect(request).not.toHaveBeenCalled(); // never on load
  (document.querySelector('[data-testid=ucard-dm]') as HTMLButtonElement).click();
  expect(openDm).toHaveBeenCalledTimes(1);
  openDm.mockRestore();
  expect(request).toHaveBeenCalledTimes(asked);
});
