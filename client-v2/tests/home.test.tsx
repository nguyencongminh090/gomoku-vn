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
const { c2Frame, C2_GAME, C2_STILL } = await import('../src/pages/home-c2');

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

// ── #623: desktop (≥861px) Trang chủ is the C2 slides; phones keep v1's home screen (every test above: no matchMedia). ──
describe('#623 desktop C2 slides', () => {
  const desktop = (reduced = false) => vi.stubGlobal('matchMedia', (q: string) => ({
    matches: /min-width: 861px/.test(q) || (reduced && /reduce/.test(q)),
    addEventListener() {}, removeEventListener() {},
  }));
  const HOME = (live: number) => ({
    myGame: { roomId: '#MY1', state: 'playing', opponent: 'Bob', myTurn: true },
    myMatches: [],
    news: [{ id: 1, body: 'Season 2 live', link: '/rankings' }],
    live: [{ roomId: '#LV1', black: 'Ana', white: 'Ben', viewers: 3, moves: 12, thumb: { cols: 3, rows: 3, cells: '....b..w.', last: 4 } },
      { roomId: '#LV2', black: 'Cam', white: 'Dan', viewers: 1, moves: 4, thumb: null }].slice(0, live),
    stats: { online: 12, playing: live ? 2 : 0 },
    learn: { total: 312, solved: 41 },
    tournaments: [{ tournamentId: 't1', name: 'A', status: 'draft' }, { tournamentId: 't2', name: 'B', status: 'draft' }, { tournamentId: 't3', name: 'C', status: 'active' }],
  });
  const mockApi = (live = 1, opt: { registered?: boolean; myClubs?: number; solved?: number; rated?: boolean } = {}) => {
    const asked: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
      const s = String(url);
      asked.push(s);
      const home = HOME(live);
      if (opt.solved != null) home.learn.solved = opt.solved;
      if (opt.registered) (home.tournaments[0] as any).registered = true;
      const body = s === '/api/home' ? home
        : s === '/api/auth/guest' ? { user: { userId: 'g1', displayName: 'guest1', isGuest: true } }
        : s.startsWith('/api/rankings/me') ? { ratings: opt.rated === false ? {} : { freestyle: { rating: 1532 } } }
        : s.startsWith('/api/rankings') ? { category: 'freestyle', players: [{ rating: 2104 }] }
        : s === '/api/clubs/mine' ? { clubs: Array.from({ length: opt.myClubs ?? 0 }, (_, i) => ({ slug: 'c' + i })) }
        : s.startsWith('/api/clubs') ? { clubs: [], pagination: { total: 7 } }
        : { items: [], unread: 0, messages: [] };
      return { ok: true, json: async () => body } as any;
    });
    return asked;
  };
  afterEach(() => vi.unstubAllGlobals());

  test('signed in: one h1 with the name, replay board, live strip, five stones with real teasers, resume row, news', async () => {
    desktop();
    h.setStoredUser(MEMBER);
    me.value = MEMBER;
    mockApi(2);
    connect();
    render(<Home />, document.getElementById('app')!);
    await flush();
    await flush();
    expect(document.querySelector('#screen-home')).toBeNull(); // no v1 home screen
        expect([...document.querySelectorAll('h1')].map((e) => e.textContent)).toEqual(['Alice ơi, làm một ván nhé?']);
    expect(document.querySelector('.c2-face svg')).not.toBeNull(); // the real BoardRenderer
    expect(document.querySelector('.c2-mv')?.textContent).toBe('Nước 3');
    expect(document.querySelectorAll('[data-testid=home-live-list] .c2-g')).toHaveLength(2);
    expect(document.querySelectorAll('.c2-target')).toHaveLength(1); // the morph lands on the first card only
    const n = [...document.querySelectorAll('.c2-five__n')].map((e) => e.textContent);
    // #626: no tournament entry, no club: those two stones are hollow and show the next step.
    expect(n).toEqual(['41/ 312 bài đã giải', '1.532điểm Elo của bạn', 'Đăng ký một giải', 'Vào một hội']);
    expect(document.querySelector('[data-testid=resume-my-game]')?.textContent).toContain('Bob');
    expect(document.querySelector('[data-testid=home-news]')?.textContent).toContain('Season 2 live');
    expect(document.querySelector('[data-testid=home-stats]')?.textContent).toContain('ván đang chơi');
    expect(document.querySelector('[data-testid=public-landing]')).toBeNull(); // slide 4 is for visitors
    h.fire('home:live', []); // the strip empties: the morph lands in the empty table slot instead
    await flush();
    expect(document.querySelector('.c2-slot .c2-target')).not.toBeNull();
    document.querySelector<HTMLElement>('[data-testid=c2-play]')!.click();
    await flush();
    expect([route.value.name, route.value.hash]).toEqual(['home', '#rooms']);
  });

  // ── #626: the five stones show the member's own progress. ──
  const stonesState = () => [...document.querySelectorAll('.c2-five__col:not(.c2-five__col--me) .c2-five__stone')].map((e) => !e.classList.contains('is-hollow'));
  const segs = () => [...document.querySelectorAll('.c2-five__col')].map((e) => e.classList.contains('has-seg') ? (e.classList.contains('has-seg--open') ? 'open' : 'seg') : '');
  const open = async (user: boolean, live: number, opt = {}) => {
    desktop();
    h.setStoredUser(user ? MEMBER : null);
    me.value = user ? MEMBER : null;
    const asked = mockApi(live, opt);
    connect();
    render(<Home />, document.getElementById('app')!);
    await flush();
    await flush();
    return asked;
  };

  test('#626 member who did nothing: four hollow stones, no line, 0/4 lead', async () => {
    await open(true, 1, { solved: 0, rated: false });
    expect(stonesState()).toEqual([false, false, false, false]);
    expect(segs()).toEqual(['', '', '', '', '']);
    expect([...document.querySelectorAll('.c2-five__n')].map((e) => e.textContent)).toEqual(['Giải bài đầu tiên', 'Chơi ván xếp hạng đầu tiên', 'Đăng ký một giải', 'Vào một hội']);
    expect(document.querySelector('#c2-five-h')!.nextElementSibling!.textContent).toBe('Bạn đã đặt 0/4 quân. Quân thứ năm là một ván thật.');
  });

  test('#626 non-adjacent stones (Học + Giải đấu) draw no segment', async () => {
    await open(true, 1, { rated: false, registered: true });
    expect(stonesState()).toEqual([true, false, true, false]);
    expect(segs()).toEqual(['', '', '', '', '']);
    expect([...document.querySelectorAll('.c2-five__n')][2]?.textContent).toBe('1giải bạn đã đăng ký');
    expect(document.querySelectorAll('.c2-five__col .c2-sr')).toHaveLength(2); // placed state is also spoken
  });

  test('#626 two neighbours (Học + Xếp hạng) draw one segment between them', async () => {
    await open(true, 1, { rated: true, myClubs: 0 });
    expect(stonesState()).toEqual([true, true, false, false]);
    expect(segs()).toEqual(['seg', '', '', '', '']);
  });

  test('#626 all four placed: the line runs through them, dashed on to stone 5; original lead', async () => {
    await open(true, 1, { registered: true, myClubs: 2 });
    expect(stonesState()).toEqual([true, true, true, true]);
    expect(segs()).toEqual(['seg', 'seg', 'seg', 'open', '']);
    expect([...document.querySelectorAll('.c2-five__n')].map((e) => e.textContent)).toEqual(['41/ 312 bài đã giải', '1.532điểm Elo của bạn', '1giải bạn đã đăng ký', '2hội của bạn']);
    expect(document.querySelector('#c2-five-h')!.nextElementSibling!.textContent).toBe('Bốn quân đã có sẵn trên Play3CR. Quân thứ năm là của bạn.');
  });

  test('#626 signed out: all hollow, public numbers, no member-only calls', async () => {
    const asked = await open(false, 1);
    expect(stonesState()).toEqual([false, false, false, false]);
    expect(segs()).toEqual(['', '', '', '', '']);
    expect([...document.querySelectorAll('.c2-five__n')].map((e) => e.textContent)).toEqual(['312bài puzzle', '2.104Elo cao nhất', '2giải đang mở đăng ký', '7hội đang hoạt động']);
    expect(asked.some((u) => u.startsWith('/api/rankings/me') || u === '/api/clubs/mine')).toBe(false); // 401 = console error
  });

  test('signed out: the landing h1, slide 4 instead of the phone intro, no /rankings/me; Vào chơi = guest, then Phòng', async () => {
    desktop();
    me.value = null;
    h.setStoredUser(null);
    const asked = mockApi(0);
    render(<Home />, document.getElementById('app')!);
    await flush();
    expect([...document.querySelectorAll('h1')].map((e) => e.id)).toEqual(['c2-h1']);
    expect(document.querySelector('h1')!.textContent).toBe(t('landing.title'));
    expect(document.querySelector('.c2-slot')).not.toBeNull(); // zero live: the empty table
    expect(document.querySelector('[data-testid=home-stats]')?.textContent).not.toContain('ván đang chơi'); // no "0 ván đang chơi"
    expect(document.querySelector('[data-testid=public-landing] .c2-guides')).not.toBeNull();
    expect(document.querySelector('[data-testid=landing-guest]')).toBeNull();
    expect(asked.some((u) => u.startsWith('/api/rankings/me'))).toBe(false); // 401 for visitors = a console error
    document.querySelector<HTMLElement>('[data-testid=c2-play]')!.click();
    await flush();
    await flush();
    expect(asked).toContain('/api/auth/guest');
    expect([route.value.name, route.value.hash]).toEqual(['home', '#rooms']);
  });

  test('reduced motion: replay frozen on move 17, stones already down', async () => {
    desktop(true);
    h.setStoredUser(MEMBER);
    me.value = MEMBER;
    mockApi(1);
    render(<Home />, document.getElementById('app')!);
    await flush();
    expect(document.querySelector('.c2-mv')?.textContent).toBe('Nước 17');
    expect(document.querySelector('.c2-five')?.classList.contains('is-in')).toBe(true);
  });

  test('the sample game: 17 stones at the still frame, black five on the last move', () => {
    expect(c2Frame(C2_STILL).board.flat().filter(Boolean)).toHaveLength(17);
    expect(c2Frame(C2_GAME.length).winLine).toHaveLength(5);
    expect(c2Frame(C2_GAME.length - 1).winLine).toBeNull();
  });
  // ── #627: pulse the newest move, fade games in/out. ──
  const G = (id: string, last: number, moves: number) => ({ roomId: id, black: 'A' + id, white: 'B' + id, viewers: 1, moves, thumb: { cols: 3, rows: 3, cells: '....b..w.', last } });
  test('#627 a changed last move pulses that card only; the first card node survives (morph target)', async () => {
    await open(true, 2);
    const cards = () => [...document.querySelectorAll<HTMLElement>('[data-testid=home-live-list] .c2-g')];
    const first = cards()[0]!;
    expect(cards().some((c) => c.classList.contains('c2-pulse'))).toBe(false); // first load: nothing pulses
    h.fire('home:live', [G('#LV1', 4, 12), G('#LV2', 5, 5)]); // LV2 moved, LV1 did not
    await flush();
    expect(cards().map((c) => c.classList.contains('c2-pulse'))).toEqual([false, true]);
    expect(cards()[0]).toBe(first);
    expect(document.querySelectorAll('.c2-target')).toHaveLength(1);
  });
  test('#627 a new game fades in, a finished one fades out in place then goes', async () => {
    await open(true, 2);
    vi.useFakeTimers();
    try {
      h.fire('home:live', [G('#LV1', 4, 12), G('#LV3', 1, 1)]); // LV2 left, LV3 arrived
      await vi.advanceTimersByTimeAsync(50);
      const li = () => [...document.querySelectorAll('[data-testid=home-live-list] > li')];
      expect(li().map((e) => e.className)).toEqual(['', 'c2-out', 'c2-in']);
      await vi.advanceTimersByTimeAsync(600);
      expect(li().map((e) => e.className)).toEqual(['', '']);
    } finally { vi.useRealTimers(); }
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
