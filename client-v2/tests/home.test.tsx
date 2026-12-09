/** F592: Home/Lobby parity — public landing, active game banner, rooms list (paged/search/filter), online roster, create modal, quick-match. */
import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { User } from '../src/types';

const h = vi.hoisted(() => {
  let handlers = new Map<string, Array<(...a: any[]) => void>>();
  let storedUser: User | null = null;
  const makeClient = () => {
    const map = new Map<string, Array<(...a: any[]) => void>>();
    const c = {
      socket: null as any,
      emit: vi.fn(),
      acks: [] as Array<{ ev: string; data: any; cb: (e: Error | null, r?: any) => void }>,
      emitAck(ev: string, data: any, _ms: number, cb: any) { c.acks.push({ ev, data, cb }); },
      enter: vi.fn(), detach: vi.fn(), destroy: vi.fn(), bindStatusBanner() {}, _reportPresence: vi.fn(),
      on(ev: string, cb: (...a: any[]) => void) { map.set(ev, [...(map.get(ev) ?? []), cb]); return c; },
    };
    c.socket = {
      on: c.on,
      off(ev: string, cb: (...a: any[]) => void) { map.set(ev, (map.get(ev) ?? []).filter((f) => f !== cb)); },
      emit: vi.fn(),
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
const { setLang } = await import('../src/i18n');
const { navigate, route } = await import('../src/router');
const { startRoomStore } = await import('../src/room-store');
const shell = await import('../src/shell-store');
const { Home, parseRoomCode } = await import('../src/pages/home');

const MEMBER: User = { userId: 'u1', displayName: 'Alice', isGuest: false };
const flush = () => new Promise((r) => setTimeout(r, 25));

const sampleRoom = (id: string, overrides: object = {}) => ({
  roomId: id, roomName: `Room ${id}`, state: 'waiting', winningRule: 'freestyle', ranked: true,
  playerCount: 1, userCount: 2, timerMode: 'per_move', timerSeconds: 60, timerIncrementSeconds: 0,
  players: [{ userId: 'u2', displayName: 'Bob', rating: 1520, provisional: false, avatarUrl: null }, null],
  ...overrides,
});

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {});
  localStorage.clear();
  document.body.innerHTML = '<div id="app"></div>';
  disconnect();
  shell._resetShellForTest();
  await setLang('vi');
  navigate('/', { replace: true });
});

afterEach(() => {
  render(null, document.getElementById('app')!);
  disconnect();
  shell._resetShellForTest();
  vi.restoreAllMocks();
});

test('parseRoomCode normalizes 3-char codes and rejects invalid ones', () => {
  expect(parseRoomCode('a3f')).toBe('#A3F');
  expect(parseRoomCode(' #k9p ')).toBe('#K9P');
  expect(parseRoomCode('O01')).toBeNull(); // O, 0, 1 excluded
  expect(parseRoomCode('AB')).toBeNull();
});

test('signed-out Home shows public landing with guest CTA and login link', async () => {
  me.value = null;
  h.setStoredUser(null);
  render(<Home />, document.getElementById('app')!);
  await flush();
  expect(document.querySelector('[data-testid=public-landing]')).not.toBeNull();
  expect(document.querySelector('[data-testid=landing-guest]')).not.toBeNull();
  expect(document.querySelector('[data-testid=rooms-section]')).toBeNull();
});

test('Home renders active game banner, room list (filter/search/paging), and online roster + DM handoff', async () => {
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
    const s = String(url);
    if (s === '/api/home') {
      return {
        ok: true,
        json: async () => ({
          myGame: { roomId: '#MY1', state: 'playing', opponent: 'Bob', myTurn: true, winningRule: 'freestyle', timerMode: 'per_move', timerSeconds: 60 },
          myMatches: [],
          news: [{ id: 1, body: 'Season 2 live', link: '/rankings.html' }],
          live: [{ roomId: '#LV1', black: 'Ana', white: 'Ben', viewers: 3, moves: 12, thumb: { cols: 3, rows: 3, cells: '....b..w.', last: 4 } }],
          stats: { online: 12, playing: 2, searching: 1 },
          queue: { 'freestyle|auto': 1 },
          queueEta: {},
        }),
      } as any;
    }
    if (s === '/api/profile/card/u2') {
      return {
        ok: true,
        json: async () => ({
          userId: 'u2', username: 'bob', displayName: 'Bob', friendship: 'none', can: { friend: true, dm: true },
          ratings: [{ category: 'freestyle', rating: 1520, rank: 2 }], stats: { games: 10, wins: 7 },
        }),
      } as any;
    }
    return { ok: true, json: async () => ({ items: [], unread: 0, messages: [] }) } as any;
  });

  connect();
  startRoomStore();
  render(<Home />, document.getElementById('app')!);
  await flush();

  // Active game banner + news + live featured card
  expect(document.querySelector('[data-testid=active-game-banner]')?.textContent).toContain('Bob');
  expect(document.querySelector('[data-testid=home-news]')?.textContent).toContain('Season 2 live');
  expect(document.querySelector('[data-testid=home-live-list] svg.v2-live-mini')).not.toBeNull();

  // Snapshot arrives with 2 rooms; stats says 5 total → pagination button appears
  h.fire('lobby:update', {
    rooms: [
      sampleRoom('#R01'),
      sampleRoom('#R02', { state: 'playing', playerCount: 2, players: [{ displayName: 'Carol', rating: 1600 }, { displayName: 'Dan', rating: 1580 }] }),
    ],
    stats: { rooms: 5, playing: 1, byRule: { freestyle: { total: 5 }, caro: { total: 0 }, standard: { total: 0 }, renju: { total: 0 } } },
  });
  await flush();
  expect(document.querySelectorAll('[data-room-id]')).toHaveLength(2);
  expect(document.querySelector('[data-testid=rooms-more]')).not.toBeNull();

  // Filter: live only
  (document.querySelector('[data-testid=filter-live]') as HTMLButtonElement).click();
  await flush();
  expect([...document.querySelectorAll('[data-room-id]')].map((n) => n.getAttribute('data-room-id'))).toEqual(['#R02']);

  // Reset filter + search by player name
  (document.querySelector('[data-testid=filter-all]') as HTMLButtonElement).click();
  const search = document.querySelector('[data-testid=rooms-search]') as HTMLInputElement;
  search.value = 'bob';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
  expect([...document.querySelectorAll('[data-room-id]')].map((n) => n.getAttribute('data-room-id'))).toEqual(['#R01']);

  // Reset search + paginate (rooms-more)
  search.value = '';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
  (document.querySelector('[data-testid=rooms-more]') as HTMLButtonElement).click();
  const moreReq = h.client.acks.find((a) => a.ev === 'lobby:rooms_query' && a.data.offset === 2);
  expect(moreReq).toBeDefined();
  moreReq!.cb(null, { rooms: [sampleRoom('#R03')], stats: { rooms: 3, playing: 1 } });
  await flush();
  expect(document.querySelectorAll('[data-room-id]')).toHaveLength(3);

  // Incremental patch removes #R01
  h.fire('lobby:patch', { removed: ['#R01'], upserts: [] });
  await flush();
  expect(document.querySelector('[data-room-id="#R01"]')).toBeNull();

  // Online users mirror: answer lobby:online_query, open Bob's card, click DM → opens global DM drawer
  const rosterReq = [...h.client.acks].reverse().find((a) => a.ev === 'lobby:online_query');
  expect(rosterReq).toBeDefined();
  rosterReq!.cb(null, {
    users: [
      { userId: 'u2', displayName: 'Bob', isGuest: false, ratings: { freestyle: [1520, 2, false] } },
      { userId: 'u1', displayName: 'Alice', isGuest: false, ratings: {} },
    ],
    total: 2, matched: 2,
  });
  await flush();
  (document.querySelector('[data-user-id=u2]') as HTMLButtonElement).click();
  await flush();
  expect(document.querySelector('[data-testid=modal-user-card]')?.textContent).toContain('@bob');
  (document.querySelector('[data-testid=ucard-dm]') as HTMLButtonElement).click();
  await flush();
  expect(shell.dmOpen.value).toBe(true);
  expect(shell.dmActivePeer.value).toBe('u2');
});

test('Create room modal enforces Renju/opening/blitz interlocks and submits room:create', async () => {
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ hasClubs: false, roomDefaults: null }) } as any);
  connect();
  startRoomStore();
  render(<Home />, document.getElementById('app')!);
  await flush();

  (document.querySelector('[data-testid=open-create-modal]') as HTMLButtonElement).click();
  await flush();

  const winRule = document.querySelector('[data-testid=modal-create-room] select[name=winRule]') as HTMLSelectElement;
  const boardSize = document.querySelector('[data-testid=modal-create-room] select[name=boardSize]') as HTMLSelectElement;
  const openRule = document.querySelector('[data-testid=modal-create-room] select[name=openRule]') as HTMLSelectElement;
  const timerMode = document.querySelector('[data-testid=modal-create-room] select[name=timerMode]') as HTMLSelectElement;

  // Picking Renju snaps board size to 15 and unlocks taraguchi10
  winRule.value = 'renju';
  winRule.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
  expect(boardSize.value).toBe('15');
  expect((openRule.querySelector('option[value=taraguchi10]') as HTMLOptionElement).disabled).toBe(false);

  // Picking taraguchi10 disables wall/portal
  openRule.value = 'taraguchi10';
  openRule.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
  const checkboxes = [...document.querySelectorAll('[data-testid=modal-create-room] input[type=checkbox]')] as HTMLInputElement[];
  expect(checkboxes.every((c) => c.disabled && !c.checked)).toBe(true);

  // Picking blitz enables increment
  timerMode.value = 'blitz';
  timerMode.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();

  (document.querySelector('[data-testid=modal-create-room] form') as HTMLFormElement)
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();

  const createCall = h.client.emit.mock.calls.find(([ev]) => ev === 'room:create');
  expect(createCall).toBeDefined();
  expect(createCall![1].settings).toMatchObject({
    boardSize: 15, winningRule: 'renju', openingRule: 'taraguchi10', ruleWall: false, rulePortal: false, timerMode: 'blitz',
  });
});

test('Quick match emits match:join, shows searching + cancel, and auto-navigates on match:found + room:joined', async () => {
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({}) } as any);
  connect();
  startRoomStore();
  render(<Home />, document.getElementById('app')!);
  await flush();

  (document.querySelector('[data-testid=qm-play]') as HTMLButtonElement).click();
  expect(h.client.emit).toHaveBeenCalledWith('match:join', expect.objectContaining({ rule: 'freestyle', rated: true }));

  h.fire('match:status', { waiting: true, inBucket: 2, rated: true });
  await flush();
  expect(document.querySelector('[data-testid=qm-searching]')).not.toBeNull();

  // match:found + room:joined navigates to the matched room
  h.fire('match:found', { roomId: '#QM7' });
  h.fire('room:joined', {
    roomId: '#QM7', roomName: 'QM', hostId: 'u1', users: [], state: 'waiting',
    readyDeadline: null, serverTime: Date.now(), settings: { boardSize: 17 }, matchmade: true,
  });
  await flush();
  expect(route.value.name).toBe('room');
  expect(route.value.query.get('id')).toBe('#QM7');
});
