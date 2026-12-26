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
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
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
  mockFetch(profileApi({ badges: ['top_3', 'wins_1000', 'wins_50', 'top_1', 'top_10', 'first_win', 'wins_500'] }));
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
  mockFetch(profileApi({ stats: null, badges: ['top_10', 'top_30'] }));
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  expect(app().querySelectorAll('.pf-aw b')).toHaveLength(1);
  expect(app().querySelector('.pf-aw b')!.textContent).toBe('Top 10');
  expect(app().querySelector('.pf-aw small')!.textContent).toContain('top 10');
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

test('Profile (#630): avatar uses the global frame independently of the main rule', async () => {
  const frame = async (ratings: object[], frameTier?: number) => {
    render(null, app());
    mockFetch(profileApi({ ratings, frameTier }));
    navigate('/u/bob');
    render(<Profile />, app());
    await flush();
    return app().querySelector('.pf-id .pav')!.className;
  };
  expect(await frame([{ category: 'caro', rating: 1500, games: 30, rank: 12, provisional: false }], 1)).toContain('rk-frame--1');
  expect(await frame([{ category: 'caro', rating: 1500, games: 30, rank: 2, provisional: true }])).not.toContain('rk-frame');
  expect(await frame([{ category: 'caro', rating: 1500, games: 3, rank: null, provisional: false }])).not.toContain('rk-frame');
  expect(await frame([])).not.toContain('rk-frame');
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

// ── #672: v1 settings-page + settings-tabs ──────────────────────────────────

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => app().querySelector(sel) as T;
const press = async (el: Element | null) => { (el as HTMLElement).click(); await flush(); };
async function openSettings(user: typeof MEMBER, hash = '', search = '') {
  me.value = user;
  history.replaceState(null, '', `/v2/settings${search}${hash}`);
  route.value = parse({ pathname: '/v2/settings', search });
  render(<Settings />, app());
  await flush();
}
const OWN = { username: 'alice', displayName: 'Alice', avatarUrl: null, bio: 'hi', privacy: { country: 'VN', city: 'Hue' } };
const ownApi = (over: Handler = () => undefined): Handler => (url, init) => over(url, init)
  ?? (url === '/api/rankings/me' ? json({ username: 'alice' }) : url === '/api/profile/alice' ? json(OWN) : undefined);
const shownPanels = () => ['profile', 'look', 'game', 'account'].filter((id) => !$(`#p-${id}`).hidden);
const iconOf = (el: Element | null) => el!.querySelector('svg use')!.getAttribute('href')!.split('#')[1];

test('Settings: #game opens that tab, #profile is ignored for guests, arrows move between visible tabs only', async () => {
  mockFetch(ownApi());
  await openSettings(MEMBER, '#game');
  expect(shownPanels()).toEqual(['game']);
  render(null, app());
  await openSettings(GUEST, '#profile');
  expect(shownPanels()).toEqual(['look']);
  $('[role="tablist"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  await flush();
  expect(shownPanels()).toEqual(['account']);
  expect($('#p-account a[href*="/login"]').getAttribute('href')).toContain('tab=register');
  expect($('[data-testid="st-logout"]')).toBeNull();
  expect([...$('#p-account .psrow__who').children].map((n) => n.tagName)).toEqual(['SPAN', 'SPAN']); // name and badge stay apart
});

test('Settings: a tab switch keeps the path and ?return=', async () => {
  await openSettings(GUEST, '#look', '?return=%2Froom%3Fid%3DABC');
  await press($('#tab-game'));
  expect(location.pathname + location.search + location.hash).toBe('/v2/settings?return=%2Froom%3Fid%3DABC#game');
  expect($('.pset__back').getAttribute('href')).toContain('/room?id=ABC');
});

test('Settings: the look segments call the shared stores and follow a colour-mode change made elsewhere', async () => {
  const w = window as any;
  let mode = 'dark';
  vi.stubGlobal('setSkin', vi.fn());
  vi.stubGlobal('setColorMode', vi.fn());
  vi.stubGlobal('getColorMode', () => mode);
  await openSettings(GUEST);
  const pressed = () => [...app().querySelectorAll('#p-look .pseg__opt[aria-pressed="true"]')].map((b) => (b as HTMLElement).dataset.value);
  expect(pressed()).toContain('dark');
  await press($('#p-look [data-value="zen"]'));
  await press($('#p-look [data-value="light"]'));
  expect(w.setSkin).toHaveBeenCalledWith('zen');
  expect(w.setColorMode).toHaveBeenCalledWith('light');
  mode = 'light';
  window.dispatchEvent(new CustomEvent('colormodechange'));
  await flush();
  expect(pressed()).toContain('light');
  expect(pressed()).not.toContain('dark');
});

test('Settings (#214): one icon per concept, privacy toggles carry one, challenge is a glove', async () => {
  mockFetch(ownApi());
  await openSettings(MEMBER);
  expect(['st-country', 'st-city', 'st-bio'].map((id) => iconOf($(`label[for="${id}"]`)))).toEqual(['ph-regular-globe', 'ph-regular-map-pin', 'ph-regular-quotes']);
  expect(['st-hide-history', 'st-hide-bio', 'st-hide-online'].map((id) => iconOf($(`#${id}`).closest('label'))))
    .toEqual(['ph-regular-clock-counter-clockwise', 'ph-regular-quotes', 'ph-regular-user-circle-dashed']);
  expect(iconOf($('#lab-whoCanChallenge'))).toBe('ph-regular-boxing-glove');
  expect(iconOf($('[data-testid="st-avatar-remove"]'))).toBe('ph-regular-trash');
  const rows = [...app().querySelectorAll('#p-look .ptile')][0]!.querySelectorAll('.psrow');
  expect([iconOf(rows[1]!), iconOf(rows[2]!)]).toEqual(['ph-regular-circle-half', 'ph-regular-translate']);
});

test('Settings: audiences are labelled radio groups; no "friends" for friend requests; the bio counter follows typing', async () => {
  mockFetch(ownApi());
  await openSettings(MEMBER);
  const options = (k: string) => [...app().querySelectorAll<HTMLInputElement>(`[data-aud="${k}"] input`)].map((i) => i.value);
  expect(options('whoCanDm')).toEqual(['everyone', 'friends', 'nobody']);
  expect(options('whoCanFriend')).toEqual(['everyone', 'nobody']);
  for (const k of ['whoCanDm', 'whoCanChallenge', 'whoCanFriend']) {
    expect($(`[data-aud="${k}"]`).getAttribute('role')).toBe('radiogroup');
    expect($(`[data-aud="${k}"]`).getAttribute('aria-labelledby')).toBe(`lab-${k}`);
    expect(app().querySelectorAll(`[data-aud="${k}"] input:checked`)).toHaveLength(1);
  }
  const bio = $<HTMLTextAreaElement>('#st-bio');
  bio.value = 'abc';
  bio.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
  expect($('.pcount').textContent).toBe('3/280');
  const codes = [...$<HTMLSelectElement>('#st-country').options].map((o) => o.value);
  expect(codes[0]).toBe('');
  expect(codes.slice(1).every((c) => /^[A-Z]{2}$/.test(c))).toBe(true);
  expect(codes).toEqual(expect.arrayContaining(['VN', 'US', 'JP']));
  expect(new Set(codes).size).toBe(codes.length);
});

test('Settings: a failed save says so and Cancel restores the stored values', async () => {
  mockFetch(ownApi((url, init) => (init?.method === 'PUT' ? json({}, false, 400) : undefined)));
  await openSettings(MEMBER);
  const city = () => $<HTMLInputElement>('#st-city');
  city().value = 'changed';
  city().dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
  $('[data-testid="st-form"]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  const status = () => $('.pset__save [role="status"]').textContent;
  expect(status()).toBe((viDict as Record<string, string>)['profile.error']);
  await press([...app().querySelectorAll('.pset__save button')].find((b) => b.textContent!.includes((viDict as Record<string, string>)['settings.cancel']!))!);
  expect(city().value).toBe('Hue');
  expect(status()).toBe('');
});

test('Settings: guests never call the profile API; a member without a username gets no form', async () => {
  const calls = mockFetch(() => json({}));
  await openSettings(GUEST);
  expect(calls.filter((c) => /\/api\/(profile|rankings)/.test(c.url))).toEqual([]);
  render(null, app());
  await openSettings(MEMBER);
  expect($('[data-testid="st-form"]')).toBeNull();
  expect($('.pintro [role="status"]').textContent).toBe((viDict as Record<string, string>)['settings.members_only']);
});

test('Settings: a busy server (503) is an error to retry, not a missing account (#730)', async () => {
  mockFetch(ownApi((url) => (url === '/api/rankings/me' ? json({ error: 'x', code: 'SERVER_BUSY' }, false, 503) : undefined)));
  await openSettings(MEMBER);
  expect($('.pintro [role="status"]').textContent).toBe((viDict as Record<string, string>)['profile.error']);
});

test('Settings: the avatar goes through the crop editor, the nav chip follows, cancel uploads nothing', async () => {
  const { myChip } = await import('../src/nav');
  const blob = new Blob(['x'], { type: 'image/webp' });
  let cropped: Blob | null = blob;
  const calls = mockFetch(ownApi((url) => (url === '/api/profile/avatar' ? json({ avatarUrl: '/a.webp?v=2' }) : undefined)));
  await openSettings(MEMBER);
  const real = (window as any).AvatarCrop;
  (window as any).AvatarCrop = { open: async () => cropped };
  const input = $<HTMLInputElement>('#st-file');
  const choose = async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['y'], 'big.png', { type: 'image/png' })] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
  };
  const posts = () => calls.filter((c) => c.url === '/api/profile/avatar');
  try {
    await choose();
    expect(posts()).toHaveLength(1);
    expect(posts()[0]!.init).toMatchObject({ method: 'POST', body: blob, headers: { 'Content-Type': 'image/webp' } });
    expect(myChip.value.avatarUrl).toBe('/a.webp?v=2');
    cropped = null;
    await choose();
    expect(posts()).toHaveLength(1);
  } finally { (window as any).AvatarCrop = real; }
});

test('Settings: a failed logout keeps the user on the page and says so', async () => {
  const session = await import('../src/socket');
  const spy = vi.spyOn(session, 'logout').mockResolvedValue(false);
  await openSettings(MEMBER, '#account');
  await press($('[data-testid="st-logout"]'));
  expect($<HTMLButtonElement>('[data-testid="st-logout"]').disabled).toBe(false);
  expect($('[data-testid="st-logout"]').textContent).toContain((viDict as Record<string, string>)['gset.btn_logout_failed']);
  spy.mockRestore();
});

// v1 let the floating back button be dragged out of the way (fix-log 2026-10-11).
const RETURN = '?return=%2Froom%3Fid%3DABC';
const BOX = { left: 900, top: 600 };
async function openBack() {
  await openSettings(GUEST, '#look', RETURN);
  const back = $<HTMLAnchorElement>('.pset__back');
  back.getBoundingClientRect = () => BOX as DOMRect; // jsdom has no layout
  return back;
}
const at = (el: Element, type: string, x = BOX.left, y = BOX.top, init: MouseEventInit = {}) => {
  const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};
const drag = (el: Element, x: number, y: number) => { at(el, 'pointerdown'); at(el, 'pointermove', x, y); at(el, 'pointerup', x, y); };
const tap = (el: Element) => at(el, 'click', BOX.left, BOX.top, { detail: 1 }); // a pointer click; keyboard clicks have detail 0
const saved = () => JSON.parse(sessionStorage.getItem('gvn_back_pos') ?? 'null');
const rightX = () => `${window.innerWidth - 48 - 12}px`;
const reopen = async () => { render(null, app()); return openBack(); };
const resizeTo = (width: number) => { vi.stubGlobal('innerWidth', width); window.dispatchEvent(new Event('resize')); };

test('#696: the floating back button can be dragged and does not navigate on release', async () => {
  const back = await openBack();
  at(back, 'pointerdown'); at(back, 'pointermove', 300, 300);
  expect(back.classList.contains('is-dragging')).toBe(true);
  expect([back.style.left, back.style.top]).toEqual(['300px', '300px']);
  at(back, 'pointerup', 300, 300);
  expect(tap(back).defaultPrevented).toBe(true);
  drag(back, 300, 300);
  expect(at(back, 'click').defaultPrevented).toBe(true); // a browser reporting detail 0 after a drag
  await flush();
  expect(route.value.name).toBe('settings');
  expect(back.classList.contains('is-dragging')).toBe(false);
  expect([back.style.left, back.style.top]).toEqual(['12px', '300px']); // snapped to the nearer edge
  expect(saved()).toEqual({ side: 'l', y: 300 });
});

test.each([['a plain tap', 0], ['a jitter under 6px', 5]])('#696: %s still goes back to the room', async (_, d) => {
  const back = await openBack();
  drag(back, BOX.left + d, BOX.top);
  expect(back.style.left).toBe('');
  expect(saved()).toBeNull();
  tap(back);
  expect(route.value.name).toBe('room');
});

test('#696: 6px is already a drag', async () => {
  const back = await openBack();
  drag(back, BOX.left + 6, BOX.top);
  expect(saved()).toEqual({ side: 'r', y: 600 });
});

test('#696: the secondary button does not drag', async () => {
  const back = await openBack();
  at(back, 'pointerdown', BOX.left, BOX.top, { button: 2 }); at(back, 'pointermove', 300, 300);
  expect(back.classList.contains('is-dragging')).toBe(false);
});

test('#696: a second finger does not break an active drag', async () => {
  const back = await openBack();
  at(back, 'pointerdown'); at(back, 'pointermove', 300, 300);
  const second = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
  Object.defineProperties(second, { isPrimary: { value: false }, pointerId: { value: 2 } });
  back.dispatchEvent(second);
  at(back, 'pointerup', 300, 300);
  expect(back.classList.contains('is-dragging')).toBe(false);
  expect(saved()).toEqual({ side: 'l', y: 300 });
});

test.each(['pointerup', 'pointercancel'])('#696: keyboard activation works after a drag ended by %s', async (end) => {
  const back = await openBack();
  at(back, 'pointerdown'); at(back, 'pointermove', 300, 300); at(back, end, 300, 300);
  expect(back.classList.contains('is-dragging')).toBe(false);
  at(back, 'pointermove', 500, 400);
  expect(back.style.top).toBe('300px'); // the drag is over
  // pointerup is normally followed by a click; if none came, the key press still works. pointercancel never gets one.
  if (end === 'pointerup') back.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  back.click();
  expect(route.value.name).toBe('room');
});

test.each([['l', () => '12px'], ['r', rightX]])('#696: a saved place (%s) is restored on the next visit', async (side, left) => {
  sessionStorage.setItem('gvn_back_pos', JSON.stringify({ side, y: 200 }));
  const back = await openBack();
  expect([back.style.left, back.style.top, back.style.right, back.style.bottom]).toEqual([left(), '200px', 'auto', 'auto']);
});

test.each([[-500, () => 12], [99999, () => window.innerHeight - 48 - 12]])('#696: a saved y of %i is clamped into the viewport', async (y, top) => {
  sessionStorage.setItem('gvn_back_pos', JSON.stringify({ side: 'l', y }));
  expect((await openBack()).style.top).toBe(`${top()}px`);
});

test('#696: the button stays below the top bar and above the tab bar', async () => {
  for (const [cls, h] of [['pnav', 56], ['ptabbar', 64]] as const) {
    const el = document.body.appendChild(document.createElement('div'));
    el.className = cls;
    Object.defineProperty(el, 'offsetHeight', { value: h });
  }
  const back = await openBack();
  drag(back, 900, -500);
  expect(back.style.top).toBe('68px');
  drag(back, 900, 99999);
  expect(back.style.top).toBe(`${window.innerHeight - 64 - 48 - 12}px`);
});

test('#696: a resize keeps the side and clamps the height; after leaving the page it no longer listens', async () => {
  sessionStorage.setItem('gvn_back_pos', JSON.stringify({ side: 'r', y: 600 }));
  vi.stubGlobal('innerWidth', 400);
  const back = await openBack();
  resizeTo(1600);
  expect(back.style.left).toBe(rightX());
  vi.stubGlobal('innerHeight', 300);
  resizeTo(1600);
  expect(back.style.top).toBe('240px');
  render(null, app());
  await flush();
  resizeTo(700);
  expect(back.style.left).toBe('1540px');
});

test('#696: the place survives leaving and reopening the page', async () => {
  drag(await openBack(), 100, 250);
  const back = await reopen();
  expect([back.style.left, back.style.top]).toEqual(['12px', '250px']);
});

test.each(['{oops', 'null', '7', '{"side":"x","y":10}', '{"side":"l","y":"10"}'])('#696: a broken stored place (%s) leaves the default', async (raw) => {
  sessionStorage.setItem('gvn_back_pos', raw);
  const back = await openBack();
  expect([back.style.left, back.style.top]).toEqual(['', '']);
});

test('#696: blocked storage does not throw and dragging still works', async () => {
  const { getItem, setItem } = Storage.prototype;
  const deny = (k: string) => { if (k === 'gvn_back_pos') throw new Error('blocked'); };
  const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, k) { deny(k); return getItem.call(this, k); });
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k, v) { deny(k); setItem.call(this, k, v); });
  const errors: unknown[] = [];
  const onError = (e: ErrorEvent) => errors.push(e.error);
  window.addEventListener('error', onError);
  try {
    const back = await openBack();
    drag(back, 100, 250);
    expect([back.style.left, back.style.top]).toEqual(['12px', '250px']);
    expect(read).toHaveBeenCalledWith('gvn_back_pos');
    expect(write).toHaveBeenCalledWith('gvn_back_pos', expect.any(String));
    expect(errors).toEqual([]);
  } finally { window.removeEventListener('error', onError); }
});

// ── #672: v1 social-bell, social page ───────────────────────────────────────

const P = (username: string, extra: object = {}) => ({ username, displayName: username.toUpperCase(), avatarUrl: null, ...extra });
const NONE = { friends: [] as object[], incoming: [] as object[], outgoing: [] as object[] };
const socialApi = (over: Handler = () => undefined): Handler => (url, init) => over(url, init) ?? (
  url === '/api/friends' ? json(NONE) : url === '/api/challenges' ? json({ incoming: [], outgoing: [] })
    : url === '/api/dm' ? json({ conversations: [] }) : url === '/api/friends/code' ? json({ code: 'me#0042' })
      : url === '/api/challenges/online' ? json({ players: [] }) : url === '/api/notifications' ? json({ items: [], unread: 0 }) : undefined);
async function openSocial(over?: Handler, hash = '') {
  me.value = MEMBER;
  const calls = mockFetch(socialApi(over));
  history.replaceState(null, '', `/v2/social${hash}`);
  render(<Social />, app());
  await flush();
  return calls;
}
const labels = (sel: string) => [...app().querySelectorAll(sel)].map((b) => b.getAttribute('aria-label'));
const vi_ = viDict as Record<string, string>;
const shellStore = await import('../src/shell-store');

test('Social: the strip puts playing before free before watching before offline (greyed); + focuses the search', async () => {
  await openSocial((url) => (url === '/api/friends' ? json({ ...NONE, friends: [
    P('off', { st: { c: 'off' } }), P('wat', { st: { c: 'on', k: 'watch', r: 'r2' } }),
    P('fre', { st: { c: 'on', k: 'idle' } }), P('pla', { st: { c: 'on', k: 'play', r: 'r1' } })] }) : undefined));
  const strip = [...app().querySelectorAll<HTMLElement>('.sc-story [data-user]')];
  expect(strip.map((b) => b.dataset.user)).toEqual(['pla', 'fre', 'wat', 'off']);
  expect(strip.map((b) => b.querySelector<HTMLElement>('.sc-av')!.dataset.st)).toEqual(['play', 'online', 'watch', undefined]);
  expect(strip[3]!.classList.contains('is-off')).toBe(true);
  await press($('.sc-story__add'));
  expect(document.activeElement).toBe($('.sc-search input'));
});

test.each([[403, 'social.guest'], [500, 'social.error']])('Social: friends answering %i shows %s', async (status, key) => {
  await openSocial((url) => (url === '/api/friends' ? json({}, false, status as number) : undefined));
  expect($('.sc-status').textContent).toBe(vi_[key as string]);
});

test('Social: requests are pinned with accept/decline, sent ones with cancel; accepting moves the friend to the strip', async () => {
  let data = { friends: [P('bob')], incoming: [P('cat')], outgoing: [P('dan')] };
  await openSocial((url, init) => {
    if (url === '/api/friends/cat/accept' && init?.method === 'POST') { data = { friends: [P('bob'), P('cat')], incoming: [], outgoing: [P('dan')] }; return json({ status: 'friends' }); }
    return url === '/api/friends' ? json(data) : undefined;
  });
  expect(labels('.sc-ci--req button')).toEqual([vi_['friends.accept'], vi_['friends.decline']]);
  expect(labels('.sc-out button')).toEqual([vi_['friends.cancel']]);
  const name = $('.sc-ci--req .sc-ci__t');
  expect([name.title, name.getAttribute('href')!.endsWith('/u/cat')]).toEqual(['CAT', true]);
  await press($('.sc-ci--req button'));
  await flush();
  expect($('.sc-ci--req')).toBeNull();
  expect([...app().querySelectorAll<HTMLElement>('.sc-story [data-user]')].map((b) => b.dataset.user)).toEqual(['bob', 'cat']);
});

test('Social: no chats → my code and the people online, friends excluded; the button sends a request', async () => {
  const calls = await openSocial((url) => (url === '/api/friends' ? json({ ...NONE, friends: [P('bob')] })
    : url === '/api/challenges/online' ? json({ players: [P('bob'), P('zed')] }) : url === '/api/friends/zed' ? json({}) : undefined));
  expect($('[data-testid="sc-code"]').textContent).toBe('me#0042');
  const suggested = [...app().querySelectorAll<HTMLElement>('.sc-list .sc-group [data-user]')].map((n) => n.dataset.user);
  expect(suggested).toEqual(['zed']);
  await press($('.sc-list [data-user="zed"] button'));
  expect(calls.some((c) => c.url === '/api/friends/zed' && c.init?.method === 'POST')).toBe(true);
});

const CH = { incoming: [{ id: 'c1', rule: 'caro', time: '3+2', rated: true, from: P('cat') }], outgoing: [{ id: 'c2', rule: 'freestyle', time: '1+0', rated: false, to: P('dan') }] };

test('Social challenges: who, direction, rule, clock and rated; decline and the 10 s poll refresh; a 404 accept is silent', async () => {
  let state: object = CH;
  const calls = await openSocial((url, init) => {
    if (url === '/api/challenges') return json(state);
    if (url === '/api/challenges/c1' && init?.method === 'DELETE') { state = { incoming: [], outgoing: CH.outgoing }; return json({}); }
    if (url === '/api/challenges/c2/accept') return json({}, false, 404);
    return undefined;
  });
  const rows = () => [...app().querySelectorAll('[data-challenge]')].map((n) => n.closest('.sc-ci')!);
  for (const part of [vi_['social.ch_in']!, vi_['rankings.cat_caro']!, '3+2', vi_['challenge.rated']!]) expect(rows()[0]!.textContent).toContain(part);
  expect(rows()[1]!.textContent).not.toContain(vi_['challenge.rated']);
  expect(labels('[data-challenge="c1"] button')).toEqual([vi_['challenge.accept'], vi_['friends.decline']]);
  expect(labels('[data-challenge="c2"] button')).toEqual([vi_['friends.cancel']]);
  await press($('[data-challenge="c1"] button:last-child'));
  expect(calls.some((c) => c.url === '/api/challenges/c1' && c.init?.method === 'DELETE')).toBe(true);
  expect(rows()).toHaveLength(1);
  state = { incoming: [], outgoing: [] };
  await vi.advanceTimersByTimeAsync(10_000);
  expect(rows()).toHaveLength(0);
});

test('Social: accepting a challenge goes to its room; an expired one (404) just refreshes', async () => {
  let status = 404;
  let state: object = CH;
  await openSocial((url) => {
    if (url === '/api/challenges') return json(state);
    if (url === '/api/challenges/c1/accept') { if (status === 404) state = { incoming: [], outgoing: [] }; return json({ roomId: 'r 1' }, status === 200, status); }
    return undefined;
  });
  await press($('[data-challenge="c1"] button'));
  expect($('[data-challenge]')).toBeNull();
  expect($('.sc-status').textContent).toBe('');
  render(null, app());
  status = 200;
  state = CH;
  await openSocial((url) => (url === '/api/challenges' ? json(CH) : url === '/api/challenges/c1/accept' ? json({ roomId: 'r 1' }) : undefined));
  await press($('[data-challenge="c1"] button'));
  await vi.dynamicImportSettled();
  await flush();
  expect([route.value.name, route.value.query.get('id')]).toEqual(['room', 'r 1']);
});

test('Social: the sword button and #challenge open the friend picker', async () => {
  await openSocial();
  await press($(`[aria-label="${vi_['challenge.pick_title']}"]`));
  const picker = () => document.querySelector('[data-testid="challenge-dialog"]');
  expect(picker()!.textContent).toContain(vi_['challenge.pick_title']);
  render(null, app());
  await openSocial(undefined, '#challenge');
  expect(document.querySelector('[data-testid="challenge-dialog"]')).not.toBeNull();
});

const notifItem = (id: number, type: string, payload: object = {}, read = false) => ({ id, type, read, createdAt: '2026-12-01T00:00:00Z', payload: { from: { username: 'ann', displayName: '<b>Ann</b>' }, ...payload } });

test('Social #notifs: the bell items as text, unread marked; opening one marks it read; Back returns', async () => {
  shellStore._resetShellForTest();
  const bodies: string[] = [];
  await openSocial((url, init) => {
    if (url === '/api/notifications') return json({ items: [notifItem(2, 'friend_request'), notifItem(1, 'friend_accepted', {}, true)], unread: 0 });
    if (url === '/api/notifications/read') { bodies.push(String(init!.body)); return json({ unread: 0 }); }
    return undefined;
  }, '#notifs');
  const rows = () => [...app().querySelectorAll<HTMLAnchorElement>('.sc-notifs .pbell__item')];
  expect(rows()).toHaveLength(2);
  expect(app().querySelector('.sc-notifs b')).toBeNull();
  expect(rows()[1]!.getAttribute('href')).toContain('/u/ann');
  expect(rows()[0]!.classList.contains('is-unread')).toBe(true);
  rows()[0]!.addEventListener('click', (e) => e.preventDefault());
  await press(rows()[0]!);
  expect(bodies).toContain('{"id":2}');
  await press($(`.sc-notifs [aria-label="${vi_['social.back']}"]`));
  expect($('.sc-notifs')).toBeNull();
});

const roomInvite = notifItem(5, 'room_invite', { inviteId: 'inv9', roomId: '#ABC', roomName: '<i>R</i>' });
/** #notifs with one room invite; `answer` serves the accept / decline call, `items` the list on each fetch. */
async function openInvite(answer: Handler = () => undefined, items: () => object[] = () => [roomInvite]) {
  shellStore._resetShellForTest();
  return openSocial((url, init) => (url === '/api/notifications' ? json({ items: items(), unread: 1 })
    : url === '/api/notifications/read' ? json({ unread: 0 })
      : url.startsWith('/api/room-invites/') ? answer(url, init) : undefined), '#notifs');
}
const inviteRow = () => app().querySelector<HTMLElement>('.sc-notifs [data-testid="notif-invite"]');
const inviteButtons = () => [...app().querySelectorAll<HTMLButtonElement>('.sc-notifs button.pbell__act')];

test('#697: a room invite in #notifs carries Accept / Decline instead of being a link', async () => {
  await openInvite();
  expect($('.sc-notifs a.pbell__item')).toBeNull();
  expect(inviteRow()!.tagName).toBe('DIV');
  expect(inviteRow()!.querySelector('a, i')).toBeNull(); // the room name is text
  expect(inviteRow()!.textContent).toContain('<i>R</i>');
  expect(inviteButtons().map((b) => b.textContent)).toEqual([vi_['notif.room_accept'], vi_['notif.room_decline']]);
});

test('#697: Accept cannot be used twice while pending, then goes to the room', async () => {
  let release!: (r: unknown) => void;
  const calls = await openInvite(() => new Promise((r) => { release = r; }));
  await press(inviteButtons()[0]!);
  expect(inviteButtons().map((b) => b.disabled)).toEqual([true, true]);
  await press(inviteButtons()[0]!);
  await press(inviteButtons()[1]!);
  expect(calls.filter((c) => c.url.startsWith('/api/room-invites/')).map((c) => [c.init!.method, c.url]))
    .toEqual([['POST', '/api/room-invites/inv9/accept']]);
  release(json({ roomId: '#ABC' }));
  await flush();
  expect([route.value.name, route.value.query.get('id')]).toEqual(['room', '#ABC']);
});

test('#697: Decline sends DELETE and the row goes', async () => {
  let items: object[] = [roomInvite];
  const calls = await openInvite(() => { items = []; return json({ ok: true }); }, () => items);
  await press(inviteButtons()[1]!);
  expect(calls.some((c) => c.url === '/api/room-invites/inv9' && c.init?.method === 'DELETE')).toBe(true);
  expect(inviteRow()).toBeNull();
});

test('#697: a 409 shows the server message and re-enables both buttons', async () => {
  await openInvite(() => json({ error: 'Phòng đã đầy.' }, false, 409));
  const before = route.value.name;
  await press(inviteButtons()[0]!);
  expect($('.sc-notifs .pbell__err').textContent).toBe('Phòng đã đầy.');
  expect(inviteButtons().map((b) => b.disabled)).toEqual([false, false]);
  expect(route.value.name).toBe(before);
});

test('#697: a 404 swaps the buttons for the expired text and marks the invite read', async () => {
  const calls = await openInvite(() => json({}, false, 404));
  await press(inviteButtons()[0]!);
  expect(inviteButtons()).toHaveLength(0);
  expect(inviteRow()!.textContent).toContain(vi_['notif.room_gone']);
  expect(calls.filter((c) => c.url === '/api/notifications/read').map((c) => String(c.init!.body))).toContain('{"id":5}');
});

test('#697: only the room invite gets buttons; challenge and DM rows stay links', async () => {
  await openInvite(undefined, () => [notifItem(7, 'challenge', { challengeId: 'c9' }), notifItem(6, 'dm', { from: { userId: 'u9', username: 'ann', displayName: 'Ann' } })]);
  expect(app().querySelectorAll('.sc-notifs a.pbell__item')).toHaveLength(2);
  expect(inviteButtons()).toHaveLength(0);
});

const chSettings = { boardSize: 19, winningRule: 'standard', ranked: true, rulePortal: true, ruleWall: false, ruleSwap2: false, openingRule: null, timerMode: 'blitz', timerSeconds: 300, timerIncrementSeconds: 3 };
const chFacts = (id: string) => [...$(`[data-challenge="${id}"]`).closest('.sc-ci')!.querySelectorAll('.prow__meta > span')].map((n) => n.textContent);
const openChallenges = (incoming: object[], outgoing: object[] = []) => openSocial((url) => (url === '/api/challenges' ? json({ incoming, outgoing }) : undefined));
const chRow = (id: string, over: object, settings: object = {}) =>
  ({ id, rule: 'standard', time: null, rated: true, games: 1, stake: 'none', settings: { ...chSettings, ...settings }, from: P('cat'), to: P('dan'), ...over });

test('#698: a challenge row says when it is played for an Elo stake, with its clock and rules, in and out', async () => {
  await openChallenges([chRow('c3', { games: 3, stake: 'swap' })], [chRow('c4', { stake: 'swap' })]);
  const stake = vi_['challenge.stake_swap'];
  const rules = [vi_['rankings.cat_standard'], '19×19', vi_['modal.rule_portal'], "5'+3s"];
  expect(chFacts('c3')).toEqual([vi_['social.ch_in'], stake, ...rules, vi_['challenge.best_of']!.replace('{n}', '3'), vi_['challenge.rated']]);
  expect(chFacts('c4')).toEqual([vi_['social.ch_out'], stake, ...rules, vi_['challenge.rated']]);
  expect([...app().querySelectorAll('.sc-ci--stake [data-challenge]')].map((n) => n.getAttribute('data-challenge'))).toEqual(['c3', 'c4']);
});

test.each([
  ['wall', { ruleWall: true }, 'modal.rule_wall'],
  ['Swap2', { ruleSwap2: true }, 'Swap2'],
  ['Taraguchi-10', { openingRule: 'taraguchi10' }, 'rule.opening_taraguchi10'],
  ['Yamaguchi', { openingRule: 'yamaguchi' }, 'rule.opening_yamaguchi'],
])('#698: the row names the %s toggle', async (_name, over, key) => {
  await openChallenges([chRow('c5', {}, { rulePortal: false, ...over })]);
  expect(chFacts('c5')).toContain(vi_[key] ?? key);
});

test.each([
  [{ timerMode: 'per_move', timerSeconds: 45, timerIncrementSeconds: 0 }, () => vi_['challenge.clock_move']!.replace('{s}', '45')],
  [{ timerMode: 'per_game', timerSeconds: 600, timerIncrementSeconds: 0 }, () => vi_['challenge.clock_game']!.replace('{s}', '600')],
  [{ timerMode: 'blitz', timerSeconds: 90, timerIncrementSeconds: 1 }, () => '90s+1s'],
])('#698: the row shows the time control %o', async (over, expected) => {
  await openChallenges([chRow('c6', {}, over)]);
  expect(chFacts('c6')).toContain(expected());
});

test('#698: without a stake or toggles the row adds neither', async () => {
  await openChallenges([chRow('c7', { rated: false }, { rulePortal: false, ranked: false })]);
  expect(chFacts('c7')).toEqual([vi_['social.ch_in'], vi_['rankings.cat_standard'], '19×19', "5'+3s", vi_['room.mode_friendly']]);
  expect(app().querySelector('.sc-ci--stake')).toBeNull();
});

// ── #672: v1 profile-page ───────────────────────────────────────────────────

async function openProfile(over: object = {}, history_: object | null = null, extra: Handler = () => undefined) {
  const calls = mockFetch((url, init) => extra(url, init)
    ?? (history_ && url.includes('/rating-history') ? json(history_) : profileApi(over)(url, init)));
  render(null, app());
  navigate('/u/bob');
  render(<Profile />, app());
  await flush();
  return calls;
}
const facts = () => [...app().querySelectorAll('.pf-facts > div')].map((d) => [d.querySelector('dt')!.textContent, d.querySelector('dd')!.textContent]);
const note = () => app().querySelector('.pchart ~ .pnote, .pchips ~ .pnote')!.textContent!;
const actions = () => [...app().querySelectorAll('[data-testid="pf-social"] button')];
const R = (category: string, rating: number, games: number, more: object = {}) => ({ category, rating, games, rank: null, provisional: false, delta7: 0, ...more });
const tr = (k: string, v: Record<string, string | number> = {}) => Object.entries(v).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), vi_[k]!);

test('Profile CV: the fact strip follows the most-played rule; rows keep category order with rank and games', async () => {
  await openProfile({ ratings: [R('caro', 1655, 9, { provisional: true }), R('standard', 1742, 80, { rank: 12, delta7: -8 }), R('freestyle', 1811, 212, { rank: 3, delta7: 54 })] });
  expect(facts()).toEqual([[vi_['profile.fact_main'], vi_['rankings.cat_freestyle']], [vi_['profile.fact_rank'], '#3'], [vi_['profile.fact_rating'], '1811'], [vi_['profile.fact_week'], '+54']]);
  expect([...app().querySelectorAll('.pf-skill__r span')].map((n) => n.textContent)).toEqual(['freestyle', 'standard', 'caro'].map((c) => vi_[`rankings.cat_${c}`]));
  expect([...app().querySelectorAll('.pf-skill__m span:first-child')].map((n) => n.textContent)).toEqual([tr('profile.rank', { rank: 3 }), tr('profile.rank', { rank: 12 }), vi_['profile.provisional_hint']]);
  expect(app().querySelector('.pf-skill__m .pprov')).not.toBeNull();
  expect([...app().querySelectorAll<HTMLElement>('.pf-lv i')].map((i) => Math.round(parseFloat(i.style.width) * 10) / 10)).toEqual([61.1, 54.2, 45.5]);
  expect(app().querySelector('.pf-tag b')!.textContent).toBe('#3');
});

test('Profile CV (B341): an unranked main rule has no rank; a zero week shows no line; no ratings → no facts', async () => {
  await openProfile({ ratings: [R('caro', 1500, 4)] });
  expect(facts().map((f) => f[0])).toEqual([vi_['profile.fact_main'], vi_['profile.fact_rating']]);
  expect(app().querySelector('.pf-tag b')).toBeNull();
  await openProfile({ ratings: [R('caro', 1500, 4, { delta7: -6 })] });
  expect(app().querySelector('.pf-delta.dn')!.textContent).toBe('-6');
  await openProfile({ ratings: [] });
  expect(app().querySelector('.pf-facts')).toBeNull();
  expect(app().querySelector('.pf-tag')).toBeNull();
  expect(app().querySelector('.pf-side-note')!.textContent).toBe(vi_['profile.no_ratings']);
});

test('Profile: the chart asks 90 days of the main rule and plots it with the peak; hidden and one-point histories explain', async () => {
  const calls = await openProfile({}, { points: [{ rating: 1500 }, { rating: 1580 }, { rating: 1650 }], peak: 1700 });
  expect(calls.some((c) => c.url === '/api/profile/bob/rating-history?category=caro&days=90')).toBe(true);
  expect(app().querySelector('.pchart polyline')!.getAttribute('points')!.split(' ')).toHaveLength(3);
  expect(note()).toContain('1700');
  await openProfile({}, { hidden: true, points: [] });
  expect(app().querySelector('.pchart')).toBeNull();
  expect(note()).toBe(vi_['profile.chart_hidden']);
  await openProfile({}, { points: [{ rating: 1500 }], peak: 1500 });
  expect(app().querySelector('.pchart')).toBeNull();
  expect(note()).toBe(tr('profile.chart_empty', { days: 90 }));
});

test('Profile: user text stays text; place and join date are listed with their icons; bio notes', async () => {
  await openProfile({ displayName: '<img src=x>', bio: '<b>fan</b>', city: '<b>Hà Nội</b>', country: 'VN' });
  expect(app().querySelector('h1')!.textContent).toBe('<img src=x>');
  expect(app().querySelector('.pf-sum')!.textContent).toBe('<b>fan</b>');
  expect(app().querySelector('h1 img, .pf-sum b, .pf-contact b')).toBeNull();
  const contact = [...app().querySelectorAll('.pf-contact > span')];
  expect(contact.map((c) => iconOf(c))).toEqual(['ph-regular-user-circle', 'ph-regular-map-pin', 'ph-regular-calendar']);
  expect(contact[0]!.textContent).toBe('@bob');
  expect(contact[1]!.textContent).toMatch(/^<b>Hà Nội<\/b>, /);
  await openProfile({ isSelf: true, bio: null, privacy: { hideBio: true } });
  expect(app().querySelector('.pf-sum')!.textContent).toBe(vi_['profile.bio_hidden']);
  await openProfile({ bio: null });
  expect(app().querySelector('.pf-sum')!.textContent).toBe('');
});

test('Profile: stats and W/D/L bar; withheld history says so', async () => {
  await openProfile({ stats: { games: 10, wins: 6, draws: 1 }, streak: { current: 2, best: 5 } });
  expect([...app().querySelectorAll('.pf-nums dd')].map((d) => d.textContent)).toEqual(['10', '60%', '1', '2', '5']);
  expect([...app().querySelectorAll<HTMLElement>('.pf-wdl i')].map((i) => [i.className, i.style.width])).toEqual([['w', '60%'], ['d', '10%'], ['l', '30%']]);
  expect(app().querySelector('.pf-wdl')!.getAttribute('aria-label')).toBe(tr('profile.wdl_aria', { w: 6, d: 1, l: 3 }));
  await openProfile({ stats: { games: 0, wins: 0, draws: 0 }, streak: { current: 0, best: 0 }, opponents: [] });
  expect(app().querySelector('.pf-wdl')).toBeNull();
  expect(app().querySelectorAll('.pf-nums dd')).toHaveLength(3);
  expect(app().querySelector('#pf-games .pnote')!.textContent).toBe(vi_['profile.no_recent']);
  await openProfile({ stats: null, opponents: [] });
  expect(app().querySelector('.pf-nums')).toBeNull();
  expect(app().querySelector('#pf-games .pnote')!.textContent).toBe(vi_['profile.history_hidden']);
});

test('Profile: clubs keep role and count apart with the server avatar; puzzles show level dots or the unlock hint', async () => {
  await openProfile({ clubs: [{ slug: 'hn', name: '<b>HN</b>', role: 'member', members: 3, avatarUrl: '/api/clubs/hn/avatar?v=4' }], puzzles: { solved: 12, level: 'medium' } });
  expect(app().querySelector('.pf-club small')!.textContent).toBe(vi_['clubs.role_member']);
  expect(app().querySelector('.pf-club__cnt')!.textContent).toBe('3');
  expect(app().querySelector('.pf-club__n b')).toBeNull();
  expect(app().querySelector('.pf-club')!.getAttribute('href')).toBe('/c/hn');
  expect(app().querySelector('.pf-club img')!.getAttribute('src')).toBe('/api/clubs/hn/avatar?v=4');
  expect([...app().querySelectorAll('.pf-dots i')].map((i) => i.className)).toEqual(['on', 'on', '', '']);
  await openProfile({ clubs: [], puzzles: { solved: 3, level: null, threshold: 10 } });
  expect(app().querySelector('.pf-clubs')).toBeNull();
  expect(app().querySelector('.pf-dots')).toBeNull();
  expect(app().querySelector('.pf-org')!.textContent).toContain(tr('profile.puzzles_level_hint', { n: 10 }));
  await openProfile({ clubs: [], puzzles: { solved: 0, level: null } });
  expect(app().querySelector('.pf-org')).toBeNull();
});

test.each([
  ['none', ['ph-regular-user-plus'], 1], ['outgoing', ['ph-regular-x'], 1],
  ['incoming', ['ph-regular-check', 'ph-regular-x'], 1], ['friends', ['ph-regular-user-minus'], 1],
])('Profile friendship=%s: challenge first, one filled button, friend buttons carry their icons', async (friendship, icons, filled) => {
  await openProfile({ friendship });
  const all = actions();
  expect(all[0]!.getAttribute('data-testid')).toBe('pf-challenge');
  expect(app().querySelectorAll('[data-testid="pf-social"] .pbtn--primary')).toHaveLength(filled as number);
  expect(all.slice(1, -1).map((b) => iconOf(b))).toEqual(icons);
  expect([iconOf(all[0]!), iconOf(all.at(-1)!)]).toEqual(['ph-regular-boxing-glove', 'ph-regular-chat-circle']);
});

test('Profile: a refused friend action re-enables the button and reports it', async () => {
  const calls = await openProfile({ friendship: 'incoming' }, null, (url) => (url.endsWith('/accept') ? json({}, false, 500) : undefined));
  const accept = actions()[1] as HTMLButtonElement;
  await press(accept);
  expect(calls.some((c) => c.url === '/api/friends/bob/accept')).toBe(true);
  expect(accept.disabled).toBe(false);
  expect(app().querySelector('.pprofile > .pnote')!.textContent).toBe(vi_['friends.error']);
});

test('Profile: Challenge skips the friend picker and sends to this player', async () => {
  const calls = await openProfile({}, null, (url) => (url === '/api/challenges' ? json({}, true, 201) : undefined));
  await press($('[data-testid="pf-challenge"]'));
  const dlg = () => document.querySelector('[data-testid="challenge-dialog"]');
  expect(dlg()!.textContent).toContain(tr('challenge.modal_title', { name: 'Bob' }));
  expect(calls.some((c) => c.url === '/api/friends')).toBe(false);
  dlg()!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  const post = calls.find((c) => c.url === '/api/challenges')!;
  expect(JSON.parse(String(post.init!.body))).toMatchObject({ to: 'bob', games: 1, stake: 'none' });
  expect(dlg()).toBeNull();
  expect($('[data-testid="pf-social"]').textContent).toContain(vi_['challenge.sent']);
});

test('Profile: copying the own-profile link confirms or says it failed', async () => {
  const write = vi.fn(async () => {});
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
  await openProfile({ isSelf: true });
  await press($('[data-testid="pf-copy"]'));
  expect(write).toHaveBeenCalledWith(`${location.origin}/u/bob`);
  const status = () => $('[data-testid="pf-copy"]').parentElement!.querySelector('[role="status"]')!.textContent;
  expect(status()).toBe(vi_['profile.copied']);
  write.mockRejectedValue(new Error('denied'));
  await press($('[data-testid="pf-copy"]'));
  expect(status()).toBe(vi_['profile.copy_failed']);
});

const DAYS = (day: string, page: number, totalPages = 2) => json({ days: [{ day, wins: 1, losses: 1, draws: 0 }], pagination: { page, totalPages } });
const GAMES = (id: string, page: number) => json({ games: [{ id, result: 'loss', endedAt: '2026-10-02T14:30:00Z' }], pagination: { page, totalPages: 2 } });

test('Profile head-to-head: paged days and games; reopening refetches nothing', async () => {
  const calls = await openProfile({}, null, (url) => {
    const two = url.includes('page=2');
    if (url.includes('/opponents/days')) return DAYS(two ? '2026-10-01' : '2026-10-02', two ? 2 : 1);
    if (url.includes('/games?')) return GAMES(two ? 'g2' : 'g1', two ? 2 : 1);
    return undefined;
  });
  const days = () => app().querySelectorAll('.pf-day__btn');
  const games = () => [...app().querySelectorAll('.pf-game a')].map((a) => a.getAttribute('href')!.split('/').pop());
  const asked = (part: string) => calls.filter((c) => c.url.includes(part)).map((c) => c.url);
  await press($('.pf-opp__btn'));
  expect(asked('/opponents/days')[0]).toMatch(/^\/api\/profile\/bob\/opponents\/days\?vs=carl&tz=-?\d+&page=1$/);
  await press($('.pf-day-more button'));
  expect(days()).toHaveLength(2);
  expect($('.pf-day-more')).toBeNull();
  await press($('.pf-day__btn'));
  expect(asked('/games?')[0]).toMatch(/^\/api\/profile\/bob\/games\?vs=carl&day=2026-10-02&tz=-?\d+&page=1$/);
  await press($('.pf-game-more button'));
  expect(games()).toEqual(['g1', 'g2']);
  await press($('.pf-opp__btn'));
  expect(days()).toHaveLength(0);
  const before = calls.length;
  await press($('.pf-opp td:last-child'));
  expect(days()).toHaveLength(2);
  expect(games()).toEqual([]); // v2 reopens the days closed (v1 also restored the open day)
  expect(calls.length).toBe(before);
});

test('Profile head-to-head: a guest opponent is asked by name; a failed load leaves the row closed for retry', async () => {
  let ok = false;
  const calls = await openProfile({ opponents: [{ name: 'Khách 1', wins: 0, losses: 1, draws: 0 }] }, null,
    (url) => (url.includes('/opponents/days') ? (ok ? DAYS('2026-10-02', 1, 1) : json({}, false, 500)) : url.includes('/games?') ? json({}, false, 500) : undefined));
  const open = () => $('.pf-opp__btn').getAttribute('aria-expanded');
  await press($('.pf-opp__btn'));
  expect(calls.find((c) => c.url.includes('/days'))!.url).toContain(`guest=${encodeURIComponent('Khách 1')}`);
  expect(open()).toBe('false');
  ok = true;
  await press($('.pf-opp__btn'));
  expect(open()).toBe('true');
  await press($('.pf-day__btn'));
  expect($('.pf-day__btn').getAttribute('aria-expanded')).toBe('false');
});

test('Profile head-to-head: "load more" only while more opponents exist', async () => {
  await openProfile({ opponentTotal: 1 });
  expect($('[data-testid="pf-more"]')).toBeNull();
  const calls = await openProfile({ opponentTotal: 2 }, null, (url) => (url === '/api/profile/bob/opponents?page=2'
    ? json({ opponents: [{ name: 'cy', username: 'cy', wins: 1, losses: 0, draws: 0 }], pagination: { page: 2, totalPages: 2 } }) : undefined));
  await press($('[data-testid="pf-more"]'));
  expect(calls.some((c) => c.url === '/api/profile/bob/opponents?page=2')).toBe(true);
  expect([...app().querySelectorAll('.pf-opp__btn')].map((b) => b.textContent)).toEqual(['Carl', 'cy']);
  expect($('[data-testid="pf-more"]')).toBeNull();
});

test('no profile.* string joins facts with a middle dot', async () => {
  const { raw } = await import('./css-sheets');
  expect(raw('src/shared/js/i18n.js').split('\n').filter((l) => /'profile\./.test(l) && l.includes('·'))).toEqual([]);
});
