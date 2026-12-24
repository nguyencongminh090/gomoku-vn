/** ChallengeDialog on the kit Modal (#640): picker -> settings -> POST /api/challenges; Escape closes. */
import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ChallengeDialog } from '../src/challenge-dialog';
import { t } from '../src/i18n';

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

// #672, challenge-modal
const host = () => document.getElementById('app')!;
const open = async () => {
  render(<ChallengeDialog to={{ username: 'bob', displayName: 'Bob' }} onSent={() => {}} onClose={() => {}} />, host());
  await vi.waitFor(() => expect(root()).not.toBeNull());
};
/** The radio row labelled by an i18n key, and its inputs. */
const radios = (key: string) => {
  const row = [...root().querySelectorAll('.pchal__row')].find((r) => r.querySelector('.pchal__label')?.textContent === t(key))!;
  return [...row.querySelectorAll('input')];
};
const pick = async (key: string, value: string) => { radios(key).find((i) => i.value === value)!.click(); await flush(); };
const checked = (key: string) => radios(key).find((i) => i.checked)!.value;
const numbers = () => [...root().querySelectorAll<HTMLInputElement>('.pchal__num input')];
const type = async (i: number, v: string) => { const el = numbers()[i]!; el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); await flush(); };
const send = async () => { (document.querySelector('[data-testid=challenge-send]') as HTMLButtonElement).click(); await flush(); };

test('the picker lists online friends first, searches by name or username, and says why it is empty', async () => {
  const friend = (username: string, displayName: string, on: boolean) => ({ username, displayName, st: { c: on ? 'on' : 'off' } });
  const answer = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
  const names = () => [...document.querySelectorAll('.pchal__friend .prow__t')].map((e) => e.textContent);
  const note = () => root().querySelector('.pnote')!.textContent;
  const search = async (v: string) => { const el = document.querySelector<HTMLInputElement>('.pchal__search')!; el.value = v; el.dispatchEvent(new Event('input')); await flush(); };
  answer({ friends: [friend('dan', 'Dan', false), { username: 'bob', displayName: 'Bob', st: { c: 'on', k: 'play', r: 'r1' } }, friend('amy', 'Amy', false), { username: 'k9', displayName: 'Cat', st: { c: 'on', a: 1, k: 'idle' } }] });
  render(<ChallengeDialog onSent={() => {}} onClose={() => {}} />, host());
  await vi.waitFor(() => expect(names()).toEqual(['Bob', 'Amy', 'Cat', 'Dan'])); // away is not online: by name with the offline ones
  expect([...document.querySelectorAll('.pchal__friend')][1]!.textContent).toContain(t('challenge.offline'));
  const status = [...document.querySelectorAll('.pchal__friend')].map((f) => [f.querySelector('.prow__m')!.textContent, f.querySelector('.pres-dot')!.className.match(/pres-dot--\w+/g)!.join(' ')]);
  expect(status.slice(0, 3)).toEqual([[t('presence.playing'), 'pres-dot--ok pres-dot--core'], [t('challenge.offline'), 'pres-dot--off pres-dot--hollow'], [t('presence.away'), 'pres-dot--warn pres-dot--half']]);
  await search(' K9 ');
  expect(names()).toEqual(['Cat']);
  await search('zzz');
  expect([names(), note()]).toEqual([[], t('challenge.no_match')]);
  for (const [body, status, key] of [[{ friends: [] }, 200, 'social.none_friends'], [{}, 500, 'friends.error']] as const) {
    render(null, host());
    answer(body, status);
    render(<ChallengeDialog onSent={() => {}} onClose={() => {}} />, host());
    await vi.waitFor(() => expect(note()).toBe(t(key)));
  }
});

test('settings: Renju moves the board to 15 but leaves it editable; an opening needs a plain board; stake needs rated', async () => {
  await open();
  await pick('modal.board_size', '19');
  await pick('modal.win_rule', 'renju');
  expect(checked('modal.board_size')).toBe('15');
  expect(radios('modal.opening').map((i) => i.disabled)).toEqual([false, false, false, false]);
  await pick('modal.opening', 'yamaguchi');
  await pick('modal.board_size', '19');
  expect([checked('modal.board_size'), checked('modal.opening')]).toEqual(['19', 'none']);
  const special = () => radios('modal.special_rules');
  special()[0]!.click();
  await flush();
  await pick('modal.opening', 'swap2');
  expect(special().map((i) => [i.disabled, i.checked])).toEqual([[true, false], [true, false]]);
  await pick('modal.opening', 'none');
  expect(special()[0]!.disabled).toBe(false);
  expect(numbers()[1]!.disabled).toBe(true); // increment: blitz only
  await pick('modal.timer_mode', 'blitz');
  expect(numbers()[1]!.disabled).toBe(false);
  const hint = () => root().querySelector<HTMLElement>('.pchal__hint')!;
  expect(hint().hidden).toBe(true);
  await pick('challenge.stake', 'swap');
  expect(hint().hidden).toBe(false);
  await pick('modal.mode', 'friendly');
  expect([checked('challenge.stake'), radios('challenge.stake')[1]!.disabled, hint().hidden]).toEqual(['none', true, true]);
});

test('Send posts exactly what was chosen, with a custom number of games', async () => {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 201 }));
  vi.stubGlobal('fetch', fetchMock);
  await open();
  await pick('modal.board_size', '19');
  await pick('modal.win_rule', 'caro');
  await pick('modal.timer_mode', 'blitz');
  await type(0, '300');
  await type(1, '3');
  radios('modal.special_rules')[1]!.click();
  const custom = () => numbers()[2]!.closest<HTMLElement>('.pchal__num')!;
  expect(custom().hidden).toBe(true);
  await pick('challenge.games', 'custom');
  expect(custom().hidden).toBe(false);
  await type(2, '7');
  await pick('challenge.stake', 'swap');
  await send();
  expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({
    to: 'bob', games: 7, stake: 'swap',
    settings: { boardSize: 19, winningRule: 'caro', ranked: true, ruleSwap2: false, openingRule: null, ruleWall: false, rulePortal: true, timerMode: 'blitz', timerSeconds: 300, timerIncrementSeconds: 3 },
  });
});

test('a labelled modal dialog; Escape and the backdrop close it, and focus goes back to the opener', async () => {
  document.body.insertAdjacentHTML('beforeend', '<button id="opener">x</button>');
  const opener = document.getElementById('opener')!;
  for (const close of [
    () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
    () => { for (const type of ['pointerdown', 'mousedown', 'click']) root().closest('.modal-overlay')!.dispatchEvent(new MouseEvent(type, { bubbles: true })); },
  ]) {
    opener.focus();
    const onClose = vi.fn(() => render(null, host()));
    render(<ChallengeDialog to={{ username: 'bob', displayName: 'Bob' }} onSent={() => {}} onClose={onClose} />, host());
    await vi.waitFor(() => expect(root()).not.toBeNull());
    const dialog = document.querySelector('[role=dialog]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)!.textContent).toContain(t('challenge.modal_title', { name: 'Bob' }));
    await flush();
    close();
    expect(onClose).toHaveBeenCalled();
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));
  }
});
