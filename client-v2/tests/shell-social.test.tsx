/** F592: persistent shell DM drawer, notification bell/panel, challenge/invite toasts, F573 single-tab sound/redirect, F586 page:set. */
import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { User } from '../src/types';

const h = vi.hoisted(() => {
  let handlers = new Map<string, Array<(...a: any[]) => void>>();
  let storedUser: User | null = null;
  const makeClient = () => {
    const map = new Map<string, Array<(...a: any[]) => void>>();
    const sockEmit = vi.fn();
    const c = {
      socket: null as any,
      emit: vi.fn(),
      emitAck: vi.fn(),
      enter: vi.fn(),
      detach: vi.fn(),
      destroy: vi.fn(),
      bindStatusBanner() {},
      _reportPresence: vi.fn(),
      on(ev: string, cb: (...a: any[]) => void) { map.set(ev, [...(map.get(ev) ?? []), cb]); return c; },
    };
    c.socket = {
      on: c.on,
      off(ev: string, cb: (...a: any[]) => void) { map.set(ev, (map.get(ev) ?? []).filter((f) => f !== cb)); },
      emit: sockEmit,
      connected: true,
      auth: {},
    };
    handlers = map;
    return c;
  };
  let client = makeClient();
  return {
    get client() { return client; },
    setStoredUser(u: User | null) { storedUser = u; },
    getStoredUser() { return storedUser; },
    shared() { client = makeClient(); return client; },
    fire(ev: string, d?: unknown) { (handlers.get(ev) ?? []).forEach((f) => f(d)); },
  };
});

vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: {
      getUser: () => h.getStoredUser(),
      setUser: (u: User) => h.setStoredUser(u),
      clearUser: () => h.setStoredUser(null),
      hasBelievedSession: () => !!h.getStoredUser(),
      logout: async () => true,
    },
    SocketClient: { shared: () => h.shared() },
  };
});

const { connect, disconnect, me } = await import('../src/socket');
const { App, preloadPage } = await import('../src/app');
const { navigate, route } = await import('../src/router');
const { elsewhere, notice, startRoomStore } = await import('../src/room-store');
const { pendingMatch, tmatchElsewhere } = await import('../src/tmatch-store');
const shell = await import('../src/shell-store');
const { t } = await import('../src/i18n');

const MEMBER: User = { userId: 'u1', displayName: 'Alice', isGuest: false };
const flush = () => new Promise((r) => setTimeout(r, 20));

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {});
  document.body.innerHTML = '<div id="app"></div>';
  disconnect();
  shell._resetShellForTest();
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  navigate('/rankings', { replace: true });
  await preloadPage('rankings');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
    const s = String(url);
    if (s === '/api/notifications') return { ok: true, json: async () => ({ items: [], unread: 0, dmUnread: 0 }) } as any;
    if (s === '/api/dm') return { ok: true, json: async () => ({ conversations: [] }) } as any;
    if (s === '/api/rankings/me') return { ok: true, json: async () => ({ userId: 'u1', minGames: 5, ratings: {} }) } as any;
    if (s === '/api/clubs/mine') return { ok: true, json: async () => ({ clubs: [] }) } as any;
    return { ok: true, json: async () => ({ players: [], minGames: 5, pagination: { page: 1, total: 0, totalPages: 1 } }) } as any;
  });
  connect();
  startRoomStore();
});

afterEach(() => {
  render(null, document.getElementById('app')!);
  disconnect();
  shell._resetShellForTest();
  vi.restoreAllMocks();
});

test('member startup shares one request, then reconciles the handshake gap without stale overwrites', async () => {
  disconnect();
  const fetches = vi.mocked(fetch);
  fetches.mockClear();
  let release!: (response: Response) => void;
  fetches.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  connect();
  shell.startShellStore();
  const account = shell.loadAccount('u1');
  expect(fetches.mock.calls.map(([url]) => url)).toEqual(['/api/shell']);
  h.fire('session:me', MEMBER);
  await flush();
  expect(fetches.mock.calls.map(([url]) => url)).toEqual(['/api/shell', '/api/notifications']);
  release(Response.json({
    me: { userId: 'u1', username: 'alice' }, admin: { permissions: ['admin.access'] },
    notifications: { items: [], unread: 5, dmUnread: 7 },
  }));
  expect(await account).toMatchObject({ username: 'alice' });
  expect(shell.canAdmin.value).toBe(true);
  expect([shell.notifUnread.value, shell.dmUnread.value]).toEqual([0, 0]);
});

test('a notify push during a bell fetch is merged into the response, not lost or replacing it', async () => {
  const fetches = vi.mocked(fetch);
  let release!: (response: Response) => void;
  fetches.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  const refresh = shell.refreshNotifications();
  h.fire('notify:new', { id: 99, type: 'info', payload: {}, silent: true });
  release(Response.json({ items: [{ id: 1, type: 'info', payload: {} }, { id: 2, type: 'info', payload: {} }], unread: 2, dmUnread: 0 }));
  await refresh;
  expect(shell.notifications.value.map((n) => n.id)).toEqual([99, 1, 2]);
  expect(shell.notifUnread.value).toBe(3);
});

test('a pushed item the response already contains is not counted twice', async () => {
  const fetches = vi.mocked(fetch);
  let release!: (response: Response) => void;
  fetches.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  const refresh = shell.refreshNotifications();
  h.fire('notify:new', { id: 2, type: 'info', payload: {}, silent: true });
  release(Response.json({ items: [{ id: 2, type: 'info', payload: {} }, { id: 1, type: 'info', payload: {} }], unread: 2, dmUnread: 0 }));
  await refresh;
  expect(shell.notifications.value.map((n) => n.id)).toEqual([2, 1]);
  expect(shell.notifUnread.value).toBe(2);
});

test('the separate endpoints still work if the combined shell is unavailable', async () => {
  disconnect();
  const fetches = vi.mocked(fetch);
  fetches.mockClear();
  fetches.mockResolvedValueOnce(new Response(null, { status: 503 }));
  connect();
  expect(await shell.loadAccount('u1')).toMatchObject({ userId: 'u1' });
  expect(fetches.mock.calls.map(([url]) => url).sort()).toEqual([
    '/api/admin/me', '/api/notifications', '/api/rankings/me', '/api/shell',
  ]);
});

test('notify:new room_invite and challenge show interactive toasts; F573 plays sound only on non-silent tab', async () => {
  const chimes = vi.fn();
  shell.setShellSoundPlayer(chimes);
  render(<App />, document.getElementById('app')!);
  await flush();

  // Primary tab (no silent): shows invite toast + chimes once
  h.fire('notify:new', {
    id: 10, type: 'room_invite', read: false, createdAt: new Date().toISOString(), unread: 1,
    payload: { inviteId: 'inv1', roomName: 'Arena 1', from: { userId: 'u2', displayName: 'Bob' } },
  });
  await flush();
  expect(document.querySelector('[data-testid=toast-room_invite]')).not.toBeNull();
  expect(document.querySelector('[data-testid=notif-badge]')?.textContent).toBe('1');
  expect(chimes).toHaveBeenCalledTimes(1);

  // Sibling tab copy (silent: true): renders challenge toast + updates badge, 0 additional chimes
  h.fire('notify:new', {
    id: 11, type: 'challenge', read: false, createdAt: new Date().toISOString(), unread: 2, silent: true,
    payload: { challengeId: 'ch1', rule: 'caro', time: '3+2', rated: true, from: { userId: 'u3', displayName: 'Carol' } },
  });
  await flush();
  expect(document.querySelector('[data-testid=toast-challenge]')).not.toBeNull();
  expect(document.querySelector('[data-testid=notif-badge]')?.textContent).toBe('2');
  expect(chimes).toHaveBeenCalledTimes(1);
});

test('accepting a challenge toast POSTs accept and navigates to the room; 404 marks gone', async () => {
  const goneInvite = {
    id: 21, type: 'room_invite', read: false, createdAt: new Date().toISOString(), unread: 1,
    payload: { inviteId: 'inv-gone', roomName: 'Old', from: { displayName: 'Bob' } },
  };
  let storedItems: any[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any, opts: any) => {
    const s = String(url);
    if (s === '/api/challenges/ch1/accept' && opts?.method === 'POST') return { ok: true, json: async () => ({ roomId: '#K9P' }) } as any;
    if (s === '/api/room-invites/inv-gone/accept') return { ok: false, status: 404, json: async () => ({}) } as any;
    if (s === '/api/notifications') return { ok: true, json: async () => ({ items: storedItems, unread: storedItems.length }) } as any;
    if (s === '/api/rankings/me') return { ok: true, json: async () => ({ userId: 'u1', minGames: 5, ratings: {} }) } as any;
    return { ok: true, json: async () => ({ items: [], unread: 0, players: [], minGames: 5, pagination: { page: 1, total: 0, totalPages: 1 } }) } as any;
  });

  render(<App />, document.getElementById('app')!);
  await flush();

  h.fire('notify:new', {
    id: 20, type: 'challenge', read: false, createdAt: new Date().toISOString(), unread: 1,
    payload: { challengeId: 'ch1', rule: 'freestyle', time: 'm60', rated: true, from: { displayName: 'Bob' } },
  });
  await flush();

  const acceptBtn = document.querySelector('[data-testid=toast-challenge] .pbtn--primary') as HTMLButtonElement;
  acceptBtn.click();
  await flush();
  expect(route.value.name).toBe('room');
  expect(route.value.query.get('id')).toBe('#K9P');

  // Expired invite → 404 marks gone
  // The room has v1's own bar, without the site bell (#604).
  navigate('/');
  storedItems = [goneInvite];
  h.fire('notify:new', goneInvite);
  await flush();
  (document.querySelector('[data-testid=notif-bell]') as HTMLButtonElement).click();
  await flush();
  const invAccept = document.querySelector('[data-testid=notif-invite] .pbtn--primary') as HTMLButtonElement;
  invAccept.click();
  await flush();
  expect(shell.actionState.value['invite:inv-gone']?.gone).toBe(true);
});

test('challenge_accepted arms expectRoom so server room:joined redirects ONLY the tab that receives room:joined', async () => {
  render(<App />, document.getElementById('app')!);
  await flush();
  expect(route.value.name).toBe('rankings');

  h.fire('notify:new', {
    id: 30, type: 'challenge_accepted', read: false, createdAt: new Date().toISOString(), unread: 1,
    payload: { from: { displayName: 'Bob' }, roomId: '#SEAT' },
  });
  await flush();
  // Notification alone does not redirect (non-preferred tabs never get room:joined)
  expect(route.value.name).toBe('rankings');

  // Preferred tab gets room:joined → navigates to #SEAT
  h.fire('room:joined', {
    roomId: '#SEAT', roomName: 'Match', hostId: 'u1', users: [], state: 'waiting',
    readyDeadline: null, serverTime: Date.now(), settings: { boardSize: 17 },
  });
  await flush();
  expect(route.value.name).toBe('room');
  expect(route.value.query.get('id')).toBe('#SEAT');
});

test('DM drawer loads history, decodes entities, sends over socket, and respects F573 silent flag', async () => {
  const chimes = vi.fn();
  shell.setShellSoundPlayer(chimes);
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
    const s = String(url);
    if (s === '/api/dm') {
      return {
        ok: true,
        json: async () => ({
          conversations: [{
            with: { userId: 'u2', username: 'bob', displayName: 'Bob', avatarUrl: null },
            last: { text: 'Hi &lt;Alice&gt;', createdAt: new Date().toISOString() },
            unread: 1,
          }],
        }),
      } as any;
    }
    if (s === '/api/dm/id/u2') {
      return {
        ok: true,
        json: async () => ({
          with: { userId: 'u2', username: 'bob', displayName: 'Bob' },
          messages: [{ id: 1, text: 'Hi &lt;Alice&gt;', mine: false, read: false, createdAt: new Date().toISOString() }],
        }),
      } as any;
    }
    if (s === '/api/dm/id/u2/read') return { ok: true, json: async () => ({ unread: 0 }) } as any;
    if (s === '/api/rankings/me') return { ok: true, json: async () => ({ userId: 'u1', minGames: 5, ratings: {} }) } as any;
    return { ok: true, json: async () => ({ items: [], unread: 0, dmUnread: 1, players: [], minGames: 5, pagination: { page: 1, total: 0, totalPages: 1 } }) } as any;
  });

  render(<App />, document.getElementById('app')!);
  await flush();

  // Incoming DM with silent: true updates badge without chiming
  h.fire('private_message:receive', {
    messageId: 'm-silent', fromUserId: 'u3', fromUsername: 'Carol', conversationWith: 'u3',
    text: 'silent ping', timestamp: Date.now(), silent: true,
  });
  await flush();
  expect(chimes).toHaveBeenCalledTimes(0);
  expect(shell.dmThreads.value.u3?.messages).toHaveLength(1);

  // Incoming DM without silent chimes once and pushes DM toast
  h.fire('private_message:receive', {
    messageId: 'm-loud', fromUserId: 'u3', fromUsername: 'Carol', conversationWith: 'u3',
    text: 'loud ping', timestamp: Date.now(),
  });
  await flush();
  expect(chimes).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[data-testid=toast-dm]')).not.toBeNull();

  // Open drawer → loads conversations → click Bob → loads history + decodes &lt;Alice&gt; + marks read
  (document.querySelector('[data-testid=dm-toggle]') as HTMLButtonElement).click();
  await flush();
  (document.querySelector('[data-testid=dm-thread-u2]') as HTMLButtonElement).click();
  await flush();
  expect(document.querySelector('[data-testid=dm-log]')?.textContent).toContain('Hi <Alice>');
  expect(fetchSpy.mock.calls.some(([u]) => String(u) === '/api/dm/id/u2/read')).toBe(true);

  // Send reply
  const input = document.querySelector('.v2-dm__form input') as HTMLInputElement;
  input.value = 'hello bob';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
  (document.querySelector('.v2-dm__form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  expect(h.client.emit).toHaveBeenCalledWith('private_message:send', { toUserId: 'u2', text: 'hello bob' });

  // Disconnect clears all DM/notification state
  disconnect();
  expect(shell.dmThreads.value).toEqual({});
  expect(shell.notifications.value).toEqual([]);
  expect(shell.toasts.value).toEqual([]);
});

test('F586 page:set fires on route changes between lobby/rankings and room', async () => {
  const sockEmit = h.client.socket.emit as ReturnType<typeof vi.fn>;
  sockEmit.mockClear();

  navigate('/room?id=%23ABC');
  await flush();
  expect(sockEmit).toHaveBeenCalledWith('page:set', { page: 'room' });

  navigate('/');
  await flush();
  expect(sockEmit).toHaveBeenCalledWith('page:set', { page: 'lobby' });
});

/** Stateful bell + DM server: read state lives here, so a badge the client only hid locally comes back on the next poll. */
function fakeBellServer(init: { items?: any[]; dm?: number } = {}) {
  const srv = { items: init.items ?? [], dm: init.dm ?? 0, readPosts: 0 };
  vi.mocked(fetch).mockImplementation(async (url: any, opts: any) => {
    const s = String(url);
    const unread = () => srv.items.filter((n) => !n.read).length;
    if (s === '/api/notifications/read') {
      srv.readPosts++;
      const { id } = JSON.parse(opts.body);
      srv.items = srv.items.map((n) => (id == null || n.id === id ? { ...n, read: true } : n));
      return Response.json({ unread: unread() });
    }
    if (s === '/api/notifications') return Response.json({ items: srv.items, unread: unread(), dmUnread: srv.dm });
    if (s === '/api/dm/id/u2/read') { srv.dm = 0; return Response.json({ unread: 0 }); }
    if (s === '/api/dm/id/u2') return Response.json({ with: { userId: 'u2', displayName: 'Bob' }, messages: [] });
    if (s === '/api/dm') return Response.json({ conversations: srv.dm ? [{ with: { userId: 'u2', displayName: 'Bob' }, unread: srv.dm }] : [] });
    if (s === '/api/friends') return Response.json({ friends: [], incoming: [], outgoing: [] });
    if (s === '/api/challenges') return Response.json({ incoming: [], outgoing: [] });
    return Response.json({ userId: 'u1', ratings: {}, players: [], clubs: [], minGames: 5, pagination: { page: 1, total: 0, totalPages: 1 } });
  });
  return srv;
}
const friendReq = (id: number, read = false) => ({ id, type: 'friend_request', read, createdAt: new Date().toISOString(), payload: { from: { username: `p${id}`, displayName: `P${id}` } } });
const bell = () => document.querySelector('[data-testid=notif-bell]') as HTMLButtonElement;
const badge = () => document.querySelector('[data-testid=notif-badge]')?.textContent ?? null;
const unreadRows = () => document.querySelectorAll('[data-testid=notif-panel] .is-unread').length;
const setHidden = (v: boolean) => vi.spyOn(document, 'hidden', 'get').mockReturnValue(v);

test('opening the bell marks everything seen: badge stays gone after a poll, new rows stay highlighted until it closes', async () => {
  const srv = fakeBellServer({ items: [friendReq(2), friendReq(1, true)] });
  render(<App />, document.getElementById('app')!);
  await shell.refreshNotifications();
  await flush();
  expect(badge()).toBe('1'); // not viewed yet: polling alone never marks it
  expect(srv.readPosts).toBe(0);

  bell().click();
  await flush();
  expect(badge()).toBeNull();
  expect(unreadRows()).toBe(1);
  await shell.refreshNotifications(); // a poll while open keeps the highlight
  await flush();
  expect([badge(), unreadRows(), srv.readPosts]).toEqual([null, 1, 1]);

  bell().click();
  await shell.refreshNotifications();
  await flush();
  expect(badge()).toBeNull();
  bell().click();
  await flush();
  expect(unreadRows()).toBe(0);
});

test('a push while the bell is open is seen at once; in a hidden tab only when the tab is shown again', async () => {
  const srv = fakeBellServer();
  shell.startShellStore();
  render(<App />, document.getElementById('app')!);
  await flush();
  bell().click();
  await flush();
  const push = (id: number) => { srv.items = [friendReq(id), ...srv.items]; h.fire('notify:new', { ...friendReq(id), unread: 1, silent: true }); };
  push(5);
  await flush();
  expect([badge(), unreadRows(), srv.readPosts]).toEqual([null, 1, 1]);

  setHidden(true);
  push(6);
  await flush();
  expect([badge(), srv.readPosts]).toEqual(['1', 1]);
  setHidden(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  expect([badge(), srv.readPosts]).toEqual([null, 2]);
});

test('a failed read request leaves the badge up', async () => {
  fakeBellServer({ items: [friendReq(1)] });
  const real = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (url: any, opts: any) => (String(url) === '/api/notifications/read' ? new Response(null, { status: 500 }) : real(url, opts)));
  render(<App />, document.getElementById('app')!);
  bell().click();
  await flush();
  expect(badge()).toBe('1');
});

test('the Social #notifs view counts as seeing the notifications', async () => {
  const srv = fakeBellServer({ items: [friendReq(1)] });
  await preloadPage('social');
  navigate('/social#notifs', { replace: true });
  render(<App />, document.getElementById('app')!);
  await flush();
  await flush();
  expect(document.querySelector('.sc-notifs')).not.toBeNull();
  expect([badge(), srv.readPosts]).toEqual([null, 1]);
  expect(document.querySelectorAll('.sc-notifs .is-unread').length).toBe(1);
});

test.each([
  ['reopening the thread', async () => { await shell.openDm('u2'); }],
  ['reopening the drawer on the same thread', async () => { shell.toggleDmDrawer(true); }],
])('DM in an already loaded thread is read on the server by %s', async (_name, reopen) => {
  const srv = fakeBellServer();
  await shell.openDm('u2');
  shell.toggleDmDrawer(false);
  srv.dm = 1;
  h.fire('private_message:receive', { messageId: 'm9', fromUserId: 'u2', conversationWith: 'u2', text: 'yo', silent: true });
  expect(shell.dmUnread.value).toBe(1);
  await reopen();
  await flush();
  await shell.refreshNotifications(); // next poll
  expect([srv.dm, shell.dmUnread.value]).toEqual([0, 0]);
});

test('DM arriving in the open thread of a hidden tab is read when the tab is shown', async () => {
  const srv = fakeBellServer();
  shell.startShellStore();
  await shell.openDm('u2');
  setHidden(true);
  srv.dm = 1;
  h.fire('private_message:receive', { messageId: 'm10', fromUserId: 'u2', conversationWith: 'u2', text: 'yo', silent: true });
  await flush();
  expect([srv.dm, shell.dmUnread.value]).toEqual([1, 1]);
  setHidden(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  expect([srv.dm, shell.dmUnread.value]).toEqual([0, 0]);
});

test('the room-gone notice is the same floating pill as "Reconnecting…", not the old full-width strip', async () => {
  render(<App />, document.getElementById('app')!);
  await flush();
  expect(document.querySelector('.v2-notice')).toBeNull();

  notice.value = 'Phòng không tồn tại.';
  await flush();
  const pill = document.querySelector('.v2-notice')!;
  expect([pill.textContent, pill.getAttribute('role')]).toEqual(['Phòng không tồn tại.', 'status']);
  expect(pill.classList.contains('status-banner') && pill.classList.contains('visible')).toBe(true);
  // SocketClient owns #status-banner: the notice is its own element and leaves the connection pill alone.
  const conn = document.getElementById('status-banner')!;
  expect(conn).not.toBe(pill);
  expect([conn.textContent, conn.classList.contains('visible')]).toEqual(['', false]);

  notice.value = '';
  await flush();
  expect(document.querySelector('.v2-notice')).toBeNull();
});

test('"back to your game" and "match ready" are pills with their button, in one stack with the connection pill', async () => {
  render(<App />, document.getElementById('app')!);
  elsewhere.value = 'R1';
  tmatchElsewhere.value = { tournamentId: 'T1', pairingId: 'P1' } as any;
  pendingMatch.value = { tournamentId: 'T1', pairingId: 'P2', opponentName: 'Eve', noShowAt: Date.now() + 60_000 } as any;
  await flush();
  const pills = [...document.querySelectorAll('.v2-return')];
  expect(pills).toHaveLength(3);
  const stack = document.getElementById('status-banner')!.parentElement!;
  for (const p of pills) {
    expect([p.classList.contains('status-banner'), p.classList.contains('visible'), p.parentElement === stack, p.querySelectorAll('button').length]).toEqual([true, true, true, 1]);
  }
  pendingMatch.value = null;
  tmatchElsewhere.value = null;
  await flush();
  (document.querySelector('.v2-return button') as HTMLElement).click();
  expect([route.value.name, route.value.query.get('id')]).toEqual(['room', 'R1']);
  elsewhere.value = null;
});

test('the back-to-game pill stays on the home screen; only the desktop CSS hides it, because phones hide the "your game" card', async () => {
  const fs = await import('node:fs' as any);
  await preloadPage('home');
  navigate('/');
  render(<App />, document.getElementById('app')!);
  elsewhere.value = 'R1';
  await flush();
  expect(document.querySelectorAll('.v2-return--game')).toHaveLength(1);
  expect(fs.readFileSync('src/app.css', 'utf8')).toMatch(/@media \(min-width: 861px\) \{ body\.zen-lobby\.is-home \.v2-return--game \{ display: none; \} \}/);
  elsewhere.value = null;
});

// #681, was client/tests/private-chat-online-paging (#490/#497): a member's DM window said whether the partner is online.
test('the open DM thread shows the partner’s presence', async () => {
  render(<App />, document.getElementById('app')!);
  await flush();
  await shell.openDm('u2', { displayName: 'Bob', online: true });
  await flush();
  expect(document.querySelector('[data-testid=dm-drawer] .pres-dot')).not.toBeNull();
});

const statusText = () => document.querySelector('.v2-dm__status')?.textContent ?? null;
/** Open Bob's thread and return the ack of the status query it sent. */
async function openWithQuery() {
  render(<App />, document.getElementById('app')!);
  await flush();
  await shell.openDm('u2', { displayName: 'Bob' });
  await flush();
  const call = h.client.emitAck.mock.calls.find((c: any[]) => c[0] === 'lobby:online_query')!;
  expect(call[1]).toEqual({ ids: ['u2'] });
  return call[3] as (err: Error | null, res?: unknown) => void;
}

test('#681 DM status: a friend keeps the friend wording, a stranger is listed or offline, going offline drops it', async () => {
  fakeBellServer({ dm: 1 });
  const ack = await openWithQuery();
  expect(statusText()).toBeNull(); // unknown is not "offline"
  ack(null, { online: [], st: { u2: { c: 'on', k: 'play', a: 1 } } });
  await flush();
  expect(statusText()).toBe(t('presence.playing_away'));
  await shell.loadDmConversations();
  await flush();
  expect(statusText()).toBe(t('presence.playing_away'));
  h.fire('user:status', { userId: 'u2', status: 'offline' });
  await flush();
  expect(statusText()).toBe(t('presence.offline'));
  ack(null, { online: ['u2'] });
  await flush();
  expect(statusText()).toBe(t('presence.online'));
  ack(null, { online: [] });
  await flush();
  expect(statusText()).toBe(t('presence.offline'));
});

test('#681 DM status is rechecked every 20 s only while the thread is on screen', async () => {
  fakeBellServer();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await openWithQuery();
    const queries = () => h.client.emitAck.mock.calls.filter((c: any[]) => c[0] === 'lobby:online_query').length;
    const first = queries();
    await vi.advanceTimersByTimeAsync(20000);
    expect(queries()).toBe(first + 1);
    shell.toggleDmDrawer(false);
    await vi.advanceTimersByTimeAsync(60000);
    expect(queries()).toBe(first + 1);
  } finally { vi.useRealTimers(); }
});
