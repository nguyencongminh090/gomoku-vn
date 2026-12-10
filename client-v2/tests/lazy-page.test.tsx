/** #599 review 4: a page chunk that fails to load shows a reload panel instead of unmounting the app, and is retried. */
import { render } from 'preact';
import { Suspense } from 'preact/compat';
import { afterEach, expect, test, vi } from 'vitest';

vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: { getUser: () => null, setUser() {}, hasBelievedSession: () => false, logout: async () => true },
    SocketClient: { shared: () => { throw new Error('no socket'); } },
  };
});

const { lazyPage } = await import('../src/app');
const { setLang } = await import('../src/i18n');

const tick = () => new Promise((r) => setTimeout(r, 0));
const Hello = () => <p data-testid="hello">hi</p>;

afterEach(() => { render(null, document.body); document.body.innerHTML = ''; });

test('a rejected import renders the reload panel and keeps the rest of the tree', async () => {
  await setLang('en');
  const Page = lazyPage(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
  document.body.innerHTML = '<div id="app"></div>';
  const app = document.getElementById('app')!;
  render(<><nav data-testid="nav" /><Suspense fallback={<main aria-busy="true" />}><Page /></Suspense></>, app);
  await tick(); await tick();
  render(<><nav data-testid="nav" /><Suspense fallback={<main aria-busy="true" />}><Page /></Suspense></>, app);

  expect(app.querySelector('[data-testid="nav"]')).not.toBeNull();
  const panel = app.querySelector('[data-testid="page-load-failed"]')!;
  expect(panel.querySelector('[role="alert"] h1')!.textContent).toBe('This page could not be loaded');

  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, reload });
  (panel.querySelector('button') as HTMLButtonElement).click();
  expect(reload).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});

test('preload() never rejects and calls load() again after a failure', async () => {
  const load = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ default: Hello });
  const Page = lazyPage(load);
  await expect(Page.preload()).resolves.toBeUndefined();
  await Page.preload();
  expect(load).toHaveBeenCalledTimes(2);

  document.body.innerHTML = '<div id="app"></div>';
  render(<Suspense fallback={null}><Page /></Suspense>, document.getElementById('app')!);
  expect(document.querySelector('[data-testid="hello"]')).not.toBeNull();
  expect(document.querySelector('[data-testid="page-load-failed"]')).toBeNull();
});

test('after going to another page and back, the failed page is loaded again', async () => {
  const load = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ default: Hello });
  const Page = lazyPage(load);
  const Other = () => <p data-testid="other">other</p>;
  document.body.innerHTML = '<div id="app"></div>';
  const app = document.getElementById('app')!;
  const show = (P: () => any) => render(<Suspense fallback={null}><P /></Suspense>, app);

  show(Page);
  await tick(); await tick();
  show(Page); // a re-render (a signal changed) keeps the panel and does not retry
  await tick();
  expect(app.querySelector('[data-testid="page-load-failed"]')).not.toBeNull();
  expect(load).toHaveBeenCalledOnce();

  show(Other);
  await tick();
  show(Page);
  await tick(); await tick();
  expect(load).toHaveBeenCalledTimes(2);
  expect(app.querySelector('[data-testid="hello"]')).not.toBeNull();
});

test('a loaded page is not loaded twice', async () => {
  const load = vi.fn().mockResolvedValue({ default: Hello });
  const Page = lazyPage(load);
  await Page.preload();
  await Page.preload();
  expect(load).toHaveBeenCalledOnce();
});
