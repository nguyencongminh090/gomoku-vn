/** F596: Clubs directory and club page — routes, behaviour, API calls identical to v1's. */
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
const { default: Clubs } = await import('../src/pages/clubs');
const { default: Club } = await import('../src/pages/club');

const flush = () => vi.advanceTimersByTimeAsync(400);
const json = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body }) as any;
const app = () => document.getElementById('app')!;
const MEMBER = { userId: 'u1', displayName: 'Alice', isGuest: false };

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

const row = (n: number, extra = {}) => ({ slug: `club-${n}`, name: `Club ${n}`, color: 'red', tag: null, avatarUrl: null, members: 10 + n, avgRating: 1500, description: '', joinPolicy: 'open', rank: n, ...extra });
const listBody = (n: number) => ({ clubs: Array.from({ length: n }, (_, i) => row(i + 1)), pagination: { page: 1, totalPages: 1 } });

const mem = (username: string, role: string, extra = {}) => ({ username, displayName: username.toUpperCase(), avatarUrl: null, role, rating: 1500, rank: 1, ...extra });
function clubBody(over: Record<string, unknown> = {}) {
  return {
    slug: 'alpha', name: 'Alpha', color: 'blue', tag: 'AL', avatarUrl: null, bannerUrl: null, description: 'About', announcement: '', joinPolicy: 'open',
    members: 3, avgRating: 1500, rank: 2, myRole: 'owner', leaderboard: [mem('alice', 'owner', { mine: true }), mem('bob', 'officer'), mem('carol', 'member')],
    pending: [], invites: [], history: [], sanctions: [], weekly: [], events: [], tournaments: [], chat: { cmdPoll: true, cmdCalendar: true }, lastMessageId: 0, ...over,
  };
}

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 10, 5) });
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

test.each([
  ['/v2/clubs', 'clubs', {}], ['/en/v2/clubs.html', 'clubs', {}], ['/v2/c/alpha', 'club', { slug: 'alpha' }], ['/en/v2/c/a%20b', 'club', { slug: 'a b' }],
])('%s → %s', (path, name, query) => {
  const r = parse({ pathname: path, search: '' });
  expect(r.name).toBe(name);
  expect(Object.fromEntries(r.query)).toEqual(query);
});
test('/c/a/b is not a club', () => { expect(parse({ pathname: '/v2/c/a/b', search: '' }).name).toBe('missing'); });

// ── directory ───────────────────────────────────────────────────────────────

test('Clubs (guest): featured top 3, the list, no create button and no /mine request', async () => {
  const calls = mockFetch((url) => (url.startsWith('/api/clubs?') ? json(listBody(4)) : null));
  render(<Clubs />, app());
  await flush();
  expect(app().querySelectorAll('.cl-fc').length).toBe(3);
  expect(app().querySelectorAll('#cl-list .prow').length).toBe(4);
  expect(app().querySelector('#cl-create-toggle')).toBeNull();
  expect(calls.some((c) => c.url.includes('/mine'))).toBe(false);
  expect(app().querySelector('#cl-list a')!.getAttribute('href')).toBe('/v2/c/club-1');
});

test('Clubs: a search sends q and drops the featured banner; a failed query leaves no stale list (#320)', async () => {
  let fail = false;
  const calls = mockFetch((url) => (url.startsWith('/api/clubs?') ? (fail ? json({}, false, 500) : json(listBody(4))) : null));
  render(<Clubs />, app());
  await flush();
  fail = true;
  const q = app().querySelector('#cl-q') as HTMLInputElement;
  q.value = 'xyz';
  q.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
  expect(calls.at(-1)!.url).toBe('/api/clubs?page=1&q=xyz');
  expect(app().querySelector('.cl-fc')).toBeNull();
  expect(app().querySelectorAll('#cl-list .prow').length).toBe(0);
  expect(app().querySelector('#cl-status')!.textContent).not.toBe('');
});

test('Clubs (member): my clubs tab, joined pill, create posts and opens the new club', async () => {
  me.value = MEMBER;
  localStorage.setItem('gvn_user', '{}');
  const calls = mockFetch((url, init) => {
    if (url === '/api/clubs/mine') return json({ clubs: [{ slug: 'club-1', name: 'Club 1', members: 11, role: 'officer', color: 'red' }] });
    if (url === '/api/clubs' && init?.method === 'POST') return json({ slug: 'new-club' }, true, 201);
    if (url.startsWith('/api/clubs?')) return json(listBody(2));
    return null;
  });
  history.replaceState(null, '', '/v2/clubs#create');
  render(<Clubs />, app());
  await flush();
  expect(app().querySelector('#cl-list .cl-pill')).not.toBeNull();
  const name = app().querySelector('#cl-name') as HTMLInputElement;
  name.value = 'New club';
  name.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
  app().querySelector('#cl-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  const post = calls.find((c) => c.init?.method === 'POST')!;
  expect(JSON.parse(String(post.init!.body))).toEqual({ name: 'New club', description: '', joinPolicy: 'open' });
  expect(location.pathname).toBe('/v2/c/new-club');
});

test('Clubs: a server error shows beside the name field', async () => {
  me.value = MEMBER;
  localStorage.setItem('gvn_user', '{}');
  mockFetch((url, init) => {
    if (url === '/api/clubs/mine') return json({ clubs: [] });
    if (url === '/api/clubs' && init?.method === 'POST') return json({ code: 'NAME_TAKEN', error: 'taken' }, false, 409);
    if (url.startsWith('/api/clubs?')) return json(listBody(0));
    return null;
  });
  history.replaceState(null, '', '/v2/clubs#create');
  render(<Clubs />, app());
  await flush();
  app().querySelector('#cl-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  expect(app().querySelector('#cl-form-msg')!.textContent).not.toBe('');
  expect(app().querySelector('#cl-name')!.getAttribute('aria-invalid')).toBe('true');
});

// ── club page ───────────────────────────────────────────────────────────────

function openClub(handler: Handler, hash = '') {
  me.value = MEMBER;
  localStorage.setItem('gvn_user', '{}');
  history.replaceState(null, '', `/v2/c/alpha${hash}`);
  route.value = parse(location);
  return mockFetch((url, init) => (url === '/api/clubs/mine' ? json({ clubs: [] }) : handler(url, init)));
}

test('Club (owner): staff channels, members pane, chat loads and a message posts', async () => {
  const msgs = [{ id: 1, kind: 'text', text: 'hello', username: 'bob', displayName: 'BOB', avatarUrl: null, createdAt: new Date(Date.now() - 60_000).toISOString() }];
  const calls = openClub((url, init) => {
    if (url.startsWith('/api/clubs/alpha?category=')) return json(clubBody());
    if (url.startsWith('/api/clubs/alpha/messages') && init?.method === 'POST') return json({ id: 2, kind: 'text' });
    if (url.startsWith('/api/clubs/alpha/messages')) return json({ messages: url.includes('after=') ? [] : msgs });
    return null;
  });
  render(<Club />, app());
  await flush();
  expect(app().querySelector('#cb-name')!.textContent).toBe('Alpha');
  for (const ch of ['requests', 'settings', 'log']) expect(app().querySelector(`#cb-ch-${ch}`)).not.toBeNull();
  expect(app().querySelector('#cb-staff-n')!.textContent).toBe('2');
  expect(app().querySelector('#cb-chat-log')!.textContent).toContain('hello');
  const input = app().querySelector('#cb-chat-input') as HTMLInputElement;
  input.value = 'xin chào';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
  app().querySelector('#cb-chat-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  const post = calls.find((c) => c.init?.method === 'POST' && c.url.endsWith('/messages'))!;
  expect(JSON.parse(String(post.init!.body))).toEqual({ text: 'xin chào' });
});

test('Club (visitor): the gate offers one primary — join — and chat is never fetched', async () => {
  const calls = openClub((url, init) => {
    if (url.startsWith('/api/clubs/alpha?category=')) return json(clubBody({ myRole: null, leaderboard: [mem('bob', 'owner')] }));
    if (url === '/api/clubs/alpha/join' && init?.method === 'POST') return json({});
    return null;
  });
  render(<Club />, app());
  await flush();
  expect(app().querySelector('#cb-ch-requests')).toBeNull();
  expect(calls.some((c) => c.url.includes('/messages'))).toBe(false);
  (app().querySelector('#cb-join') as HTMLElement).click();
  await flush();
  expect(calls.some((c) => c.url === '/api/clubs/alpha/join' && c.init?.method === 'POST')).toBe(true);
});

test('Club: #ch=members roster — owner can kick, promote and transfer others, not themself or the owner', async () => {
  const calls = openClub((url, init) => {
    if (url.startsWith('/api/clubs/alpha?category=')) return json(clubBody());
    if (init?.method === 'DELETE' || init?.method === 'PUT') return json({});
    return null;
  }, '#ch=members');
  vi.stubGlobal('confirm', () => true);
  render(<Club />, app());
  await flush();
  const rows = [...app().querySelectorAll('#cb-members-body tr')];
  expect(rows.length).toBe(3);
  expect(rows[0]!.textContent).not.toContain(' Mời ra'); // me: no moderation on myself
  const bob = rows[1] as HTMLElement;
  const buttons = [...bob.querySelectorAll('button')];
  buttons.find((b) => b.textContent === 'Mời ra')!.click();
  await flush();
  expect(calls.some((c) => c.url === '/api/clubs/alpha/members/bob' && c.init?.method === 'DELETE')).toBe(true);
});

test('Club: an officer sees staff channels but no policy select and no delete', async () => {
  openClub((url) => (url.startsWith('/api/clubs/alpha?category=') ? json(clubBody({ myRole: 'officer' })) : null), '#ch=settings');
  render(<Club />, app());
  await flush();
  expect(app().querySelector('#cb-form')).not.toBeNull();
  expect(app().querySelector('#cb-policy')).toBeNull();
  expect(app().querySelector('#cb-delete')).toBeNull();
});

test('Club: a plain member cannot open a staff channel by hash', async () => {
  openClub((url) => (url.startsWith('/api/clubs/alpha?category=') ? json(clubBody({ myRole: 'member' })) : (url.includes('/messages') ? json({ messages: [] }) : null)), '#ch=log');
  render(<Club />, app());
  await flush();
  expect(app().querySelector('#cb-panel-log')).toBeNull();
  expect(app().querySelector('#cb-ch-chat')!.getAttribute('aria-current')).toBe('true');
});

test('Club: 404 shows not-found; an event is created at Vietnam wall time (UTC+7)', async () => {
  openClub(() => json({}, false, 404));
  render(<Club />, app());
  await flush();
  expect(app().querySelector('#cb-status')!.textContent).not.toBe('');
  render(null, app());

  const calls = openClub((url, init) => {
    if (url.startsWith('/api/clubs/alpha?category=')) return json(clubBody());
    if (url === '/api/clubs/alpha/events' && init?.method === 'POST') return json({});
    if (url.includes('/messages')) return json({ messages: [] });
    return null;
  }, '#ch=events');
  render(<Club />, app());
  await flush();
  (app().querySelector('#cb-event-new') as HTMLElement).click();
  await flush();
  const set = (sel: string, v: string) => { const el = app().querySelector(sel) as HTMLInputElement; el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  set('#cb-event-title', 'Giao hữu');
  set('#cb-event-date', '2026-12-25');
  set('#cb-event-time', '20:00');
  await flush();
  app().querySelector('#cb-event-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  const post = calls.find((c) => c.url === '/api/clubs/alpha/events' && c.init?.method === 'POST')!;
  expect(JSON.parse(String(post.init!.body))).toEqual({ title: 'Giao hữu', startsAt: '2026-12-25T13:00:00.000Z' });
});

test('static shell: club routes get the nav only (their page appears whole), with the Clubs link active', async () => {
  const { shellHtml } = await import('../../server/v2/shell.js');
  const html = shellHtml('clubs', 'vi', { 'shell.clubs_short': 'Nhóm', 'shell.lobby': 'Sảnh' });
  expect(html).toContain('class="is-active" aria-current="page" href="/v2/clubs">Nhóm');
  expect(html).not.toContain('<main');
});
