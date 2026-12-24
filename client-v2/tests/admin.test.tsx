/** F598: v2 SPA Admin page — auth gating, permission-scoped tabs, and all seven admin tools. */
import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { User } from '../src/types';
import { answerConfirm, mountConfirmHost } from './confirm-host';

const h = vi.hoisted(() => {
  let storedUser: User | null = null;
  const boardStates: any[] = [];
  class MockBoardRenderer {
    svg: SVGSVGElement;
    boardSize: number;
    constructor(el: Element, opts: any = {}) {
      this.svg = el as SVGSVGElement;
      this.boardSize = opts.boardSize ?? 15;
    }
    setState(s: object) { boardStates.push(s); }
    resize() {}
    setOptimisticStone() {}
    markOptimisticWarning() {}
    destroy() {}
  }
  return {
    boardStates,
    MockBoardRenderer,
    setUser(u: User | null) { storedUser = u; },
    getUser() { return storedUser; },
  };
});

vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    BoardRenderer: h.MockBoardRenderer,
    GvnSession: {
      getUser: () => h.getUser(),
      setUser: (u: User) => h.setUser(u),
      clearUser: () => h.setUser(null),
      hasBelievedSession: () => !!h.getUser(),
      logout: async () => true,
    },
    SocketClient: { shared: () => { throw new Error('no socket needed'); } },
  };
});

const { App } = await import('../src/app');
const { navigate } = await import('../src/router');
const { setLang, t } = await import('../src/i18n');
const { me } = await import('../src/socket');
const { canAdmin, _resetShellForTest } = await import('../src/shell-store');

const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 15)); };
async function waitFor<T>(fn: () => T | null | undefined, timeoutMs = 2000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('waitFor timed out');
}
const jsonRes = (body: unknown, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
}) as any;

const ALL_PERMS = ['admin.access', 'puzzle.review', 'cheat.review', 'rating.integrity', 'user.manage', 'club.manage', 'news.manage'];
const MOD_PERMS = ['admin.access', 'puzzle.review', 'cheat.review'];

const STAFF_USER: User = { userId: 'u-staff', displayName: 'Staff', isGuest: false };
function signIn(u: User | null) { h.setUser(u); me.value = u; }

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {});
  mountConfirmHost();
  vi.stubGlobal('alert', vi.fn());
  h.boardStates.length = 0;
  document.body.innerHTML = '<div id="app"></div>';
  _resetShellForTest();
  signIn(STAFF_USER);
  window.history.replaceState(null, '', '/v2/admin');
  await setLang('vi');
  navigate('/admin', { replace: true });
});

afterEach(() => {
  render(null, document.getElementById('app')!);
  _resetShellForTest();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('F598 admin auth gating', () => {
  test('unauthenticated visitor or guest is rejected with login message without calling /api/admin/me', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      throw new Error(`unexpected fetch: ${url}`);
    });
    signIn(null);
    render(<App />, document.getElementById('app')!);
    await flush(3);
    expect(document.querySelector('[data-testid=admin-console]')).toBeNull();
    expect(document.querySelector('[data-testid=admin-denied]')?.textContent).toMatch(/Đăng nhập/i);
    expect(fetchSpy).not.toHaveBeenCalled();

    render(null, document.getElementById('app')!);
    signIn({ userId: 'g1', displayName: 'Guest', isGuest: true });
    render(<App />, document.getElementById('app')!);
    await flush(3);
    expect(document.querySelector('[data-testid=admin-console]')).toBeNull();
    expect(document.querySelector('[data-testid=admin-denied]')?.textContent).toMatch(/Đăng nhập/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('member whose session cookie expired (401/403 from /api/admin/me) is rejected with login message', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url) === '/api/admin/me') return jsonRes({ code: 'UNAUTHORIZED' }, 401);
      throw new Error(`unexpected fetch: ${url}`);
    });
    render(<App />, document.getElementById('app')!);
    await flush();

    expect(document.querySelector('[data-testid=admin-console]')).toBeNull();
    expect(document.querySelector('[data-testid=admin-denied]')?.textContent).toMatch(/Đăng nhập/i);
    expect(fetchSpy.mock.calls.map(([u]) => String(u)).filter((u) => u !== '/api/rankings/me')).toEqual(['/api/admin/me']);
  });

  test('regular member (empty permissions) is rejected with forbidden message and sees no tabs', async () => {
    const member: User = { userId: 'u-mem', displayName: 'Member', isGuest: false };
    h.setUser(member);
    me.value = member;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url) === '/api/admin/me') return jsonRes({ role: 'member', permissions: [] });
      throw new Error(`unexpected fetch: ${url}`);
    });
    render(<App />, document.getElementById('app')!);
    await flush();

    expect(document.querySelector('[data-testid=admin-console]')).toBeNull();
    expect(document.querySelector('[data-testid=admin-denied]')?.textContent).toMatch(/không có quyền/i);
    expect(document.querySelector('[data-testid=nav-admin]')).toBeNull();
    expect(fetchSpy.mock.calls.map(([u]) => String(u)).filter((u) => u !== '/api/rankings/me')).toEqual(['/api/admin/me']);
  });

  test('network error on /api/admin/me reports an error cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    render(<App />, document.getElementById('app')!);
    await flush();

    expect(document.querySelector('[data-testid=admin-console]')).toBeNull();
    expect(document.querySelector('[data-testid=admin-denied]')?.textContent).toMatch(/Không tải được/i);
  });

  test('nav shows staff link only when member has canAdmin signal', async () => {
    const adminUser: User = { userId: 'u-adm', displayName: 'Boss', isGuest: false };
    h.setUser(adminUser);
    me.value = adminUser;
    canAdmin.value = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const s = String(url);
      if (s === '/api/admin/me') return jsonRes({ role: 'admin', permissions: ALL_PERMS });
      if (s.startsWith('/api/puzzles/review')) return jsonRes({ puzzles: [], pagination: { page: 1, total: 0, totalPages: 1 } });
      if (s.startsWith('/api/puzzles/renames')) return jsonRes({ renames: [], pagination: { total: 0 } });
      if (s.startsWith('/api/admin/cheat-reports')) return jsonRes({ reports: [], pagination: { page: 1, total: 0, totalPages: 1 } });
      return jsonRes({});
    });
    render(<App />, document.getElementById('app')!);
    await flush();

    const navLink = document.querySelector('[data-testid=nav-admin]') as HTMLAnchorElement;
    expect(navLink).not.toBeNull();
    expect(navLink.getAttribute('href')).toBe('/v2/admin');
  });
});

describe('F598 permissions, hash routing, and quick links', () => {
  test('moderator sees only permitted tabs, falls back on forbidden hash, and shows open-queue counts + diagnostics link', async () => {
    navigate('/admin#users', { replace: true });
    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const s = String(url);
      calls.push(s);
      if (s === '/api/admin/me') return jsonRes({ role: 'moderator', permissions: MOD_PERMS });
      if (s === '/api/puzzles/review') return jsonRes({ puzzles: [], pagination: { page: 1, total: 3, totalPages: 1 } });
      if (s === '/api/puzzles/renames') return jsonRes({ renames: [], pagination: { total: 0 } });
      if (s === '/api/admin/cheat-reports?page=1') return jsonRes({ reports: [], pagination: { page: 1, total: 2, totalPages: 1 } });
      return jsonRes({});
    });
    render(<App />, document.getElementById('app')!);
    // Both counters render zero before their independent requests complete.
    await waitFor(() => document.querySelector('#adm-tab-puzzles .ptab__n')?.textContent === ' (3)'
      && document.querySelector('#adm-tab-cheat .ptab__n')?.textContent === ' (2)');

    expect(document.querySelector('[data-testid=admin-console]')).not.toBeNull();
    expect(document.getElementById('adm-role')?.textContent).toBe('Điều hành viên');
    // Permitted tabs present, admin-only tabs absent
    expect(document.getElementById('adm-tab-puzzles')).not.toBeNull();
    expect(document.getElementById('adm-tab-reports')).not.toBeNull();
    expect(document.getElementById('adm-tab-cheat')).not.toBeNull();
    expect(document.getElementById('adm-tab-users')).toBeNull();
    expect(document.getElementById('adm-tab-clubs')).toBeNull();
    expect(document.getElementById('adm-tab-news')).toBeNull();
    expect(document.getElementById('adm-tab-integrity')).toBeNull();
    // Fell back from forbidden #users to puzzles
    expect(document.getElementById('adm-tab-puzzles')?.getAttribute('aria-selected')).toBe('true');
    // Open-queue counts rendered
    expect(document.querySelector('#adm-tab-puzzles .ptab__n')?.textContent).toBe(' (3)');
    expect(document.querySelector('#adm-tab-cheat .ptab__n')?.textContent).toBe(' (2)');
    // Admin-only endpoints were never fetched
    expect(calls.some((u) => u.startsWith('/api/admin/users'))).toBe(false);
    expect(calls.some((u) => u.startsWith('/api/admin/news'))).toBe(false);
    // v1's admin header is the title and the role only (#604 C6): no row of links
    expect(document.querySelector('[data-testid^=adm-link]')).toBeNull();
  });
});

describe('F598 admin tools parity', () => {
  test('Users tab: search, inspect detail + radial graph, change role, lock, remove avatar, and handle server rejection', async () => {
    navigate('/admin#users', { replace: true });
    let locked = false;
    let role = 'member';
    let avatarUrl: string | null = '/uploads/avatars/u2.webp';
    const userDetail = (id: string) => ({
      user: {
        id,
        username: id === 'u2' ? 'bob' : 'mod1',
        displayName: id === 'u2' ? 'Bob' : 'Mod One',
        role: id === 'u2' ? role : 'moderator',
        locked: id === 'u2' ? locked : false,
        google: true,
        avatarUrl: id === 'u2' ? avatarUrl : null,
        lastIp: '1.2.3.4',
        lastIpGeo: 'VN',
      },
      nodes: [
        { id: 'u2', name: 'Bob', role },
        { id: 'u3', name: 'Mod One', role: 'moderator' },
      ],
      edges: [
        { from: 'u3', to: 'u2', action: 'role_set', at: '2026-12-01T00:00:00Z', detail: { from: 'member', to: 'moderator' } },
      ],
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const s = String(url);
      if (s === '/api/admin/me') return jsonRes({ role: 'admin', permissions: ['admin.access', 'user.manage'] });
      if (s.startsWith('/api/admin/users?')) {
        return jsonRes({
          users: [{ id: 'u2', username: 'bob', displayName: 'Bob', role, locked, lastIp: '1.2.3.4', lastIpGeo: 'VN' }],
          pagination: { page: 1, total: 1, totalPages: 1 },
        });
      }
      if (s === '/api/admin/users/u2') return jsonRes(userDetail('u2'));
      if (s === '/api/admin/users/u3') return jsonRes(userDetail('u3'));
      if (s === '/api/admin/users/u2/role' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        if (body.role === 'admin') return jsonRes({ code: 'ADMIN_FORBIDDEN' }, 403);
        role = body.role;
        return jsonRes({ user: userDetail('u2').user });
      }
      if (s === '/api/admin/users/u2/lock' && init?.method === 'POST') {
        locked = JSON.parse(String(init.body)).locked;
        return jsonRes({ user: userDetail('u2').user });
      }
      if (s === '/api/admin/users/u2/avatar' && init?.method === 'DELETE') {
        avatarUrl = null;
        return jsonRes({ user: userDetail('u2').user });
      }
      return jsonRes({});
    });

    render(<App />, document.getElementById('app')!);
    const rowBtn = await waitFor(() => document.querySelector('#us-list button[data-id=u2]') as HTMLButtonElement | null);

    // Open Bob
    rowBtn.click();
    await flush();
    expect(document.getElementById('us-name')?.textContent).toBe('Bob');
    expect(document.getElementById('us-ip')?.textContent).toContain('1.2.3.4 · VN');
    expect(document.querySelectorAll('#us-graph .us-node')).toHaveLength(2);
    expect(document.querySelectorAll('#us-history li')).toHaveLength(1);

    // Promote to moderator
    const sel = document.getElementById('us-role') as HTMLSelectElement;
    sel.value = 'moderator';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect(role).toBe('moderator');
    expect(document.getElementById('us-result')?.className).toContain('is-right');

    // Server-side 403 on role change reverts dropdown
    sel.value = 'admin';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect((document.getElementById('us-role') as HTMLSelectElement).value).toBe('moderator');
    expect(document.getElementById('us-result')?.className).toContain('is-wrong');

    // Lock with reason
    const reasonIn = document.getElementById('us-reason') as HTMLInputElement;
    reasonIn.value = 'abuse';
    reasonIn.dispatchEvent(new Event('input', { bubbles: true }));
    await flush(2);
    (document.getElementById('us-lock') as HTMLButtonElement).click();
    await flush();
    expect(locked).toBe(true);
    expect(document.getElementById('us-reason')).toBeNull(); // hidden once locked

    const photo = document.querySelector<HTMLImageElement>('#us-avatar-img')!;
    photo.dispatchEvent(new Event('error'));
    expect(photo.src).toContain('player-default');

    // Remove avatar
    (document.getElementById('us-avatar-remove') as HTMLButtonElement).click();
    await answerConfirm(flush);
    await flush();
    expect(avatarUrl).toBeNull();
    expect(document.getElementById('us-avatar')).toBeNull();

    // Click another node on graph → opens u3
    const otherNode = [...document.querySelectorAll('#us-graph .us-node')].find((c) => !c.classList.contains('us-node--self')) as SVGCircleElement;
    otherNode.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flush();
    expect(document.getElementById('us-name')?.textContent).toBe('Mod One');
    expect(fetchSpy).toHaveBeenCalledWith('/api/admin/users/u3', expect.any(Object));
  });

  test('Reports + Cheat tabs: jump from Reports table to Cheat tab, replay link uses /v2/replay, resolve report', async () => {
    navigate('/admin#reports', { replace: true });
    let reports = [{
      id: 'cr1',
      accused: { displayName: 'Suspect', username: 'sus' },
      reporter: { displayName: 'Alice' },
      accusedOpenGames: 1,
      accusedConfirmedGames: 0,
      createdAt: '2026-12-01T10:00:00Z',
      reason: 'engine moves',
      game: { id: 'g42', black: 'Suspect', white: 'Alice', accusedSide: 'BLACK' },
    }];
    const resolved: Array<{ id: string; confirm: boolean }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const s = String(url);
      if (s === '/api/admin/me') return jsonRes({ role: 'moderator', permissions: ['admin.access', 'cheat.review'] });
      if (s.startsWith('/api/admin/cheat-reports?')) {
        return jsonRes({ reports, pagination: { page: 1, total: reports.length, totalPages: 1 } });
      }
      if (s === '/api/admin/cheat-reports/cr1/resolve' && init?.method === 'POST') {
        resolved.push({ id: 'cr1', confirm: JSON.parse(String(init.body)).confirm });
        reports = [];
        return jsonRes({ ok: true });
      }
      return jsonRes({});
    });

    render(<App />, document.getElementById('app')!);
    await flush();

    // Reports table lists cr1; click Review → switches to #cheat
    expect(document.querySelectorAll('#rl-table tbody tr')).toHaveLength(1);
    (document.querySelector('#rl-table tbody button') as HTMLButtonElement).click();
    await flush();
    expect(document.getElementById('adm-tab-cheat')?.getAttribute('aria-selected')).toBe('true');

    // Replay link points into /v2/replay/g42
    const replayLink = document.querySelector('#ch-list a') as HTMLAnchorElement;
    expect(replayLink.getAttribute('href')).toBe('/v2/replay/g42');

    // Click Confirm cheating
    const confirmBtn = document.querySelector('#ch-list .pbtn--primary') as HTMLButtonElement;
    confirmBtn.click();
    await flush();
    expect(resolved).toEqual([{ id: 'cr1', confirm: true }]);
    expect(document.getElementById('ch-msg')?.textContent).toBeTruthy();
  });

  test('Clubs tab: decodes escaped HTML as text (B481) and renders B475 prior/later history', async () => {
    navigate('/admin#clubs', { replace: true });
    const enc = '15 phút &lt;b&gt;sửa&lt;/b&gt;';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const s = String(url);
      if (s === '/api/admin/me') return jsonRes({ role: 'admin', permissions: ['admin.access', 'club.manage'] });
      if (s.startsWith('/api/admin/clubs?')) {
        return jsonRes({
          clubs: [{ slug: 'go-club', name: 'Go Club', hidden: false, locked: false }],
          total: 1,
          history: [],
          reports: [{
            id: 9, slug: 'go-club', name: 'Go Club', reason: 'spam', excerpt: enc,
            prior: [{ body: enc, editedAt: '2026-12-01T00:00:00Z' }],
            later: { action: 'edited', body: enc, at: '2026-12-01T01:00:00Z' },
          }],
        });
      }
      if (s === '/api/admin/clubs/go-club') {
        return jsonRes({
          name: 'Go Club', description: 'desc', hidden: false, locked: false, log: [],
          messages: [{ id: 5, username: 'ann', body: enc, kind: 'text' }],
        });
      }
      return jsonRes({});
    });

    render(<App />, document.getElementById('app')!);
    await flush();

    const rep = document.querySelector('#ac-reports .prow')!;
    expect(rep.textContent).toContain('Go Club · spam · 15 phút <b>sửa</b>');
    expect([...rep.querySelectorAll('.pnote')].map((p) => p.textContent))
      .toEqual(['Bản trước: 15 phút <b>sửa</b>', 'Sau báo cáo, đã sửa thành: 15 phút <b>sửa</b>']);
    expect(rep.querySelector('b')).toBeNull();

    // Open club detail
    (document.querySelector('#ac-list button') as HTMLButtonElement).click();
    await flush();
    expect(document.querySelector('#ac-detail .prow')?.textContent).toContain('ann · 15 phút <b>sửa</b>');
    expect(document.querySelector('#ac-detail b')).toBeNull();
  });

  test('News tab: create, edit, and delete announcements', async () => {
    navigate('/admin#news', { replace: true });
    let items: Array<{ id: string; body: string; link?: string; createdAt: string }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const s = String(url);
      if (s === '/api/admin/me') return jsonRes({ role: 'admin', permissions: ['admin.access', 'news.manage'] });
      if (s === '/api/admin/news' && (!init?.method || init.method === 'GET')) return jsonRes({ items });
      if (s === '/api/admin/news' && init?.method === 'POST') {
        const b = JSON.parse(String(init.body));
        const item = { id: 'n1', body: b.body, link: b.link, createdAt: '2026-12-01T00:00:00Z' };
        items = [item, ...items];
        return jsonRes({ item }, 201);
      }
      if (s === '/api/admin/news/n1' && init?.method === 'PUT') {
        const b = JSON.parse(String(init.body));
        items = items.map((x) => (x.id === 'n1' ? { ...x, body: b.body, link: b.link } : x));
        return jsonRes({ item: items[0] });
      }
      if (s === '/api/admin/news/n1' && init?.method === 'DELETE') {
        items = items.filter((x) => x.id !== 'n1');
        return jsonRes({ ok: true });
      }
      return jsonRes({});
    });

    render(<App />, document.getElementById('app')!);
    await flush();

    // Publish
    const bodyEl = document.getElementById('nw-body') as HTMLTextAreaElement;
    const linkEl = document.getElementById('nw-link') as HTMLInputElement;
    bodyEl.value = 'Tournament opens!';
    bodyEl.dispatchEvent(new Event('input', { bubbles: true }));
    linkEl.value = '/tournaments';
    linkEl.dispatchEvent(new Event('input', { bubbles: true }));
    await flush(2);
    document.getElementById('nw-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    expect(document.querySelector('#nw-list .prow__t')?.textContent).toBe('Tournament opens!');

    // Edit & update
    (document.querySelector('#nw-list button') as HTMLButtonElement).click();
    await flush(2);
    expect(document.getElementById('nw-cancel')).not.toBeNull();
    (document.getElementById('nw-body') as HTMLTextAreaElement).value = 'Tournament updated!';
    document.getElementById('nw-body')!.dispatchEvent(new Event('input', { bubbles: true }));
    await flush(2);
    document.getElementById('nw-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    expect(document.querySelector('#nw-list .prow__t')?.textContent).toBe('Tournament updated!');

    // Delete
    const delBtn = document.querySelectorAll('#nw-list button')[1] as HTMLButtonElement;
    delBtn.click();
    await answerConfirm(flush);
    expect(items).toHaveLength(0);
  });

  test('Puzzles & Integrity tabs: puzzle review approval + reject note guard, integrity charts + presence signals', async () => {
    navigate('/admin#puzzles', { replace: true });
    let reviewed: any = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const s = String(url);
      if (s === '/api/admin/me') return jsonRes({ role: 'admin', permissions: ['admin.access', 'puzzle.review', 'rating.integrity'] });
      if (s === '/api/puzzles/review') {
        return jsonRes({
          puzzles: [{
            id: 'pz1', title: 'Four-Three', number: 7, prompt: 'Black wins', rule: 'freestyle', mode: 'win', level: 'medium',
            boardSize: 15, toMove: 'BLACK', stones: [{ x: 7, y: 7, color: 'BLACK' }], tags: ['vcf'], author: { displayName: 'Maker' },
            duplicates: 1, answers: [[{ x: 7, y: 6 }]], verification: [{ status: 'verified', step: 1 }],
          }],
          pagination: { page: 1, total: 1, totalPages: 1 },
        });
      }
      if (s === '/api/puzzles/renames') {
        return jsonRes({ renames: [{ puzzleId: 'pz9', oldTitle: 'Old', newTitle: 'New', number: 9, by: { displayName: 'Mod' }, createdAt: '2026-12-01T00:00:00Z' }], pagination: { total: 1 } });
      }
      if (s === '/api/puzzles/pz1/review' && init?.method === 'POST') {
        reviewed = JSON.parse(String(init.body));
        return jsonRes({ ok: true });
      }
      if (s === '/api/admin/rating-integrity') {
        return jsonRes({
          population: 20, activePlayers: 5, thresholds: { POP_MIN: 15, MIN_GAMES: 5 },
          players: [{ displayName: 'Boosted', flags: ['narrow_opponents'], games: 10, effectiveOpponents: 1.2, uniqueOpponents: 2, topGainShare: 0.9, topOpponentName: 'Helper' }],
          pairs: [], groups: [],
          viz: {
            total: 2, flagged: ['u1'],
            nodes: [{ id: 'u1', name: 'Boosted', games: 10, opponents: 1, rating: 1700, community: 0 }, { id: 'u2', name: 'Helper', games: 10, opponents: 1, rating: 1400, community: 0 }],
            edges: [{ a: 'u1', b: 'u2', games: 10 }],
            ratingBins: [{ from: 1400, to: 1800, count: 2 }], gamesBins: [{ from: 10, to: 10, count: 2 }],
          },
        });
      }
      if (s === '/api/admin/presence-signals') {
        return jsonRes({ keepDays: 30, minGames: 5, players: [{ displayName: 'AwayGuy', games: 6, disconnects: 2, disconnectMs: 60000, awayCount: 5, longestAwayMs: 12000, ownTurnAwayShare: 0.35 }] });
      }
      return jsonRes({});
    });

    render(<App />, document.getElementById('app')!);
    await flush();

    // Puzzle review details & Coords answer chip
    expect(document.getElementById('rv-title')?.textContent).toBe('Four-Three #7');
    expect(document.querySelector('#rv-answers .pchip')?.textContent).toContain('1. H9');
    expect(document.querySelectorAll('#rn-list .pz-rn')).toHaveLength(1);

    // Reject without note is blocked client-side
    (document.getElementById('rv-reject') as HTMLButtonElement).click();
    await flush(2);
    expect(reviewed).toBeNull();
    expect(document.getElementById('rv-result')?.className).toContain('is-wrong');

    // Approve succeeds
    (document.getElementById('rv-approve') as HTMLButtonElement).click();
    await flush();
    expect(reviewed).toEqual({ decision: 'approve', level: 'medium', note: '' });

    // Switch to Integrity tab
    (document.getElementById('adm-tab-integrity') as HTMLButtonElement).click();
    await flush();
    expect(document.getElementById('ri-hint')?.textContent).toContain('20');
    expect(document.querySelectorAll('#ri-viz svg').length).toBeGreaterThanOrEqual(3);
    expect(document.getElementById('ri-list')?.textContent).toContain('Boosted');
    expect(document.getElementById('ri-list')?.textContent).toContain('AwayGuy');
  });
});

// #649: the review queue is paged; the tab must report the open total, not the length of the loaded page.
test('#649 puzzle tab count stays the open total after the page loads, and drops by one per decision', async () => {
  navigate('/admin#puzzles', { replace: true });
  const puzzle = (id: string) => ({
    id, title: id, number: 1, prompt: '', rule: 'freestyle', mode: 'win', level: 'easy', boardSize: 15, toMove: 'BLACK',
    stones: [], tags: [], author: { displayName: 'Maker' }, duplicates: 0, answers: [], verification: [],
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const s = String(url);
    if (s === '/api/admin/me') return jsonRes({ role: 'moderator', permissions: ['admin.access', 'puzzle.review'] });
    if (s === '/api/puzzles/review') return jsonRes({ puzzles: [puzzle('p1'), puzzle('p2')], pagination: { page: 1, total: 23, totalPages: 12 } });
    return jsonRes({});
  });
  render(<App />, document.getElementById('app')!);
  const count = () => document.querySelector('#adm-tab-puzzles .ptab__n')?.textContent;
  await waitFor(() => document.getElementById('rv-approve'));
  await flush();
  expect(count()).toBe(' (23)');
  (document.getElementById('rv-approve') as HTMLButtonElement).click();
  await flush();
  expect(count()).toBe(' (22)');
});

test('#666 reported filter: reasons, edited mark, resolve and delete; the tab counts pending + open reports', async () => {
  mountConfirmHost();
  navigate('/admin#puzzles', { replace: true });
  const puzzle = (id: string, over: object = {}) => ({
    id, title: id, number: 1, prompt: '', rule: 'freestyle', mode: 'win', level: 'easy', boardSize: 15, toMove: 'BLACK', status: 'approved',
    stones: [], tags: [], author: { displayName: 'Maker' }, duplicates: 0, answers: [], verification: [], openReports: 0, ...over,
  });
  const rep = (id: number, over: object = {}) => ({ id, reason: 'wrong_answer', note: '', createdAt: '2026-12-22T00:00:00Z', editedAt: null, by: { displayName: 'Rita' }, ...over });
  let resolved: any = null;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const s = String(url);
    if (s === '/api/admin/me') return jsonRes({ role: 'moderator', permissions: ['admin.access', 'puzzle.review'] });
    if (s === '/api/puzzles/review') return jsonRes({ puzzles: [], pagination: { page: 1, total: 0, totalPages: 0 }, openReports: 3 });
    if (s === '/api/puzzles/reports') return jsonRes({
      puzzles: [
        puzzle('p1', { openReports: 2, reports: [rep(11), rep(12, { reason: 'other', note: '<b>x</b>', editedAt: '2026-12-22T01:00:00Z', by: null })] }),
        puzzle('p2', { openReports: 1, reports: [rep(13, { reason: 'duplicate' })] }),
      ], pagination: { page: 1, total: 2, totalPages: 1 }, openReports: 3 });
    if (s === '/api/puzzles/p1/reports/resolve') { resolved = JSON.parse(String(init!.body)); return jsonRes({ resolved: 2, openReports: 1 }); }
    if (s === '/api/puzzles/p2' && init?.method === 'DELETE') return jsonRes({ deleted: true });
    return jsonRes({});
  });
  render(<App />, document.getElementById('app')!);
  const count = () => document.querySelector('#adm-tab-puzzles .ptab__n')?.textContent;
  const filter = await waitFor(() => document.querySelector<HTMLElement>('#rv-filter [data-value=reported]'));
  await flush();
  expect(count()).toBe(' (3)');
  expect(filter.textContent).toContain('(3)');
  filter.click();
  await waitFor(() => document.getElementById('rp-list'));
  await flush();
  const items = [...document.querySelectorAll('#rp-list li')];
  expect(items).toHaveLength(2);
  expect(items[0]!.textContent).toContain('Rita');
  expect(items[0]!.querySelector('.pbadge')).toBeNull();
  expect(items[1]!.querySelector('.pbadge')).not.toBeNull();
  expect(items[1]!.querySelector('.pz-report__note')!.textContent).toBe('<b>x</b>');
  expect(document.getElementById('rv-approve')).toBeNull();

  document.getElementById('rp-resolve')!.click();
  await flush();
  expect(resolved).toEqual({ ids: [11, 12] });
  expect(document.getElementById('rv-title')?.textContent).toContain('p2');
  expect(count()).toBe(' (1)');

  document.getElementById('rp-delete')!.click();
  await answerConfirm(flush);
  await flush();
  expect(count()).toBe(' (0)');
  expect(document.getElementById('rv-msg')).not.toBeNull();
});

describe('#645 accuracy queue', () => {
  const item = { id: 7, gameId: 't/1', source: 'tournament', createdAt: '2026-12-15T00:00:00Z', black: 'An', white: 'Binh', moves: 31, requesters: ['Chi', 'Dung'] };
  const setup = (perms: string[], queue: { items: object[] }) => vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const u = String(url);
    if (u === '/api/admin/me') return jsonRes({ role: 'admin', permissions: perms });
    if (u === '/api/accuracy/queue') return jsonRes({ items: queue.items, pagination: { page: 1, total: queue.items.length, totalPages: 1 } });
    if (u === '/api/accuracy/queue/7/decline' && init?.method === 'POST') { queue.items = []; return jsonRes({ ok: true }); }
    return jsonRes({});
  });
  test('lists requests, links to the replay panel and declines', async () => {
    setup(['engine.run'], { items: [item] });
    render(<App />, document.getElementById('app')!);
    const row = await waitFor(() => document.querySelector('#adm-accuracy tbody tr'));
    expect(row.textContent).toMatch(/An vs Binh.*31.*Chi, Dung/);
    expect(row.querySelector('a')!.getAttribute('href')).toMatch(/\/replay\/t%2F1\?source=tournament#accuracy$/);
    expect(document.querySelector('[data-tab=accuracy]')?.textContent).toMatch(/\(1\)/);
    row.querySelector('button')!.click();
    await waitFor(() => !document.querySelector('#adm-accuracy tbody tr'));
    expect(document.querySelector('#adm-accuracy')?.textContent).toMatch(/Không có yêu cầu/);
  });
  test('another admin has no accuracy tab and never asks for the queue', async () => {
    const spy = setup(ALL_PERMS, { items: [item] });
    render(<App />, document.getElementById('app')!);
    await waitFor(() => document.querySelector('[data-testid=admin-console] [role=tab]'));
    expect(document.querySelector('[data-tab=accuracy]')).toBeNull();
    expect(spy.mock.calls.some(([u]) => String(u).includes('/api/accuracy'))).toBe(false);
  });
});

// #672, v1 admin-integrity: the report names the friend context, and a refused report shows the server's reason.
test.each([200, 403])('integrity tab: players, pairs and empty groups (%i)', async (status) => {
  navigate('/admin#integrity', { replace: true });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const s = String(url);
    if (s === '/api/admin/me') return jsonRes({ role: 'admin', permissions: ['admin.access', 'rating.integrity'] });
    if (s === '/api/admin/rating-integrity') {
      return status === 403 ? new Response(JSON.stringify({ code: 'CHEAT_FORBIDDEN' }), { status }) : jsonRes({
        population: 12, activePlayers: 12, thresholds: { POP_MIN: 10, MIN_GAMES: 10 },
        players: [{ displayName: 'Boost', games: 12, uniqueOpponents: 1, effectiveOpponents: 1, topOpponentName: 'Feeder', topGainShare: 1, flags: ['gain_from_one'], topOpponentFriend: true }],
        pairs: [{ aName: 'Boost', bName: 'Feeder', games: 12, aWins: 12, bWins: 0, z: 3.5, weakerWins: true, sameClub: false }],
        groups: [],
      });
    }
    return jsonRes({});
  });
  render(<App />, document.getElementById('app')!);
  await flush();
  await flush();
  if (status === 403) {
    expect(document.getElementById('ri-msg')!.textContent).toBe(t('err.cheat_forbidden'));
    expect(document.getElementById('ri-list')).toBeNull();
    return;
  }
  const text = document.getElementById('ri-list')!.textContent!;
  for (const part of ['Boost', t('admin.i_flag_gain_from_one'), t('admin.i_friends'), t('admin.i_weaker'), t('admin.i_empty')]) expect(text).toContain(part);
  expect(document.getElementById('ri-msg')).toBeNull();
  expect(document.getElementById('ri-viz')!.hidden).toBe(true);
});
