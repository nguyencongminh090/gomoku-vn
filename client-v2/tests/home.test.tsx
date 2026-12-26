/** F592: Home/Lobby parity — public landing, active game banner, rooms screen (paged), online roster, create modal. */
import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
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

const { connect, disconnect, getClient, me } = await import('../src/socket');
const { App, preloadPage } = await import('../src/app');
const { setLang, t } = await import('../src/i18n');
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
  // #613: the home screen itself, with exactly one heading (the indexed one)
  expect(document.querySelector('#screen-home [data-testid=home-play]')).not.toBeNull();
  expect([...document.querySelectorAll('h1')].map((e) => e.id)).toEqual(['pland-title']);
  expect(document.querySelector('#pland-title')?.textContent).toBe('Cộng đồng cờ Caro trực tuyến');
});

// The landing also shows at /tournaments and /#rooms; the action must survive the page changing with the login.
test.each(['/tournaments', '/#rooms'].flatMap((from) => ['home-play', 'hh-create'].map((id) => [from, id])))(
  '#613: signed out at %s, #%s signs in as a guest and happens', async (from, id) => {
    me.value = null;
    h.setStoredUser(null);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => (String(url) === '/api/auth/guest'
      ? { ok: true, json: async () => ({ user: { userId: 'g1', displayName: 'guest1', isGuest: true } }) }
      : { ok: true, json: async () => ({ items: [], rooms: [] }) }) as any);
    navigate(from, { replace: true });
    await Promise.all([preloadPage('home'), preloadPage('tournament')]);
    render(<App />, document.getElementById('app')!);
    await flush();
    document.getElementById(id)!.click();
    await flush();
    await flush();
    expect([route.value.name, route.value.hash]).toEqual(['home', id === 'home-play' ? '#rooms' : '']);
    if (id === 'hh-create') expect(document.querySelector('[data-testid=modal-create-room]')).not.toBeNull();
  });

test.each([
  ['home-play', () => document.querySelector<HTMLElement>('[data-testid=home-play]')!.click()],
  ['create', () => document.querySelector<HTMLElement>('#hh-create')!.click()],
])('#613: signed out, %s signs in as a guest first, then does it', async (what, click) => {
  me.value = null;
  h.setStoredUser(null);
  const posted: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
    posted.push(String(url));
    if (String(url) === '/api/auth/guest') return { ok: true, json: async () => ({ user: { userId: 'g1', displayName: 'guest1', isGuest: true } }) } as any;
    return { ok: true, json: async () => ({}) } as any;
  });
  render(<Home />, document.getElementById('app')!);
  await flush();
  expect(posted).toContain('/api/home'); // real numbers on the landing
  expect(getClient()).toBeNull(); // no socket for a visitor who has not asked for anything
  click();
  await flush();
  await flush();
  expect(posted).toContain('/api/auth/guest');
  if (what === 'home-play') expect([route.value.name, route.value.hash]).toEqual(['home', '#rooms']);
  else expect(document.querySelector('[data-testid=modal-create-room]')).not.toBeNull();
});

test('#622: a signed-in member has exactly one h1 on the phone home', async () => {
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({}) } as any);
  render(<Home />, document.getElementById('app')!);
  await flush();
  expect(document.querySelectorAll('h1')).toHaveLength(1);
});

test('Trang chủ shows the running game, news and live games from /api/home (#604: v1 DOM)', async () => {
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
          stats: { online: 12, playing: 2 },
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

  expect(document.querySelector('#screen-home [data-testid=active-game-banner]')?.textContent).toContain('Bob');
  expect(document.querySelector('[data-testid=home-news]')?.textContent).toContain('Season 2 live');
  expect(document.querySelector('[data-testid=home-live-list] .hh-game svg.hh-mini')).not.toBeNull();
  expect(document.body.classList.contains('is-home')).toBe(true);
  expect(document.querySelector('#panel-tables')).toBeNull();
});

test('Phòng (#rooms) is v1\'s room screen: cards, paging, patches, roster → user card → DM', async () => {
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
    const s = String(url);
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
  navigate('/#rooms');
  connect();
  startRoomStore();
  render(<Home />, document.getElementById('app')!);
  await flush();
  expect(document.body.classList.contains('is-home')).toBe(false);

  h.fire('lobby:update', {
    rooms: [
      sampleRoom('#R01'),
      sampleRoom('#R02', { state: 'playing', playerCount: 2, players: [{ displayName: 'Carol', rating: 1600 }, { displayName: 'Dan', rating: 1580 }] }),
    ],
    stats: { rooms: 5, playing: 1, byRule: { freestyle: { total: 5 }, caro: { total: 0 }, standard: { total: 0 }, renju: { total: 0 } } },
  });
  await flush();
  expect(document.querySelectorAll('#room-list [data-room-id]')).toHaveLength(2);

  // No sort control: tables always come in the server's default order.
  expect(document.querySelector('#panel-tables select')).toBeNull();

  const more = document.querySelector('#rooms-more') as HTMLButtonElement;
  expect(more.hidden).toBe(false);
  more.click();
  const moreReq = h.client.acks.find((a) => a.ev === 'lobby:rooms_query' && a.data.offset === 2);
  expect(moreReq).toBeDefined();
  expect(moreReq!.data).toEqual({ rule: 'freestyle', offset: 2 });
  moreReq!.cb(null, { rooms: [sampleRoom('#R03')], stats: { rooms: 3, playing: 1 } });
  await flush();
  expect(document.querySelectorAll('#room-list [data-room-id]')).toHaveLength(3);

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
  (document.querySelector('#rooms-roster [data-user-id=u2]') as HTMLElement).click();
  await flush();
  // The card fills in once the profile request resolves.
  await vi.waitFor(() => expect(document.querySelector('[data-testid=modal-user-card]')?.textContent).toContain('@bob'));
  (document.querySelector('[data-testid=ucard-dm]') as HTMLButtonElement).click();
  await flush();
  expect(shell.dmOpen.value).toBe(true);
  expect(shell.dmActivePeer.value).toBe('u2');
});

test('leaving a Home opened fresh gives the body back v1\'s platform class `pl` (#604: the next page was unstyled)', async () => {
  me.value = null;
  h.setStoredUser(null);
  document.body.className = 'zen-lobby pshell is-home'; // server/v2/shell.js's home body: no `pl` to remember
  render(<Home />, document.getElementById('app')!);
  await flush();
  render(null, document.getElementById('app')!);
  expect(document.body.classList.contains('pl')).toBe(true);
  expect(document.body.classList.contains('zen-lobby')).toBe(false);
});

test('signed out, /#rooms is the landing, as in v1 (#604)', async () => {
  me.value = null;
  h.setStoredUser(null);
  navigate('/#rooms');
  render(<Home />, document.getElementById('app')!);
  await flush();
  expect(document.querySelector('[data-testid=public-landing]')).not.toBeNull();
  expect(document.body.classList.contains('is-home')).toBe(true);
});

test.each([true, false])('rooms default to the active rule and keep previous options (guest=%s)', async (isGuest) => {
  const user = { ...MEMBER, isGuest };
  h.setStoredUser(user);
  me.value = user;
  const roomDefaults = { winningRule: 'caro', boardSize: 17, timerMode: 'blitz' };
  if (isGuest) localStorage.setItem('gvn_room_last_settings', JSON.stringify(roomDefaults));
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ roomDefaults }) } as any);
  connect();
  startRoomStore();
  navigate('/#rooms');
  render(<Home />, document.getElementById('app')!);
  await flush();

  const more = document.querySelector<HTMLButtonElement>('#rooms-tabs-more')!;
  expect(more.getAttribute('aria-expanded')).toBe('false');
  more.click();
  expect(more.getAttribute('aria-expanded')).toBe('true');
  document.querySelector<HTMLElement>('#rtab-renju')!.click();
  more.click();
  expect(more.textContent).toContain('Renju');
  document.querySelector<HTMLElement>('#btn-create')!.click();
  await flush();
  const value = (name: string) => document.querySelector<HTMLSelectElement>(`#modal-create select[name=${name}]`)!.value;
  expect(value('winRule')).toBe('renju');
  await vi.waitFor(() => expect(value('boardSize')).toBe('17'));
  expect(value('timerMode')).toBe('blitz');
});

test('Create room modal enforces Renju/opening/blitz interlocks and submits room:create', async () => {
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ hasClubs: false, roomDefaults: null }) } as any);
  connect();
  startRoomStore();
  navigate('/#rooms');
  render(<Home />, document.getElementById('app')!);
  await flush();

  // #676: a loaded machine can spend longer than flush() between click and commit; stall it on purpose (must stay > 25 ms).
  queueMicrotask(() => { const until = Date.now() + 40; while (Date.now() < until); });
  (document.querySelector('[data-testid=open-create-modal]') as HTMLButtonElement).click();
  await flush();

  // Opening must not focus the room-name input (it raises the phone keyboard); the dialog box takes focus.
  expect(document.activeElement).not.toBe(document.querySelector('#room-name'));
  expect(document.activeElement).toBe(document.querySelector('#modal-create form.modal'));
  // v1's #modal-create markup (#604 mimic (b)).
  expect(document.querySelector('#modal-create.modal-overlay.visible > form.modal .modal__body .setting-row select.setting-select')).not.toBeNull();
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

// B608: v1's lobby sheets paint every phone page dark unless <html> has gvn-session (v1: landing-gate.js).
test('html.gvn-session follows the signed-in user', () => {
  const cls = () => document.documentElement.classList.contains('gvn-session');
  me.value = MEMBER;
  expect(cls()).toBe(true);
  me.value = null;
  expect(cls()).toBe(false);
});

describe('#724 desktop Home', () => {
  afterEach(() => vi.unstubAllGlobals());

  type Case = { member?: boolean; home?: object; games?: number; players?: object[]; nearby?: object[]; clubs?: object[] };
  const player = (rank: number, userId = `r${rank}`) => ({ rank, userId, displayName: `P${rank}`, rating: 1500 - rank });

  async function open({ member = false, home = {}, games = 5392, players = [], nearby = [], clubs = [] }: Case = {}) {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('min-width: 861px'), addEventListener() {}, removeEventListener() {},
    }));
    h.setStoredUser(member ? MEMBER : null);
    me.value = member ? MEMBER : null;
    const answer = (url: string) => {
      if (url === '/api/home') return { stats: { online: 12, playing: 0 }, live: [], myGame: null, myMatches: [], tournaments: [], ...home };
      if (url === '/api/auth/guest') return { user: { userId: 'g1', displayName: 'guest1', isGuest: true } };
      if (url.startsWith('/api/games')) return { games: [], pagination: { total: games } };
      if (url.startsWith('/api/rankings')) return { players, nearby, pagination: { total: players.length } };
      if (url.startsWith('/api/clubs')) return { clubs };
      return {};
    };
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async url => ({ ok: true, json: async () => answer(String(url)) }) as Response);
    if (member) connect();
    render(<Home />, document.getElementById('app')!);
    await flush();
    await flush();
    return fetcher;
  }
  const pulse = () => document.querySelector('[data-testid=home-stats]')!.textContent;
  const click = async (sel: string) => { document.querySelector<HTMLElement>(sel)!.click(); await flush(); await flush(); };

  test('signed out: one h1 with a space between its lines, and Vào chơi enters the rooms as a guest', async () => {
    const fetcher = await open();
    expect([...document.querySelectorAll('h1')].map(e => e.textContent)).toEqual(['Cộng đồng cờ Caro trực tuyến']);
    expect(document.querySelectorAll('#public-landing.hs-about .hs-guides a')).toHaveLength(4);
    await click('[data-testid=home-play]');
    expect(fetcher.mock.calls.map(a => a[0])).toContain('/api/auth/guest');
    expect([route.value.name, route.value.hash]).toEqual(['home', '#rooms']);
  });

  // Signed out, /tournaments is this same page (#604): a plain link would look dead.
  test('signed out, Tournaments signs in a guest first; the other panels are plain links', async () => {
    const fetcher = await open();
    expect([...document.querySelectorAll('.hs-panel a')].map(a => a.getAttribute('href'))).toEqual(['/puzzles', '/rankings', '/tournaments', '/clubs']);
    await click('.hs-tour a');
    expect(fetcher.mock.calls.map(a => a[0])).toContain('/api/auth/guest');
    expect(route.value.name).toBe('tournament');
  });

  test('the footer links the platform, legal pages and contacts (#725); Phòng chơi signs in a guest first', async () => {
    const fetcher = await open();
    expect(document.querySelector('.hs-foot > span')?.textContent).toBe(
      `© ${new Date().getFullYear()} Play3CR · Phát triển bởi Nguyễn Minh`,
    );
    expect([...document.querySelectorAll('.hs-col a')].map(a => a.getAttribute('href'))).toEqual([
      '/#rooms', '/puzzles', '/rankings', '/tournaments', '/clubs',
      '/rules', '/guides/caro-rules', '/guides/renju', '/guides/wall-portal',
      '/terms', '/privacy', '/fair-play', 'mailto:nguyenminhfptu@gmail.com', 'https://www.facebook.com/nigimh',
    ]);
    await click('.hs-col a[href="/#rooms"]');
    expect(fetcher.mock.calls.map(a => a[0])).toContain('/api/auth/guest');
    expect([route.value.name, route.value.hash]).toEqual(['home', '#rooms']);
  });

  test.each([
    [0, 5392, '5.392 ván cờ đã kết thúc'],
    [1, 5392, '5.392 ván cờ đã kết thúc1 người đang trực tuyến'],
    [2, 5392, '5.392 ván cờ đã kết thúc2 người đang trực tuyến'],
    [3, 5392, '3 người đang trực tuyến'],
    [2, 0, '2 người đang trực tuyến'],
    [0, 0, ''],
  ])('%i online and %i finished games read "%s"', async (online, games, text) => {
    await open({ games, home: { stats: { online, playing: 0 } } });
    expect(pulse()).toBe(text);
    expect(!!document.querySelector('.hs-dot')).toBe(online >= 3);
  });

  test('the online count follows the socket', async () => {
    await open({ member: true });
    h.fire('home:stats', { online: 41, playing: 3 });
    await flush();
    expect(pulse()).toBe('41 người đang trực tuyến');
  });

  test('a member sees About without the landing id, and no guest note', async () => {
    await open({ member: true });
    expect(document.querySelector('.hs-about')).not.toBeNull();
    expect(document.querySelector('#public-landing, [data-testid=public-landing], .hs-note')).toBeNull();
    expect(document.querySelectorAll('h1')).toHaveLength(1);
  });

  test('the game and every match state have their own destination; at most two matches show', async () => {
    const match = (state: string, i: number) => ({ state, tournamentId: 't' + i, pairingId: 'p' + i, tournamentName: 'Cup', opponent: 'Ana' });
    await open({ member: true, home: {
      myGame: { roomId: '#MY1', state: 'playing', opponent: 'Bob' }, myMatches: ['InProgress', 'Ready', 'Paired'].map(match),
    } });
    const rows = [...document.querySelectorAll('.hs-resume a')];
    expect(rows.map(a => a.getAttribute('href'))).toEqual(['/room?id=%23MY1', '/tournament-match?tournamentId=t0&pairingId=p0', '/tournament?id=t1']);
    expect(rows.map(a => a.querySelector('.hs-go')!.textContent)).toEqual(['Tiếp tục ván đấu', 'Vào trận', 'Xem giải đấu']);
    expect(rows[0]!.textContent).toContain('Ván cờ với Bob');
  });

  test('a room that is only waiting is not called an unfinished game', async () => {
    await open({ member: true, home: { myGame: { roomId: '#MY1', roomName: 'Bàn 1', state: 'waiting', opponent: null } } });
    expect(document.querySelector('.hs-resume')!.textContent).toBe('Phòng của bạn: Bàn 1Trở lại phòng');
  });

  test('ladder: top four; a member outside it replaces the fourth row, one inside it is not repeated', async () => {
    const names = () => [...document.querySelectorAll('.hs-rank li')].map(e => e.querySelector('i')!.textContent + (e.classList.contains('hs-self') ? '*' : ''));
    const players = [1, 2, 3, 4].map(n => player(n));
    await open({ players });
    expect(names()).toEqual(['1', '2', '3', '4']);
    expect(document.querySelector('.hs-rank .hs-cap')!.textContent).toBe('Bảng Luật 1');
    render(null, document.getElementById('app')!);
    await open({ member: true, players, nearby: [player(20), player(21, MEMBER.userId), player(22)] });
    expect(names()).toEqual(['1', '2', '3', '21*']);
    render(null, document.getElementById('app')!);
    // Two JSON lists: the same person is never the same object.
    const top = [player(1), player(2, MEMBER.userId), player(3), player(4)];
    await open({ member: true, players: top, nearby: structuredClone(top.slice(0, 3)) });
    expect(names()).toEqual(['1', '2*', '3', '4']);
    render(null, document.getElementById('app')!);
    await open({ member: true, players: top.slice(0, 3), nearby: structuredClone(top.slice(0, 3)) });
    expect(names()).toEqual(['1', '2*', '3']);
  });

  test('tournaments use the list page\'s words; clubs use the shared crest', async () => {
    await open({
      home: { tournaments: [
        { tournamentId: 'a', name: 'Cup A', format: 'round_robin', status: 'draft', playerCount: 4 },
        { tournamentId: 'b', name: 'Cup B', format: 'swiss', status: 'active', playerCount: 8 },
      ] },
      clubs: [{ slug: 'x', name: 'Xe', color: 'red', tag: 'XEE', avatarUrl: null, members: 5 }, { slug: 'y', name: 'Yen', avatarUrl: '/api/clubs/y/avatar?v=1', members: 1 }],
    });
    expect([...document.querySelectorAll('.hs-tour li')].map(e => e.textContent)).toEqual([
      expect.stringMatching(/Cup ARound robin4 kỳ thủ\s*Sắp diễn ra/), expect.stringMatching(/Cup BSwiss system8 kỳ thủ\s*Đang diễn ra/)]);
    const crests = [...document.querySelectorAll<HTMLElement>('.hs-club .cl-crest')];
    expect(crests.map(e => e.textContent)).toEqual(['XEE', '']);
    expect(crests[0]!.className).toContain('pav--c-red');
    expect(crests[1]!.style.backgroundImage).toContain('/api/clubs/y/avatar?v=1');
  });

  test('no zero and no player count for a team event', async () => {
    await open({ home: { tournaments: [
      { tournamentId: 'a', name: 'Cup A', format: 'swiss', status: 'draft', playerCount: 0 },
      { tournamentId: 'b', name: 'Cup B', format: 'team', status: 'draft', playerCount: 6 },
    ] } });
    expect([...document.querySelectorAll('.hs-tour .hs-end')].map(e => e.textContent!.trim())).toEqual(['Sắp diễn ra', 'Sắp diễn ra']);
  });

  test('nothing to show: every panel keeps its words and link, no zero is printed', async () => {
    await open({ games: 0 });
    expect(document.querySelectorAll('.hs-panel h3 a')).toHaveLength(4);
    expect(document.querySelectorAll('.hs-rows, .hs-fact')).toHaveLength(0);
  });
});

// ── #656: phone lobby (mockup B). Phones hide the rail in CSS, which jsdom has not loaded: hide it by hand. ──
describe('#656 phone rooms lobby', () => {
  const people = (n: number, tag = 'p') => Array.from({ length: n }, (_, i) => ({ userId: `${tag}${i}`, displayName: `${tag}${i}`, avatarUrl: `/api/profile/avatar/${tag}${i}.webp?v=1`, isGuest: false, ratings: {} }));
  const faces = () => [...document.querySelectorAll<HTMLElement>('#rooms-faces .pav')].map((e) => /avatar\/(\w+)\.webp/.exec(e.querySelector('img')?.getAttribute('src') ?? '')?.[1]);
  const asks = () => h.client.acks.filter((a) => a.ev === 'lobby:online_query');
  const snapshot = (rooms: unknown[] = []) => h.fire('lobby:update', { rooms, stats: { rooms: rooms.length, playing: 0, byRule: { freestyle: { total: rooms.length } } } });
  const open = async () => {
    h.setStoredUser(MEMBER);
    me.value = MEMBER;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ items: [] }) } as any);
    connect();
    startRoomStore();
    navigate('/#rooms');
    render(<Home />, document.getElementById('app')!);
    await flush();
    document.querySelector<HTMLElement>('#rooms-rail')!.style.display = 'none';
  };
  const answer = (users: unknown[], total = users.length) => asks().at(-1)!.cb(null, { users, total, matched: total });
  const presence = () => h.fire('lobby:online_patch', { joined: [], left: ['p0'] });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  // #230/#381, was client/tests/online-users-patch: the page is a partial list, so the count is max(held ids, total).
  describe('online count from the snapshot + patches', () => {
    const count = () => document.querySelector('#rooms-n-online')!.textContent;
    const patch = (p: object) => h.fire('lobby:online_patch', p);

    test('joined adds, left removes, both idempotent; a new snapshot discards the patched state', async () => {
      await open();
      h.fire('lobby:online_users', people(2));
      expect(count()).toBe('2');
      patch({ joined: people(1, 'x'), left: ['p1'] });
      patch({ joined: people(1, 'x'), left: ['zz'] });
      expect(count()).toBe('2');
      patch({ joined: people(2, 'y'), left: [] });
      expect(count()).toBe('4');
      h.fire('lobby:online_users', people(1, 'c'));
      expect(count()).toBe('1');
    });

    test('a total beyond the page is the count; one below the held list is ignored; without it, the list length', async () => {
      await open();
      h.fire('lobby:online_users', people(2));
      patch({ joined: [], left: [], total: 9000 });
      expect(count()).toBe('9000');
      patch({ joined: [], left: [], total: 1 });
      expect(count()).toBe('2');
      patch({ joined: [], left: [], total: -4 });
      expect(count()).toBe('2');
      patch({ joined: people(1, 'x'), left: [] });
      expect(count()).toBe('3');
    });

    test('a malformed payload is tolerated', async () => {
      await open();
      h.fire('lobby:online_users', null);
      patch({});
      expect(count()).toBe('0');
    });

    test('a total that is not a number is ignored', async () => {
      await open();
      h.fire('lobby:online_users', people(2));
      patch({ joined: [], left: [], total: 'x' });
      expect(count()).toBe('2');
    });
  });

  test('#659 roster, preview and room seats share a fallback and keep valid photos', async () => {
    await open();
    const users = people(3).map((p, i) => ({ ...p, frameTier: i ? 10 : 1, avatarUrl: i ? p.avatarUrl : null }));
    snapshot(users.map((p, i) => sampleRoom('#A' + i, { players: [p, null] })));
    answer(users);
    document.querySelector<HTMLElement>('#rooms-people')!.click();
    answer(users);
    for (const scope of ['#rooms-sheet-list', '#rooms-faces', '.h-seat']) {
      const images = [...document.querySelectorAll<HTMLImageElement>(scope + ' .pav img')];
      expect(images).toHaveLength(3);
      const missing = images.find(img => img.src.includes('player-default'))!;
      expect(missing.parentElement!.textContent).toBe('');
      expect(missing.parentElement!.classList.contains('rk-frame--1')).toBe(true);
      const broken = images.find(img => img.src.includes('p1.webp'))!;
      broken.dispatchEvent(new Event('error'));
      expect(broken.src).toBe(missing.src);
      expect(images.some(img => img.getAttribute('src') === users[2]!.avatarUrl)).toBe(true);
    }
    expect(document.querySelector('#rooms-sheet-list')!.textContent).toContain('p1');
    expect(document.querySelector('.h-seat__n')!.textContent).toMatch(/^p[012]$/);
  });

  test('sheet closed: the snapshot and presence changes refresh up to five faces', async () => {
    await open();
    snapshot();
    expect(asks()).toHaveLength(1);
    answer(people(7));
    expect(faces()).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);
    expect(document.querySelector('#rooms-n-online')!.textContent).toBe('7');

    vi.useFakeTimers();
    presence();
    presence();
    vi.advanceTimersByTime(1500);
    expect(asks()).toHaveLength(2); // debounced to one query
    answer(people(2, 'q'));
    expect(faces()).toEqual(['q0', 'q1']);
  });

  test('searching and paging in the sheet leave the faces alone; they still refresh by their own query', async () => {
    await open();
    snapshot();
    answer(people(5));
    vi.useFakeTimers();
    document.querySelector<HTMLElement>('#rooms-people')!.click();
    expect(document.querySelector<HTMLElement>('#rooms-sheet')!.hidden).toBe(false);
    answer(people(5), 60);
    document.querySelector<HTMLElement>('#rooms-sheet-list [data-roster-more]')!.click();
    expect(asks().at(-1)!.data.offset).toBe(5);
    answer(people(3, 'late'), 60);
    expect(faces()).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);

    const q = document.querySelector<HTMLInputElement>('#rooms-sheet-q')!;
    q.value = 'zed';
    q.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(250);
    expect(asks().at(-1)!.data.q).toBe('zed');
    answer(people(1, 'zed'));
    expect(document.querySelectorAll('#rooms-sheet-list [data-user-id]')).toHaveLength(1);
    expect(faces()).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);

    // Sheet closed with the search still typed in: presence goes on updating the faces, not the list.
    document.querySelector<HTMLElement>('#rooms-sheet .vicon-btn')!.click();
    presence();
    vi.advanceTimersByTime(1500);
    expect(asks().at(-1)!.data).toEqual({ rule: 'freestyle', q: '', offset: 0 });
    answer(people(2, 'n'));
    expect(faces()).toEqual(['n0', 'n1']);
    expect(document.querySelectorAll('#rooms-roster [data-user-id]')).toHaveLength(1);
  });

  // Review of #656: a closed sheet kept the users it had paged / searched to, with no refresh on reopening.
  const listed = () => [...document.querySelectorAll<HTMLElement>('#rooms-sheet-list [data-user-id]')].map((e) => e.dataset.userId);
  const tap = (sel: string) => document.querySelector<HTMLElement>(sel)!.click();
  const pageOn = () => { tap('#rooms-sheet-list [data-roster-more]'); answer(people(3, 'late'), 60); };
  const typeSearch = (text: string) => {
    const q = document.querySelector<HTMLInputElement>('#rooms-sheet-q')!;
    q.value = text;
    q.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const searchFor = (text: string) => {
    typeSearch(text);
    vi.advanceTimersByTime(250);
    answer(people(1, text));
  };
  const openedSheet = async () => {
    await open();
    snapshot();
    answer(people(5), 60);
    vi.useFakeTimers();
    tap('#rooms-people');
    answer(people(5), 60);
  };

  test.each([
    ['paging, presence after closing', pageOn, '', false, 1500],
    ['paging, presence while still open', pageOn, '', true, 1500],
    ['paging, reopened before the debounce ends', pageOn, '', false, 100],
    ['a search, presence after closing', () => searchFor('zed'), 'zed', false, 1500],
  ])('reopening the sheet after %s asks for the first page again', async (_name, act, q, whileOpen, wait) => {
    await openedSheet();
    act();
    if (!whileOpen) tap('#rooms-sheet .vicon-btn');
    presence();
    vi.advanceTimersByTime(wait);
    if (wait === 1500) answer(people(5, 'n'), 60); // the faces' own query
    if (whileOpen) tap('#rooms-sheet .vicon-btn');
    const n = asks().length;
    tap('#rooms-people');
    expect(asks()).toHaveLength(n + 1);
    expect(asks().at(-1)!.data).toEqual({ rule: 'freestyle', q, offset: 0 });
    tap('#rooms-sheet-list [data-roster-more], #rooms-sheet-q'); // "Tải thêm" must not drop the refresh on its way
    expect(asks()).toHaveLength(n + 1);
    answer(people(2, 'n'));
    expect(listed()).toEqual(['n0', 'n1']);
  });

  test('reopening with no presence change keeps the pages already loaded and asks nothing', async () => {
    await openedSheet();
    pageOn();
    tap('#rooms-sheet .vicon-btn');
    const n = asks().length;
    tap('#rooms-people');
    expect(asks()).toHaveLength(n);
    expect(listed()).toHaveLength(8);
  });

  test('a late search reply during debounce cannot mark the cleared search fresh', async () => {
    await openedSheet();
    typeSearch('Zed');
    vi.advanceTimersByTime(250);
    typeSearch('');
    answer(people(1, 'zed'));
    expect(listed()).not.toContain('zed0');
    tap('#rooms-sheet .vicon-btn');
    const n = asks().length;
    tap('#rooms-people');
    vi.advanceTimersByTime(250);
    expect(asks()).toHaveLength(n + 1);
    expect(asks().at(-1)!.data).toMatchObject({ q: '', offset: 0 });
    answer(people(2));
    expect(listed()).toEqual(['p0', 'p1']);
  });

  test('clearing an empty search times out: reopen retries once without a presence change', async () => {
    await openedSheet();
    typeSearch('Zed');
    vi.advanceTimersByTime(250);
    asks().at(-1)!.cb(null, { users: [], matched: 0, total: 60 });
    expect(listed()).toEqual([]);
    typeSearch('');
    vi.advanceTimersByTime(250);
    asks().at(-1)!.cb(new Error('timeout'));
    const n = asks().length;
    const reopen = () => { tap('#rooms-sheet .vicon-btn'); tap('#rooms-people'); };
    reopen();
    expect(asks()).toHaveLength(n + 1);
    expect(asks().at(-1)!.data).toEqual({ rule: 'freestyle', q: '', offset: 0 });
    reopen(); // still pending
    expect(asks()).toHaveLength(n + 1);
    answer(people(2));
    reopen(); // now fresh
    expect(asks()).toHaveLength(n + 1);
    expect(listed()).toEqual(['p0', 'p1']);
  });

  test('a refresh that failed leaves the list due: the next opening asks again', async () => {
    await openedSheet();
    tap('#rooms-sheet .vicon-btn');
    presence();
    tap('#rooms-people');
    asks().at(-1)!.cb(new Error('timeout'));
    tap('#rooms-sheet .vicon-btn');
    const n = asks().length;
    tap('#rooms-people');
    expect(asks()).toHaveLength(n + 1);
  });

  // What the server sends for one lobby:subscribe: snapshot, online list, and the total when it exceeds one page.
  const subscribed = () => {
    snapshot();
    h.fire('lobby:online_users', people(5));
    h.fire('lobby:online_patch', { joined: [], left: [], total: 60 });
  };

  test('one subscribe asks once, a doubled one too; a later presence change still refreshes', async () => {
    await open();
    vi.useFakeTimers();
    subscribed();
    subscribed(); // home-rooms subscribes when attached and again on connect
    expect(asks()).toHaveLength(1);
    answer(people(5), 60);
    vi.advanceTimersByTime(5000);
    expect(asks()).toHaveLength(1);
    presence();
    vi.advanceTimersByTime(1500);
    expect(asks()).toHaveLength(2);
  });

  test('an answer slower than the debounce is waited for; a failed one is asked again', async () => {
    await open();
    vi.useFakeTimers();
    subscribed();
    vi.advanceTimersByTime(3000);
    expect(asks()).toHaveLength(1);
    asks()[0]!.cb(new Error('timeout'));
    vi.advanceTimersByTime(1500);
    expect(asks()).toHaveLength(2);
    answer(people(2));
    expect(faces()).toEqual(['p0', 'p1']);
  });

  test('a reconnect asks again although the query of the dropped connection is unanswered', async () => {
    await open();
    h.client.socket.id = 'a';
    snapshot();
    h.client.socket.id = 'b';
    snapshot();
    expect(asks()).toHaveLength(2);
    answer(people(2));
    expect(faces()).toEqual(['p0', 'p1']);
  });

  test('a rate-limited faces query is asked once more; a late answer for the previous rule is dropped', async () => {
    await open();
    vi.useFakeTimers();
    snapshot();
    asks().at(-1)!.cb(null, { error: 'RATE_LIMITED' });
    vi.advanceTimersByTime(300);
    expect(asks()).toHaveLength(2);
    const old = asks().at(-1)!;
    document.querySelector<HTMLElement>('#rtab-caro')!.click();
    old.cb(null, { users: people(3), total: 3, matched: 3 });
    expect(faces()).toEqual([]);
    snapshot();
    expect(asks().at(-1)!.data.rule).toBe('caro');
    answer(people(1, 'c'));
    expect(faces()).toEqual(['c0']);
  });

  const two = [{ displayName: 'Carol', rating: 1600 }, { displayName: 'Dan', rating: 1580 }];
  const rooms = () => [sampleRoom('#O1', { playerCount: 1 }), sampleRoom('#F1', { playerCount: 2, players: two }), sampleRoom('#L1', { state: 'playing', playerCount: 2, userCount: 4, players: two })];
  const buttons = () => [...document.querySelectorAll('#room-list [data-action=joinRoom]')].map((b) => [b.textContent, b.getAttribute('aria-label'), b.parentElement!.className]);

  test.each([
    ['vi', ['Vào bàn', 'Xem bàn', 'Xem ván']],
    ['en', ['Join table', 'View table', 'Watch game']],
  ])('the action names what it does: open, full, live (%s)', async (lng, labels) => {
    await setLang(lng as any);
    await open();
    snapshot(rooms());
    expect(buttons()).toEqual(labels.map((l, i) => [l, `${l} ${['#O1', '#F1', '#L1'][i]}`, 'h-card__mid']));
    // A seat taken while the card is on screen changes its label.
    h.fire('lobby:patch', { upserts: [sampleRoom('#O1', { playerCount: 2, players: two })], removed: [] });
    expect(buttons()[0]![0]).toBe(labels[1]);
  });

  test('desktop keeps "Vào" in the card header and asks for no faces', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: /min-width: 861px/.test(q), addEventListener() {}, removeEventListener() {} }));
    await open();
    snapshot(rooms());
    expect(buttons()).toEqual(['#O1', '#F1', '#L1'].map((c) => ['Vào', `Vào bàn ${c}`, 'h-card__top']));
    expect(asks()).toHaveLength(0); // the (hidden here) rail is desktop's only roster
  });
});

// #672, create-room-modal-mode
async function openCreate(user: User, prefs: object, local?: object) {
  h.setStoredUser(user);
  me.value = user;
  if (local) localStorage.setItem('gvn_room_last_settings', JSON.stringify(local));
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => prefs } as any);
  connect();
  startRoomStore();
  navigate('/#rooms');
  render(<Home />, document.getElementById('app')!);
  await flush();
  (document.querySelector('[data-testid=open-create-modal]') as HTMLButtonElement).click();
  await flush();
  const modal = document.querySelector<HTMLElement>('[data-testid=modal-create-room]')!;
  return {
    modal,
    value: (name: string) => modal.querySelector<HTMLSelectElement>(`select[name=${name}]`)!.value,
    clubs: () => modal.querySelector<HTMLOptionElement>('select[name=playerScope] option[value=clubs]')!,
    hint: () => modal.querySelector('#ps-hint')!.textContent,
    async submit() {
      modal.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await flush();
      return (h.client.emit.mock.calls.filter(([ev]) => ev === 'room:create').at(-1)![1] as any).settings;
    },
  };
}
const SAVED = { boardSize: 19, winningRule: 'caro', ranked: false, playerScope: 'clubs', ruleWall: false, rulePortal: false, ruleSwap2: true, openingRule: null, timerMode: 'blitz', timerSeconds: 180, timerIncrementSeconds: 2 };

test('create room: a club member’s remembered settings come back and are sent as they were (F402, F453)', async () => {
  const f = await openCreate(MEMBER, { hasClubs: true, roomDefaults: SAVED });
  expect([f.value('roomMode'), f.value('playerScope'), f.value('openRule'), f.clubs().disabled]).toEqual(['friendly', 'clubs', 'swap2', false]);
  expect(f.hint()).toBe(t('modal.scope_clubs_desc'));
  expect(f.modal.querySelectorAll('input[type=radio]')).toHaveLength(0);
  expect(await f.submit()).toMatchObject({ ...SAVED, winningRule: 'freestyle' }); // the win rule follows the rooms tab (#382)
});

test('create room: with nothing remembered the preset is 19 with walls; without a club the club option is locked with why', async () => {
  const f = await openCreate(MEMBER, { hasClubs: false, roomDefaults: { ...SAVED, playerScope: 'clubs' } });
  expect([f.value('playerScope'), f.clubs().disabled, f.hint()]).toEqual(['all', true, t('modal.scope_need_club')]);
  render(null, document.getElementById('app')!);
  disconnect();
  const fresh = await openCreate(MEMBER, { hasClubs: false, roomDefaults: null });
  expect(await fresh.submit()).toMatchObject({ boardSize: 19, ruleWall: true, ranked: true, playerScope: 'all', winningRule: 'freestyle', timerMode: 'per_move' });
});

test('create room: a guest gets this browser’s settings, always friendly and open to all', async () => {
  const f = await openCreate({ ...MEMBER, isGuest: true }, { hasClubs: true }, { boardSize: 15, ranked: true, playerScope: 'clubs', timerMode: 'per_game', timerSeconds: 300 });
  expect([f.value('roomMode'), f.value('playerScope'), f.clubs().disabled, f.hint()]).toEqual(['friendly', 'all', true, t('modal.scope_need_account')]);
  expect(await f.submit()).toMatchObject({ boardSize: 15, timerMode: 'per_game', timerSeconds: 300, ranked: false, playerScope: 'all' });
});

test('create room: a prefs answer that arrives late leaves the player’s picks alone; a saved Renju opening needs Renju (#427)', async () => {
  let answer!: (v: object) => void;
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  vi.spyOn(globalThis, 'fetch').mockImplementation((url) => new Promise((resolve) => {
    if (String(url) === '/api/profile/prefs') answer = (body) => resolve({ ok: true, json: async () => body } as never);
  }));
  connect();
  startRoomStore();
  navigate('/#rooms');
  render(<Home />, document.getElementById('app')!);
  await flush();
  (document.querySelector('[data-testid=open-create-modal]') as HTMLButtonElement).click();
  await flush();
  const pick = () => document.querySelector<HTMLSelectElement>('#modal-create select[name=boardSize]')!;
  pick().value = '17';
  pick().dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
  answer({ hasClubs: true, roomDefaults: { ...SAVED, boardSize: 20 } });
  await flush();
  expect(pick().value).toBe('17');
  expect(document.querySelector<HTMLOptionElement>('#modal-create option[value=clubs]')!.disabled).toBe(false);
  render(null, document.getElementById('app')!);
  disconnect();
  const f = await openCreate(MEMBER, { roomDefaults: { ...SAVED, ruleSwap2: false, openingRule: 'yamaguchi', winningRule: 'freestyle' } });
  expect(f.value('openRule')).toBe('none');
  expect((await f.submit()).openingRule).toBeNull();
});

// #672, v1 lobby-home (B225): home:subscribe follows the screen and the tab's visibility.
test('the home screen subscribes to live stats once; a hidden tab leaves and rejoins; #rooms never subscribes', async () => {
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({}) } as any);
  connect();
  render(<Home />, document.getElementById('app')!);
  await flush();
  const sent = () => h.client.emit.mock.calls.map(([ev]) => ev as string).filter((ev) => ev.startsWith('home:'));
  expect(sent()).toEqual(['home:subscribe']);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(sent()).toEqual(['home:subscribe', 'home:unsubscribe', 'home:subscribe']);
  navigate('/#rooms');
  await flush();
  expect(sent().at(-1)).toBe('home:unsubscribe');
  const n = sent().length;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(sent()).toHaveLength(n);
});
