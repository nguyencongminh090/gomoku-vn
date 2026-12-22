/**
 * F642 — session.js assignedMatchUrl, the one auto-queue redirect rule: straight to the match page, once per tab.
 * #561/F573 (ported by B672): the socket listener in socket-client.js, and the mark shared by tabs open together.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fakeSocket, loadShared, stubLocation } from './fake-socket';

const { GvnSession } = await import('../src/v1');
const url = (GvnSession as any).assignedMatchUrl as (a: unknown, loc?: { pathname: string; search: string }, store?: Storage) => string | null;

function memStore(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}
const at = (pathname: string, search = '') => ({ pathname, search });
const A = { tournamentId: 'T 1', pairingId: 'P/1', opponentName: 'Bob' };

describe('assignedMatchUrl (F642)', () => {
  test('targets the match page, ids encoded', () => {
    expect(url(A, at('/'), memStore())).toBe('/tournament-match?tournamentId=T%201&pairingId=P%2F1');
  });

  test('the tournament page is redirected too (no ?ready= stopover any more)', () => {
    expect(url(A, at('/tournament', '?id=T+1'), memStore())).toBe('/tournament-match?tournamentId=T%201&pairingId=P%2F1');
  });

  test('already on that match page: null', () => {
    expect(url(A, at('/tournament-match', '?tournamentId=T+1&pairingId=P%2F1'), memStore())).toBeNull();
  });

  test('once per tab: the second call for the same pairing is null, another pairing is sent', () => {
    const s = memStore();
    expect(url(A, at('/'), s)).not.toBeNull();
    expect(url(A, at('/rankings'), s)).toBeNull();
    expect(url({ ...A, pairingId: 'P2' }, at('/'), s)).toBe('/tournament-match?tournamentId=T%201&pairingId=P2');
  });

  test('bad payloads: null', () => {
    expect(url(null, at('/'), memStore())).toBeNull();
    expect(url({ tournamentId: 'T' }, at('/'), memStore())).toBeNull();
    expect(url({}, at('/'), memStore())).toBeNull();
    expect(url({ tournamentId: 1, pairingId: 'p' }, at('/'), memStore())).toBeNull();
  });

  test('on another match page: redirected', () => {
    expect(url(A, at('/tournament-match', '?pairingId=other'), memStore())).not.toBeNull();
  });

  test('blocked or corrupt storage still redirects', () => {
    const s = { getItem: () => '{bad', setItem: () => { throw new Error('quota'); } } as unknown as Storage;
    expect(url(A, at('/'), s)).not.toBeNull();
  });
});

const URL_P1 = '/tournament-match?tournamentId=t1&pairingId=p1';
const B = { tournamentId: 't1', pairingId: 'p1', opponentName: 'Lan' };

describe('F573 tabs open together share one redirect', () => {
  let now = 1_800_000_000_000;

  /** A browser tab = its own sessionStorage (kept across page loads) + the shared localStorage. */
  async function makeTab() {
    const own = new Map<string, string>();
    const load = async () => {
      sessionStorage.clear();
      for (const [k, v] of own) sessionStorage.setItem(k, v);
      return (await loadShared()).GvnSession; // a page load in this tab
    };
    const save = () => {
      own.clear();
      for (let i = 0; i < sessionStorage.length; i++) own.set(sessionStorage.key(i)!, sessionStorage.getItem(sessionStorage.key(i)!)!);
    };
    await load(); save();
    return async (a: unknown = B, loc = at('/')): Promise<string | null> => {
      const session = await load();
      const out = session.assignedMatchUrl(a, loc);
      save();
      return out;
    };
  }

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => { vi.restoreAllMocks(); });

  test('one redirect, however late the other tabs hear of it', async () => {
    const [t1, t2, t3] = [await makeTab(), await makeTab(), await makeTab()];
    now += 60_000;
    expect(await t1()).toBe(URL_P1);
    expect(await t1()).toBeNull();
    expect(await t2()).toBeNull();
    now += 10 * 60_000; // a hidden tab gets no assignments from the HTTP beat until it is shown
    expect(await t2()).toBeNull();
    expect(await t3()).toBeNull();
  });

  test.each([[1000], [60 * 60_000]])('tab closed, site reopened %i ms later: redirected again, once', async (gap) => {
    const t1 = await makeTab();
    now += 5000;
    expect(await t1()).toBe(URL_P1);
    now += gap;
    const reopened = await makeTab();
    now += 3000;
    expect(await reopened()).toBe(URL_P1);
    expect(await reopened()).toBeNull();
  });

  test('a tab already on the match page counts as the one redirect', async () => {
    const [t1, t2] = [await makeTab(), await makeTab()];
    expect(await t1(B, at('/tournament-match', '?pairingId=p1'))).toBeNull();
    expect(await t2()).toBeNull();
    expect(await t2({ ...B, pairingId: 'p2' })).toBe('/tournament-match?tournamentId=t1&pairingId=p2');
  });

  test('broken shared value: still redirects', async () => {
    const t1 = await makeTab();
    for (const bad of ['{', 'null', '[]', '5', '[null]']) {
      localStorage.setItem('gvn_aq_assigned_at', bad);
      expect(await t1({ ...B, pairingId: `p-${bad}` })).not.toBeNull();
    }
  });
});

describe('#561 tournament:match_assigned on the shared socket', () => {
  let SC: any;
  let client: any;
  let sock: ReturnType<typeof fakeSocket>;
  let loc: ReturnType<typeof stubLocation>;

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    const shared = await loadShared();
    SC = shared.SocketClient;
    shared.GvnSession.setUser({ userId: 'u1', displayName: 'Alice' });
    loc = stubLocation('/');
    vi.stubGlobal('io', () => (sock = fakeSocket()));
    vi.spyOn(SC.prototype, '_openWithTicket').mockImplementation(() => {});
    client = new SC();
  });
  afterEach(() => { client.destroy(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  test('any page is taken to the match, once', () => {
    sock.fire('tournament:match_assigned', B);
    sock.fire('tournament:match_assigned', B);
    expect(loc.assign.mock.calls).toEqual([[URL_P1]]);
  });

  test('a page handler that takes over stops the redirect; one that declines does not', () => {
    SC.assignmentHandler = () => true;
    sock.fire('tournament:match_assigned', B);
    expect(loc.assign).not.toHaveBeenCalled();
    SC.assignmentHandler = () => false;
    sock.fire('tournament:match_assigned', B);
    expect(loc.assign).toHaveBeenCalledWith(URL_P1);
  });
});
