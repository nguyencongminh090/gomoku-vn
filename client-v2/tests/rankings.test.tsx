import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { raw } from './css-sheets';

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
const { lang, t } = await import('../src/i18n');
const { Avatar } = await import('../src/ui');
const { default: Rankings, readQuery, queryPath } = await import('../src/pages/rankings');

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
  vi.useFakeTimers({ now: 1_000_000 });
  vi.stubGlobal('scrollTo', () => {});
  document.body.innerHTML = '<div id="app"></div>';
  me.value = null;
});

afterEach(async () => {
  render(null, document.getElementById('app')!);
  await flush();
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

test('Rankings table wrapper has id="rk-wrap" for platform mobile CSS', async () => {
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

test('Rankings uses one frame for the global tier regardless of displayed position in every list', async () => {
  me.value = { userId: 'u2', displayName: 'Bob', isGuest: false };
  const tiers = [10, 1, 3, 3, 3, 10, 10, 30, 30, undefined];
  const players = [1, 2, 3, 4, 10, 11, 100, 101, 500, 501].map((rank, i) => player(rank, { frameTier: tiers[i] }));
  players.push(player(502, { rank: null }), player(503, { rank: undefined }), player(504, { rank: 10, provisional: true, frameTier: 1 }));
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({
    players, nearby: players.slice(0, 3), movers: [players[7], players[5]],
    pagination: { total: players.length, totalPages: 1 },
  }) } as Response);
  navigate('/rankings');
  render(<Rankings />, document.getElementById('app')!);
  await vi.advanceTimersByTimeAsync(150);

  const frames = (selector: string) => [...document.querySelectorAll(selector + ' .pav')].map(av =>
    [...av.classList].filter(c => c.startsWith('rk-frame--') || c.startsWith('rank-frame')));
  expect(frames('#rk-pod')).toEqual([['rk-frame--10'], ['rk-frame--1'], ['rk-frame--3']]);
  expect(frames('#rk-wrap')).toEqual([
    ['rk-frame--3'], ['rk-frame--3'], ['rk-frame--10'], ['rk-frame--10'],
    ['rk-frame--30'], ['rk-frame--30'], [], [], [], ['rk-frame--1'],
  ]);
  expect(frames('.rk-rivals')).toEqual([['rk-frame--10'], ['rk-frame--3']]);
  expect(frames('.rk-week')).toEqual([['rk-frame--30'], ['rk-frame--10']]);
  expect(document.querySelector('#rk-pod img')?.getAttribute('src')).toBe('/api/profile/avatar/u1.webp?v=1');
});

test('search input debounces fetch and history.pushState by 250 ms', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      category: 'freestyle', scope: 'all', minGames: 5,
      players: [player(1)], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
    }),
  } as any);
  const pushSpy = vi.spyOn(history, 'pushState');

  navigate('/rankings');
  render(<Rankings />, document.getElementById('app')!);
  await flush();
  fetchSpy.mockClear();
  pushSpy.mockClear();

  const input = document.querySelector('input[type=search]') as HTMLInputElement;
  for (const val of ['a', 'al', 'ali']) {
    input.value = val;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(100);
  }
  // Still inside the 250 ms debounce window after the last keystroke.
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(pushSpy).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(170);
  expect(pushSpy).toHaveBeenCalledTimes(1);
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(fetchSpy.mock.calls[0]![0]).toBe('/api/rankings?category=freestyle&q=ali&context=1');
});

test('signed-out visitor opening ?scope=friends falls back to scope=all and selects all', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      category: 'freestyle', scope: 'all', minGames: 5,
      players: [player(1)], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
    }),
  } as any);

  navigate('/rankings?scope=friends');
  render(<Rankings />, document.getElementById('app')!);
  await flush();

  expect(fetchSpy.mock.calls.map(([u]) => u)).toEqual(['/api/rankings?category=freestyle&context=1']);
  const scope = document.querySelector<HTMLSelectElement>('#rk-scope')!;
  expect(Array.from(scope.options, o => o.value)).toEqual(['all', 'vn']);
  expect(scope.value).toBe('all');
});

test('clubless member opening ?scope=club clamps to scope=all after /api/clubs/mine settles', async () => {
  me.value = { userId: 'u1', displayName: 'Alice', isGuest: false };
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
    const s = String(url);
    if (s === '/api/rankings/me') return { ok: true, json: async () => ({ userId: 'u1', minGames: 5, ratings: {} }) } as any;
    if (s === '/api/clubs/mine') return { ok: true, json: async () => ({ clubs: [] }) } as any;
    return {
      ok: true,
      json: async () => ({
        category: 'freestyle', scope: 'all', minGames: 5,
        players: [player(1)], pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
      }),
    } as any;
  });

  navigate('/rankings?scope=club');
  render(<Rankings />, document.getElementById('app')!);
  await flush();
  await flush();

  const rankingCalls = fetchSpy.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/api/rankings?'));
  expect(rankingCalls).toEqual(['/api/rankings?category=freestyle&context=1']);
  expect(document.querySelector<HTMLSelectElement>('#rk-scope')!.value).toBe('all');
});

test('Flag caches Intl.DisplayNames per language instead of constructing per row', async () => {
  const { lang } = await import('../src/i18n');
  lang.value = 'en';
  const RealDisplayNames = Intl.DisplayNames;
  let constructed = 0;
  class CountingDisplayNames extends RealDisplayNames {
    constructor(locales: Intl.LocalesArgument, options: Intl.DisplayNamesOptions) {
      super(locales, options);
      constructed++;
    }
  }
  vi.stubGlobal('Intl', { ...Intl, DisplayNames: CountingDisplayNames });

  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    json: async () => ({
      category: 'freestyle', scope: 'all', minGames: 5,
      players: [player(1, { country: 'VN' }), player(2, { country: 'US' }), player(3, { country: 'JP' }), player(4, { country: 'KR' }), player(5, { country: 'DE' })],
      pagination: { page: 1, limit: 50, total: 5, totalPages: 1 },
    }),
  } as any);

  navigate('/rankings');
  render(<Rankings />, document.getElementById('app')!);
  await flush();

  expect(document.querySelectorAll('.rk-flag')).toHaveLength(5);
  expect(constructed).toBe(1);
  vi.unstubAllGlobals();
  lang.value = 'vi';
});

test.each(['all', 'vn', 'friends', 'club'] as const)('query round trip for %s and old links', scope => {
  const query = { category: 'renju' as const, scope, page: 3, q: 'Minh & An' };
  expect(readQuery(new URL(queryPath(query), location.href).searchParams)).toEqual(query);
  expect(readQuery(new URLSearchParams('scope=bad&page=-1'))).toEqual({ category: 'freestyle', scope: 'all', page: 1, q: '' });
});

test('viewer, adjacent rivals and movers stay visible during a search, without an intro or rolling digits', async () => {
  const { setLang } = await import('../src/i18n');
  await setLang('en');
  me.value = { userId: 'u12', displayName: 'Alice', isGuest: false };
  const nearby = [player(11, { canChallenge: true }), player(12), player(13)];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url => ({
    ok: true, json: async () => String(url).includes('/clubs/') ? { clubs: [{}] } : {
      category: 'caro', scope: 'vn', q: 'Al', minGames: 1,
      players: [player(1)], nearby, movers: [player(56, { delta7: 88 })],
      pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
    },
  }) as Response);
  navigate('/rankings?category=caro&scope=vn&q=Al');
  render(<Rankings />, document.getElementById('app')!);
  await vi.advanceTimersByTimeAsync(150);
  expect(document.querySelector('#rk-mine')?.textContent).toContain('#12');
  expect(document.querySelector('#rk-mine')?.textContent).toContain('1580');
  expect(document.querySelector('#rk-mine')?.textContent).toContain('-5');
  expect(document.querySelector('#rk-mine')?.textContent).toContain('10 points behind #11');
  expect(document.querySelectorAll('.rk-rivals li')).toHaveLength(2);
  expect(document.querySelectorAll('.rk-rivals button')).toHaveLength(1);
  expect(document.querySelector('.rk-week')?.textContent).toContain('+88');
  expect(document.querySelector('.rk-intro,.rk-dg,.rk-tick,#rk-skip,#rk-pod')).toBeNull();
  expect(document.querySelector<HTMLInputElement>('#rk-q')!.value).toBe('Al');
  const select = document.querySelector<HTMLSelectElement>('#rk-scope')!;
  expect(select.value).toBe('vn');
  select.value = 'club';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
  expect(location.search).toBe('?category=caro&scope=club&q=Al');
  document.querySelector<HTMLButtonElement>('[data-value=standard]')!.click();
  await flush();
  expect(location.search).toBe('?category=standard&scope=club&q=Al');
});

test('placement has no medal or frame and never shows a negative target across groups', async () => {
  me.value = { userId: 'u2', displayName: 'Bob', isGuest: false };
  const players = [player(1), player(2, { provisional: true, rating: 2200 })];
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({
    players, nearby: players, pagination: { total: 2, totalPages: 1 },
  }) } as Response);
  navigate('/rankings');
  render(<Rankings />, document.getElementById('app')!);
  await vi.advanceTimersByTimeAsync(150);
  expect(document.querySelectorAll('#rk-pod li')).toHaveLength(1);
  expect(document.querySelector('#rk-wrap .rk-frame, #rk-wrap .rank-frame')).toBeNull();
  expect(document.querySelector('#rk-mine .rk-badge')).not.toBeNull();
  expect(document.querySelector('.rk-goal')?.textContent).not.toMatch(/-510/);
});

// ── #672: v1 rankings-page (the v2 page is a redesign: ticker, dock and 5 s opening are gone) ──

const mine = () => [...document.querySelectorAll<HTMLSelectElement>('#rk-scope option')].map((o) => o.value);
const rowsOf = () => [...document.querySelectorAll<HTMLTableRowElement>('#rk-wrap tbody tr')];
function serve(data: object = {}, clubs: unknown[] = []) {
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any) => {
    const url = String(input);
    urls.push(url);
    if (url === '/api/clubs/mine') return Response.json({ clubs });
    return Response.json({ category: 'freestyle', scope: 'all', minGames: 5, players: [], pagination: { page: 1, limit: 50, total: 0, totalPages: 1 }, ...data });
  });
  return urls;
}
async function open(path = '/rankings') {
  navigate(path);
  render(<Rankings />, document.getElementById('app')!);
  await vi.advanceTimersByTimeAsync(150);
}

test('rows: names and clubs are text, own row marked, signed 7-day change, column order, no club → dash', async () => {
  me.value = { userId: 'u5', displayName: 'Me', isGuest: false };
  serve({ players: [player(4, { displayName: '<b>Bob</b>', delta7: 12, club: { slug: 'k-1', name: '<i>K1</i>' } }), player(5, { delta7: -5, provisional: true })] });
  await open();
  const [bob, meRow] = rowsOf() as [HTMLTableRowElement, HTMLTableRowElement];
  expect(bob.querySelector('.rk-name')!.textContent).toBe('<b>Bob</b>');
  expect(bob.querySelector('b b, i')).toBeNull();
  expect(meRow.className).toBe('is-me');
  expect(meRow.querySelector('.rk-badge')).not.toBeNull();
  expect([bob, meRow].map((r) => [r.children[3]!.textContent, r.children[3]!.firstElementChild!.className])).toEqual([['+12', 'up'], ['-5', 'dn']]);
  expect(bob.children[4]!.textContent).toBe('<i>K1</i>');
  expect(bob.children[4]!.querySelector('a')!.getAttribute('href')).toContain('/c/k-1');
  expect(meRow.children[4]!.textContent).toBe('—');
  const heads = [...document.querySelectorAll('#rk-wrap thead th')];
  expect(heads.map((h) => h.textContent)).toEqual(['#', t('rankings.col_player'), t('rankings.col_rating'), t('rankings.col_delta'), t('rankings.col_club'), t('rankings.col_games')]);
  for (const [i, cls] of [[3, 'ptbl__delta'], [4, 'ptbl__club'], [5, 'ptbl__games']] as const) {
    expect(heads[i]!.classList.contains(cls)).toBe(true);
    expect(bob.children[i]!.classList.contains(cls)).toBe(true);
  }
});

test('phone hides the 7-day, club and games columns', () => {
  expect(raw('src/shared/css/platform.css')).toMatch(/@media \(max-width: 640px\) \{\s*#rk-wrap \.ptbl__delta, #rk-wrap \.ptbl__club, #rk-wrap \.ptbl__games \{ display: none; \}/);
});

test('friends scope is for members; the club scope only for a club member; guests ask for no club', async () => {
  const guest = serve({}, [{ slug: 'k1' }]);
  await open();
  expect(mine()).toEqual(['all', 'vn']);
  expect(guest).not.toContain('/api/clubs/mine');
  render(null, document.getElementById('app')!);
  me.value = { userId: 'u1', displayName: 'Me', isGuest: false };
  vi.restoreAllMocks();
  serve({}, []);
  await open();
  expect(mine()).toEqual(['all', 'vn', 'friends']);
  render(null, document.getElementById('app')!);
  me.value = { userId: 'u2', displayName: 'Club', isGuest: false };
  vi.restoreAllMocks();
  const urls = serve({}, [{ slug: 'k1' }]);
  await open();
  expect(mine()).toEqual(['all', 'vn', 'friends', 'club']);
  const sel = document.querySelector<HTMLSelectElement>('#rk-scope')!;
  sel.value = 'club';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.advanceTimersByTimeAsync(150);
  expect(urls.at(-1)).toContain('scope=club');
  expect(location.search).toContain('scope=club');
});

test('a country is a flag named after the country; no flag when unset', async () => {
  serve({ players: [player(4, { country: 'vn' }), player(5, { country: '' })] });
  await open();
  const [a, b] = rowsOf();
  const flag = a!.querySelector('.rk-flag')!;
  expect(flag.getAttribute('role')).toBe('img');
  expect(flag.getAttribute('aria-label')).toBe(new Intl.DisplayNames([lang.value], { type: 'region' }).of('VN'));
  expect(b!.querySelector('.rk-flag')).toBeNull();
});

test('1–3 alone stand on the podium with no empty table; a search has no podium; an empty board says so', async () => {
  serve({ players: [player(1), player(2)] });
  await open();
  expect(document.querySelectorAll('#rk-pod > li')).toHaveLength(2);
  expect(document.getElementById('rk-wrap')).toBeNull();
  render(null, document.getElementById('app')!);
  vi.restoreAllMocks();
  serve({ q: 'p', players: [player(1), player(2)] });
  await open('/rankings?q=p');
  expect(document.getElementById('rk-pod')).toBeNull();
  expect(rowsOf().map((r) => r.children[0]!.textContent)).toEqual(['1', '2']);
  render(null, document.getElementById('app')!);
  vi.restoreAllMocks();
  serve();
  await open('/rankings?category=caro');
  expect(document.getElementById('rk-wrap')).toBeNull();
  expect(document.querySelector('.rk-board .pnote')!.textContent).toBe(t('rankings.empty', { min: 5 }));
});

test('no rankings.* string joins facts with a middle dot', () => {
  expect(raw('src/shared/js/i18n.js').split('\n').filter((l) => /'rankings\.[a-z_]+':.*·/.test(l))).toEqual([]);
});
