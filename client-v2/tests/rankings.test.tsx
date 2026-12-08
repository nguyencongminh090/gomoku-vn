import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: { getUser: () => null, setUser() {}, hasBelievedSession: () => false, logout: async () => true },
    SocketClient: { shared: () => { throw new Error('no socket'); } },
  };
});

const { navigate } = await import('../src/router');
const { me } = await import('../src/socket');
const { Avatar } = await import('../src/ui');
const { default: Rankings } = await import('../src/pages/rankings');

const player = (rank: number, overrides: object = {}) => ({
  rank,
  userId: `u${rank}`,
  username: `user${rank}`,
  displayName: `Player ${rank}`,
  avatarUrl: `/api/profile/avatar/u${rank}.webp?v=1`,
  country: 'VN',
  rating: 1700 - rank * 10,
  games: 20,
  delta7: rank % 2 ? 12 : -5,
  provisional: false,
  club: null,
  ...overrides,
});

const flush = () => vi.advanceTimersByTimeAsync(20);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('scrollTo', () => {});
  document.body.innerHTML = '<div id="app"></div>';
  me.value = null;
});

afterEach(() => {
  render(null, document.getElementById('app')!);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('Avatar renders .pav img and app.css constrains .pav img with object-fit: cover', async () => {
  render(<Avatar url="/api/profile/avatar/u1.webp?v=2" name="Alice" small />, document.getElementById('app')!);
  const span = document.querySelector('span.pav.pav--sm');
  const img = span?.querySelector('img');
  expect(span).not.toBeNull();
  expect(img?.getAttribute('src')).toBe('/api/profile/avatar/u1.webp?v=2');

  const fsMod = await import(/* @vite-ignore */ `${'node:fs'}`);
  const css: string = fsMod.readFileSync('src/app.css', 'utf8');
  expect(css).toMatch(/\.pav\s+img\s*\{[^}]*width:\s*100%[^}]*height:\s*100%[^}]*object-fit:\s*cover/s);
});

test('Rankings table wrapper has id="rk-wrap" for LED-board and mobile CSS parity', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      category: 'freestyle',
      scope: 'all',
      minGames: 5,
      players: [player(1), player(2), player(3), player(4)],
      pagination: { page: 1, limit: 50, total: 4, totalPages: 1 },
    }),
  } as any);

  navigate('/rankings');
  render(<Rankings />, document.getElementById('app')!);
  await flush();

  const wrap = document.getElementById('rk-wrap');
  expect(wrap).not.toBeNull();
  expect(wrap!.classList.contains('ptbl-wrap')).toBe(true);
  expect(wrap!.querySelector('table.ptbl tbody tr')).not.toBeNull();
});
