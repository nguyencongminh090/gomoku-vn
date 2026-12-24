/** F592: persistent shell DM drawer, notification bell/panel, challenge/invite toasts, F573 single-tab sound/redirect, F586 page:set. */
import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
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
const { setLang, t } = await import('../src/i18n');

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

const terms = { boardSize: 19, winningRule: 'caro', ranked: true, ruleWall: false, rulePortal: false, ruleSwap2: false, timerMode: 'blitz', timerSeconds: 300, timerIncrementSeconds: 3 };
const cat = () => t('rankings.cat_caro');
const rated = () => t('challenge.rated');
const blitz = "5'+3s";
/** The toast has Accept, and so has the bell row: both must say every term (#698, #713). */
const TERMS: Array<[string, object, () => string[]]> = [
  ['blitz', {}, () => [cat(), '19×19', blitz, rated()]],
  ['per move', { settings: { ...terms, timerMode: 'per_move', timerSeconds: 45 } }, () => [cat(), '19×19', t('challenge.clock_move', { s: 45 }), rated()]],
  ['per game', { settings: { ...terms, timerMode: 'per_game', timerSeconds: 600 } }, () => [cat(), '19×19', t('challenge.clock_game', { s: 600 }), rated()]],
  ['wall', { settings: { ...terms, ruleWall: true } }, () => [cat(), '19×19', t('modal.rule_wall'), blitz, rated()]],
  ['portal', { settings: { ...terms, rulePortal: true } }, () => [cat(), '19×19', t('modal.rule_portal'), blitz, rated()]],
  ['swap2', { settings: { ...terms, ruleSwap2: true } }, () => [cat(), '19×19', 'Swap2', blitz, rated()]],
  ...['taraguchi10', 'yamaguchi'].map((o): [string, object, () => string[]] => [
    o, { settings: { ...terms, boardSize: 15, winningRule: 'renju', openingRule: o } },
    () => [t('rankings.cat_renju'), '15×15', t(`rule.opening_${o}`), blitz, rated()],
  ]),
  ['stake and series', { stake: 'swap', games: 3 }, () => [t('challenge.stake_swap'), cat(), '19×19', blitz, t('challenge.best_of', { n: 3 }), rated()]],
  ['friendly', { rated: false, settings: { ...terms, ranked: false } }, () => [cat(), '19×19', blitz, t('room.mode_friendly')]],
  ['no settings, per move chip', { settings: undefined, time: 'm30', stake: 'swap' }, () => [cat(), t('home.per_move', { s: 30 }), t('room.mode_rated'), t('challenge.stake_swap')]],
  ['no settings, blitz chip', { settings: undefined, time: '3+2' }, () => [cat(), '3+2', t('room.mode_rated')]],
];

async function challengeArrives(over: object, lang: 'vi' | 'en' = 'vi') {
  await setLang(lang); // without a dictionary t() returns the bare key and drops {s} / {n}
  render(<App />, document.getElementById('app')!);
  await flush();
  const item = {
    id: 12, type: 'challenge', read: false, createdAt: new Date().toISOString(), unread: 1,
    payload: { challengeId: 'ch2', rule: 'caro', time: null, rated: true, settings: terms, games: 1, stake: 'none', from: { displayName: 'Carol' }, ...over },
  };
  vi.mocked(fetch).mockImplementation(async () => Response.json({ items: [item], unread: 1, dmUnread: 0 }));
  h.fire('notify:new', item);
  await flush();
  const toast = document.querySelector('[data-testid=toast-challenge] .v2-toast__sub')?.textContent;
  (document.querySelector('[data-testid=notif-bell]') as HTMLButtonElement).click();
  await flush();
  // The open bell hides the toast (#716), so the toast's terms are read before.
  return [toast, document.querySelector('[data-testid=notif-challenge-terms]')?.textContent];
}

test.each(TERMS)('#713: challenge toast and bell row terms, %s', async (_name, over, expected) => {
  const shown = await challengeArrives(over);
  const line = expected().join(', ');
  expect(shown).toEqual([line, line]);
});

test('#713: the challenge terms in English', async () => {
  try {
    const shown = await challengeArrives({ settings: { ...terms, ruleWall: true, timerMode: 'per_move', timerSeconds: 30 } }, 'en');
    const line = 'Caro VN, 19×19, Wall, 30s per move, Rated';
    expect(shown).toEqual([line, line]);
  } finally { await setLang('vi'); }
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

// ── #672: v1 platform-shell + social-bell ───────────────────────────────────

type Route_ = (url: string, init?: RequestInit) => Response | Promise<Response> | undefined;
const routes = (r: Route_) => vi.mocked(fetch).mockImplementation(async (url: any, init?: RequestInit) =>
  (await r(String(url), init)) ?? Response.json({ items: [], unread: 0, players: [], clubs: [], minGames: 5, pagination: { page: 1, total: 0, totalPages: 1 } }));
const el = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const click = async (s: string | Element) => { (typeof s === 'string' ? el(s) : s as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); await flush(); };
const mount = async () => { render(<App />, el('#app')); await flush(); };
const panelRows = () => [...document.querySelectorAll('[data-testid=notif-panel] .pbell__item')];

test('the account menu closes on an outside click and Escape; aria-expanded follows', async () => {
  await mount();
  const chip = () => el('[data-testid=me]');
  const menu = () => el('.pnav__menu');
  expect(menu().hidden).toBe(true);
  await click(chip());
  expect([menu().hidden, chip().getAttribute('aria-expanded')]).toEqual([false, 'true']);
  await click(document.body);
  expect(menu().hidden).toBe(true);
  await click(chip());
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await flush();
  expect([menu().hidden, chip().getAttribute('aria-expanded')]).toEqual([true, 'false']);
});

test('the chip menu shows the most-played rating under the name, the chip itself stays name-only; staff get the admin entry', async () => {
  shell._resetShellForTest();
  routes((url) => (url === '/api/shell' || url === '/api/rankings/me'
    ? Response.json(url === '/api/shell'
      ? { me: { userId: 'u1', username: 'zed', ratings: { freestyle: { rating: 1700.4, games: 3 }, caro: { rating: 1612.2, games: 80 } } }, admin: { permissions: ['admin.access'] }, notifications: { items: [], unread: 0 } }
      : { userId: 'u1', username: 'zed', ratings: { freestyle: { rating: 1700.4, games: 3 }, caro: { rating: 1612.2, games: 80 } } })
    : url === '/api/admin/me' ? Response.json({ role: 'moderator', permissions: ['admin.access'] }) : undefined));
  disconnect();
  connect();
  shell.startShellStore();
  await mount();
  await flush();
  expect(el('.pnav__who small').textContent).toBe(`${t('rankings.cat_caro')} 1612`);
  expect(el('.pnav__me small')).toBeNull();
  expect(el('[data-testid=nav-admin]')).not.toBeNull();
});

test('nav right cluster is [mode][chat][bell][me]; the mode button flips the colour mode', async () => {
  const set = vi.fn();
  vi.stubGlobal('getColorMode', () => 'dark');
  vi.stubGlobal('setColorMode', set);
  await mount();
  const kids = [...el('.pnav__right').children];
  expect(kids).toHaveLength(4);
  expect(kids.map((k) => k.getAttribute('data-testid') ?? k.querySelector('[data-testid]')?.getAttribute('data-testid') ?? k.className))
    .toEqual(['pnav__mode', 'dm-toggle', 'notif-bell', 'me']);
  expect(kids[0]!.querySelectorAll('svg line')).toHaveLength(8);
  await click(kids[0]!);
  expect(set).toHaveBeenCalledWith('light');
});

test('a guest gets a chip with Settings + Create account and no bell; a visitor gets a login link', async () => {
  me.value = { userId: 'g', displayName: 'Guest', isGuest: true };
  await mount();
  expect(el('[data-testid=notif-bell]')).toBeNull();
  expect([...document.querySelectorAll('.pnav__menu .pnav__item')].map((a) => a.getAttribute('data-testid'))).toEqual(['nav-settings', 'nav-signup']);
  me.value = null;
  await flush();
  expect(el('.pnav__login').getAttribute('href')).toContain('/login');
  expect(el('[data-testid=me]')).toBeNull();
});

test('the chat button carries the unread DM count', async () => {
  await mount();
  shell.dmUnread.value = 4;
  await flush();
  expect(el('[data-testid=dm-badge]').textContent).toBe('4');
  expect(el('[data-testid=dm-toggle]').getAttribute('aria-label')).toContain('(4)');
  shell.dmUnread.value = 0;
  await flush();
  expect(el('[data-testid=dm-badge]')).toBeNull();
});

test('the toast stack keeps at most five, as text, and each leaves after its time', () => {
  vi.useFakeTimers();
  try {
    for (let i = 0; i < 7; i++) shell.pushToast({ kind: 'info', text: `t${i}` });
    expect(shell.toasts.value.map((x) => x.text)).toEqual(['t2', 't3', 't4', 't5', 't6']);
    vi.advanceTimersByTime(5001);
    expect(shell.toasts.value).toEqual([]);
  } finally { vi.useRealTimers(); }
});

test('notification text and target: clubs, club events, finished challenges and hostile names', async () => {
  await setLang('vi');
  const n = (type: string, payload: object = {}) => ({ id: 1, type, read: false, createdAt: '', payload: { club: { slug: 'a b', name: 'Caro' }, from: { username: 'x', displayName: '<b>Xi</b>' }, ...payload } });
  expect(shell.notifText(n('club_invite'))).toBe(t('notif.club_invite', { name: '<b>Xi</b>', club: 'Caro' }));
  expect([shell.notifTarget(n('club_invite')), shell.notifTarget(n('club_request')), shell.notifTarget(n('club_event'))])
    .toEqual(['/c/a%20b', '/c/a%20b#ch=requests', '/c/a%20b#ch=events']);
  for (const type of ['club_mention', 'club_all', 'club_pin']) expect(shell.notifTarget(n(type))).toBe('/c/a%20b#ch=chat');
  const ev = n('club_event', { event: { title: 'Giao hữu', startsAt: '2026-12-01T13:00:00.000Z' } });
  expect(shell.notifText(ev)).toContain('Giao hữu');
  expect(shell.notifText(ev)).toMatch(/\d{1,2}:\d{2}/);
  expect(shell.notifText(n('room_invite_declined', { roomName: '#ABC' }))).toContain('#ABC');
  expect(shell.notifTarget(n('challenge_accepted', { roomId: 'r 1' }))).toContain('r%201');
  expect(shell.notifTarget(n('friend_accepted'))).toBe('/u/x');
});

const INVITE = { id: 7, type: 'room_invite', read: false, createdAt: new Date().toISOString(),
  payload: { inviteId: 'inv1', roomId: '#ABC', roomName: '<img src=x>', from: { username: 'alice', displayName: 'ALICE' } } };
async function bellWithInvite(answer: () => Response | Promise<Response>) {
  await setLang('vi');
  const srv = fakeBellServer({ items: [INVITE] });
  const base = vi.mocked(fetch).getMockImplementation()!;
  const calls: Array<[string, string]> = [];
  vi.mocked(fetch).mockImplementation(async (url: any, init?: RequestInit) => {
    calls.push([init?.method ?? 'GET', String(url)]);
    return String(url).startsWith('/api/room-invites/') ? answer() : base(url, init);
  });
  await mount();
  await shell.refreshNotifications();
  await click(bell());
  return { srv, calls };
}
const inviteRow = () => el('[data-testid=notif-invite]');
const inviteButtons = () => [...inviteRow().querySelectorAll('button')];

test('bell invite: a non-link row, room name as text; Accept locks both buttons and 200 goes to the room', async () => {
  let release!: (r: Response) => void;
  const { calls } = await bellWithInvite(() => new Promise<Response>((r) => { release = r; }));
  expect(inviteRow().tagName).toBe('DIV');
  expect(inviteRow().querySelector('a, img')).toBeNull();
  expect(inviteRow().textContent).toContain('<img src=x>');
  await click(inviteButtons()[0]!);
  expect(inviteButtons().map((b) => b.disabled)).toEqual([true, true]);
  h.fire('notify:new', friendReq(9)); // a live push re-renders the panel: the lock stays
  await flush();
  expect(inviteButtons().map((b) => b.disabled)).toEqual([true, true]);
  release(Response.json({ roomId: '#ABC' }));
  await flush();
  expect(calls).toContainEqual(['POST', '/api/room-invites/inv1/accept']);
  expect([route.value.name, route.value.query.get('id')]).toEqual(['room', '#ABC']);
});

test('bell invite: 409 shows the server message and re-enables; Decline sends DELETE and refetches', async () => {
  let status = 409;
  const { calls } = await bellWithInvite(() => Response.json(status === 409 ? { error: 'Đang ở phòng khác.' } : {}, { status }));
  await click(inviteButtons()[0]!);
  expect(el('.pbell__err').textContent).toBe('Đang ở phòng khác.');
  expect(inviteButtons().map((b) => b.disabled)).toEqual([false, false]);
  expect(route.value.name).toBe('rankings');
  status = 200;
  const before = calls.filter((c) => c[1] === '/api/notifications').length;
  await click(inviteButtons()[1]!);
  expect(calls).toContainEqual(['DELETE', '/api/room-invites/inv1']);
  expect(calls.filter((c) => c[1] === '/api/notifications').length).toBeGreaterThan(before);
});

test('bell invite: 404 swaps the buttons for the expired text and marks it read', async () => {
  const { srv } = await bellWithInvite(() => Response.json({}, { status: 404 }));
  const posts = srv.readPosts;
  await click(inviteButtons()[0]!);
  expect(inviteButtons()).toEqual([]);
  expect(inviteRow().textContent).toContain(t('notif.room_gone'));
  expect(srv.readPosts).toBeGreaterThan(posts);
  expect(route.value.name).toBe('rankings');
});

test('"mark all" sends no id and keeps the request alive past a navigation (keepalive)', async () => {
  const reads: RequestInit[] = [];
  routes((url, init) => (url === '/api/notifications/read' ? (reads.push(init!), Response.json({ unread: 0 })) : undefined));
  await shell.markNotifRead(null);
  expect([reads[0]!.keepalive, reads[0]!.body]).toEqual([true, '{}']);
});

// ── #695: v1 private-chat.js desktop notifications (B159) ───────────────────
describe('#695 desktop notification for a private message', () => {
  type Shown = { title: string; body?: string; tag?: string; onclick?: () => void; close: ReturnType<typeof vi.fn> };
  const setup = async (permission: string, focused = false) => {
    const shown: Shown[] = [];
    const request = vi.fn(async () => 'granted');
    vi.stubGlobal('Notification', Object.assign(function (this: Shown, title: string, o: NotificationOptions) {
      Object.assign(this, { title, body: o.body, tag: o.tag, close: vi.fn() });
      shown.push(this);
    }, { permission, requestPermission: request }));
    vi.spyOn(document, 'hasFocus').mockReturnValue(focused);
    shell.setShellSoundPlayer(() => {});
    connect();
    await flush();
    return { shown, request };
  };
  const incoming = (extra: object = {}) => h.fire('private_message:receive', {
    messageId: `n${Math.random()}`, fromUserId: 'u2', fromUsername: 'Bob', conversationWith: 'u2', text: 'a &lt; b', timestamp: Date.now(), ...extra,
  });
  afterEach(() => { vi.restoreAllMocks(); });

  test('shows sender and decoded text in the background; a click focuses the page and opens that thread', async () => {
    const { shown, request } = await setup('granted');
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});
    incoming();
    expect(shown.map(({ title, body, tag }) => ({ title, body, tag }))).toEqual([{ title: `${t('private_chat.notif_from')} Bob`, body: 'a < b', tag: 'pm-u2' }]);
    expect(request).not.toHaveBeenCalled();
    shown[0]!.onclick!();
    expect(focus).toHaveBeenCalled();
    expect([shell.dmOpen.value, shell.dmActivePeer.value]).toEqual([true, 'u2']);
    expect(shown[0]!.close).toHaveBeenCalled();
  });

  test('also shows for the open thread when the window lost focus or the tab is hidden', async () => {
    const { shown } = await setup('granted');
    await shell.openDm('u2', { displayName: 'Bob' });
    incoming();
    expect(shown).toHaveLength(1);
    vi.mocked(document.hasFocus).mockReturnValue(true);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    incoming();
    expect(shown).toHaveLength(2);
  });

  test.each([
    ['the page has focus', 'granted', true, {}],
    ['a sibling tab was chosen', 'granted', false, { silent: true }],
    ['the message is my own', 'granted', false, { fromUserId: 'u1' }],
    ['permission was denied', 'denied', false, {}],
    ['permission was never given', 'default', false, {}],
  ])('shows nothing when %s, and receiving never asks', async (_, permission, focused, extra) => {
    const { shown, request } = await setup(permission, focused);
    incoming(extra);
    expect(shown).toEqual([]);
    expect(request).not.toHaveBeenCalled();
    expect(shell.dmThreads.value.u2!.messages).toHaveLength(1);
  });

  test('a browser without the API, or whose constructor throws (Android Chrome), still gets the message', async () => {
    await setup('granted');
    vi.stubGlobal('Notification', Object.assign(function () { throw new TypeError('Illegal constructor'); }, { permission: 'granted' }));
    incoming();
    vi.stubGlobal('Notification', undefined);
    incoming();
    expect(shell.sendDm('u2', 'hi')).toBe(true);
    expect(shell.dmThreads.value.u2!.messages).toHaveLength(2);
  });

  test.each([['default', 1], ['granted', 0], ['denied', 0]])('sending with permission "%s" asks %i time(s); an empty message never asks', async (permission, asked) => {
    const { request } = await setup(permission);
    shell.sendDm('u2', '  ');
    expect(request).not.toHaveBeenCalled();
    shell.sendDm('u2', 'hi');
    expect(request).toHaveBeenCalledTimes(asked);
    expect(h.client.emit).toHaveBeenCalledWith('private_message:send', { toUserId: 'u2', text: 'hi' });
  });
});

// #716: the toast stack sat over the open bell panel, showing the same challenge twice.
const challengeItem = (id: number) => ({ id, type: 'challenge', read: false, createdAt: new Date().toISOString(), payload: { challengeId: `c${id}`, rule: 'caro', time: '3+2', rated: true, from: { displayName: 'Carol' } } });
const inviteItem = (id: number) => ({ id, type: 'room_invite', read: false, createdAt: new Date().toISOString(), payload: { inviteId: `i${id}`, roomName: 'Arena', from: { displayName: 'Bob' } } });
const KINDS = [['challenge', challengeItem, 'notif-challenge'], ['room_invite', inviteItem, 'notif-invite']] as const;
const toastsOf = (kind: string) => document.querySelectorAll(`[data-testid=toast-${kind}]`).length;

/** A bell server holding `items`, whose challenge / invite answer requests end with `status`. */
function answering(items: any[], status = 200) {
  const srv = fakeBellServer({ items });
  const real = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (url: any, opts: any) => (/^\/api\/(challenges|room-invites)\//.test(String(url))
    ? Response.json(status === 200 && String(url).endsWith('/accept') ? { roomId: '#NEW' } : {}, { status })
    : real(url, opts)));
  return srv;
}
async function arrive(...items: any[]) {
  for (const item of items) h.fire('notify:new', { ...item, silent: true });
  await flush();
}
async function mountWith(...items: any[]) {
  render(<App />, document.getElementById('app')!);
  await flush();
  await arrive(...items);
}
async function clickBell() { bell().click(); await flush(); }

test.each(KINDS)('#716: the open bell hides the %s toast that has a row, and an unanswered one comes back', async (kind, make, row) => {
  answering([make(40)]);
  await mountWith(make(40));
  expect(toastsOf(kind)).toBe(1);
  await clickBell();
  expect([toastsOf(kind), document.querySelectorAll(`[data-testid=${row}]`).length]).toEqual([0, 1]);
  expect(shell.toasts.value).toHaveLength(1);
  await clickBell();
  expect(toastsOf(kind)).toBe(1);
});

test.each(KINDS.flatMap(([kind, make, row]) => ([['accept', 200], ['decline', 200], ['accept', 404], ['decline', 404]] as const)
  .map(([act, status]) => [kind, act, status, make, row] as const)))(
  '#716: a %s answered from the panel (%s, %i) leaves no toast', async (kind, act, status, make, row) => {
    answering([make(41)], status);
    await mountWith(make(41));
    await clickBell();
    (document.querySelectorAll(`[data-testid=${row}] button`)[act === 'accept' ? 0 : 1] as HTMLButtonElement).click();
    await flush();
    await flush();
    expect(shell.toasts.value).toEqual([]);
    shell.toggleNotifPanel(false);
    navigate('/rankings');
    await flush();
    expect(toastsOf(kind)).toBe(0);
  });

test.each(KINDS)('#716: a failed %s answer keeps the toast', async (kind, make, row) => {
  answering([make(42)], 500);
  await mountWith(make(42));
  await clickBell();
  (document.querySelector(`[data-testid=${row}] .pbtn--primary`) as HTMLButtonElement).click();
  await flush();
  expect(shell.toasts.value).toHaveLength(1);
  await clickBell();
  expect(toastsOf(kind)).toBe(1);
});

test('#716: only rows the panel shows hide their toast; info and DM toasts stay', async () => {
  const items = [challengeItem(1), ...[9, 8, 7, 6, 5, 4, 3].map((i) => friendReq(100 + i)), challengeItem(2)];
  answering(items);
  await mountWith();
  await shell.refreshNotifications();
  shell.pushToast({ kind: 'challenge', text: 'in', challengeId: 'c1', notifId: 1 });
  shell.pushToast({ kind: 'challenge', text: 'ninth', challengeId: 'c2', notifId: 2 });
  shell.pushToast({ kind: 'info', text: 'info' });
  shell.pushToast({ kind: 'dm', text: 'dm', peerId: 'u2' });
  await clickBell();
  expect([...document.querySelectorAll('.v2-toast__text')].map((e) => e.textContent)).toEqual(['ninth', 'info', 'dm']);
});

// A signed-in user is bounced from /login to the lobby: the nav goes and comes back, and the panel must not reopen with it.
test.each([['the room page', '/room?id=%23ABC', 'room'], ['the login bounce', '/login', 'home']])('#716: the panel closed by %s hides no toast', async (_name, to, end) => {
  answering([challengeItem(43)]);
  await preloadPage('login'); // the bounce runs when the lazy page mounts: a cold import outlasts flush()
  await mountWith(challengeItem(43));
  await clickBell();
  navigate(to);
  await flush();
  expect(document.querySelector('[data-testid=notif-panel]')).toBeNull();
  expect([route.value.name, shell.notifOpen.value, toastsOf('challenge')]).toEqual([end, false, 1]);
});

test('#716: a challenge arriving while the bell is open is a row with the toast\'s id and can be accepted there', async () => {
  const srv = answering([]);
  await mountWith();
  await clickBell();
  srv.items = [challengeItem(44)];
  await arrive(challengeItem(44));
  expect(shell.toasts.value.map((x) => x.notifId)).toEqual([44]);
  expect(shell.notifications.value.map((n) => n.id)).toEqual([44]);
  expect(toastsOf('challenge')).toBe(0);
  (document.querySelector('[data-testid=notif-challenge] .pbtn--primary') as HTMLButtonElement).click();
  await flush();
  expect([route.value.query.get('id'), shell.toasts.value]).toEqual(['#NEW', []]);
});

test.each([['accept', '/accept', 'POST'], ['decline', '', 'DELETE']])('#716: a challenge answered from the Social list (%s) leaves no toast', async (_name, suffix, method) => {
  answering([challengeItem(45)]);
  const real = vi.mocked(fetch).getMockImplementation()!;
  vi.mocked(fetch).mockImplementation(async (url: any, opts: any) => (String(url) === '/api/challenges'
    ? Response.json({ incoming: [{ id: 'c45', from: { username: 'carol', displayName: 'Carol' }, rule: 'caro', time: '3+2', rated: true }], outgoing: [] })
    : real(url, opts)));
  await preloadPage('social');
  navigate('/social', { replace: true });
  await mountWith(challengeItem(45));
  await flush();
  expect(toastsOf('challenge')).toBe(1);
  (document.querySelectorAll('[data-challenge=c45] button')[suffix ? 0 : 1] as HTMLButtonElement).click();
  await flush();
  await flush();
  expect(vi.mocked(fetch).mock.calls.some(([u, o]: any[]) => String(u) === `/api/challenges/c45${suffix}` && o?.method === method)).toBe(true);
  expect(shell.toasts.value).toEqual([]);
});

test.each(['challenge_accepted', 'room_invite_declined'])('#716: the %s info toast has a row too: hidden while the bell is open, back after', async (type) => {
  const item = { id: 46, type, read: false, createdAt: new Date().toISOString(), payload: { from: { displayName: 'Bob' } } };
  answering([item]);
  await mountWith(item);
  expect(toastsOf('info')).toBe(1);
  await clickBell();
  expect([toastsOf('info'), unreadRows()]).toEqual([0, 1]);
  await clickBell();
  expect(toastsOf('info')).toBe(1);
});

// #719: a DM toast has no panel row, so it stays drawn and the stack moves off the open panel (the CSS keys on the class;
// geometry needs a real browser).
const dmArrives = async (n: number) => {
  h.fire('private_message:receive', { messageId: `m${n}`, fromUserId: 'u2', fromUsername: 'Bob', conversationWith: 'u2', text: `hi ${n}` });
  await flush();
};
const stack = () => document.querySelector('[data-testid=toast-stack]') as HTMLElement;
const aside = () => stack().classList.contains('v2-toasts--bell');

test.each([['the bell is open when the DM arrives', true], ['the toast is up when the bell opens', false]])('#719: %s: the stack steps aside, keeps the toast and returns', async (_name, bellFirst) => {
  shell.setShellSoundPlayer(() => {});
  const srv = answering([]);
  await mountWith();
  if (bellFirst) await clickBell();
  await dmArrives(1);
  srv.dm = 1; // the server counts it too: the bell's refresh reads this
  const node = stack();
  if (!bellFirst) { expect(aside()).toBe(false); await clickBell(); }
  expect([stack() === node, aside(), toastsOf('dm'), shell.dmUnread.value]).toEqual([true, true, 1, 1]);
  await clickBell();
  expect([stack() === node, aside(), toastsOf('dm')]).toEqual([true, false, 1]);
});

test('#719: a capped stack is scrolled to its newest toast', async () => {
  shell.setShellSoundPlayer(() => {});
  answering([]);
  await mountWith();
  await clickBell();
  await dmArrives(1);
  Object.defineProperty(stack(), 'scrollHeight', { configurable: true, value: 500 });
  await dmArrives(2);
  expect(stack().scrollTop).toBe(500);
});
