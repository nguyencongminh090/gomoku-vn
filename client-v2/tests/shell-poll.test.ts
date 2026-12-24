/** #672 (v1 social-bell): a member's bell is polled every 60 s; its own file because the timer is started once. */
import { expect, test, vi } from 'vitest';
import { startShellStore } from '../src/shell-store';
import { me } from '../src/socket';

test('the bell is polled every 60 s while the tab is visible', async () => {
  vi.useFakeTimers();
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ items: [], unread: 0 }));
  me.value = { userId: 'u1', displayName: 'Alice', isGuest: false };
  startShellStore();
  const polls = () => fetch.mock.calls.filter(([u]) => u === '/api/notifications').length;
  await vi.advanceTimersByTimeAsync(59_000);
  expect(polls()).toBe(0);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(polls()).toBe(1);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(polls()).toBe(1);
  vi.useRealTimers();
});
