/** #668: leaving a page whose chunk (or CSS) is still loading shows the next page at once, not an empty shell. */
import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const gate = vi.hoisted(() => { let open!: () => void; const held = new Promise<void>((r) => { open = r; }); return { held, open }; });
vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: { getUser: () => null, setUser() {}, hasBelievedSession: () => false, logout: async () => true },
    SocketClient: { shared: () => { throw new Error('no socket'); } },
  };
});
vi.mock('../src/pages/clubs', () => ({ default: () => <main id="cl-app">clubs</main> }));
vi.mock('../src/pages/rankings', async () => { await gate.held; return { default: () => <main id="rk">rankings</main> }; });

const { App, preloadPage } = await import('../src/app');
const { navigate } = await import('../src/router');
const { setLang, t } = await import('../src/i18n');
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => { vi.stubGlobal('scrollTo', () => {}); vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}) as any); });
afterEach(() => { render(null, document.getElementById('app')!); vi.restoreAllMocks(); });

test('a page opened while another one loads is in #app at once, and stays when the other arrives', async () => {
  document.body.innerHTML = '<div id="app"></div>';
  const app = document.getElementById('app')!;
  const mains = () => [...app.querySelectorAll('main')].map((m) => m.id || m.className);
  navigate('/clubs', { replace: true });
  await Promise.all([setLang('vi'), preloadPage('clubs')]);
  render(<App />, app);
  await tick();
  document.title = 'from the server';

  navigate('/rankings');
  await tick();
  expect(mains()).toEqual(['papp']); // the fallback

  navigate('/clubs');
  await tick();
  expect(mains()).toEqual(['cl-app']);
  expect(document.title).toBe('from the server'); // rankings never showed: still the title Clubs opened with (#614)

  gate.open();
  await tick(50);
  expect(mains()).toEqual(['cl-app']);

  navigate('/rankings');
  await tick();
  expect(mains()).toEqual(['rk']);
  expect(document.title).toBe(t('rankings.title'));

  navigate('/clubs');
  await tick();
  expect(mains()).toEqual(['cl-app']);
  expect(document.title).toBe(t('clubs.title'));
});
