/** ChallengeDialog on the kit Modal (#640): picker -> settings -> POST /api/challenges; Escape closes. */
import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ChallengeDialog } from '../src/challenge-dialog';

const flush = () => new Promise((r) => setTimeout(r, 0));
beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; });
afterEach(() => { render(null, document.getElementById('app')!); vi.unstubAllGlobals(); });
const root = () => document.querySelector<HTMLElement>('[data-testid=challenge-dialog]')!;

test('with `to`: settings dialog is a modal form, Send posts the settings, then closes', async () => {
  const fetchMock = vi.fn(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
  const onClose = vi.fn(); const onSent = vi.fn();
  render(<ChallengeDialog to={{ username: 'ann', displayName: 'Ann' }} onSent={onSent} onClose={onClose} />, document.getElementById('app')!);
  await vi.waitFor(() => expect(root()).not.toBeNull());
  expect(root().getAttribute('role')).toBe('dialog');
  expect(root().querySelector('form.modal')).not.toBeNull();
  (document.querySelector('[data-testid=challenge-send]') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(onSent).toHaveBeenCalledWith('Ann'));
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('/api/challenges');
  expect(JSON.parse(init.body as string).to).toBe('ann');
  expect(onClose).toHaveBeenCalled();
});

test('without `to`: picker lists friends, picking one opens settings, Back returns, Escape closes', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ friends: [{ username: 'bob', displayName: 'Bob' }] }))));
  const onClose = vi.fn();
  render(<ChallengeDialog onSent={() => {}} onClose={onClose} />, document.getElementById('app')!);
  await vi.waitFor(() => expect(document.querySelector('.pchal__friend')).not.toBeNull());
  (document.querySelector('.pchal__friend') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(document.querySelector('[data-testid=challenge-send]')).not.toBeNull());
  const back = [...document.querySelectorAll<HTMLButtonElement>('.modal__actions .btn-cancel')][0]!;
  back.click();
  await vi.waitFor(() => expect(document.querySelector('.pchal__friend')).not.toBeNull());
  await flush();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(onClose).toHaveBeenCalledOnce();
});
