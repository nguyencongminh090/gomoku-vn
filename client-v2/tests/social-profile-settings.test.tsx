/** F593: Social, Profile and Settings pages — behaviour, routes, and the preference stores shared with v1. */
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

const { navigate, parse, route } = await import('../src/router');
const { me } = await import('../src/socket');
const { setLang } = await import('../src/i18n');
const { default: Settings } = await import('../src/pages/settings');
const { default: Profile } = await import('../src/pages/profile');
const { default: Social } = await import('../src/pages/social');

import viDict from 'virtual:i18n/vi';
const NOT_FOUND = (viDict as Record<string, string>)['profile.not_found']!;
const MEMBER = { userId: 'u1', displayName: 'Alice', isGuest: false };
const flush = () => vi.advanceTimersByTimeAsync(400);
const json = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body }) as any;
const app = () => document.getElementById('app')!;

type Handler = (url: string, init?: RequestInit) => unknown;
function mockFetch(handler: Handler) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return (handler(url, init) ?? json({}, false, 404)) as any;
  });
  return calls;
}

beforeEach(async () => {
  vi.useFakeTimers({ now: 1_000_000 });
  vi.stubGlobal('scrollTo', () => {});
  document.body.innerHTML = '<div id="app"></div>';
  history.replaceState(null, '', '/v2/');
  me.value = null;
  await setLang('vi');
});
afterEach(async () => {
  render(null, app());
  await flush();
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

// ── routes ──────────────────────────────────────────────────────────────────

test.each([
  ['/v2/social', 'social', {}], ['/en/v2/settings', 'settings', {}], ['/v2/social.html', 'social', {}], ['/v2/profile', 'profile', {}],
  ['/v2/u/some_user', 'profile', { u: 'some_user' }], ['/en/v2/u/a%20b', 'profile', { u: 'a b' }],
])('%s → %s', (path, name, query) => {
  const r = parse({ pathname: path, search: '' });
  expect(r.name).toBe(name);
  expect(Object.fromEntries(r.query)).toEqual(query);
});
test('/u/a/b and a malformed name are not profiles', () => {
  expect(parse({ pathname: '/v2/u/a/b', search: '' }).name).toBe('missing');
  expect(parse({ pathname: '/v2/u/%E0%A4%A', search: '' }).name).toBe('missing');
});

// ── settings ────────────────────────────────────────────────────────────────

const GUEST = { userId: 'g1', displayName: 'Guest', isGuest: true };

test('Settings: a visitor without a session is sent to the login page, as in v1', async () => {
  navigate('/settings');
  render(<Settings />, app());
  await flush();
  expect(route.value.name).toBe('login');
});

test('Settings (guest): no profile tab; click mode and sound go to the same keys as v1', async () => {
  me.value = GUEST;
  navigate('/settings');
  render(<Settings />, app());
  await flush();
  expect(app().querySelector('#tab-profile')).toBeNull();
  expect(app().querySelector('#tab-look')!.getAttribute('aria-selected')).toBe('true'); // first visible tab
  (app().querySelector('#tab-game') as HTMLElement).click();
  await flush();
  expect(location.hash).toBe('#game');
  const single = [...app().querySelectorAll('#p-game .pseg__opt')].find((b) => (b as HTMLElement).dataset.value === 'single') as HTMLElement;
  single.click();
  await flush();
  expect(localStorage.getItem('gomoku_click_mode')).toBe('single');
  expect(single.getAttribute('aria-pressed')).toBe('true');
});

test('Settings: language switch updates the cookie and URL prefix without a reload', async () => {
  me.value = GUEST;
  history.replaceState(null, '', '/v2/settings');
  navigate('/settings', { replace: true });
  render(<Settings />, app());
  await flush();
  const en = [...app().querySelectorAll('#p-look .pseg__opt')].find((b) => (b as HTMLElement).dataset.value === 'en') as HTMLElement;
  en.click();
  await vi.dynamicImportSettled();
  await flush();
  expect(document.cookie).toContain('play3cr_lang=en');
  expect(localStorage.getItem('play3cr_lang')).toBe('en');
  expect(location.pathname).toBe('/en/v2/settings');
  expect(app().querySelector('h1')!.textContent).toBe('Settings');
});

test('Settings: only a /room path is accepted as ?return= (no open redirect)', async () => {
  me.value = GUEST;
  for (const [ret, shown] of [['/room?id=ABC', true], ['//evil.example', false], ['https://evil.example', false], ['/room\\x', false]] as const) {
    history.replaceState(null, '', '/v2/settings');
    route.value = parse({ pathname: '/v2/settings', search: `?return=${encodeURIComponent(ret)}` });
    render(<Settings />, app());
    await flush();
    expect(!!app().querySelector('.pset__back')).toBe(shown);
    render(null, app());
  }
});

test('Settings (member): saves bio, privacy and audience in one PUT /api/profile', async () => {
  me.value = MEMBER;
  const calls = mockFetch((url, init) => {
    if (url === '/api/rankings/me') return json({ username: 'alice' });
    if (url === '/api/profile/alice') return json({ username: 'alice', displayName: 'Alice', avatarUrl: null, bio: 'hi', privacy: { country: 'VN', city: 'Hue', hideBio: true, whoCanDm: 'friends' } });
    if (url === '/api/profile' && init?.method === 'PUT') return json({ ok: true });
  });
  navigate('/settings');
  render(<Settings />, app());
  await flush();
  expect((app().querySelector('#st-bio') as HTMLTextAreaElement).value).toBe('hi');
  expect((app().querySelector('#st-city') as HTMLInputElement).value).toBe('Hue');
  expect((app().querySelector('#st-hide-bio') as HTMLInputElement).checked).toBe(true);
  const bio = app().querySelector('#st-bio') as HTMLTextAreaElement;
  bio.value = 'new bio';
  bio.dispatchEvent(new Event('input', { bubbles: true }));
  (app().querySelector('[name="whoCanFriend"][value="nobody"]') as HTMLInputElement).click();
  await flush();
  (app().querySelector('[data-testid="st-form"]') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  const put = calls.find((c) => c.init?.method === 'PUT')!;
  expect(JSON.parse(String(put.init!.body))).toMatchObject({ bio: 'new bio', country: 'VN', city: 'Hue', hideBio: true, whoCanDm: 'friends', whoCanFriend: 'nobody' });
});

// ── profile ─────────────────────────────────────────────────────────────────

const PROFILE = {
  username: 'bob', displayName: 'Bob', avatarUrl: '/api/profile/avatar/u2.webp?v=3', bio: 'caro fan', country: 'VN', city: 'Hanoi', createdAt: '2026-01-05T00:00:00Z',
  isSelf: false, friendship: 'none', can: { dm: true, challenge: true, friend: true },
  ratings: [{ category: 'caro', rating: 1500, games: 30, rank: 12, provisional: false, delta7: 8 }, { category: 'renju', rating: 1300, games: 5, rank: null, provisional: true }],
  stats: { games: 40, wins: 20, draws: 4 }, streak: { current: 2, best: 5 }, badges: ['wins_100', 'wins_1000', 'first_win'],
  opponents: [{ name: 'Carl', username: 'carl', wins: 3, losses: 1, draws: 0 }], opponentTotal: 3,
  clubs: [{ slug: 'hue', name: 'Hue', role: 'owner', members: 9, avatarUrl: null }],
};
const profileApi = (over: object = {}): Handler => (url) => {
  if (url === '/api/profile/bob') return json({ ...PROFILE, ...over });
  if (url.startsWith('/api/profile/bob/rating-history')) return json({ points: [{ rating: 1400 }, { rating: 1500 }], peak: 1500 });
};

test.each([null, '/api/profile/avatar/u2.webp?v=7'])('#659 profile fallback for %s', async (avatarUrl) => {
  mockFetch(profileApi({ avatarUrl }));
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  const image = app().querySelector<HTMLImageElement>('.pf-id .pav img')!;
  if (avatarUrl) {
    expect(image.getAttribute('src')).toBe(avatarUrl);
    image.dispatchEvent(new Event('error'));
  }
  expect(image.src).toContain('player-default');
  expect(image.parentElement!.textContent).toBe('');
  expect(app().querySelector('h1')!.textContent).toBe('Bob');
});

test.each([
  ['vi', 'Chiến thắng đầu tiên', '1.000 chiến thắng', 'Hạng nhất', 'Thắng tổng cộng ít nhất 1.000 trận xếp hạng.', 'Đang dẫn đầu'],
  ['en', 'First victory', '1,000 wins', 'No. 1', 'Win at least 1,000 rated games in total.', 'Currently ranked first'],
] as const)('#660 %s profile keeps first win and highest tiers with criteria', async (language, first, wins, leader, winHint, rankHint) => {
  await setLang(language);
  mockFetch(profileApi({ badges: ['top_10', 'wins_1000', 'wins_50', 'top_1', 'top_100', 'first_win', 'wins_500'] }));
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  expect(Array.from(app().querySelectorAll('.pf-aw b'), el => el.textContent)).toEqual([first, wins, leader]);
  const hints = app().querySelectorAll('.pf-aw small');
  expect(hints[0]!.textContent).toContain(language === 'vi' ? 'trận xếp hạng' : 'rated game');
  expect(hints[1]!.textContent).toBe(winHint);
  expect(hints[2]!.textContent).toContain(rankHint);
});

test('#660 rank remains visible without history', async () => {
  mockFetch(profileApi({ stats: null, badges: ['top_100', 'top_500'] }));
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  expect(app().querySelectorAll('.pf-aw b')).toHaveLength(1);
  expect(app().querySelector('.pf-aw b')!.textContent).toBe('Top 100');
  expect(app().querySelector('.pf-aw small')!.textContent).toContain('top 100');
});

test('#660 no empty award section', async () => {
  mockFetch(profileApi({ badges: [] }));
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  expect(app().querySelector('.pf-aw')).toBeNull();
  expect(app().textContent).not.toContain(viDict['profile.awards']);
});

test('Profile: CV sheet shows rating, stats, hidden lower badge tier, clubs and the same avatar URL as v1', async () => {
  mockFetch(profileApi());
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  expect(app().querySelector('h1')!.textContent).toBe('Bob');
  expect(app().querySelector('.pf-id .pav img')!.getAttribute('src')).toBe('/api/profile/avatar/u2.webp?v=3');
  expect(app().querySelector('.pf-skills')!.textContent).toContain('1500');
  expect(app().querySelector('.pf-skills')!.textContent).toContain('1300?'); // provisional marker
  expect(app().querySelectorAll('.pbadge').length).toBe(2); // wins_100 is superseded by wins_1000
  expect(app().querySelector('.pf-club__av')!.textContent).toBe('HU');
  expect(app().querySelector('.pf-club__n')!.textContent).toBe('Hue');
  expect(app().querySelector('.pchart polyline')).not.toBeNull();
  expect(document.title).toContain('Bob');
});

test('Profile (#630): avatar frame follows the main rule — settled gets a tier, placement and unranked get none', async () => {
  const frame = async (ratings: object[]) => {
    render(null, app());
    mockFetch(profileApi({ ratings }));
    navigate('/u/bob');
    render(<Profile />, app());
    await flush();
    return app().querySelector('.pf-id .pav')!.className;
  };
  expect(await frame([{ category: 'caro', rating: 1500, games: 30, rank: 12, provisional: false }])).toContain('rank-frame--100');
  expect(await frame([{ category: 'caro', rating: 1500, games: 30, rank: 2, provisional: true }])).not.toContain('rank-frame');
  expect(await frame([{ category: 'caro', rating: 1500, games: 3, rank: null, provisional: false }])).not.toContain('rank-frame');
  expect(await frame([])).not.toContain('rank-frame');
});

test('Profile: friend actions use the friends API and refresh the state', async () => {
  let friendship = 'none';
  const calls = mockFetch((url, init) => {
    if (url === '/api/friends/bob' && init?.method === 'POST') { friendship = 'outgoing'; return json({ status: 'outgoing' }); }
    return profileApi({ get friendship() { return friendship; } })(url);
  });
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  const add = [...app().querySelectorAll('[data-testid="pf-social"] button')].find((b) => b.textContent!.includes('Kết bạn')) as HTMLElement;
  add.click();
  await flush();
  expect(calls.some((c) => c.url === '/api/friends/bob' && c.init?.method === 'POST')).toBe(true);
  expect(app().querySelector('[data-testid="pf-social"]')!.textContent).toContain('Đã gửi lời mời');
});

test('Profile: privacy flags hide challenge and message and say why', async () => {
  mockFetch(profileApi({ can: { dm: false, challenge: false, friend: false } }));
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  const s = app().querySelector('[data-testid="pf-social"]')!;
  expect(s.querySelector('[data-testid="pf-challenge"]')).toBeNull();
  expect(s.querySelector('[data-testid="pf-dm"]')).toBeNull();
  expect(s.querySelectorAll('.pnote').length).toBe(3);
});

test('Profile: head-to-head opens opponent → days → games lazily; hidden history says so', async () => {
  const calls = mockFetch((url) => {
    if (url.startsWith('/api/profile/bob/opponents/days')) return json({ days: [{ day: '2026-03-04', wins: 2, losses: 1, draws: 0 }], pagination: { page: 1, totalPages: 1 } });
    if (url.startsWith('/api/profile/bob/games')) return json({ games: [{ id: 'g1', endedAt: '2026-03-04T10:30:00Z', result: 'win' }], pagination: { page: 1, totalPages: 1 } });
    return profileApi()(url);
  });
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  expect(calls.some((c) => c.url.includes('/opponents/days'))).toBe(false);
  (app().querySelector('.pf-opp') as HTMLElement).click();
  await flush();
  expect(calls.some((c) => c.url.includes('/opponents/days?vs=carl'))).toBe(true);
  (app().querySelector('.pf-day') as HTMLElement).click();
  await flush();
  expect(app().querySelector('.pf-game a')!.getAttribute('href')).toBe('/v2/replay/g1');

  render(null, app());
  calls.length = 0;
  mockFetch(profileApi({ stats: null, opponents: [] }));
  render(<Profile />, app());
  await flush();
  expect(app().textContent).toContain('ẩn');
});

test('Profile: own page offers Edit + copy link; unknown user shows not-found', async () => {
  mockFetch(profileApi({ isSelf: true }));
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  expect(app().querySelector('[data-testid="pf-copy"]')).not.toBeNull();
  expect(app().querySelector('[data-testid="pf-social"]')).toBeNull();
  render(null, app());
  mockFetch(() => json({}, false, 404));
  navigate('/u/ghost');
  render(<Profile />, app());
  await flush();
  expect(app().querySelector('[role="status"]')!.textContent).toBe(NOT_FOUND);
  expect(app().querySelector('.pf-cv')).toBeNull();
});

test('Profile: bare /profile resolves to the viewer\'s own page', async () => {
  mockFetch((url) => (url === '/api/rankings/me' ? json({ username: 'alice' }) : undefined));
  navigate('/profile');
  render(<Profile />, app());
  await flush();
  expect(location.pathname).toBe('/v2/u/alice');
});

// ── social ──────────────────────────────────────────────────────────────────

const friendsApi = (): Handler => (url, init) => {
  if (url === '/api/friends') return json({
    friends: [
      { username: 'off', displayName: 'Offline Ann', avatarUrl: null, st: { c: 'off' } },
      { username: 'on', displayName: 'Online Ben', avatarUrl: null, st: { c: 'on' } },
    ],
    incoming: [{ username: 'req', displayName: 'Req Cat', avatarUrl: null }],
    outgoing: [{ username: 'sent', displayName: 'Sent Dan', avatarUrl: null }],
  });
  if (url === '/api/friends/code') return json({ code: 'alice#1234' });
  if (url === '/api/challenges') return json({
    incoming: [{ id: 'c1', from: { username: 'on', displayName: 'Online Ben', avatarUrl: null }, to: { username: 'alice', displayName: 'Alice', avatarUrl: null }, settings: { winningRule: 'caro', boardSize: 17, ranked: true }, games: 3 }],
    outgoing: [],
  });
  if (url === '/api/friends/req/accept' && init?.method === 'POST') return json({ status: 'friends' });
  if (url === '/api/challenges/online') return json({ players: [] });
  if (url === '/api/dm' || url === '/api/notifications') return json({ conversations: [], items: [], unread: 0 });
};

test('Social: online friends first, code shown, challenge describes rule/board/series', async () => {
  me.value = MEMBER;
  mockFetch(friendsApi());
  navigate('/social');
  render(<Social />, app());
  await flush();
  const story = [...app().querySelectorAll('.sc-story__i[data-user]')].map((b) => (b as HTMLElement).dataset.user);
  expect(story).toEqual(['on', 'off']);
  expect(app().querySelector('[data-testid="sc-code"]')!.textContent).toBe('alice#1234');
  const ch = app().querySelector('[data-challenge="c1"]')!.closest('.sc-ci')!;
  expect(ch.textContent).toContain('17×17');
  expect(ch.textContent).toContain('Xếp hạng');
});

test('Social: accepting a friend request calls the friends API and reloads the list', async () => {
  me.value = MEMBER;
  const calls = mockFetch(friendsApi());
  navigate('/social');
  render(<Social />, app());
  await flush();
  const row = app().querySelector('.sc-ci[data-user="req"]')!;
  (row.querySelector('.sc-ibtn--pri') as HTMLElement).click();
  await flush();
  expect(calls.some((c) => c.url === '/api/friends/req/accept' && c.init?.method === 'POST')).toBe(true);
  expect(calls.filter((c) => c.url === '/api/friends').length).toBeGreaterThanOrEqual(2);
});

test('Social: search needs 2 characters, then lists a result with an add button', async () => {
  me.value = MEMBER;
  const calls = mockFetch((url, init) => {
    if (url.startsWith('/api/friends/search')) return json({ results: [{ username: 'zed', displayName: 'Zed', avatarUrl: null, status: 'none', canRequest: true }] });
    return friendsApi()(url, init);
  });
  navigate('/social');
  render(<Social />, app());
  await flush();
  const input = app().querySelector('.sc-search input') as HTMLInputElement;
  input.value = 'z';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
  expect(calls.some((c) => c.url.startsWith('/api/friends/search'))).toBe(false);
  input.value = 'ze';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
  expect(calls.some((c) => c.url === '/api/friends/search?q=ze')).toBe(true);
  expect(app().querySelector('.sc-results .sc-ci[data-user="zed"] .sc-ibtn--pri')).not.toBeNull();
});

test('Social (guest): says to sign in and does not call the friends API', async () => {
  me.value = { userId: 'g1', displayName: 'Guest', isGuest: true };
  const calls = mockFetch(friendsApi());
  navigate('/social');
  render(<Social />, app());
  await flush();
  expect(app().querySelector('.sc-status')!.textContent).toContain('Đăng nhập');
  expect(calls.length).toBe(0);
});
