/** #672: v1 tournament detail guards (auto-queue, deep links, guest, withdraw, walkover, history reasons). */
import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { answerConfirm, confirmOpen, mountConfirmHost } from './confirm-host';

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

const { default: TournamentPage } = await import('../src/pages/tournament');
const { navigate, route, tournamentPath } = await import('../src/router');
const { connect, disconnect, me } = await import('../src/socket');
const { setLang } = await import('../src/i18n');
const core = await import('../src/tournament-core');
const flush = () => new Promise<void>((r) => setTimeout(r, 20));
const INTENT = 'gvn_tournament_ready_intent';
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {});
  Element.prototype.scrollIntoView = () => {};
  vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}) as never);
  sessionStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  mountConfirmHost();
});
afterEach(async () => {
  render(null, host);
  await flush();
  host.remove();
  disconnect();
  vi.restoreAllMocks();
});

const E = (n: number, o: object = {}) => ({ entryId: `e${n}`, userId: `u${n}`, displayName: `P${n}`, ...o });
const P = (o: object = {}) => ({ pairingId: 'p1', roundIndex: 1, player1EntryId: 'e1', player2EntryId: 'e2', state: 'Ready', pairedAt: '2026-01-01', readyPlayers: [] as string[], ...o });
const T = (o: Record<string, unknown> = {}, rules: object = {}) => ({
  tournamentId: 'T1', name: 'Cup', format: 'swiss', status: 'active', organizerId: 'u1', organizerName: 'P1', totalRounds: 3, currentRoundIndex: 1,
  ruleSet: { boardSize: 15, winningRule: 'freestyle', timerMode: 'per_game', timerSeconds: 600, playMode: 'scheduled', seriesMode: 'single', schedulingWindowMs: 86_400_000, ...rules },
  entries: [E(1), E(2), E(3)], ...o,
});

let seq = 0;
async function open(userId: string, query = '', isGuest = false) {
  render(null, host);
  await flush();
  disconnect();
  h.setUser({ userId, displayName: userId, isGuest });
  me.value = h.user;
  h.resetClient();
  navigate(`${tournamentPath('T1')}${query}`, { replace: true });
  connect();
  render(<TournamentPage />, host);
  await flush();
}
async function detail(tournament: object, pairings: object[] = []) {
  h.fire('tournament:detail', { snapshotSeq: ++seq, tournament, pairings });
  await flush();
}
const el = <K extends HTMLElement = HTMLButtonElement,>(sel: string) => host.querySelector<K>(sel);
const click = async (sel: string) => { el(sel)!.click(); await flush(); };
const emitted = (ev: string) => h.client.emit.mock.calls.filter(([e]) => e === ev).map(([, d]) => d);
const AUTO = { playMode: 'autoQueue' };

describe('auto-queue page (#561)', () => {
  test('the banner is up while the event runs, not once completed or in a scheduled one', async () => {
    await open('u1');
    for (const status of ['draft', 'active']) {
      await detail(T({ status }, AUTO));
      expect(el('#auto-queue-banner')!.textContent).toContain('tdetail.auto_banner_title');
    }
    await detail(T({ status: 'completed' }, AUTO));
    expect(el('#auto-queue-banner')).toBeNull();
    await detail(T());
    expect(el('#auto-queue-banner')).toBeNull();
  });

  test('registering asks first and Cancel sends nothing; a scheduled one registers at once', async () => {
    await open('u9');
    await detail(T({ status: 'draft', entries: [] }, AUTO));
    await click('#btn-register');
    await answerConfirm(flush, false);
    expect(emitted('tournament:register')).toEqual([]);
    await click('#btn-register');
    await answerConfirm(flush);
    expect(emitted('tournament:register')).toEqual([{ tournamentId: 'T1' }]);
    await open('u9');
    await detail(T({ status: 'draft', entries: [] }));
    await click('#btn-register');
    expect(confirmOpen()).toBe(false);
    expect(emitted('tournament:register')).toEqual([{ tournamentId: 'T1' }]);
  });

  test('my match has no report or reschedule; a scheduled one keeps both', async () => {
    await open('u1');
    await detail(T({}, AUTO), [P({ state: 'Negotiating' })]);
    expect(el('[data-action=report]')).toBeNull();
    expect(host.textContent).toContain('tdetail.auto_waiting');
    await detail(T({}, AUTO), [P({ agreedTime: '2030-01-01T00:00:00Z' })]);
    expect(el('[data-action=ready]')).not.toBeNull();
    expect(el('[data-action=reschedule]')).toBeNull();
    expect(host.textContent).toContain('tdetail.auto_assigned');
    await detail(T(), [P({ state: 'Negotiating' }), P({ pairingId: 'p2', player2EntryId: 'e3', agreedTime: '2030-01-01T00:00:00Z' })]);
    expect(el('[data-action=report]')).not.toBeNull();
    expect(el('[data-action=reschedule]')).not.toBeNull();
  });

  test('rules name the play mode and leave the scheduling window out for auto-queue', async () => {
    await open('u1');
    await detail(T({}, AUTO));
    expect(host.textContent).toContain('tournaments.play_mode_auto');
    expect(host.textContent).not.toContain('tdetail.rule_window');
    await detail(T({ status: 'draft' }, AUTO));
    expect(host.textContent).not.toContain('tdetail.step_window');
    await detail(T());
    expect(host.textContent).toContain('tdetail.rule_window');
  });
});

describe('?ready= / ?report= deep links (#542)', () => {
  const intent = (o: object = {}) => sessionStorage.setItem(INTENT, JSON.stringify({ tournamentId: 'T1', pairingId: 'p1', ts: Date.now(), ...o }));

  test('with the hero-click intent: checks in once, then drops the param and the intent', async () => {
    intent();
    await open('u2', '&ready=p1');
    await detail(T(), [P()]);
    await detail(T(), [P()]);
    expect(emitted('tournament:ready')).toEqual([{ tournamentId: 'T1', pairingId: 'p1' }]);
    expect(sessionStorage.getItem(INTENT)).toBeNull();
    expect(location.search).toBe('?id=T1');
  });

  test.each([
    ['already checked in', P({ readyPlayers: ['e2'] }), 'u2'],
    ['not Ready any more', P({ state: 'Completed' }), 'u2'],
    ['not my pairing', P(), 'u3'],
  ])('no check-in when %s', async (_, pairing, user) => {
    intent();
    await open(user, '&ready=p1');
    await detail(T(), [pairing]);
    expect(emitted('tournament:ready')).toEqual([]);
  });

  test.each([
    ['none (a posted link)', null],
    ['stale', JSON.stringify({ tournamentId: 'T1', pairingId: 'p1', ts: Date.now() - 31_000 })],
    ['for another pairing', JSON.stringify({ tournamentId: 'T1', pairingId: 'p2', ts: Date.now() })],
    ['for another tournament', JSON.stringify({ tournamentId: 'T2', pairingId: 'p1', ts: Date.now() })],
    ['malformed', '{bad'],
  ])('intent %s: emits nothing and is cleared', async (_, raw) => {
    if (raw) sessionStorage.setItem(INTENT, raw);
    await open('u2', '&ready=p1');
    await detail(T(), [P()]);
    expect(emitted('tournament:ready')).toEqual([]);
    expect(sessionStorage.getItem(INTENT)).toBeNull();
  });

  // #686: v1 moved focus to my check-in button.
  test.fails('a bare link focuses my check-in button', async () => {
    await open('u2', '&ready=p1');
    await detail(T(), [P()]);
    expect(document.activeElement).toBe(el('[data-action=ready][data-pairing-id=p1]'));
  });

  test('?report= opens the report-time dialog for my unscheduled pairing', async () => {
    await open('u2', '&report=p1');
    await detail(T(), [P({ state: 'Negotiating' })]);
    expect(document.querySelector('[role=dialog]')).not.toBeNull();
    expect(emitted('tournament:ready')).toEqual([]);
  });
});

describe('organizer Start, register, withdraw and drop (#632, B241)', () => {
  test('Start is offered to the organizer of a draft with two entries only', async () => {
    await open('u1');
    await detail(T({ status: 'draft' }));
    await click('#btn-manage');
    await click('#btn-start-tournament');
    expect(emitted('tournament:start')).toEqual([{ tournamentId: 'T1' }]);
    for (const [user, o] of [['u2', { status: 'draft' }], ['u1', {}], ['u1', { status: 'draft', entries: [E(1)] }]] as const) {
      await open(user);
      await detail(T(o));
      el('#btn-manage')?.click();
      await flush();
      expect(el('#btn-start-tournament')).toBeNull();
    }
  });

  test('a guest gets a log-in hint instead of Register', async () => {
    await open('guest_1', '', true);
    await detail(T({ status: 'draft' }));
    expect(el('#btn-register')).toBeNull();
    expect(host.textContent).toContain('tournaments.guest_login_to_register');
    await open('u9');
    await detail(T({ status: 'draft' }));
    expect(el('#btn-register')).not.toBeNull();
  });

  test('a player withdraws after confirming; declining sends nothing; no drop for them', async () => {
    await open('u2');
    await detail(T());
    await click('#btn-manage');
    expect(el('#btn-drop-player')).toBeNull();
    await click('#btn-withdraw');
    await answerConfirm(flush, false);
    expect(emitted('tournament:withdraw')).toEqual([]);
    await click('#btn-manage');
    await click('#btn-withdraw');
    await answerConfirm(flush);
    expect(emitted('tournament:withdraw')).toEqual([{ tournamentId: 'T1' }]);
  });

  test('the organizer drops the chosen player out of those still in', async () => {
    await open('u1');
    await detail(T({ entries: [E(1), E(2), E(3, { withdrawn: true })] }));
    await click('#btn-manage');
    await click('#btn-drop-player');
    const names = [...host.querySelectorAll<HTMLButtonElement>('#manage-menu [role=menuitem]')];
    expect(names.map((b) => b.textContent)).toEqual(['P1', 'P2']);
    names[1]!.click();
    await answerConfirm(flush);
    expect(emitted('tournament:withdraw')).toEqual([{ tournamentId: 'T1', entryId: 'e2' }]);
  });

  test('no withdraw for a withdrawn player, a finished event or a non-player', async () => {
    for (const [user, o] of [['u2', { entries: [E(1), E(2, { withdrawn: true })] }], ['u2', { status: 'completed' }], ['u9', {}]] as const) {
      await open(user);
      await detail(T(o));
      el('#btn-manage')?.click();
      await flush();
      expect(el('#btn-withdraw')).toBeNull();
    }
  });

  // #685: the Manage menu stays open on a tap outside it.
  test.fails('the manage menu closes on a pointerdown outside it', async () => {
    await open('u2');
    await detail(T());
    await click('#btn-manage');
    el('#btn-withdraw')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await flush();
    expect(el('#manage-menu')).not.toBeNull();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await flush();
    expect(el('#manage-menu')).toBeNull();
  });

  test('forfeit and no-show results read as walkover, and a withdrawn player is tagged', async () => {
    await open('u9');
    const walk = (reason: string) => P({ pairingId: reason, state: 'Walkover', result: { winnerEntryId: 'e1', reason } });
    await detail(T({ entries: [E(1), E(2, { withdrawn: true })] }), [walk('withdrawn'), walk('noshow_cap')]);
    expect(el('#pairings-container')!.textContent!.match(/tdetail\.reason_walkover/g)).toHaveLength(2);
    expect(el('#standings-container')!.textContent).toContain('tdetail.withdrawn_tag');
  });
});

// ── detail views: was tournament-detail-{live-games,m4,slice3} and tournament-tables-m4 ──
const all = <K extends HTMLElement = HTMLElement,>(sel: string) => [...host.querySelectorAll<K>(sel)];
const filled = () => all('.pbtn--primary');
const T8 = (format: string, o: object = {}) => T({ format, totalRounds: 7, currentRoundIndex: 7, entries: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => E(n)), ...o });
/** Every pair once, the lower number wins: P1 7 points … P8 0. */
const ladder = () => {
  const out: object[] = [];
  for (let a = 1; a <= 8; a++) for (let b = a + 1; b <= 8; b++) out.push(P({ pairingId: `l${a}${b}`, roundIndex: b - 1, player1EntryId: `e${a}`, player2EntryId: `e${b}`, state: 'Completed', result: { winnerEntryId: `e${a}`, reason: 'win' } }));
  return out;
};
const done = (o: object = {}) => P({ state: 'Completed', result: { winnerEntryId: 'e2', reason: 'win' }, ...o });

describe('live games section', () => {
  test('shown only for running games of an active event, sorted by start, and follows patches', async () => {
    await open('u9');
    await detail(T(), [P()]);
    expect(el('#live-games')).toBeNull();
    h.fire('tournament:pairings_patch', { tournamentId: 'T1', pairings: [
      P({ state: 'InProgress', startedAt: '2026-12-01T00:05:00Z' }),
      P({ pairingId: 'p2', player1EntryId: 'e3', player2EntryId: 'e1', state: 'InProgress', startedAt: '2026-12-01T00:01:00Z' }),
    ] });
    await flush();
    expect(all('#live-games li').map((li) => li.dataset.pairingId)).toEqual(['p2', 'p1']);
    expect(el('#live-games')!.textContent).toContain('tdetail.btn_watch_match');
    expect(el('#live-games .pbtn--primary')).toBeNull();
    expect(el('#live-games')!.compareDocumentPosition(el('#bracket')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    h.fire('tournament:pairings_patch', { tournamentId: 'T1', pairings: [done({ startedAt: '2026-12-01T00:05:00Z' }), done({ pairingId: 'p2', player1EntryId: 'e3', player2EntryId: 'e1' })] });
    await flush();
    expect(el('#live-games')).toBeNull();
    await detail(T({ status: 'completed' }), [P({ state: 'InProgress' })]);
    expect(el('#live-games')).toBeNull();
  });

  test('series score, and team games ordered by board', async () => {
    await open('u9');
    await detail(T({}, { seriesMode: 'fixedCount', seriesGameCount: 3 }), [P({ state: 'InProgress', seriesScore: { e1: 1, e2: 0.5 } })]);
    expect(el('.tm4-live-row__score')!.textContent).toBe('1 – 0.5');
    await detail(T({ format: 'team' }), [P({ pairingId: 'b2', boardNumber: 2, state: 'InProgress' }), P({ pairingId: 'b1', boardNumber: 1, state: 'InProgress' })]);
    expect(all('#live-games li').map((li) => li.dataset.pairingId)).toEqual(['b1', 'b2']);
  });

  test('my own running game is marked and offers Enter', async () => {
    await open('u2');
    // My running game auto-enters the match room; come straight back, as with the browser's Back.
    h.fire('tournament:detail', { snapshotSeq: ++seq, tournament: T(), pairings: [P({ state: 'InProgress' }), P({ pairingId: 'p2', player1EntryId: 'e3', player2EntryId: 'e1', state: 'InProgress' })] });
    expect(route.value.name).toBe('tournament-match');
    navigate(tournamentPath('T1'), { replace: true });
    await flush();
    expect(el('#live-games li.is-me')!.dataset.pairingId).toBe('p1');
    expect(el('#live-games li.is-me')!.textContent).toContain('tdetail.btn_enter_match');
    expect(el('#live-games li:not(.is-me)')!.textContent).toContain('tdetail.btn_watch_match');
  });

  // #689: v1 named the round, the board and the game number on each live row.
  test.fails('a live row says which round it is', async () => {
    await open('u9');
    await detail(T(), [P({ state: 'InProgress', roundIndex: 2 })]);
    expect(el('#live-games li')!.textContent).toContain('tdetail.round_word');
  });
});

describe('one filled button per state', () => {
  test.each([
    ['draft, not registered', 'u9', { status: 'draft' }, [], 'tournaments.btn_register'],
    ['my match Ready', 'u2', {}, [P()], 'tdetail.btn_ready'],
    ['my match unscheduled', 'u2', {}, [P({ state: 'Negotiating' })], 'tdetail.btn_report'],
    ['opponent reported a time', 'u2', {}, [P({ state: 'Reported', proposedTime: '2030-01-01T10:00:00Z', reportedBy: 'e1' })], 'tdetail.btn_confirm'],
    ['spectator', 'u9', {}, [P()], 'tdetail.btn_view_standings'],
    ['completed', 'u2', { status: 'completed' }, [done()], 'tdetail.btn_view_standings'],
  ])('%s', async (_, user, tour, pairings, label) => {
    await open(user);
    await detail(T(tour), pairings);
    expect(filled().map((b) => b.textContent)).toEqual([expect.stringContaining(label)]);
  });

  test.each([
    ['registered draft', 'u2', { status: 'draft' }, {}, []],
    ['full draft', 'u9', { status: 'draft' }, { maxPlayers: 3 }, []],
    ['registration closed', 'u9', { status: 'draft' }, { registrationClosesAt: '2020-01-01' }, []],
    ['checked in', 'u2', {}, {}, [P({ readyPlayers: ['e2'] })]],
    ['I reported the time', 'u2', {}, {}, [P({ state: 'Reported', proposedTime: '2030-01-01T10:00:00Z', reportedBy: 'e2' })]],
    ['time disputed', 'u2', {}, {}, [P({ state: 'Reported', proposedTime: '2030-01-01T10:00:00Z', reportedBy: 'e1', disputed: true })]],
    ['cancelled', 'u2', { status: 'cancelled' }, {}, []],
  ])('%s: none', async (_, user, tour, rules, pairings) => {
    await open(user);
    await detail(T(tour, rules), pairings);
    expect(filled()).toEqual([]);
  });

  test('organizer tools are never filled, and no pairing facts are joined with a middle dot', async () => {
    await open('u1');
    await detail(T({ entries: [E(2), E(3)] }), [P({ player1EntryId: 'e2', player2EntryId: 'e3', state: 'Reported', proposedTime: '2030-01-01T10:00:00Z', reportedBy: 'e2', disputed: true, deadline: '2030-01-02T00:00:00Z' })]);
    const tools = all('#pairings-container .organizer-tools button');
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.filter((b) => b.classList.contains('pbtn--primary'))).toEqual([]);
    expect(el('#pairings-container')!.textContent).not.toContain('·');
  });
});

describe('my path', () => {
  test('check in and reschedule live in the path, not in the full list', async () => {
    await open('u2');
    await detail(T(), [P()]);
    expect(el('#pairings-container [data-action=ready]')).toBeNull();
    await click('#path [data-action=ready]');
    expect(emitted('tournament:ready')).toEqual([{ tournamentId: 'T1', pairingId: 'p1' }]);
    await click('#path [data-action=reschedule]');
    expect(document.querySelector('[role=dialog]')).not.toBeNull();
  });

  test('done steps show my result and older rounds stay behind one toggle', async () => {
    await open('u2');
    const d = (r: number, o: string) => done({ pairingId: `d${r}`, roundIndex: r, player1EntryId: o });
    await detail(T({ totalRounds: 5, currentRoundIndex: 4, entries: [1, 2, 3, 4, 5].map((n) => E(n)) }), [d(1, 'e3'), d(2, 'e4'), d(3, 'e5'), P({ pairingId: 'p4', roundIndex: 4 })]);
    expect(all('#path li.is-older').map((li) => li.dataset.pairingId)).toEqual(['d1', 'd2', 'd3']);
    expect(el('#path li.is-done')!.textContent).toContain('tdetail.res_win');
    await click('#path li.is-more button');
    h.fire('tournament:pairings_patch', { tournamentId: 'T1', pairings: [] });
    await flush();
    expect(el('#path .tm4-tl')!.classList.contains('is-expanded')).toBe(true);
  });
});

describe('what comes next', () => {
  // #691: v1 added "waiting for round n" and "last round" steps after the open one.
  test.fails('the path says the next round waits and where it ends', async () => {
    await open('u2');
    await detail(T({ currentRoundIndex: 1 }), [done()]);
    expect(el('#path')!.textContent).toContain('tdetail.next_round_wait');
    expect(el('#path')!.textContent).toContain('tdetail.step_last_round');
  });
});

describe('draft path, rules and the dispute banner', () => {
  test('the path and rules carry the real dates, window, rounds, board and time control', async () => {
    await open('u9');
    await detail(T({ status: 'draft' }, { registrationClosesAt: '2030-02-01', startsAt: '2030-02-03', timerMode: 'blitz', timerSeconds: 600, timerIncrementSeconds: 5 }));
    for (const key of ['tdetail.step_register_until', 'tdetail.step_window', 'tdetail.step_rounds_range', 'tdetail.step_start_on']) expect(el('#path')!.textContent).toContain(key);
    expect(el('#rules-more')!.textContent).toContain('15 × 15');
    expect(el('#rules-more')!.textContent).toContain('tournaments.tc_blitz');
    await detail(T({ status: 'draft' }, { startsAt: new Date(2030, 1, 3, 19, 30).toISOString() }));
    expect(el('#path')!.textContent).toContain('tdetail.step_start_auto');
    expect(el('#rules-more')!.textContent).toContain('19:30');
  });

  test('an open round robin explains itself, except in auto-queue', async () => {
    await open('u9');
    await detail(T({ status: 'draft', format: 'round_robin', scheduleMode: 'open' }));
    expect(el('#path')!.textContent).toContain('tdetail.step_rr_open_t');
    await detail(T({ status: 'draft', format: 'round_robin', scheduleMode: 'open' }, AUTO));
    expect(el('#path')!.textContent).not.toContain('tdetail.step_rr_open_t');
  });

  test('the organizer’s dispute banner opens the pairing list', async () => {
    await open('u1');
    await detail(T({ entries: [E(2), E(3)] }), [P({ player1EntryId: 'e2', player2EntryId: 'e3', state: 'Reported', proposedTime: '2030-01-01T10:00:00Z', reportedBy: 'e2', disputed: true })]);
    expect(el<HTMLDetailsElement>('#pairings-more')!.open).toBe(false);
    await click('#action-banner-slot button');
    expect(el<HTMLDetailsElement>('#pairings-more')!.open).toBe(true);
  });
});

describe('register from the detail page', () => {
  test('emits once, waits for the server, and a refusal gives the button back', async () => {
    await open('u9');
    await detail(T({ status: 'draft' }, { maxPlayers: 8 }));
    expect(el('#detail-primary')!.textContent).toContain('tdetail.seats_left');
    await click('#btn-register');
    el('#btn-register')!.click();
    expect(emitted('tournament:register')).toEqual([{ tournamentId: 'T1' }]);
    h.fire('tournament:error', { code: 'TOURNAMENT_FULL', message: 'full' });
    await flush();
    expect(el<HTMLButtonElement>('#btn-register')!.disabled).toBe(false);
    h.fire('tournament:updated', { tournamentId: 'T1', entries: { upserts: [E(9)], removed: [] } });
    await flush();
    expect(el('#btn-register')).toBeNull();
    expect(el('#detail-primary [role=status]')).not.toBeNull();
  });

  test('unregister asks for the tournament again', async () => {
    await open('u2');
    await detail(T({ status: 'draft' }));
    const before = emitted('tournament:get').length;
    await click('#btn-unregister');
    expect(emitted('tournament:unregister')).toEqual([{ tournamentId: 'T1' }]);
    h.fire('tournament:unregistered', { tournamentId: 'T1' });
    expect(emitted('tournament:get')).toHaveLength(before + 1);
  });
});

describe('sections', () => {
  test('a spectator gets the standings open, a playing entrant closed', async () => {
    await open('u9');
    await detail(T(), [P()]);
    expect(el<HTMLDetailsElement>('#bracket-more')!.open).toBe(true);
    expect(el('#path')).toBeNull();
    await open('u2');
    await detail(T(), [P()]);
    expect(el<HTMLDetailsElement>('#bracket-more')!.open).toBe(false);
  });

  test.each([
    ['u1', [1, 2, 3, 4, 5]], ['u5', [3, 4, 5, 6, 7]], ['u2', [1, 2, 3, 4, 5]], ['u8', [4, 5, 6, 7, 8]],
  ])('around me (%s): two above, two below, clamped', async (user, rows) => {
    await open(user);
    await detail(T8('swiss'), ladder());
    expect(all('#around li .tm4-name').map((e) => e.textContent)).toEqual(rows.map((n) => `P${n}`));
    expect(el('#around li.is-me .tm4-name')!.textContent).toBe(`P${user.slice(1)}`);
  });

  test('around me: tags withdrawn players, opens the full standings, and is absent for others', async () => {
    await open('u3');
    await detail(T8('round_robin', { entries: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => E(n, { withdrawn: n === 4 })) }), ladder());
    expect(all('#around li')[3]!.textContent).toContain('tdetail.withdrawn_tag');
    await click('#around .tm4-quiet');
    expect(el<HTMLDetailsElement>('#bracket-more')!.open).toBe(true);
    for (const [user, tour] of [['u9', T8('swiss')], ['u1', T8('swiss', { status: 'draft' })]] as const) {
      await open(user);
      await detail(tour);
      expect(el('#around')).toBeNull();
    }
  });
});

describe('standings markers', () => {
  const rowOf = (table: string, name: string) => all(`${table} tbody tr`).find((tr) => tr.textContent!.includes(name))!;
  test.each([['swiss', '.standings-table'], ['round_robin', '.cross-table']])('%s: champion and runner-up once completed, by the official finalRank', async (format, table) => {
    await open('u3');
    await detail(T8(format), ladder());
    expect(all('#standings-container .tm4-place')).toEqual([]);
    await detail(T8(format, { status: 'completed', entries: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => E(n, { finalRank: n === 3 ? 1 : n === 1 ? 2 : 3 })) }), ladder());
    expect(rowOf(table, 'P3').querySelector('.tm4-place--champion')).not.toBeNull();
    expect(rowOf(table, 'P1').querySelector('.tm4-place--runner-up')).not.toBeNull();
    expect(all(`${table} tbody .tm4-place`)).toHaveLength(2);
    expect(rowOf(table, 'P3').classList.contains('is-me')).toBe(true);
  });

  test('a tie at rank 1 marks both champions, and the cross table marks wins by class', async () => {
    await open('u9');
    const two = [E(1), E(2)];
    await detail(T({ format: 'round_robin', status: 'completed', entries: two }), [done({ result: { winnerEntryId: null, reason: 'agreement' } })]);
    expect(all('.cross-table tbody .tm4-place--champion')).toHaveLength(2);
    await detail(T8('round_robin'), ladder());
    expect(rowOf('.cross-table', 'P1').querySelectorAll('.cross-table__win')).toHaveLength(7);
  });
});

describe('double elimination and swiss pagers', () => {
  const seed = (n: number) => ({ type: 'seed', seed: n });
  const from = (type: string, matchId: string) => ({ type, matchId });
  const bracket = {
    playersBySeed: ['e1', 'e2', 'e3', 'e4'],
    winners: [[{ id: 'W1', slotA: seed(1), slotB: seed(4) }, { id: 'W2', slotA: seed(2), slotB: seed(3) }], [{ id: 'W3', slotA: from('winner', 'W1'), slotB: from('winner', 'W2') }]],
    losers: [[{ id: 'L1', slotA: from('loser', 'W1'), slotB: from('loser', 'W2') }]],
    grandFinal: { id: 'GF', slotA: from('winner', 'W3'), slotB: from('winner', 'L1') },
  };
  const de = () => T8('double_elim', { bracket, totalRounds: null, currentRoundIndex: null, entries: [1, 2, 3, 4].map((n) => E(n)) });
  const title = () => el('[data-br-pane=w] .bracket__col.is-on .bracket__col-title')!.textContent;

  const seated = (id: string, p1: string, p2: string) => done({ pairingId: id, bracketMatchId: id, roundIndex: null, player1EntryId: p1, player2EntryId: p2, result: { winnerEntryId: p1, reason: 'win' } });
  const btn = (pane: string, which: 0 | 1) => all<HTMLButtonElement>(`[data-br-pane=${pane}] .tm4-pager__btn`)[which]!;

  test('a spectator opens on the first unfinished round; my own round opens for me and the pager stops at both ends', async () => {
    await open('u9');
    await detail(de(), []);
    const first = title();
    expect(btn('w', 0).disabled).toBe(true);
    await open('u9');
    await detail(de(), [seated('W1', 'e1', 'e4'), seated('W2', 'e2', 'e3')]);
    expect(title()).not.toBe(first); // the first round still to play
    await open('u1');
    await detail(de(), [seated('W1', 'e1', 'e4'), seated('W2', 'e2', 'e3')]);
    expect(all('[data-br-tab]').map((x) => x.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    const mine = title();
    expect(mine).not.toBe(first);
    expect([btn('w', 0).disabled, btn('w', 1).disabled]).toEqual([false, true]);
    btn('w', 0).click();
    await flush();
    expect(title()).toBe(first);
    await detail(de(), [seated('W1', 'e1', 'e4'), seated('W2', 'e2', 'e3')]);
    expect(title()).toBe(first);
  });

  test('wires come only from matches of the same section', async () => {
    await open('u1');
    await detail(de(), []);
    const ids = all('[data-br-pane=w] [data-mid]').map((e) => e.dataset.mid);
    const fed = all('[data-br-pane=w] [data-from]');
    expect(fed.map((e) => e.dataset.from)).toEqual(['W1 W2']);
    expect(ids).toEqual(expect.arrayContaining(['W1', 'W2']));
    await click('[data-br-tab=l]');
    expect(all('[data-br-pane=l] [data-from]')).toEqual([]);
  });

  test('the path names my bracket round and announces the next match', async () => {
    await open('u1');
    await detail(de(), [seated('W1', 'e1', 'e4')]);
    expect(el('#path li.is-done')!.textContent).toContain('tdetail.de_winners_round');
    expect(el('#path li.is-next')!.textContent).toContain('tournaments.next_vs');
    expect(el('#path li.is-next')!.textContent).toContain('tdetail.step_wait');
  });

  test('swiss rounds open on the latest one and keep the chosen one across patches', async () => {
    await open('u1');
    await detail(T8('swiss'), ladder());
    const on = () => el('[data-canvas=s] .bracket__col.is-on')!;
    const cols = () => all('[data-canvas=s] .bracket__col');
    expect(cols().indexOf(on())).toBe(6);
    el<HTMLButtonElement>('[data-pager=s] .tm4-pager__btn')!.click();
    await flush();
    h.fire('tournament:pairings_patch', { tournamentId: 'T1', pairings: [] });
    await flush();
    expect(cols().indexOf(on())).toBe(5);
  });

  // #688: v2's tabs have roving tabIndex but no arrow-key handler.
  test.fails('arrow keys move between the bracket tabs', async () => {
    await open('u1');
    await detail(de(), []);
    el('[data-br-tab=w]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await flush();
    expect(el('[data-br-tab=f]')!.getAttribute('aria-selected')).toBe('true');
  });
});

describe('games history pages', () => {
  const G = { id: 'g1', pairing_id: 'p1', black_player_name: 'B', white_player_name: 'W', winner: 'BLACK', reason: 'win', ended_at: '2026-12-01T10:00:00Z' };
  async function openGames(page: number, totalPages: number) {
    await open('u9');
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ games: [G], pagination: { page, totalPages } }) } as never);
    await detail(T({ status: 'completed' }), [done()]);
    const more = el<HTMLDetailsElement>('#games-more')!;
    for (const v of [true, false, true]) { more.open = v; more.dispatchEvent(new Event('toggle')); await flush(); }
  }
  const asked = () => vi.mocked(fetch).mock.calls.map(([u]) => String(u)).filter((u) => u.includes('/games?'));

  test('loads once, links each replay, and pages on demand', async () => {
    await openGames(2, 3);
    expect(asked()).toHaveLength(1);
    expect(el('.tm4-games__replay')!.getAttribute('href')).toContain('/replay/g1?source=tournament');
    expect(el('.tm4-pages [aria-current=page]')!.textContent).toBe('2');
    el('.tm4-pages [aria-current=page]')!.click();
    expect(asked()).toHaveLength(1);
    all('.tm4-pages button').find((b) => b.textContent === '3')!.click();
    expect(asked().at(-1)).toContain('page=3');
  });

  // #687: long runs are not collapsed and the step buttons have no label.
  test.fails('ten pages collapse into a gap and the steps are named', async () => {
    await openGames(1, 10);
    expect(all('.tm4-pages button').map((b) => b.textContent)).not.toContain('5');
    expect(el('.tm4-pages__step')!.getAttribute('aria-label')).toBeTruthy();
  });
});

// was client/tests/schedule-picker: the pure helpers and the report-time dialog.
describe('time picker', () => {
  const parts = (d: Date | null) => d && core.toDateTimeParts(d);

  test('quick times: now to the minute, +1 h up to 5 min, 20:00 tonight until it has passed', () => {
    const q = core.quickTimes(new Date(2026, 11, 5, 14, 3, 27));
    expect([parts(q.now), parts(q.plus1h), parts(q.tonight), parts(q.tomorrow)]).toEqual([
      { date: '2026-12-05', time: '14:03' }, { date: '2026-12-05', time: '15:05' }, { date: '2026-12-05', time: '20:00' }, { date: '2026-12-06', time: '20:00' }]);
    const late = core.quickTimes(new Date(2026, 11, 5, 20, 58));
    expect([parts(late.plus1h), late.tonight, parts(late.plus2h)]).toEqual([{ date: '2026-12-05', time: '22:00' }, null, { date: '2026-12-05', time: '23:00' }]);
    expect(core.partsToDate('2026-12-05', '20:00')!.getTime()).toBe(new Date(2026, 11, 5, 20, 0).getTime());
    expect([core.partsToDate('2026-12-05', ''), core.partsToDate('', '20:00')]).toEqual([null, null]);
  });

  test('read-back: time left, right now, or past', () => {
    const now = new Date(2026, 11, 5, 14, 0);
    const at = (h: number) => core.describePickedTime(new Date(2026, 11, 5, h, 0), now);
    expect(at(17)).toMatchObject({ sub: 'tournaments.left_hours', past: false });
    expect(at(14)).toMatchObject({ sub: 'sched.right_now', past: false });
    expect(at(9)).toMatchObject({ sub: 'sched.past', past: true });
  });

  const d = <K extends Element = HTMLElement,>(sel: string) => document.querySelector<K>(`[data-sched] ${sel}`)!;
  const chips = () => [...document.querySelectorAll<HTMLElement>('[data-sched-quick]')].map((c) => c.dataset.schedQuick);
  const chip = async (k: string) => { d(`[data-sched-quick=${k}]`).click(); await flush(); };
  const openReport = async (at: Date) => {
    vi.useFakeTimers({ now: at, toFake: ['Date'] });
    await open('u2');
    await detail(T(), [P({ state: 'Negotiating' })]);
    await click('[data-action=report]');
  };
  const submit = async () => { document.querySelector<HTMLElement>('[data-testid=time-modal-confirm]')!.click(); await flush(); };
  afterEach(() => vi.useRealTimers());

  test('chips fill both fields, show as pressed, and the picked time is sent as UTC ISO', async () => {
    await openReport(new Date(2026, 11, 5, 14, 3, 27));
    expect(document.querySelector('input[type=datetime-local]')).toBeNull();
    expect(chips()).toEqual(['now', 'plus1h', 'tonight', 'tomorrow']);
    await chip('now');
    expect([d<HTMLInputElement>('[data-sched-date]').value, d<HTMLInputElement>('[data-sched-time]').value]).toEqual(['2026-12-05', '14:03']);
    expect(d('.sched__preview').textContent).toContain('sched.right_now');
    expect(d('[data-sched-quick=now]').getAttribute('aria-pressed')).toBe('false');
    await chip('tonight');
    expect(d('[data-sched-quick=tonight]').getAttribute('aria-pressed')).toBe('true');
    const time = d<HTMLInputElement>('[data-sched-time]');
    time.value = '20:30';
    time.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
    expect(d('[data-sched-quick=tonight]').getAttribute('aria-pressed')).toBe('false');
    await chip('tomorrow');
    await submit();
    expect(emitted('tournament:report_time')).toEqual([{ tournamentId: 'T1', pairingId: 'p1', proposedTime: new Date(2026, 11, 6, 20, 0).toISOString() }]);
  });

  test('after 20:00 "+2 h" takes the place of "tonight"', async () => {
    await openReport(new Date(2026, 11, 5, 21, 10));
    expect(chips()).toEqual(['now', 'plus1h', 'plus2h', 'tomorrow']);
  });

  test('no time: inline error on the fields and nothing sent', async () => {
    await openReport(new Date(2026, 11, 5, 14, 0));
    await submit();
    expect(d('.sched__preview').textContent).toBe('tdetail.err_missing_time');
    expect(d('[data-sched-date]').getAttribute('aria-invalid')).toBe('true');
    expect(emitted('tournament:report_time')).toEqual([]);
  });

  // #690: v1 moved focus to the empty date field.
  test.fails('the error moves focus to the date field', async () => {
    await openReport(new Date(2026, 11, 5, 14, 0));
    await submit();
    expect(document.activeElement).toBe(d('[data-sched-date]'));
  });
});

// #471, was client/tests/tournament-history-reason. Last: setLang keeps its dictionary loaded.
test.each([
  ['vi', ['5 liên tiếp', 'Đồng ý hoà', 'Hết giờ', 'Bàn cờ đầy', '5 liên tiếp', 'Đồng ý hoà']],
  ['en', ['Five in a row', 'Agreed draw', 'Time out', 'Board full', 'Five in a row', 'Agreed draw']],
] as const)('games history (%s): every stored reason is text', async (lang, want) => {
  await setLang(lang);
  const reasons = ['win', 'agreement', 'timeout', 'board_full', 'normal', 'draw_agreement', 'resign'];
  const games = reasons.map((reason, i) => ({ id: `g${i}`, pairing_id: 'p1', black_player_name: 'B', white_player_name: 'W', winner: 'BLACK', reason, ended_at: '2026-11-25T09:57:51Z' }));
  await open('u9');
  vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ games, pagination: { page: 1, totalPages: 1 } }) } as never);
  await detail(T({ status: 'completed' }), [P({ state: 'Completed' })]);
  const more = el<HTMLDetailsElement>('#games-more')!;
  more.open = true;
  more.dispatchEvent(new Event('toggle'));
  await flush();
  const texts = [...host.querySelectorAll('.tm4-games__why')].map((e) => e.textContent!);
  expect(texts.slice(0, want.length)).toEqual(want);
  expect(texts).toHaveLength(reasons.length);
  expect(texts.at(-1)).not.toBe('resign');
});
