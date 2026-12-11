/** F592: Home/Lobby parity — public landing, active game banner, rooms screen (paged), online roster, create modal, quick-match. */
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
  expect(document.querySelector('#screen-home [data-testid=qm-play]')).not.toBeNull();
  expect([...document.querySelectorAll('h1')].map((e) => e.id)).toEqual(['pland-title']);
});

// The landing also shows at /tournaments and /#rooms; the action must survive the page changing with the login.
test.each(['/tournaments', '/#rooms'].flatMap((from) => ['qm-play', 'hh-create'].map((id) => [from, id])))(
  '#613: signed out at %s, #%s ends on / and happens', async (from, id) => {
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
    expect([route.value.name, route.value.hash]).toEqual(['home', '']);
    if (id === 'qm-play') expect(h.client.emit).toHaveBeenCalledWith('match:join', expect.anything());
    else expect(document.querySelector('[data-testid=modal-create-room]')).not.toBeNull();
  });

test.each([
  ['qm-play', () => document.querySelector<HTMLElement>('[data-testid=qm-play]')!.click()],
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
  if (what === 'qm-play') expect(h.client.emit).toHaveBeenCalledWith('match:join', expect.objectContaining({ rated: false }));
  else expect(document.querySelector('[data-testid=modal-create-room]')).not.toBeNull();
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

  const more = document.querySelector('#rooms-more') as HTMLButtonElement;
  expect(more.hidden).toBe(false);
  more.click();
  const moreReq = h.client.acks.find((a) => a.ev === 'lobby:rooms_query' && a.data.offset === 2);
  expect(moreReq).toBeDefined();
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

test('Thách đấu is v1\'s picker in .hq-go: friends + online merged, one game with the quick-match settings (#604)', async () => {
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  const posts: any[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((async (url: string, init?: RequestInit) => {
    if (url === '/api/friends') return { ok: true, json: async () => ({ friends: [{ username: 'bob', displayName: 'Bob', st: { c: 'on' } }, { username: 'cy', displayName: 'Cy' }] }) };
    if (url === '/api/challenges/online') return { ok: true, json: async () => ({ players: [{ username: 'dee', displayName: 'Dee' }, { username: 'bob', displayName: 'Bob' }] }) };
    if (url === '/api/challenges') { posts.push(JSON.parse(String(init!.body))); return { ok: true, json: async () => ({ id: 'c1' }) }; }
    return { ok: true, json: async () => ({}) };
  }) as any);
  connect();
  startRoomStore();
  navigate('/');
  render(<Home />, document.getElementById('app')!);
  await flush();
  (document.querySelector('[data-testid=qm-challenge]') as HTMLButtonElement).click();
  await flush();
  await vi.waitFor(() => expect(document.querySelectorAll('.hch__dn').length).toBe(3)); // /api/friends + /api/challenges/online
  const panel = document.querySelector('.hq-go > #home-ch.hch[role=dialog]')!;
  expect(panel).not.toBeNull();
  expect(document.querySelector('[data-testid=qm-challenge]')!.getAttribute('aria-expanded')).toBe('true');
  expect([...panel.querySelectorAll('.hch__dn')].map((n) => n.textContent)).toEqual(['Bob', 'Cy', 'Dee']); // friends first, then online
  expect(panel.querySelectorAll('.hch__rules .rtag').length).toBe(3);
  const send = panel.querySelector('.hch__send') as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  (panel.querySelector('.hch__row[data-u=dee]') as HTMLButtonElement).click();
  await flush();
  send.click();
  await flush();
  expect(posts[0]).toMatchObject({ to: 'dee', games: 1, stake: 'none', settings: { boardSize: 17 } });
  expect(document.querySelector('#home-ch')).toBeNull();
});

test('"Tuỳ chọn khác" opens v1\'s full challenge modal for the picked player: series, opening, stake (#604)', async () => {
  h.setStoredUser(MEMBER);
  me.value = MEMBER;
  const posts: any[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((async (url: string, init?: RequestInit) => {
    if (url === '/api/friends') return { ok: true, json: async () => ({ friends: [{ username: 'bob', displayName: 'Bob' }] }) };
    if (url === '/api/challenges/online') return { ok: true, json: async () => ({ players: [] }) };
    if (url === '/api/challenges') { posts.push(JSON.parse(String(init!.body))); return { ok: true, json: async () => ({ id: 'c2' }) }; }
    return { ok: true, json: async () => ({}) };
  }) as any);
  connect();
  startRoomStore();
  navigate('/');
  render(<Home />, document.getElementById('app')!);
  await flush();
  (document.querySelector('[data-testid=qm-challenge]') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(document.querySelector('.hch__row[data-u=bob]')).not.toBeNull());
  (document.querySelector('.hch__row[data-u=bob]') as HTMLButtonElement).click();
  await flush();
  (document.querySelector('.hch__more') as HTMLButtonElement).click();
  await flush();
  // On <body> like v1 (inside the page, profile.css `.pf-acts .pnote` restyled it).
  const dlg = document.querySelector('body > .pcrop.pchal > .pcrop__dlg.pchal__dlg[role=dialog]')!;
  expect(dlg.querySelector('#pchal-title')!.textContent).toContain('Bob');
  const radio = (label: string) => [...dlg.querySelectorAll('.pchal__seg label')].find((l) => l.textContent === label)!.querySelector('input') as HTMLInputElement;
  radio('Swap2').click();
  await flush();
  expect((dlg.querySelectorAll('.pchal__check input')[0] as HTMLInputElement).disabled).toBe(true);
  [...dlg.querySelectorAll<HTMLInputElement>('input[type=radio]')].find((i) => i.value === 'custom')!.click();
  await flush();
  [...dlg.querySelectorAll<HTMLInputElement>('input[type=radio]')].find((i) => i.value === 'swap')!.click();
  await flush();
  (dlg.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flush();
  expect(posts[0]).toMatchObject({ to: 'bob', games: 7, stake: 'swap', settings: { ruleSwap2: true, ruleWall: false, ranked: true } });
  expect(document.querySelector('.pchal')).toBeNull();
  expect(document.body.textContent).toContain('Bob');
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
    stats: { online: 12, playing: live ? 2 : 0, searching: 0 },
    learn: { total: 312, solved: 41 },
    tournaments: [{ tournamentId: 't1', name: 'A', status: 'draft' }, { tournamentId: 't2', name: 'B', status: 'draft' }, { tournamentId: 't3', name: 'C', status: 'active' }],
  });
  const mockApi = (live = 1) => {
    const asked: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
      const s = String(url);
      asked.push(s);
      const body = s === '/api/home' ? HOME(live)
        : s === '/api/auth/guest' ? { user: { userId: 'g1', displayName: 'guest1', isGuest: true } }
        : s.startsWith('/api/rankings/me') ? { ratings: { freestyle: { rating: 1532 } } }
        : s.startsWith('/api/rankings') ? { category: 'freestyle', players: [{ rating: 2104 }] }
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
    expect(document.querySelector('#screen-home')).toBeNull(); // no v1 home screen, no lamp, no quick match
    expect(document.querySelector('[data-testid=qm-play]')).toBeNull();
    expect([...document.querySelectorAll('h1')].map((e) => e.textContent)).toEqual(['Alice ơi, làm một ván nhé?']);
    expect(document.querySelector('.c2-face svg')).not.toBeNull(); // the real BoardRenderer
    expect(document.querySelector('.c2-mv')?.textContent).toBe('Nước 3');
    expect(document.querySelectorAll('[data-testid=home-live-list] .c2-g')).toHaveLength(2);
    expect(document.querySelectorAll('.c2-target')).toHaveLength(1); // the morph lands on the first card only
    const n = [...document.querySelectorAll('.c2-five__n')].map((e) => e.textContent);
    expect(n).toEqual(['41/ 312 bài đã giải', '1.532điểm Elo của bạn', '2giải đang mở đăng ký', '7hội đang hoạt động']);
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
});
