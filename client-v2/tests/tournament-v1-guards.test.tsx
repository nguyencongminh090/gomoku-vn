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
const { setLang, t } = await import('../src/i18n');
const shell = await import('../src/shell-store');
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
  vi.useRealTimers();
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
  test('a bare link focuses my check-in button', async () => {
    await open('u2', '&ready=p1');
    await detail(T(), [P()]);
    expect(document.activeElement).toBe(el('[data-action=ready][data-pairing-id=p1]'));
    // Once only: a later snapshot must not pull focus back.
    (document.activeElement as HTMLElement).blur();
    await detail(T(), [P()]);
    expect(document.activeElement).toBe(document.body);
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

  // #685: the Manage menu closes on a tap outside it.
  test('the manage menu closes on a pointerdown outside it', async () => {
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
  test('a live row says which round it is', async () => {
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
  // v1 added "waiting for round n" (only with no open match) and an end step ("last round") after my matches (#691).
  const waitStep = () => el('#path li.is-next');
  const endStep = () => el('#path li.is-end');
  const RR = (o: object = {}) => T({ format: 'round_robin', scheduleMode: 'rounds', totalRounds: 3, currentRoundIndex: 0, ...o });

  test('the path says the next round waits and where it ends', async () => {
    await open('u2');
    await detail(T({ currentRoundIndex: 1 }), [done()]);
    expect(el('#path')!.textContent).toContain('tdetail.next_round_wait');
    expect(el('#path')!.textContent).toContain('tdetail.step_last_round');
    expect(waitStep()!.querySelector('small')!.textContent).toBe('tdetail.round_word 2');
    expect(all('#path .tm4-tl > li').slice(-2)).toEqual([waitStep(), endStep()]);
    expect(endStep()!.querySelector('.tm4-node')!.children).toHaveLength(1);
  });

  test('with my match still open only the end is announced', async () => {
    await open('u2');
    await detail(T(), [P()]);
    expect(waitStep()).toBeNull();
    expect(endStep()!.textContent).toContain('tdetail.step_last_round');
    expect(all('#path .tm4-tl > li').at(-1)).toBe(endStep());
  });

  test('the last round waits for nothing', async () => {
    await open('u2');
    await detail(T({ currentRoundIndex: 3 }), [done({ roundIndex: 3 })]);
    expect(waitStep()).toBeNull();
    expect(endStep()!.textContent).toContain('tdetail.step_last_round');
  });

  test('a round robin by rounds counts its rounds from zero', async () => {
    await open('u2');
    await detail(RR({ currentRoundIndex: 1 }), [done()]);
    expect(waitStep()!.querySelector('small')!.textContent).toBe('tdetail.round_word 3');
    expect(endStep()!.textContent).toContain('tdetail.step_last_round');
    await detail(RR({ currentRoundIndex: 2 }), [done()]);
    expect(waitStep()).toBeNull();
    expect(endStep()).not.toBeNull();
  });

  // The end of the road: one row, v1's precedence (#710).
  const ends = () => all('#path li.is-end').map((li) => li.querySelector('.tm4-step__main')!.textContent);
  const DE = { format: 'double_elim' };
  const gone = { entries: [E(1), E(2, { withdrawn: true }), E(3)] };
  const ranked = (finalRank: number) => ({ status: 'completed', entries: [E(1), E(2, { finalRank }), E(3)] });
  const goneRanked = { status: 'completed', entries: [E(1), E(2, { withdrawn: true, finalRank: 3 }), E(3)] };
  const lost = (n: number) => Array.from({ length: n }, (_, i) => done({ pairingId: `l${i}`, roundIndex: i + 1, result: { winnerEntryId: 'e1', reason: 'win' } }));

  test.each([
    ['a withdrawn entry', gone, [done()], 'tdetail.withdrawn_self', false],
    ['the champion', ranked(1), [done()], 'tdetail.cross_table_champion', true],
    ['a final rank', ranked(3), [done()], 'tdetail.final_rank', true],
    ['a second double elimination loss', DE, lost(2), 'tdetail.eliminated', false],
    ['double elimination with the grand final ahead', DE, lost(1), 'tdetail.bracket_grand_final', false],
    ['withdrawn over a final rank', goneRanked, [done()], 'tdetail.withdrawn_self', true],
    ['final rank over eliminated', { ...DE, ...ranked(3) }, lost(2), 'tdetail.final_rank', true],
    ['withdrawn over eliminated', { ...DE, ...gone }, lost(2), 'tdetail.withdrawn_self', false],
  ])('one end row: %s', async (_, over, pairings, text, isDone) => {
    await open('u2');
    await detail(T(over), pairings);
    expect(ends()).toEqual([text]);
    expect(endStep()!.classList.contains('is-done')).toBe(isDone);
    expect(all('#path .tm4-tl > li').at(-1)).toBe(endStep());
    expect(waitStep()).toBeNull();
  });

  test.each([
    ['a completed event without a final rank', { status: 'completed' }, [done()]],
    ['double elimination with my grand final paired', DE, [...lost(1), P({ pairingId: 'gf', bracketMatchId: 'GF' })]],
  ])('no end row: %s', async (_, over, pairings) => {
    await open('u2');
    await detail(T(over), pairings);
    expect(el('#path li.is-done')).not.toBeNull();
    expect(waitStep()).toBeNull();
    expect(ends()).toEqual([]);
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

  // #688: v1 wrapped at the ends, moved focus with the selection, and left other keys alone.
  const press = async (target: Element, key: string) => {
    const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    await flush();
    return ev.defaultPrevented;
  };
  const expectOnlyTab = (k: string) => {
    const tab = el(`[data-br-tab=${k}]`)!;
    expect(all('[data-br-tab][aria-selected=true]')).toEqual([tab]);
    expect(all('[data-br-tab]').filter((b) => b.tabIndex === 0)).toEqual([tab]);
    expect(el(`[data-br-pane=${k}]`)!.hidden).toBe(false);
  };

  test('arrow keys move between the bracket tabs', async () => {
    await open('u1');
    await detail(de(), []);
    el('[data-br-tab=w]')!.focus();
    for (const [key, k] of [['ArrowRight', 'l'], ['ArrowLeft', 'w'], ['ArrowLeft', 'f'], ['ArrowRight', 'w']] as const) {
      expect(await press(document.activeElement!, key)).toBe(true);
      expect(document.activeElement).toBe(el(`[data-br-tab=${k}]`));
      expectOnlyTab(k);
    }
  });

  test('the bracket tabs do not swallow other keys', async () => {
    await open('u1');
    await detail(de(), []);
    const tab = el('[data-br-tab=w]')!;
    tab.focus();
    for (const key of ['Tab', 'Enter', ' ', 'Home', 'End', 'ArrowUp', 'ArrowDown']) {
      expect(await press(tab, key)).toBe(false);
      expectOnlyTab('w');
    }
    expect(await press(tab, 'ArrowRight')).toBe(true);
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

  // #687: v1's rule. Over 7 pages keep the first, the last and current ±2; each hidden run is one text gap.
  test.each([
    ['first page', 1, 10, '1 2 3 … 10'],
    ['middle page', 5, 10, '1 … 3 4 5 6 7 … 10'],
    ['last page', 10, 10, '1 … 8 9 10'],
    ['short run', 1, 7, '1 2 3 4 5 6 7'],
  ])('%s of the run: gaps are text, not buttons', async (_name, page, total, shown) => {
    await openGames(page, total);
    expect(all('.tm4-pages > :not(.tm4-pages__step)').map((n) => n.textContent).join(' ')).toBe(shown);
    expect(all('.tm4-pages button').map((b) => b.textContent)).not.toContain('…');
  });

  test('the steps are named and stop at the ends', async () => {
    await openGames(1, 10);
    const [prev, next] = all<HTMLButtonElement>('.tm4-pages__step');
    expect([prev!.getAttribute('aria-label'), next!.getAttribute('aria-label')]).toEqual([t('tdetail.games_prev'), t('tdetail.games_next')]);
    expect([prev!.disabled, next!.disabled]).toEqual([true, false]);
    // The page bundle only carries the keys the source names, so check both built dictionaries.
    const dicts = [(await import('virtual:i18n/vi')).default, (await import('virtual:i18n/en')).default];
    expect(dicts.map((d) => [d['tdetail.games_prev'], d['tdetail.games_next']])).toEqual([['Trang trước', 'Trang sau'], ['Previous page', 'Next page']]);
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

  // #690: v1 moved focus to the empty field.
  const type = async (k: 'date' | 'time', v: string) => {
    const input = d<HTMLInputElement>(`[data-sched-${k}]`);
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();
  };

  test('the error moves focus to the date field', async () => {
    await openReport(new Date(2026, 11, 5, 14, 0));
    await submit();
    expect(document.activeElement).toBe(d('[data-sched-date]'));
  });

  test('a date without a time moves focus to the time field', async () => {
    await openReport(new Date(2026, 11, 5, 14, 0));
    await type('date', '2026-12-06');
    await type('time', '');
    await submit();
    expect(document.activeElement).toBe(d('[data-sched-time]'));
  });

  test('confirming again with the same error moves focus again', async () => {
    await openReport(new Date(2026, 11, 5, 14, 0));
    await submit();
    const confirm = document.querySelector<HTMLElement>('[data-testid=time-modal-confirm]')!;
    confirm.focus();
    expect(document.activeElement).toBe(confirm);
    await submit();
    expect(document.activeElement).toBe(d('[data-sched-date]'));
  });

  test('both fields filled: sent with no error and no focus on a field', async () => {
    await openReport(new Date(2026, 11, 5, 14, 0));
    await type('date', '2026-12-06');
    const focused = [d('[data-sched-date]'), d('[data-sched-time]')].map((f) => vi.spyOn(f, 'focus'));
    await submit();
    expect(emitted('tournament:report_time')).toHaveLength(1);
    expect(document.querySelector('.sched__main--error')).toBeNull();
    focused.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  });

  // #707: the page passes an inline onClose, so every live update re-ran the reset.
  const liveUpdate = async () => {
    h.fire('tournament:updated', { tournamentId: 'T1', name: 'Cup, renamed' });
    await flush();
    expect(host.textContent).toContain('Cup, renamed');
  };
  const fields = () => [d<HTMLInputElement>('[data-sched-date]').value, d<HTMLInputElement>('[data-sched-time]').value];

  test('a live update keeps the typed date, time and focus', async () => {
    await openReport(new Date(2026, 11, 5, 14, 0));
    await type('date', '2026-12-06');
    await type('time', '21:15');
    d('[data-sched-time]').focus();
    await liveUpdate();
    expect(fields()).toEqual(['2026-12-06', '21:15']);
    expect(document.activeElement).toBe(d('[data-sched-time]'));
  });

  test('a live update keeps the missing-time error', async () => {
    await openReport(new Date(2026, 11, 5, 14, 0));
    await type('date', '2026-12-06');
    await type('time', '');
    await submit();
    await liveUpdate();
    expect(fields()).toEqual(['2026-12-06', '']);
    expect(d('.sched__preview').textContent).toBe('tdetail.err_missing_time');
    expect(document.activeElement).toBe(d('[data-sched-time]'));
  });

  test('reopening the dialog starts empty, with no error', async () => {
    await openReport(new Date(2026, 11, 5, 14, 0));
    await type('date', '2026-12-06');
    await type('time', '');
    await submit();
    document.querySelector<HTMLElement>('.modal__actions .btn-cancel')!.click();
    await flush();
    await click('[data-action=report]');
    expect(fields()).toEqual(['', '']);
    expect(document.querySelector('.sched__main--error')).toBeNull();
  });
});

// #712: a validation error focuses the field it is about and marks only that one.
describe('create form errors (#712)', () => {
  const field = <K extends HTMLElement = HTMLInputElement,>(id: string) => document.getElementById(id) as unknown as K;
  const set = async (id: string, v: string) => {
    const input = field(id);
    input.value = v;
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    await flush();
  };
  const openForm = async () => {
    // 00:30 local: "today" must be the local day, not the UTC one.
    vi.useFakeTimers({ now: new Date(2026, 11, 24, 0, 30), toFake: ['Date'] });
    h.setUser({ userId: 'u1', displayName: 'u1', isGuest: false });
    me.value = h.user;
    h.resetClient();
    navigate('/tournaments', { replace: true });
    connect();
    render(<TournamentPage />, host);
    await flush();
    h.fire('tournament:list', { tournaments: [] });
    await flush();
    await click('#btn-create-tournament');
  };
  // A submit event, not a button click: min/max on number inputs would block the click before our checks run.
  const create = async () => {
    field('modal-create-tournament').querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();
  };
  const marked = () => [...document.querySelectorAll('#modal-create-tournament [aria-invalid="true"]')].map((e) => e.id);
  const alert = () => document.querySelector('#modal-create-tournament [role=alert]')?.textContent;

  const TEAM: Array<[string, string]> = [['t-format-select', 'team']];
  const FIXED: Array<[string, string]> = [['t-series-mode', 'fixedCount']];
  const RACE: Array<[string, string]> = [['t-series-mode', 'raceToMargin']];

  test.each<[string, string, Array<[string, string]>, string]>([
    ['start time without a date', 'start_date_required', [['t-starts-at-time', '19:30']], 't-starts-at'],
    ['start date in the past', 'start_time_past', [['t-starts-at', '2026-12-23'], ['t-starts-at-time', '19:30']], 't-starts-at'],
    ['start time earlier today', 'start_time_past', [['t-starts-at', '2026-12-24'], ['t-starts-at-time', '00:10']], 't-starts-at-time'],
    ['end before start', 'period_validation', [['t-starts-at', '2030-08-15'], ['t-ends-at', '2030-08-10']], 't-ends-at'],
    ['round robin without an end date', 'rr_end_required', [['t-format-select', 'round_robin']], 't-ends-at'],
    ['board count', 'team_validation_boards', [...TEAM, ['t-board-count', '0']], 't-board-count'],
    ['team rounds', 'team_validation_rounds', [...TEAM, ['t-team-rounds', '11']], 't-team-rounds'],
    ['max players', 'max_players_validation', [['t-max-players', '1']], 't-max-players'],
    ['series game count', 'series_validation_count', [...FIXED, ['t-series-game-count', '1']], 't-series-game-count'],
    ['race target', 'series_validation_race', [...RACE, ['t-series-target', '0']], 't-series-target'],
    ['race margin only', 'series_validation_race', [...RACE, ['t-series-margin', '0']], 't-series-margin'],
    ['race target and margin', 'series_validation_race', [...RACE, ['t-series-target', ''], ['t-series-margin', '']], 't-series-target'],
  ])('%s: %s focuses and marks its field', async (_name, key, steps, id) => {
    await openForm();
    expect(marked()).toEqual([]);
    for (const [control, value] of steps) await set(control, value);
    await create();
    expect(alert()).toBe(`tournaments.${key}`);
    expect(document.activeElement!.id).toBe(id);
    expect(marked()).toEqual([id]);
    expect(emitted('tournament:create')).toEqual([]);
    // #715: one message, in the field's row, described by that field only.
    const messages = document.querySelectorAll('#modal-create-tournament [role=alert]');
    expect(messages).toHaveLength(1);
    const message = messages[0]!;
    expect(message.closest('.setting-row')).toBe(field(id).closest('.setting-row'));
    expect([...document.querySelectorAll(`[aria-describedby="${message.id}"]`)].map((e) => e.id)).toEqual([id]);
  });

  // #715: the dialog is long; focusing alone can leave the message outside it or behind the sticky buttons.
  test('every failed submit brings the rendered message into view', async () => {
    const seen: Array<[string, string | null | undefined, unknown]> = [];
    const proto = Element.prototype as { scrollIntoView?: unknown };
    const before = proto.scrollIntoView;
    proto.scrollIntoView = function (this: Element, how: unknown) {
      seen.push([this.className, this.querySelector('[role=alert]')?.textContent, how]);
    };
    try {
      await openForm();
      await set('t-starts-at-time', '19:30');
      await create();
      await create();
    } finally {
      proto.scrollIntoView = before;
    }
    const call = ['setting-row', 'tournaments.start_date_required', { block: 'center' }];
    expect(seen).toEqual([call, call]);
  });

  test('editing the marked field clears the mark and message, editing another one does not', async () => {
    await openForm();
    await set('t-starts-at-time', '19:30');
    await create();
    await set('tournament-name', 'Cup');
    await set('t-starts-at-time', '20:00');
    expect(marked()).toEqual(['t-starts-at']);
    expect(alert()).toBe('tournaments.start_date_required');
    await set('t-starts-at', '2030-08-15');
    expect(marked()).toEqual([]);
    expect(alert()).toBeUndefined();
    expect(field('t-starts-at').hasAttribute('aria-describedby')).toBe(false);
  });

  test('a resubmit focuses again, moves the mark to the new error, then creates', async () => {
    await openForm();
    await set('t-format-select', 'round_robin');
    await create();
    field('modal-tournament-confirm').focus();
    await create();
    expect(document.activeElement!.id).toBe('t-ends-at');
    await set('t-max-players', '1');
    await set('t-format-select', 'swiss');
    await create();
    expect(document.activeElement!.id).toBe('t-max-players');
    expect(marked()).toEqual(['t-max-players']);
    await set('t-max-players', '8');
    await create();
    expect(emitted('tournament:create')).toHaveLength(1);
    expect(field('modal-create-tournament')).toBeNull();
  });

  test('reopening the dialog has no mark or message', async () => {
    await openForm();
    await set('t-starts-at-time', '19:30');
    await create();
    await click('#modal-tournament-cancel');
    await click('#btn-create-tournament');
    expect(marked()).toEqual([]);
    expect(alert()).toBeUndefined();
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

// ── #672, tournament-detail-http-first (#564) ───────────────────────────────

describe('detail: HTTP and socket snapshots race', () => {
  async function openWithHttp(res: { ok?: boolean; status?: number } = {}) {
    let answer!: (name: string, snapshotSeq: number) => Promise<void>;
    vi.mocked(globalThis.fetch).mockImplementation((url) => new Promise((resolve) => {
      if (String(url) !== '/api/tournaments/T1') return;
      answer = async (name, snapshotSeq) => {
        resolve({ ok: res.ok ?? true, status: res.status ?? 200, json: async () => ({ snapshotSeq, tournament: T({ name }), pairings: [] }) } as never);
        await flush();
      };
    }));
    await open('u1');
    return (name: string, snapshotSeq: number) => answer(name, snapshotSeq);
  }
  const socket = async (name: string, snapshotSeq: number) => { h.fire('tournament:detail', { snapshotSeq, tournament: T({ name }), pairings: [] }); await flush(); };
  const name = () => el<HTMLElement>('#detail-name')?.textContent;

  test('HTTP renders before the socket answers; a newer socket snapshot then wins', async () => {
    const http = await openWithHttp();
    expect(emitted('tournament:get')).toEqual([{ tournamentId: 'T1' }]);
    await http('over http', 10);
    expect(name()).toBe('over http');
    await socket('over socket', 11);
    expect(name()).toBe('over socket');
    await socket('older socket', 9);
    expect(name()).toBe('over socket');
  });

  test('a late HTTP answer never overwrites socket state, older or numbered higher', async () => {
    const http = await openWithHttp();
    await socket('live', 10);
    h.fire('tournament:updated', { tournamentId: 'T1', name: 'live, renamed' });
    await flush();
    await http('late http', 99);
    expect(name()).toBe('live, renamed');
  });

  test('an older socket snapshot after a newer HTTP one does not regress the page', async () => {
    const http = await openWithHttp();
    await http('newer', 30);
    await socket('older', 20);
    expect(name()).toBe('newer');
  });

  test('a refused or failed HTTP request is silent and the socket still renders', async () => {
    const http = await openWithHttp({ ok: false, status: 401 });
    await http('ignored', 5);
    expect(name()).not.toBe('ignored');
    await socket('socket fallback', 5);
    expect(name()).toBe('socket fallback');
    expect(route.value.name).toBe('tournament');
  });
});

// ── #672, tournament-detail-bracket ─────────────────────────────────────────

describe('bracket views', () => {
  const E4 = [E(1), E(2), E(3), E(4)];
  const cards = () => [...host.querySelectorAll<HTMLElement>('.bm')];

  test('double elimination draws the whole skeleton; winners advance, unplayed places are named by match number', async () => {
    // The server's own generator, so the bracket has the real shape.
    const { generateBracket } = await import('../../server/managers/tournament/pairing/doubleElim.js' as string);
    const bracket = generateBracket(E4.map((e) => e.entryId));
    const [a, b] = [bracket.winners[0]![0]!.slotA, bracket.winners[0]![0]!.slotB].map((s: any) => bracket.playersBySeed[s.seed - 1]);
    await open('u9');
    await detail(T({ format: 'double_elim', entries: E4, bracket }), [P({ bracketMatchId: 'W1M1', player1EntryId: a, player2EntryId: b, state: 'Completed', result: { winnerEntryId: a, reason: 'normal' } })]);
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[data-br-tab]')].map((b) => b.dataset.brTab!);
    expect(tabs).toEqual(['w', 'l', 'f']); // one section on screen at a time
    let drawn = 0;
    let text = '';
    for (const tab of tabs) {
      await click(`[data-br-tab=${tab}]`);
      drawn += cards().length;
      text += host.querySelector('#standings-container')!.textContent;
      if (tab === 'w') expect(host.querySelector<HTMLElement>('.bm__row.is-winner')!.dataset.entry).toBe(a);
    }
    expect(drawn).toBeGreaterThanOrEqual(5);
    expect(text).toContain(t('tdetail.bracket_grand_final'));
    expect(text).not.toContain('W1M2');
    expect(text).toContain(t('tdetail.bracket_winner_of', { id: 2 })); // a number, not an engine id
  });

  test('a completed bracket shows champion and runner-up; a draft one shows no bracket', async () => {
    await open('u9');
    await detail(T({ format: 'double_elim', status: 'draft', entries: E4, bracket: null }));
    expect(cards()).toHaveLength(0);
    expect(el<HTMLElement>('#standings-container')).toBeNull(); // v2 M4 (= v1 since #539): a draft has the path, no bracket section
    const entries = E4.map((e, i) => ({ ...e, finalRank: i < 2 ? i + 1 : 3 }));
    const { generateBracket } = await import('../../server/managers/tournament/pairing/doubleElim.js' as string);
    await detail(T({ format: 'double_elim', status: 'completed', entries, bracket: generateBracket(E4.map((e) => e.entryId)) }));
    expect([...host.querySelectorAll('.podium__item')].map((p) => [p.className.split('--')[1], p.querySelector('strong')!.textContent]))
      .toEqual([['champion', 'P1'], ['runner-up', 'P2']]);
  });

  test('swiss: one column per round, oldest first, the ranked table, and only real matches are focusable', async () => {
    await open('u9');
    await detail(T({ currentRoundIndex: 2, entries: E4 }), [
      P({ pairingId: 'a1', state: 'Completed', result: { winnerEntryId: 'e1' } }),
      P({ pairingId: 'bye', player1EntryId: 'e3', player2EntryId: null, state: 'Completed', result: { winnerEntryId: 'e3' } }),
      P({ pairingId: 'b1', roundIndex: 2, player1EntryId: 'e1', player2EntryId: 'e4' }),
    ]);
    expect([...host.querySelectorAll('.bracket--swiss .bracket__col-title')].map((e) => e.textContent)).toEqual([`${t('tdetail.round_word')} 1`, `${t('tdetail.round_word')} 2`]);
    expect(cards()).toHaveLength(3);
    expect(host.querySelector('.standings-table')).not.toBeNull();
    expect(cards().filter((c) => c.dataset.pairing).map((c) => [c.dataset.pairing, c.getAttribute('tabindex')])).toEqual([['a1', '0'], ['b1', '0']]);
  });
});

// ── #672, tournament-detail-rr-open (#550) ──────────────────────────────────

describe('open round robin', () => {
  const match = (pairingId: string, p2: string, o: object = {}) => P({ pairingId, roundIndex: null, player2EntryId: p2, state: 'Negotiating', deadline: '2030-01-20T23:59:59.999Z', ...o });
  const OPEN = [
    match('neg', 'e5'),
    match('late', 'e3', { state: 'Ready', agreedTime: '2030-01-05T10:00:00Z' }),
    match('done', 'e2', { state: 'Completed', result: { winnerEntryId: 'e1', reason: 'normal' }, endedAt: '2026-12-02T00:00:00Z' }),
    match('soon', 'e4', { state: 'Ready', agreedTime: '2030-01-03T10:00:00Z' }),
  ];
  const RR = (o: object = {}) => T({ format: 'round_robin', scheduleMode: 'open', organizerId: 'u9', totalRounds: null, currentRoundIndex: null, entries: [1, 2, 3, 4, 5].map((n) => E(n)), ...o }, { endsAt: '2030-01-20' });
  const inList = (sel: string) => [...host.querySelectorAll<HTMLElement>(sel)].map((e) => e.dataset.pairingId);
  const round = () => `${t('tdetail.round_word')} `;

  test('the match list is one group without a round title, agreed first by time, finished last', async () => {
    await open('u9');
    await detail(RR(), OPEN);
    expect(host.querySelectorAll('#pairings-container .round-group')).toHaveLength(1);
    expect(host.querySelector('#pairings-container .round-group__title')).toBeNull();
    expect(inList('#pairings-container .pairing-card[data-pairing-id]')).toEqual(['soon', 'late', 'neg', 'done']);
  });

  test('my path: done, then agreed by time, then unscheduled, no rounds; only the earliest check-in is filled', async () => {
    await open('u1');
    await detail(RR(), OPEN);
    expect(inList('#path li[data-pairing-id]')).toEqual(['done', 'soon', 'late', 'neg']);
    const path = host.querySelector('#path')!.textContent!;
    expect(path).not.toContain(round());
    const filled = [...host.querySelectorAll<HTMLElement>('#path .pbtn--primary')];
    expect(filled.map((b) => b.dataset.pairingId)).toEqual(['soon']);
  });

  test('a draft says all matches open at once, with no round 1', async () => {
    await open('u1');
    await detail(RR({ status: 'draft', entries: [E(1), E(2)] }));
    const path = host.querySelector('#path')!.textContent!;
    expect(path).toContain(t('tdetail.step_rr_open_start'));
    expect(path).not.toContain(round());
  });

  test('a schedule conflict is told with the window length', async () => {
    await setLang('en'); // the err.* texts must be loaded, or the toast is the server's message (#714)
    const pushed = vi.spyOn(shell, 'pushToast');
    await open('u1');
    await detail(RR(), OPEN);
    h.fire('tournament:error', { code: 'SCHEDULE_CONFLICT', message: 'x', windowMinutes: 60 });
    expect(pushed).toHaveBeenCalledWith(expect.objectContaining({ text: t('err.schedule_conflict', { windowMinutes: 60 }) }));
    expect(t('err.schedule_conflict', { windowMinutes: 60 })).toContain('60');
  });

  test('a round-mode round robin keeps its round groups', async () => {
    await open('u9');
    await detail(RR({ scheduleMode: 'rounds', totalRounds: 3, currentRoundIndex: 0 }), [match('r1', 'e2', { roundIndex: 0 })]);
    expect(host.querySelector('#pairings-container .round-group__title')!.textContent).toContain(`${round()}1`);
  });
});

// ── #672, tournament-detail-team (B460) ─────────────────────────────────────

describe('team tournament', () => {
  const team = (n: number, players: number[]) => ({ teamId: `tm${n}`, teamOrder: n, clubSlug: `c${n}`, clubName: `Club ${n}`, clubTag: `C${n}`, clubColor: 'blue',
    roster: players.map((p, i) => ({ entryId: `e${p}`, userId: `u${p}`, displayName: `P${p}`, boardNumber: i + 1 })) });
  const teamT = (o: object = {}) => T({ format: 'team', organizerId: 'u9', totalRounds: 1, currentRoundIndex: 1,
    entries: [E(1, { teamId: 'tm1' }), E(2, { teamId: 'tm2' })], teams: [team(1, [1]), team(2, [2])], ...o }, { boardCount: 2 });

  test('a captain picks a roster; the preview shows board order (rating, then username), the picks are sent as made', async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => {
      const u = String(url);
      const body = u === '/api/clubs/mine' ? { clubs: [{ slug: 'hn', name: 'CLB', role: 'owner' }] }
        : u.startsWith('/api/clubs/hn') ? { leaderboard: [{ username: 'zara', displayName: 'Zara', rating: 1500 }, { username: 'anh', displayName: 'Anh', rating: 1500 }, { username: 'top', displayName: 'Top', rating: 1700 }] }
          : null;
      return { ok: !!body, json: async () => body } as never;
    });
    await open('u1');
    await detail(teamT({ status: 'draft', entries: [], teams: [] }));
    await flush();
    const boxes = () => [...host.querySelectorAll<HTMLInputElement>('#team-member-list input')];
    const picked = () => [...host.querySelectorAll('#team-board-preview .team-roster-row__name')].map((e) => e.textContent);
    const submit = () => el('#btn-submit-team-roster')!;
    expect(boxes()).toHaveLength(3);
    expect(submit().disabled).toBe(true);
    const pick = async (label: string) => { boxes().find((b) => b.closest('label')!.textContent!.includes(label))!.click(); await flush(); };
    await pick('@zara');
    await pick('@anh');
    expect(picked()).toEqual(['Anh', 'Zara']);
    expect(submit().disabled).toBe(false);
    await click('#btn-submit-team-roster');
    expect(emitted('tournament:register_team')).toEqual([{ tournamentId: 'T1', clubSlug: 'hn', usernames: ['zara', 'anh'] }]);
  });

  test('standings live in the standings section, tie on equal totals, and stay as the user left them across patches', async () => {
    const boards = (s1: string, w1: string | null, w2: string | null) => [
      P({ pairingId: 'p1', boardNumber: 1, player1EntryId: 'e1', player2EntryId: 'e2', state: s1, result: w1 ? { winnerEntryId: w1, reason: 'normal' } : null }),
      P({ pairingId: 'p2', boardNumber: 2, player1EntryId: 'e2', player2EntryId: 'e1', state: s1, result: w2 ? { winnerEntryId: w2, reason: 'walkover' } : null }),
    ];
    await open('u3');
    await detail(teamT(), boards('Negotiating', null, null));
    const box = el<HTMLDetailsElement>('#bracket-more')!;
    expect(box.contains(el<HTMLElement>('#team-standings-table'))).toBe(true);
    const was = box.open;
    box.open = !was;
    box.dispatchEvent(new Event('toggle'));
    await flush();
    h.fire('tournament:pairings_patch', { tournamentId: 'T1', pairings: boards('Completed', 'e1', 'e2') });
    h.fire('tournament:updated', { tournamentId: 'T1', status: 'completed', teams: [team(1, [1]), team(2, [2])].map((x) => ({ ...x, finalRank: 1 })) });
    await flush();
    expect(el<HTMLDetailsElement>('#bracket-more')!.open).toBe(!was);
    expect([...host.querySelectorAll('#team-standings-table .rank-cell')].map((c) => c.textContent!.trim())).toEqual(['1', '1']);
    expect(host.querySelector('#team-standings-table')!.textContent).toContain(t('tdetail.team_tied_first'));
    expect(host.querySelector('#team-scoreboard')!.textContent).not.toContain('·');
  });
});

// v1 ended an open round robin's live path with "ends when every match is done".
test('the open round robin path says when it ends', async () => {
  await open('u1');
  await detail(T({ format: 'round_robin', scheduleMode: 'open', totalRounds: null, organizerId: 'u9' }), [P({ roundIndex: null, state: 'Negotiating' })]);
  expect(host.querySelector('#path li.is-end')!.textContent).toBe(t('tdetail.step_rr_open_end'));
  expect(host.querySelector('#path li.is-next')).toBeNull();
});

// ── #672, tournaments-list-m4 ───────────────────────────────────────────────

describe('tournament list', () => {
  const L = (id: string, o: object = {}) => ({
    tournamentId: id, name: `Cup ${id}`, format: 'swiss', organizerId: 'o', organizerName: 'Org', playerCount: 2, maxPlayers: null,
    registrationOpen: true, status: 'draft', entryUserIds: [] as string[], startsAt: null as string | null, endsAt: null as string | null,
    timerMode: 'blitz', timerSeconds: 600, timerIncrementSeconds: 5, winningRule: 'caro', boardSize: 15, champion: null, ...o,
  });
  const match = (o: object = {}) => ({ tournamentId: 't9', tournamentName: 'Giải <i>X</i>', pairingId: 'p9', opponent: 'Lan', state: 'Negotiating', agreedTime: null, deadline: new Date(Date.now() + 5 * 3_600_000).toISOString(), ...o });
  const at = (min: number) => new Date(Date.now() + min * 60_000).toISOString();

  async function openList(list: object[] = [], { userId = 'u1' as string | null, isGuest = false, matches = [] as object[] } = {}) {
    render(null, host);
    await flush();
    disconnect();
    vi.mocked(globalThis.fetch).mockReset().mockImplementation(async () => ({ ok: true, json: async () => ({ myMatches: matches }) }) as never);
    h.setUser(userId ? { userId, displayName: userId, isGuest } : null);
    me.value = h.user;
    h.resetClient();
    navigate('/tournaments', { replace: true });
    if (userId) connect();
    render(<TournamentPage />, host);
    await flush();
    h.fire('tournament:list', { tournaments: list });
    await flush();
  }
  const patch = async (...upserts: object[]) => { h.fire('tournament:list_patch', { upserts, removed: [] }); await flush(); };
  const ids = (sel: string) => [...host.querySelectorAll<HTMLElement>(`${sel} .tm4-item`)].map((n) => n.dataset.tournamentId);
  const item = (id: string) => host.querySelector<HTMLElement>(`.tm4-item[data-tournament-id="${id}"]`)!;
  const register = (id: string) => item(id).querySelector<HTMLButtonElement>('[data-action=register]');
  const registerClick = async (id: string) => { register(id)!.click(); await flush(); };
  const toast = () => host.querySelector<HTMLElement>('.v2-tourn-toast');
  const hero = () => host.querySelector<HTMLElement>('#t-next');
  const primary = () => hero()!.querySelector<HTMLAnchorElement>('.pbtn--primary')!;

  const LIST = [
    L('reg', { entryUserIds: ['u1'], startsAt: '2030-12-10' }),
    L('org', { organizerId: 'u1', startsAt: '2030-12-11' }),
    L('b', { startsAt: '2030-12-14' }),
    L('a', { startsAt: '2030-12-07' }),
    L('a2', { name: 'Alpha', startsAt: '2030-12-07' }),
    L('nodate'),
    L('run', { status: 'active' }),
    L('quiet', { status: 'active' }),
    L('runme', { status: 'active', entryUserIds: ['u1'] }),
    L('won', { status: 'completed', champion: { name: 'Huy <b>', userId: 'x' }, endsAt: '2026-11-20' }),
    L('cx', { status: 'cancelled', endsAt: '2026-11-01' }),
  ];

  test('sections: mine, open by start day with undated last, running busiest first and closed, finished', async () => {
    await openList(LIST);
    expect(ids('#t-mine')).toEqual(['reg', 'org', 'runme']);
    expect(ids('#t-open')).toEqual(['a2', 'a', 'b', 'nodate']);
    expect(host.querySelectorAll('#t-open .tm4-day')).toHaveLength(3); // one row per day
    expect(host.querySelectorAll('#t-open .tm4-day__d')[2]!.textContent).toBe(t('tournaments.no_date'));
    expect(el<HTMLDetailsElement>('#t-running')!.open).toBe(false);
    expect(ids('#t-done')).toEqual(['won', 'cx']);
    h.fire('live_matches:list', { matches: [{ tournamentId: 'quiet' }, { tournamentId: 'quiet' }, { tournamentId: 'zzz' }] });
    await flush();
    expect(ids('#t-running')).toEqual(['quiet', 'run']);
    expect(item('quiet').textContent).toContain(t('tournaments.live_count', { n: 2 }));
    expect(item('run').querySelector('.tm4-live')).toBeNull();
    expect(item('won').querySelector('.tm4-champ')!.textContent).toBe('Huy <b>');
    expect(item('won').querySelector('.tm4-champ b')).toBeNull();
    expect(item('cx').textContent).toContain(t('tournaments.status_cancelled'));
    expect(item('org').textContent).toContain(t('tournaments.status_organizer_short'));
    expect(item('org').querySelector('[data-action]')).toBeNull();
  });

  test('facts are separate spans (format, clock, players, local start time); an empty list says so', async () => {
    const startsAt = new Date(2030, 7, 15, 19, 30).toISOString();
    await openList([L('x', { playerCount: 3, maxPlayers: 8 }), L('timed', { startsAt })]);
    const facts = item('x').querySelector('.tm4-facts')!;
    expect(facts.children).toHaveLength(3);
    expect(facts.textContent).toContain('3/8');
    expect(facts.textContent).not.toContain(' · ');
    expect(item('timed').querySelector('.tm4-facts')!.textContent).toContain('19:30');
    await openList([]);
    expect(host.querySelector('#tournament-list')!.textContent).toContain(t('tournaments.no_tournaments'));
    for (const id of ['t-mine', 't-open', 't-running', 't-done']) expect(host.querySelector(`#${id}`)).toBeNull();
  });

  test('open rows: full, closed and team rows have no register; a guest is told to log in; signed out gets the landing, not the list', async () => {
    await openList([L('open', { playerCount: 3, maxPlayers: 8 }), L('full', { playerCount: 4, maxPlayers: 4, registrationOpen: false }), L('late', { registrationOpen: false }), L('team', { format: 'team', teamCount: 1 })]);
    expect(register('open')).not.toBeNull();
    for (const id of ['full', 'late', 'team']) expect(register(id)).toBeNull();
    expect(item('full').textContent).toContain(t('tournaments.status_full'));
    expect(item('late').textContent).toContain(t('tournaments.status_reg_closed'));
    expect(item('team').textContent).toContain(t('tournaments.btn_choose_roster'));
    await openList([L('open')], { userId: 'g', isGuest: true, matches: [match({ state: 'InProgress' })] });
    expect(item('open').textContent).toContain(t('tournaments.guest_login_to_register'));
    expect([register('open'), hero(), host.querySelector('#t-nomatch')]).toEqual([null, null, null]);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    await openList([], { userId: null });
    h.fire('tournament:list', { tournaments: [L('open')] });
    await flush();
    expect([hero(), host.querySelector('#t-nomatch'), host.querySelector('[data-action=register]')]).toEqual([null, null, null]);
  });

  test('one primary per view: the first open register, or the next match when there is one', async () => {
    await openList([L('b', { startsAt: '2030-12-14' }), L('a', { startsAt: '2030-12-07' })]);
    const filled = () => [...host.querySelectorAll('.tm4 .pbtn--primary')];
    expect(filled()).toEqual([register('a')]);
    expect(host.querySelector('#t-nomatch')).not.toBeNull();
    await openList([L('a')], { matches: [match({ state: 'Ready', agreedTime: at(25) })] });
    expect(filled()).toEqual([primary()]);
  });

  test('next match, Ready: time left, the name as text, and only the click carries the check-in intent (#542)', async () => {
    sessionStorage.clear();
    await openList([], { matches: [match({ state: 'Ready', agreedTime: at(25) })] });
    expect(primary().textContent).toBe(t('tdetail.btn_ready'));
    expect(primary().getAttribute('href')).toContain('ready=p9');
    expect(hero()!.textContent).toContain(t('tournaments.left_minutes', { n: 25 }));
    expect(hero()!.textContent).toContain('Giải <i>X</i>');
    expect(hero()!.querySelector('i:not([class])')).toBeNull();
    expect(sessionStorage.getItem(INTENT)).toBeNull();
    primary().click();
    expect(JSON.parse(sessionStorage.getItem(INTENT)!)).toMatchObject({ tournamentId: 't9', pairingId: 'p9' });
    expect(emitted('tournament:ready')).toEqual([]);
  });

  test.each([
    ['InProgress', 'tdetail.btn_enter_match', /tournament-match\?.*pairingId=p9/],
    ['Negotiating', 'tdetail.btn_report', /report=p9/],
    ['Paired', 'tdetail.btn_report', /report=p9/],
    ['Reported', 'tournaments.next_view_time', /pairing=p9/],
  ])('next match %s → %s', async (state, label, to) => {
    await openList([], { matches: [match({ state })] });
    expect(primary().textContent).toBe(t(label));
    expect(primary().getAttribute('href')).toMatch(to);
  });

  test('next match picks live, then the earliest ready, then negotiating; finished ones never show; auto-queue offers no report', async () => {
    await openList([], { matches: [match({ pairingId: 'neg' }), match({ pairingId: 'late', state: 'Ready', agreedTime: at(90) }), match({ pairingId: 'early', state: 'Ready', agreedTime: at(30) })] });
    expect(primary().getAttribute('href')).toContain('ready=early');
    await openList([], { matches: [match({ pairingId: 'neg' }), match({ pairingId: 'live', state: 'InProgress' })] });
    expect(primary().getAttribute('href')).toContain('pairingId=live');
    await openList([], { matches: [match({ pairingId: 'soon', state: 'Ready', agreedTime: at(5) }), match({ pairingId: 'live', state: 'InProgress' })] });
    expect(primary().getAttribute('href')).toContain('pairingId=live');
    await openList([], { matches: ['Walkover', 'DoubleNoShow', 'Cancelled', 'OrganizerAdjusted'].map((state) => match({ state })) });
    expect(hero()).toBeNull();
    await openList([], { matches: [match({ autoQueue: true })] });
    expect(primary().textContent).toBe(t('tournaments.next_path'));
    expect(primary().getAttribute('href')).not.toContain('report=');
    expect(hero()!.querySelector('.tm4-quiet')).toBeNull(); // no second link to the same place
  });

  test('register: no toast until the list shows me in; Undo unregisters; a refusal gives the button back without alert', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    await openList([L('a')]);
    await registerClick('a');
    await registerClick('a'); // busy: not sent twice
    expect(emitted('tournament:register')).toEqual([{ tournamentId: 'a' }]);
    expect([register('a')!.getAttribute('aria-disabled'), toast()]).toEqual(['true', null]);
    await patch(L('a', { entryUserIds: ['u1'] }));
    expect(toast()!.textContent).toContain(t('tournaments.toast_registered', { name: 'Cup a' }));
    toast()!.querySelector('button')!.click();
    await flush();
    expect(emitted('tournament:unregister')).toEqual([{ tournamentId: 'a' }]);
    await patch(L('a'));
    expect(toast()!.textContent).toBe(t('tournaments.toast_unregistered', { name: 'Cup a' }));
    await registerClick('a');
    h.fire('tournament:error', { code: 'NO_SUCH_CODE', message: 'Giải đã đủ người.' });
    await flush();
    expect(toast()!.textContent).toBe('Giải đã đủ người.');
    expect(register('a')!.hasAttribute('aria-disabled')).toBe(false);
    expect(alert).not.toHaveBeenCalled();
  });

  test('the toast closes after 5 s', async () => {
    await openList([L('a')]);
    await registerClick('a');
    vi.useFakeTimers();
    h.fire('tournament:list_patch', { upserts: [L('a', { entryUserIds: ['u1'] })], removed: [] });
    await vi.advanceTimersByTimeAsync(4_900);
    expect(toast()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(toast()).toBeNull();
    vi.useRealTimers();
  });

  // #693: v1 gave the button back after 10 s of silence.
  test('a register nobody answers gives the button back within 10 s', async () => {
    await openList([L('a')]);
    vi.useFakeTimers();
    register('a')!.click();
    await vi.advanceTimersByTimeAsync(9_900);
    expect(register('a')!.getAttribute('aria-disabled')).toBe('true');
    await vi.advanceTimersByTimeAsync(200);
    const busy = register('a')!.hasAttribute('aria-disabled');
    vi.useRealTimers();
    expect(busy).toBe(false);
  });

  test('#693: an undo nobody answers is forgotten after 10 s, so a later patch does not announce it', async () => {
    await openList([L('a')]);
    await registerClick('a');
    h.fire('tournament:list_patch', { upserts: [L('a', { entryUserIds: ['u1'] })], removed: [] });
    await flush();
    vi.useFakeTimers();
    toast()!.querySelector('button')!.click();
    await vi.advanceTimersByTimeAsync(10_100);
    h.fire('tournament:list_patch', { upserts: [L('a')], removed: [] });
    await vi.advanceTimersByTimeAsync(100);
    const shown = toast()?.textContent ?? null;
    vi.useRealTimers();
    expect(shown).toBeNull();
  });

  // #694: v1 held the undo window while the pointer or focus was on the toast (WCAG 2.2.1).
  // Registers 'a' and lets the server's answer show the toast, with fake timers running from before it appears.
  const toastUp = async (input?: 'keydown' | 'pointerdown') => {
    await openList([L('a')]);
    // A pointer user may have used the keyboard earlier: the later pointerdown is what counts.
    if (input) register('a')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    if (input === 'pointerdown') register('a')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    await registerClick('a');
    vi.useFakeTimers();
    h.fire('tournament:list_patch', { upserts: [L('a', { entryUserIds: ['u1'] })], removed: [] });
    await vi.advanceTimersByTimeAsync(100);
  };
  const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const point = (type: 'pointerenter' | 'pointerleave') => toast()!.dispatchEvent(new MouseEvent(type));
  const undoBtn = () => toast()!.querySelector('button')!;

  test('the undo toast waits while the pointer is on it', async () => {
    await toastUp();
    await tick(2_900); // ~3 s shown, ~2 s left
    point('pointerenter');
    await tick(8_000);
    expect(toast()).not.toBeNull();
    point('pointerleave');
    await tick(1_800);
    expect(toast()).not.toBeNull();
    await tick(300);
    expect(toast()).toBeNull();
  });

  test('#694: the undo toast waits while keyboard focus is in it', async () => {
    await toastUp();
    undoBtn().focus();
    await tick(8_000);
    expect(toast()).not.toBeNull();
    undoBtn().blur();
    await tick(5_100);
    expect(toast()).toBeNull();
  });

  test.each(['pointer', 'focus'])('#694: with pointer and focus on the toast, the %s leaving first keeps it open', async (first) => {
    await toastUp();
    point('pointerenter');
    undoBtn().focus();
    const leave = { pointer: () => point('pointerleave'), focus: () => undoBtn().blur() };
    leave[first as 'pointer' | 'focus']();
    await tick(8_000);
    expect(toast()).not.toBeNull();
    leave[first === 'pointer' ? 'focus' : 'pointer']();
    await tick(5_100);
    expect(toast()).toBeNull();
  });

  test('#694: clicking Undo with the pointer on the toast does not hold the next toast open', async () => {
    await toastUp();
    point('pointerenter');
    undoBtn().click();
    await tick(100);
    h.fire('tournament:list_patch', { upserts: [L('a')], removed: [] });
    await tick(100);
    expect(toast()!.textContent).toBe(t('tournaments.toast_unregistered', { name: 'Cup a' }));
    await tick(5_100);
    expect(toast()).toBeNull();
  });

  test('#694: after a keyboard registration focus moves to Undo, and after undo back to the register button', async () => {
    await toastUp('keydown');
    expect(document.activeElement).toBe(undoBtn());
    await tick(8_000);
    undoBtn().click();
    await tick(100);
    h.fire('tournament:list_patch', { upserts: [L('a')], removed: [] });
    await tick(100);
    expect(document.activeElement).toBe(register('a'));
  });

  test('#694: a mouse or touch registration leaves focus alone', async () => {
    await toastUp('pointerdown');
    expect(document.activeElement).not.toBe(undoBtn());
    await tick(5_100);
    expect(toast()).toBeNull();
  });

  test('#561: registering for an auto-queue event asks first; a scheduled one does not', async () => {
    await openList([L('a', { playMode: 'autoQueue' }), L('s', { playMode: 'scheduled' })]);
    await registerClick('a');
    expect(confirmOpen()).toBe(true);
    await answerConfirm(flush, false);
    expect(emitted('tournament:register')).toEqual([]);
    await registerClick('a');
    await answerConfirm(flush);
    await registerClick('s');
    expect(confirmOpen()).toBe(false);
    expect(emitted('tournament:register')).toEqual([{ tournamentId: 'a' }, { tournamentId: 's' }]);
  });

  describe('create form', () => {
    const field = <T extends HTMLElement = HTMLInputElement,>(id: string) => host.ownerDocument.getElementById(id) as unknown as T;
    const set = async (id: string, v: string) => {
      const input = field(id);
      input.value = v;
      input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
      await flush();
    };
    const openForm = async () => { await openList([]); await click('#btn-create-tournament'); };
    const create = async () => {
      field('modal-create-tournament').querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await flush();
      return emitted('tournament:create')[0] as any;
    };
    const error = () => field('modal-create-tournament')?.querySelector('[role=alert]')?.textContent;

    test('every choice is a labelled select; blanks go as null; limits and Renju selects are read into the rules', async () => {
      await openForm();
      const form = field('modal-create-tournament');
      expect(form.querySelectorAll('input[type=radio]')).toHaveLength(0);
      for (const select of form.querySelectorAll('select')) expect(form.querySelector(`label[for="${select.id}"]`)).not.toBeNull();
      const taraguchi = () => field('tor-select').querySelector<HTMLOptionElement>('[value=taraguchi10]')!;
      expect(taraguchi().disabled).toBe(true);
      await set('twr-select', 'renju');
      expect([field('tbs-select').value, taraguchi().disabled]).toEqual(['15', false]);
      await set('tor-select', 'taraguchi10');
      expect([field('t-rule-wall').disabled, field('t-timer-increment').disabled]).toEqual([true, true]);
      await set('t-timer-mode', 'blitz');
      await set('t-timer-increment', '2');
      await set('t-max-players', '16');
      await set('t-reg-closes-at', '2030-12-31');
      expect((await create()).ruleSet).toMatchObject({ boardSize: 15, winningRule: 'renju', openingRule: 'taraguchi10', ruleWall: false, timerMode: 'blitz',
        timerIncrementSeconds: 2, maxPlayers: 16, registrationClosesAt: '2030-12-31', playMode: 'scheduled', schedulingWindowMs: 48 * 3_600_000, startsAt: null });
    });

    test('a team event sends boards and rounds, is always scheduled and has no player limit', async () => {
      await openForm();
      await set('t-format-select', 'team');
      expect([field('t-play-mode'), field('t-max-players')]).toEqual([null, null]);
      await set('t-board-count', '4');
      await set('t-team-rounds', '3');
      expect(await create()).toMatchObject({ format: 'team', ruleSet: { boardCount: 4, teamRounds: 3, seriesMode: 'single', maxPlayers: null, playMode: 'scheduled' } });
    });

    test('#561: auto-queue shows the tradeoff, drops the end date and window, and needs no end date for round robin', async () => {
      await openForm();
      expect([field('t-play-mode-warning'), !!field('t-ends-at'), !!field('t-scheduling-hours')]).toEqual([null, true, true]);
      await set('t-ends-at', '2030-12-31');
      await set('t-play-mode', 'autoQueue');
      expect([!!field('t-play-mode-warning'), field('t-ends-at'), field('t-scheduling-hours')]).toEqual([true, null, null]);
      await set('t-format-select', 'team');
      expect([!!field('t-ends-at'), !!field('t-scheduling-hours')]).toEqual([true, true]);
      await set('t-format-select', 'round_robin');
      expect(await create()).toMatchObject({ format: 'round_robin', ruleSet: { playMode: 'autoQueue', endsAt: null, schedulingWindowMs: null } });
    });

    test('a scheduled round robin needs an end date; a start time needs a date, in the future, sent as UTC', async () => {
      await openForm();
      await set('t-format-select', 'round_robin');
      expect([await create(), error()]).toEqual([undefined, t('tournaments.rr_end_required')]);
      await set('t-format-select', 'swiss');
      await set('t-starts-at-time', '19:30');
      expect([await create(), error()]).toEqual([undefined, t('tournaments.start_date_required')]);
      await set('t-starts-at', '2020-01-01');
      expect([await create(), error()]).toEqual([undefined, t('tournaments.start_time_past')]);
      await set('t-starts-at', '2030-08-15');
      expect((await create()).ruleSet.startsAt).toBe(new Date('2030-08-15T19:30').toISOString());
    });
  });
});

// #672, resubscribe-on-reconnect
test('a reconnect asks the list and its live matches again, and the detail page asks for its tournament again', async () => {
  const reconnect = async () => { h.fire('connect'); await flush(); };
  await open('u1');
  await reconnect();
  expect(emitted('tournament:get')).toEqual([{ tournamentId: 'T1' }, { tournamentId: 'T1' }]);
  navigate('/tournaments');
  await flush();
  const count = (ev: string) => emitted(ev).length;
  const before = [count('tournament:subscribe'), count('live_matches:subscribe')];
  await reconnect();
  expect([count('tournament:subscribe'), count('live_matches:subscribe')]).toEqual([before[0]! + 1, before[1]! + 1]);
});

// #689: the facts of a live row. A team event has several rounds, so it names the round beside the board. Last with the history test above: needs a loaded dictionary.
const G = (index: number) => ({ index });
test.each([
  ['swiss: the round', T(), { roundIndex: 2 }, ['Round 2']],
  ['round robin by rounds: counted from 1', T({ format: 'round_robin', scheduleMode: 'rounds' }), { roundIndex: 0 }, ['Round 1']],
  ['double elimination: the bracket match', T({ format: 'double_elim' }), { bracketMatchId: 'GF' }, ['Grand final']],
  ['team: round and board', T({ format: 'team' }), { roundIndex: 2, boardNumber: 1 }, ['Round 2', 'Board 1']],
  ['series: round and running game', T({}, { seriesMode: 'fixedCount', seriesGameCount: 3 }), { games: [G(0), G(1)] }, ['Round 1', 'Game 3']],
  ['series: first game', T({}, { seriesMode: 'raceToMargin' }), {}, ['Round 1', 'Game 1']],
  ['team series: round, board and game', T({ format: 'team' }, { seriesMode: 'fixedCount' }), { roundIndex: 2, boardNumber: 2, games: [G(0)] }, ['Round 2', 'Board 2', 'Game 2']],
  ['open round robin: no round', T({ format: 'round_robin', scheduleMode: 'open' }), { roundIndex: null }, []],
])('live row meta, %s', async (_, tour, pairing, want) => {
  await setLang('en');
  await open('u9');
  await detail(tour, [P({ state: 'InProgress', ...pairing })]);
  expect(all('#live-games .tm4-live-row__meta > span').map((s) => s.textContent)).toEqual(want);
  expect(all('#live-games .tm4-live-row__meta')).toHaveLength(want.length ? 1 : 0);
});
