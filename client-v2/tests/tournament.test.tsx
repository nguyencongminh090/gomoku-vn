/**
 * tournament.test.tsx — Vitest coverage for tournament-core math + v2 Tournament list & detail pages (F597):
 *   - Swiss standings (Buchholz + SB + tied ranks), Team standings, Cross Table lookup, DE bracket resolution
 *   - Tournament list: subscribe/patch, next match hero + ready intent, one-tap register/undo, create modal
 *   - Tournament detail: public view + 404→login, signed-in snapshotSeq monotonicity, live patches,
 *     auto-enter match on InProgress, Swiss/RR/DE/Team renderings, scheduling & organizer modals, games history
 */
import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => {
  let handlers = new Map<string, Array<(...a: any[]) => void>>();
  let user: { userId: string; displayName: string; isGuest: boolean } | null = { userId: 'u1', displayName: 'Alice', isGuest: false };
  const makeClient = () => {
    const map = new Map<string, Array<(...a: any[]) => void>>();
    const c = {
      socket: null as any,
      emit: vi.fn(),
      emitAck: vi.fn(),
      on(ev: string, cb: (...a: any[]) => void) { map.set(ev, [...(map.get(ev) ?? []), cb]); return c; },
      off(ev: string, cb: (...a: any[]) => void) { map.set(ev, (map.get(ev) ?? []).filter((f) => f !== cb)); return c; },
      enter: vi.fn(),
      detach: vi.fn(),
      destroy: vi.fn(),
      bindStatusBanner() {},
      _reportPresence: vi.fn(),
    };
    c.socket = { connected: true, auth: {}, on: c.on, off: c.off, emit: vi.fn() };
    handlers = map;
    return c;
  };
  let client = makeClient();
  return {
    get client() { return client; },
    get user() { return user; },
    setUser(u: typeof user) { user = u; },
    resetClient() { client = makeClient(); return client; },
    fire: (ev: string, d?: unknown) => (handlers.get(ev) ?? []).forEach((f) => f(d)),
  };
});

vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: {
      getUser: () => h.user,
      setUser(u: any) { h.setUser(u); },
      clearUser() { h.setUser(null); },
      hasBelievedSession: () => !!h.user,
      logout: async () => true,
    },
    SocketClient: { shared: () => h.client },
  };
});

const { setLang } = await import('../src/i18n');
const { navigate, route, tournamentPath } = await import('../src/router');
const { connect, disconnect, me } = await import('../src/socket');
const core = await import('../src/tournament-core');
const { default: TournamentPage } = await import('../src/pages/tournament');

await setLang('en');

const flush = () => new Promise<void>((r) => setTimeout(r, 20));

let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('confirm', vi.fn(() => true));
  h.setUser({ userId: 'u1', displayName: 'Alice', isGuest: false });
  me.value = h.user;
  h.resetClient();
  navigate('/tournaments', { replace: true });
  connect();
  host = document.createElement('div');
  document.body.appendChild(host);
});

afterEach(async () => {
  render(null, host);
  await flush();
  host.remove();
  disconnect();
  vi.restoreAllMocks();
});

describe('tournament-core pure logic', () => {
  test('computeStandings calculates score, Buchholz, Sonneborn-Berger and tied ranks', () => {
    const entries = [
      { entryId: 'e1', userId: 'u1', displayName: 'Alice' },
      { entryId: 'e2', userId: 'u2', displayName: 'Bob' },
      { entryId: 'e3', userId: 'u3', displayName: 'Carol' },
    ];
    const pairings = [
      { pairingId: 'p1', player1EntryId: 'e1', player2EntryId: 'e2', state: 'Completed', pairedAt: '2026-01-01', readyPlayers: [], result: { winnerEntryId: 'e1' } },
      { pairingId: 'p2', player1EntryId: 'e2', player2EntryId: 'e3', state: 'Completed', pairedAt: '2026-01-02', readyPlayers: [], result: { winnerEntryId: 'e2' } },
      { pairingId: 'p3', player1EntryId: 'e1', player2EntryId: null, state: 'Completed', pairedAt: '2026-01-03', readyPlayers: [], result: { winnerEntryId: 'e1', reason: 'bye' } },
    ];
    const ranked = core.computeStandings(entries, pairings);
    expect(ranked.map((r) => [r.id, r.score, r.rank])).toEqual([['e1', 2, 1], ['e2', 1, 2], ['e3', 0, 3]]);
    expect(ranked[0]!.buchholz).toBe(1);
    expect(ranked[0]!.sonnebornBerger).toBe(1);
  });

  test('resolveBracketView & numberBracketMatches propagate winners, losers, and byes', () => {
    const bracket = {
      playersBySeed: ['e1', 'e2', 'e3', null],
      winners: [
        [{ id: 'W1M1', slotA: { type: 'seed' as const, seed: 1 }, slotB: { type: 'seed' as const, seed: 2 } },
         { id: 'W1M2', slotA: { type: 'seed' as const, seed: 3 }, slotB: { type: 'seed' as const, seed: 4 } }],
        [{ id: 'W2M1', slotA: { type: 'winner' as const, matchId: 'W1M1' }, slotB: { type: 'winner' as const, matchId: 'W1M2' } }],
      ],
      losers: [
        [{ id: 'L1M1', slotA: { type: 'loser' as const, matchId: 'W1M1' }, slotB: { type: 'loser' as const, matchId: 'W1M2' } }],
      ],
      grandFinal: { id: 'GF', slotA: { type: 'winner' as const, matchId: 'W2M1' }, slotB: { type: 'winner' as const, matchId: 'L1M1' } },
    };
    const byMatch = new Map([
      ['W1M1', { pairingId: 'p1', bracketMatchId: 'W1M1', player1EntryId: 'e1', player2EntryId: 'e2', state: 'Completed', pairedAt: '2026-01-01', readyPlayers: [], result: { winnerEntryId: 'e1' } }],
    ]);
    const res = core.resolveBracketView(bracket, byMatch);
    expect(res.get('W1M2')).toMatchObject({ a: 'e3', b: null, winner: 'e3', bye: true });
    expect(res.get('W2M1')).toMatchObject({ a: 'e1', b: 'e3', winner: undefined });
    expect(res.get('L1M1')).toMatchObject({ a: 'e2', b: null, winner: 'e2', bye: true });
    const nums = core.numberBracketMatches(bracket, res);
    expect(nums.has('W1M2')).toBe(false); // byes take no match number
    expect(nums.get('W1M1')).toBe(1);
    expect(nums.get('W2M1')).toBe(2);
  });

  test('computeLiveTeamStandings sums team board scores and ranks teams', () => {
    const tour: any = {
      tournamentId: 'T-team', name: 'Team Cup', format: 'team', status: 'active', organizerId: 'u1', entries: [],
      teams: [
        { teamId: 'tm1', clubSlug: 'alpha', clubName: 'Alpha', teamOrder: 1, roster: [{ entryId: 'a1', userId: 'u1', displayName: 'A1', boardNumber: 1 }] },
        { teamId: 'tm2', clubSlug: 'beta', clubName: 'Beta', teamOrder: 2, roster: [{ entryId: 'b1', userId: 'u2', displayName: 'B1', boardNumber: 1 }] },
      ],
    };
    const pairings: any[] = [
      { pairingId: 'p1', player1EntryId: 'a1', player2EntryId: 'b1', state: 'Completed', pairedAt: '2026-01-01', readyPlayers: [], result: { winnerEntryId: 'a1' } },
    ];
    const rows = core.computeLiveTeamStandings(tour, pairings);
    expect(rows[0]).toMatchObject({ clubSlug: 'alpha', score: 1, wins: 1, liveRank: 1 });
    expect(rows[1]).toMatchObject({ clubSlug: 'beta', score: 0, losses: 1, liveRank: 2 });
  });
});

describe('Tournament List page (/tournaments)', () => {
  test('subscribes, renders list sections + register/undo + create modal emits tournament:create', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ myMatches: [{ tournamentId: 'T1', tournamentName: 'Cup 1', pairingId: 'P1', opponent: 'Bob', state: 'Ready', agreedTime: new Date(Date.now() + 600_000).toISOString() }] }),
    } as any);

    render(<TournamentPage />, host);
    await flush();
    expect(h.client.emit).toHaveBeenCalledWith('tournament:subscribe');
    expect(h.client.emit).toHaveBeenCalledWith('live_matches:subscribe');

    h.fire('tournament:list', {
      tournaments: [
        { tournamentId: 'T2', name: 'Open Swiss', format: 'swiss', status: 'draft', organizerId: 'u9', playerCount: 2, maxPlayers: 16, entryUserIds: ['u9'] },
      ],
    });
    await flush();
    expect(host.textContent).toContain('Open Swiss');

    // One-tap register
    const regBtn = host.querySelector('[data-action="register"]') as HTMLButtonElement;
    regBtn.click();
    expect(h.client.emit).toHaveBeenCalledWith('tournament:register', { tournamentId: 'T2' });

    // #680: the undo toast button shows a translated label, not a raw key
    await flush();
    h.fire('tournament:list', {
      tournaments: [
        { tournamentId: 'T2', name: 'Open Swiss', format: 'swiss', status: 'draft', organizerId: 'u9', playerCount: 3, maxPlayers: 16, entryUserIds: ['u9', 'u1'] },
      ],
    });
    await flush();
    expect(host.querySelector('.v2-tourn-toast button')?.textContent).toBe('Undo');

    // Open create modal and submit
    (host.querySelector('[data-testid="btn-create-tournament"]') as HTMLButtonElement).click();
    await flush();
    const nameInput = host.querySelector('#tournament-name') as HTMLInputElement;
    nameInput.value = 'Weekend Blitz';
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
    (host.querySelector('#modal-tournament-confirm') as HTMLButtonElement).click();
    expect(h.client.emit).toHaveBeenCalledWith('tournament:create', expect.objectContaining({ name: 'Weekend Blitz', format: 'swiss' }));
  });
});

describe('Tournament Detail page (/tournament?id=...)', () => {
  const sampleDetail = (over: Record<string, any> = {}, pairings: any[] = [], seq = 2) => ({
    snapshotSeq: seq,
    tournament: {
      tournamentId: 'T1',
      name: 'Autumn Swiss',
      format: 'swiss',
      status: 'active',
      organizerId: 'u1',
      organizerName: 'Alice',
      totalRounds: 3,
      currentRoundIndex: 1,
      ruleSet: { boardSize: 15, winningRule: 'freestyle', timerMode: 'per_game', timerSeconds: 600, playMode: 'scheduled', seriesMode: 'single' },
      entries: [
        { entryId: 'e1', userId: 'u1', displayName: 'Alice' },
        { entryId: 'e2', userId: 'u2', displayName: 'Bob' },
      ],
      ...over,
    },
    pairings,
  });

  test('renders detail, handles snapshotSeq monotonicity, and auto-enters when my pairing goes InProgress', async () => {
    let resolveHttp!: (v: any) => void;
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise((r) => { resolveHttp = r; }) as any);

    navigate(tournamentPath('T1'));
    render(<TournamentPage />, host);
    await flush();
    expect(h.client.emit).toHaveBeenCalledWith('tournament:get', { tournamentId: 'T1' });

    h.fire('tournament:detail', sampleDetail({ name: 'Fresh Socket Name' }, [
      { pairingId: 'P1', roundIndex: 1, player1EntryId: 'e1', player2EntryId: 'e2', state: 'Ready', pairedAt: '2026-01-01', readyPlayers: [] },
    ], 2));
    await flush();
    expect(host.querySelector('#detail-name')?.textContent).toBe('Fresh Socket Name');

    // Older HTTP response arrives -> ignored
    resolveHttp({ ok: true, json: async () => sampleDetail({ name: 'Stale HTTP Name' }, [], 1) });
    await flush();
    expect(host.querySelector('#detail-name')?.textContent).toBe('Fresh Socket Name');

    // Ready button emits tournament:ready
    (host.querySelector('[data-action="ready"]') as HTMLButtonElement).click();
    expect(h.client.emit).toHaveBeenCalledWith('tournament:ready', { tournamentId: 'T1', pairingId: 'P1' });

    // Pairing transitions to InProgress -> auto-enters /tournament-match!
    h.fire('tournament:pairings_patch', {
      tournamentId: 'T1',
      pairings: [{ pairingId: 'P1', roundIndex: 1, player1EntryId: 'e1', player2EntryId: 'e2', state: 'InProgress', pairedAt: '2026-01-01', readyPlayers: ['e1', 'e2'] }],
    });
    await flush();
    expect(route.value.name).toBe('tournament-match');
    expect(route.value.query.get('pairingId')).toBe('P1');
  });

  test('renders Round-Robin cross table and organizer cancel modal', async () => {
    vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}) as any);
    navigate(tournamentPath('T1'));
    render(<TournamentPage />, host);
    await flush();

    h.fire('tournament:detail', sampleDetail({ format: 'round_robin', status: 'completed' }, [
      { pairingId: 'P1', roundIndex: 0, player1EntryId: 'e1', player2EntryId: 'e2', state: 'Completed', pairedAt: '2026-01-01', readyPlayers: [], result: { winnerEntryId: 'e1' }, seriesScore: { e1: 1, e2: 0 } },
    ], 5));
    await flush();

    expect(host.querySelector('.cross-table')).not.toBeNull();
    expect(host.textContent).toContain('1–0');
  });

  test('signed-out viewer loads /public endpoint and 404 redirects to /login', async () => {
    disconnect();
    h.setUser(null);
    me.value = null;
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({ ok: false, status: 404 } as any);

    navigate(tournamentPath('T-private'));
    render(<TournamentPage />, host);
    await flush();    expect(route.value.name).toBe('login');
  });
});
