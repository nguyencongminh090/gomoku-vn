/** #609: in a room the system Back button must not leave it; the room's own controls still do. */
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { lockBack, navigate, roomPath, route, startRouter } from '../src/router';

const traverse = (delta: number) => new Promise<void>((done) => {
  window.addEventListener('popstate', () => done(), { once: true });
  history.go(delta);
});
const where = () => location.pathname + location.search;
const ROOM = '/room?id=%23A';

/** The state of a page opened straight on the room: its entry has no app entry under it. */
const openedOnRoom = () => { navigate(roomPath('#A')); history.replaceState(null, '', ROOM); };

beforeAll(() => { vi.stubGlobal('scrollTo', () => {}); startRouter(); });
beforeEach(() => { history.pushState(null, '', '/'); navigate('/'); });

test('Back stays in the room, as often as it is pressed; navigate still leaves', async () => {
  navigate(roomPath('#A'));
  const blocked = vi.fn();
  const release = lockBack(blocked);
  await traverse(-1);
  await traverse(-1);
  expect([where(), route.value.name, blocked.mock.calls.length]).toEqual([ROOM, 'room', 2]);
  expect(navigate('/', { replace: true })).toBe(true);
  expect(route.value.name).toBe('home');
  release();
  await traverse(-1); // released: Back works again
  expect(where()).toBe('/');
});

test('a room opened from a link gets Home under it, after the first tap only', async () => {
  openedOnRoom();
  const length = history.length;
  const release = lockBack(() => {});
  expect(history.length).toBe(length);
  window.dispatchEvent(new Event('pointerup'));
  window.dispatchEvent(new Event('pointerup'));
  expect([history.length, where()]).toEqual([length + 1, ROOM]);
  await traverse(-1);
  expect(where()).toBe(ROOM);
  release();
});

test('released before any tap: no entry is added later', () => {
  openedOnRoom();
  const length = history.length;
  lockBack(() => {})();
  window.dispatchEvent(new Event('pointerup'));
  expect(history.length).toBe(length);
});
