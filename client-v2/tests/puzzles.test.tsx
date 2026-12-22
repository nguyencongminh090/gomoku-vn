import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { User } from '../src/types';
import { answerConfirm, confirmOpen, mountConfirmHost } from './confirm-host';

const h = vi.hoisted(() => {
  const boards: Array<{
    el: Element;
    opts: any;
    states: any[];
    boardSize: number;
    resize: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  }> = [];
  let storedUser: User | null = null;

  class FakeBoard {
    el: Element;
    opts: any;
    states: any[] = [];
    boardSize: number;
    resize = vi.fn();
    destroy = vi.fn();
    constructor(el: Element, opts: any) {
      this.el = el;
      this.opts = opts;
      this.boardSize = opts.boardSize || 15;
      boards.push(this);
    }
    setState(s: any) {
      this.states.push(s);
    }
  }

  return {
    boards,
    FakeBoard,
    getUser: () => storedUser,
    setUser: (u: User | null) => { storedUser = u; },
  };
});

vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    BoardRenderer: h.FakeBoard,
    GvnSession: {
      getUser: () => h.getUser(),
      setUser: (u: User) => { h.setUser(u); },
      clearUser: () => { h.setUser(null); },
      hasBelievedSession: () => !!h.getUser(),
      logout: async () => { h.setUser(null); return true; },
    },
    SocketClient: { shared: () => { throw new Error('no socket'); } },
  };
});

const { setLang } = await import('../src/i18n');
const { navigate, route } = await import('../src/router');
const { me } = await import('../src/socket');
const { default: Puzzles } = await import('../src/pages/puzzles');
const { default: PuzzlesMine } = await import('../src/pages/puzzles_mine');
const { default: PuzzlesPlay } = await import('../src/pages/puzzles_play');
const { default: PuzzlesEditor } = await import('../src/pages/puzzles_editor');

const flush = async (n = 6) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const MEMBER: User = { userId: 'u1', displayName: 'Alice', isGuest: false };
const GUEST: User = { userId: 'guest_9', displayName: 'Guest', isGuest: true };

let root: HTMLDivElement;

beforeEach(async () => {
  h.boards.length = 0;
  h.setUser(null);
  me.value = null;
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app') as HTMLDivElement;
  await setLang('en');
});

afterEach(() => {
  render(null, root);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('v2 Puzzles browse (F595)', () => {
  test('renders training-path shelves, progress bars, continue CTA, XSS-safe titles, and member actions', async () => {
    h.setUser(MEMBER);
    me.value = MEMBER;
    navigate('/puzzles', { replace: true, force: true });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.startsWith('/api/puzzles/progress')) {
        return jsonRes({
          total: 3,
          solved: 1,
          levels: {
            easy: { total: 2, solved: 1, nextId: 'p2' },
            medium: { total: 1, solved: 0, nextId: 'p3' },
            hard: { total: 0, solved: 0, nextId: null },
            expert: { total: 0, solved: 0, nextId: null },
          },
        });
      }
      if (u.includes('level=easy')) {
        return jsonRes({
          puzzles: [
            { id: 'p1', number: 1, title: 'Fork <img src=x onerror=1>', prompt: 'Win in 3', rule: 'freestyle', boardSize: 15, toMove: 'BLACK', mode: 'sequence', level: 'easy', status: 'approved', tags: ['attack'], solved: true, author: { username: 'bob', displayName: 'Bob' } },
            { id: 'p2', number: 2, title: 'Open Four', prompt: 'Finish it', rule: 'standard', boardSize: 15, toMove: 'WHITE', mode: 'final_move', level: 'easy', status: 'approved', tags: ['vcf'], solved: false },
          ],
          pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
        });
      }
      if (u.includes('level=medium')) {
        return jsonRes({
          puzzles: [
            { id: 'p3', number: 3, title: 'Medium Trap', rule: 'caro', boardSize: 15, toMove: 'BLACK', mode: 'sequence', level: 'medium', status: 'approved', tags: ['trap'], solved: false },
          ],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        });
      }
      return jsonRes({ puzzles: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
    });

    render(<Puzzles />, root);
    await flush();

    expect(fetchSpy).toHaveBeenCalled();
    expect(root.querySelector('#pz-actions')).not.toBeNull();
    expect(root.querySelectorAll('#pz-shelves .pz-shelf')).toHaveLength(2);
    expect(root.querySelectorAll('[role="progressbar"]')).toHaveLength(2);
    expect(root.querySelector('#pz-continue')?.getAttribute('href')).toBe('/puzzle/p2');
    expect(root.querySelector('#pz-continue')?.textContent).toContain('Open Four');
    // XSS escaped: raw text, no injected <img> element.
    expect(root.querySelector('.pz-card__title')?.textContent).toBe('Fork <img src=x onerror=1>');
    expect(root.querySelector('.pz-card img')).toBeNull();
    expect(root.querySelector('.pz-card.is-solved')).not.toBeNull();
  });

  test('filter toggle switches to paged grid, updates query, supports paging and clear filters', async () => {
    h.setUser(GUEST);
    me.value = GUEST;
    navigate('/puzzles', { replace: true, force: true });

    const seen: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      seen.push(u);
      if (u.startsWith('/api/puzzles/progress')) {
        return jsonRes({ total: 2, solved: null, levels: { easy: { total: 2, solved: null, nextId: 'p1' } } });
      }
      if (u.includes('tag=vct')) {
        return jsonRes({ puzzles: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
      }
      if (u.includes('level=easy') && u.includes('page=2')) {
        return jsonRes({
          puzzles: [{ id: 'p2', number: 2, title: 'Page 2 Puzzle', rule: 'freestyle', boardSize: 15, toMove: 'BLACK', mode: 'sequence', level: 'easy', status: 'approved', tags: [] }],
          pagination: { page: 2, limit: 20, total: 21, totalPages: 2 },
        });
      }
      if (u.includes('level=easy')) {
        return jsonRes({
          puzzles: [{ id: 'p1', number: 1, title: 'Page 1 Puzzle', rule: 'freestyle', boardSize: 15, toMove: 'BLACK', mode: 'sequence', level: 'easy', status: 'approved', tags: [] }],
          pagination: { page: 1, limit: 20, total: 21, totalPages: 2 },
        });
      }
      return jsonRes({ puzzles: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
    });

    render(<Puzzles />, root);
    await flush();

    // Member actions hidden for guests.
    expect(root.querySelector('#pz-actions')).toBeNull();

    // Click Easy level filter → switches to paged grid.
    const easyBtn = root.querySelector('#pz-levels button') as HTMLButtonElement;
    easyBtn.click();
    await flush();

    expect(location.search).toBe('?level=easy');
    expect(root.querySelectorAll('#pz-list .pz-card')).toHaveLength(1);
    expect(root.querySelector('#pz-pager')?.textContent).toContain('1 / 2');

    // Click Next page.
    const nextBtn = root.querySelectorAll('#pz-pager button')[1] as HTMLButtonElement;
    nextBtn.click();
    await flush();
    expect(location.search).toBe('?level=easy&page=2');
    expect(root.querySelector('#pz-list .pz-card__title')?.textContent).toBe('Page 2 Puzzle');

    // Apply tag filter yielding empty → clear filters button appears and resets.
    const vctBtn = [...root.querySelectorAll('#pz-tags button')].find((b) => b.textContent?.toLowerCase().includes('vct')) as HTMLButtonElement;
    vctBtn.click();
    await flush();
    const clearBtn = root.querySelector('#pz-clear-filters') as HTMLButtonElement;
    expect(clearBtn.hidden).toBe(false);
    clearBtn.click();
    await flush();
    expect(location.search).toBe('');
    expect(seen.some((u) => u.includes('level=easy&page=2'))).toBe(true);
  });
});

describe('v2 PuzzlesMine (F595)', () => {
  test('blocks guests without fetching /api/puzzles/mine', async () => {
    h.setUser(GUEST);
    me.value = GUEST;
    navigate('/puzzles/mine', { replace: true, force: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    mountConfirmHost();
    render(<PuzzlesMine />, root);
    await flush();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(root.querySelector('#mn-actions')).toBeNull();
    expect((root.querySelector('#mn-msg') as HTMLElement).hidden).toBe(false);
  });

  test('renders stats, rejected-first sections, admin review link, inline rename, and delete', async () => {
    h.setUser(MEMBER);
    me.value = MEMBER;
    navigate('/puzzles/mine', { replace: true, force: true });

    let items = [
      { id: 'p-app', number: 7, title: 'Approved One', rule: 'freestyle', boardSize: 15, toMove: 'BLACK', mode: 'sequence', level: 'easy', status: 'approved', tags: [], stones: [] },
      { id: 'p-rej', number: 8, title: 'Needs Fix', rule: 'caro', boardSize: 15, toMove: 'WHITE', mode: 'final_move', level: 'hard', status: 'rejected', reviewNote: 'Multiple wins', tags: [], stones: [] },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const u = String(url);
      if (u.startsWith('/api/puzzles/mine')) {
        return jsonRes({
          puzzles: items,
          pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 },
          counts: { pending: 0, approved: items.filter((x) => x.status === 'approved').length, rejected: items.filter((x) => x.status === 'rejected').length },
          canReview: true,
        });
      }
      if (u === '/api/puzzles/review') {
        return jsonRes({ pagination: { page: 1, limit: 20, total: 4, totalPages: 1 }, puzzles: [] });
      }
      if (u === '/api/puzzles/p-app/title' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        items = items.map((x) => (x.id === 'p-app' ? { ...x, title: body.title } : x));
        return jsonRes({ title: body.title });
      }
      if (u === '/api/puzzles/p-rej' && init?.method === 'DELETE') {
        items = items.filter((x) => x.id !== 'p-rej');
        return jsonRes({ deleted: true });
      }
      return jsonRes({}, 404);
    });
    mountConfirmHost();
    render(<PuzzlesMine />, root);
    await flush();

    // Admin review link loaded.
    expect(root.querySelector('#mn-review')?.getAttribute('href')).toBe('/admin#puzzles');
    expect(root.querySelector('#mn-review')?.textContent).toContain('4');
    // Stat tiles.
    expect(root.querySelector('#mn-n-approved')?.textContent).toBe('1');
    expect(root.querySelector('#mn-n-rejected')?.textContent).toBe('1');
    // Rejected section comes before active section.
    const secs = root.querySelectorAll('.pz-mine-sec');
    expect(secs).toHaveLength(2);
    expect(secs[0]!.textContent).toContain('Needs Fix');
    expect(secs[0]!.textContent).toContain('Multiple wins');
    expect(secs[1]!.textContent).toContain('Approved One');

    // Inline rename on approved puzzle.
    const activeRow = secs[1]!.querySelector('.pz-mine')!;
    const renameBtn = [...activeRow.querySelectorAll('button')].find((b) => b.textContent?.toLowerCase().includes('rename')) as HTMLButtonElement;
    renameBtn.click();
    await flush(2);
    const input = activeRow.querySelector('input.pz-rename') as HTMLInputElement;
    input.value = 'Renamed Title';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const saveBtn = activeRow.querySelector('.pz-rename-form button') as HTMLButtonElement;
    saveBtn.click();
    await flush();
    expect(activeRow.querySelector('b')?.textContent).toBe('Renamed Title #7');

    // Delete rejected puzzle.
    const rejRow = root.querySelectorAll('.pz-mine-sec')[0]!.querySelector('.pz-mine')!;
    const delBtn = rejRow.querySelector('.pbtn--danger-soft') as HTMLButtonElement;
    delBtn.click();
    await answerConfirm(flush);
    expect(root.querySelectorAll('.pz-mine-sec')).toHaveLength(1);
    expect(root.textContent).not.toContain('Needs Fix');
  });
});

describe('v2 PuzzlesPlay (F595)', () => {
  const samplePuzzle = {
    id: 'pz-1',
    number: 12,
    title: 'Win in 1',
    prompt: 'Find the winning move',
    rule: 'freestyle',
    boardSize: 15,
    toMove: 'BLACK',
    mode: 'final_move',
    level: 'easy',
    status: 'approved',
    tags: ['vcf'],
    stones: [
      { x: 7, y: 7, color: 'BLACK' },
      { x: 8, y: 7, color: 'BLACK' },
      { x: 9, y: 7, color: 'BLACK' },
      { x: 10, y: 7, color: 'BLACK' },
      { x: 7, y: 8, color: 'WHITE' },
    ],
    walls: [{ x: 0, y: 0 }],
    portals: [],
    solved: false,
    attemptsUsed: 0,
    attemptsLeft: 3,
    position: { index: 1, total: 5, nextId: 'pz-2' },
    author: { username: 'creator', displayName: 'Creator' },
  };

  test('validates moves, submits solve, unlocks study board on solve, and cleans up BoardRenderer on unmount', async () => {
    h.setUser(MEMBER);
    me.value = MEMBER;
    navigate('/puzzle/pz-1', { replace: true, force: true });

    let solvedNow = false;
    let attempts: any[] = [];
    const solveCalls: any[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const u = String(url);
      if (u === '/api/puzzles/pz-1') return jsonRes({ puzzle: samplePuzzle });
      if (u === '/api/puzzles/pz-1/solvers') {
        return jsonRes({
          total: solvedNow ? 2 : 1,
          solvers: [{ username: 'bob', displayName: 'Bob', tries: 1, avatarUrl: null }],
        });
      }
      if (u === '/api/puzzles/pz-1/attempts') {
        return jsonRes({ attempts, attemptsUsed: attempts.length, attemptsLeft: solvedNow ? null : 3 - attempts.length });
      }
      if (u === '/api/puzzles/pz-1/solve' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        solveCalls.push(body);
        const correct = body.moves[0] === 'L8';
        attempts = [{ moves: [{ x: correct ? 11 : 6, y: 7 }], correct }, ...attempts];
        if (correct) solvedNow = true;
        return jsonRes({ correct, attemptsUsed: attempts.length, attemptsLeft: correct ? null : 3 - attempts.length });
      }
      return jsonRes({}, 404);
    });

    const addSpy = vi.spyOn(window, 'addEventListener');
    const remSpy = vi.spyOn(window, 'removeEventListener');

    render(<PuzzlesPlay />, root);
    await flush();

    // Board mounted imperatively and locked while live.
    expect(h.boards).toHaveLength(1);
    const board = h.boards[0]!;
    expect(board.states.at(-1)?.interactive).toBe(false);
    expect(root.querySelector('#pz-title')?.textContent).toBe('Win in 1 #12');
    expect(root.querySelector('#pz-solvers-list a')?.getAttribute('href')).toBe('/u/bob');

    // Clicking board while locked does nothing.
    board.opts.onCellClick(5, 5);
    await flush(2);
    expect(board.states.at(-1)?.board[5][5]).toBe(0);

    // Invalid coordinates (occupied stone H8) rejected client-side without calling /solve.
    const input = root.querySelector('#pz-input') as HTMLInputElement;
    const form = root.querySelector('#pz-form') as HTMLFormElement;
    input.value = 'H8';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush(2);
    expect(solveCalls).toHaveLength(0);
    expect(root.querySelector('#pz-result')?.className).toContain('is-wrong');

    // Wrong answer G8 → decrements attemptsLeft, keeps board locked.
    input.value = 'G8';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    expect(solveCalls).toEqual([{ moves: ['G8'] }]);
    expect(board.states.at(-1)?.interactive).toBe(false);
    expect(root.querySelector('#pz-history-list .pz-tag')).not.toBeNull();

    // Correct answer L8 → unlocks board for study & reveals Next puzzle link.
    input.value = 'L8';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    expect(board.states.at(-1)?.interactive).toBe(true);
    expect((root.querySelector('#pz-next') as HTMLElement).hidden).toBe(false);
    expect(root.querySelector('#pz-next-link')?.getAttribute('href')).toBe('/puzzle/pz-2');

    // Free study click places alternating stone; Reset clears study stones.
    board.opts.onCellClick(3, 3);
    await flush(2);
    expect(board.states.at(-1)?.board[3][3]).not.toBe(0);
    (root.querySelector('#pz-reset') as HTMLButtonElement).click();
    await flush(2);
    expect(board.states.at(-1)?.board[3][3]).toBe(0);

    // Unmount destroys BoardRenderer and removes resize listener.
    const resizeAdded = addSpy.mock.calls.filter(([ev]) => ev === 'resize').length;
    render(null, root);
    await flush();
    const resizeRemoved = remSpy.mock.calls.filter(([ev]) => ev === 'resize').length;
    expect(board.destroy).toHaveBeenCalledTimes(1);
    expect(resizeRemoved).toBeGreaterThanOrEqual(resizeAdded);
  });

  test('unlocks study board on 429 PUZZLE_ATTEMPTS_EXCEEDED', async () => {
    h.setUser(MEMBER);
    me.value = MEMBER;
    navigate('/puzzle/pz-1', { replace: true, force: true });

    let exhausted = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const u = String(url);
      if (u === '/api/puzzles/pz-1') return jsonRes({ puzzle: { ...samplePuzzle, attemptsLeft: 1, attemptsUsed: 2 } });
      if (u === '/api/puzzles/pz-1/solvers') return jsonRes({ total: 0, solvers: [] });
      if (u === '/api/puzzles/pz-1/attempts') {
        return jsonRes({ attempts: [], attemptsUsed: exhausted ? 3 : 2, attemptsLeft: exhausted ? 0 : 1 });
      }
      if (u === '/api/puzzles/pz-1/solve' && init?.method === 'POST') {
        exhausted = true;
        return jsonRes({ code: 'PUZZLE_ATTEMPTS_EXCEEDED', attemptsLeft: 0 }, 429);
      }
      return jsonRes({}, 404);
    });

    render(<PuzzlesPlay />, root);
    await flush();

    const input = root.querySelector('#pz-input') as HTMLInputElement;
    input.value = 'G8';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    (root.querySelector('#pz-form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();

    expect(h.boards[0]!.states.at(-1)?.interactive).toBe(true);
    expect(root.querySelector('#pz-view')?.classList.contains('is-open')).toBe(true);
  });

  test('B617: signed out, the member probe is not requested (it only ever answers 401)', async () => {
    navigate('/puzzle/pz-1', { replace: true, force: true });
    const urls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      urls.push(u);
      if (u === '/api/puzzles/pz-1') return jsonRes({ puzzle: samplePuzzle });
      if (u === '/api/puzzles/pz-1/solvers') return jsonRes({ total: 0, solvers: [] });
      return jsonRes({}, 401);
    });

    render(<PuzzlesPlay />, root);
    await flush();

    expect((root.querySelector('#pz-login') as HTMLElement).hidden).toBe(false);
    expect(urls).toEqual(['/api/puzzles/pz-1', '/api/puzzles/pz-1/solvers']);
    render(null, root);
  });

  describe('#666 report', () => {
    const setup = (reply: () => Response, over: object = { reported: false }) => {
      h.setUser(MEMBER);
      me.value = MEMBER;
      navigate('/puzzle/pz-1', { replace: true, force: true });
      const sent: any[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        const u = String(url);
        if (u === '/api/puzzles/pz-1') return jsonRes({ puzzle: { ...samplePuzzle, ...over } });
        if (u === '/api/puzzles/pz-2') return jsonRes({ puzzle: { ...samplePuzzle, id: 'pz-2', reported: false } });
        if (u === '/api/puzzles/pz-1/report' && init?.method === 'POST') { sent.push(JSON.parse(String(init.body))); return reply(); }
        return jsonRes({}, 404);
      });
      return sent;
    };
    const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
    const submit = async () => { $('#pz-report-dialog form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await flush(); };

    test('"other" needs a note; then it sends once, closes, and resets on the next puzzle', async () => {
      const sent = setup(() => jsonRes({ reported: true }, 201));
      render(<PuzzlesPlay />, root);
      await flush();
      $('#pz-report-btn').click();
      await flush();
      expect(root.querySelectorAll('#pz-report-dialog input[type=radio]')).toHaveLength(5);
      $('input[value=other]').click();
      await flush();
      await submit();
      expect(sent).toEqual([]);
      expect($('#pz-report-error').hidden).toBe(false);
      $<HTMLTextAreaElement>('#pz-report-note').value = ' sai luật ';
      $('#pz-report-note').dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      await submit();
      expect(sent).toEqual([{ reason: 'other', note: 'sai luật' }]);
      expect($('#pz-report-dialog')).toBeNull();
      expect($('#pz-report-done')).not.toBeNull();
      expect($('#pz-report-btn')).toBeNull();

      navigate('/puzzle/pz-2', { replace: true, force: true });
      await flush();
      expect($('#pz-report-btn')).not.toBeNull();
      render(null, root);
    });

    test('a refusal stays in the dialog with its translated text', async () => {
      setup(() => jsonRes({ code: 'PUZZLE_REPORT_LIMIT' }, 429));
      render(<PuzzlesPlay />, root);
      await flush();
      $('#pz-report-btn').click();
      await flush();
      await submit();
      expect($('#pz-report-error').textContent).toMatch(/10/);
      expect($('#pz-report-error').textContent).not.toContain('err.');
      render(null, root);
    });

    test.each([['already reported', { reported: true }, true], ['own puzzle or guest: no flag', {}, false]])('%s: no button', async (_n, over, done) => {
      setup(() => jsonRes({}), over);
      render(<PuzzlesPlay />, root);
      await flush();
      expect($('#pz-title')).not.toBeNull();
      expect($('#pz-report-btn')).toBeNull();
      expect(!!$('#pz-report-done')).toBe(done);
      render(null, root);
    });
  });
});

describe('v2 PuzzlesEditor (F595)', () => {
  test('blocks guests without API calls', async () => {
    h.setUser(GUEST);
    me.value = GUEST;
    navigate('/puzzles/new', { replace: true, force: true });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(<PuzzlesEditor />, root);
    await flush();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(root.querySelector('#ed-view')).toBeNull();
    expect((root.querySelector('#ed-error') as HTMLElement).hidden).toBe(false);
  });

  test('authoring tools, live import, unsaved SPA navigation guard, validation, submit, and cleanup', async () => {
    h.setUser(MEMBER);
    me.value = MEMBER;
    navigate('/puzzles/new', { replace: true, force: true });

    const posted: any[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url) === '/api/puzzles' && init?.method === 'POST') {
        posted.push(JSON.parse(String(init.body)));
        return jsonRes({ id: 'new-1' }, 201);
      }
      return jsonRes({}, 404);
    });

    mountConfirmHost();

    render(<PuzzlesEditor />, root);
    await flush();

    expect(h.boards).toHaveLength(1);
    const board = h.boards[0]!;
    expect(board.opts.clickOccupied).toBe(true);

    // Clean state allows navigation without confirm — check dirty flag hasn't triggered yet.
    expect(confirmOpen()).toBe(false);

    // Place 2 alternating stones via AUTO tool (H8 black, I8 white).
    board.opts.onCellClick(7, 7);
    await flush();
    board.opts.onCellClick(8, 7);
    await flush();
    expect(board.states.at(-1)?.board[7][7]).toBe(1);
    expect(board.states.at(-1)?.board[7][8]).toBe(2);

    // Dirty editor warns before SPA navigation and blocks when user cancels confirm().
    const blocked = navigate('/puzzles');
    expect(blocked).toBe(false);
    await flush();
    expect(confirmOpen()).toBe(true);
    await answerConfirm(flush, false);
    expect([confirmOpen(), route.value.name]).toEqual([false, 'puzzles_editor']);

    // Switch to WALL tool and place a wall, then PORTAL pair.
    (root.querySelector('[data-tool="WALL"]') as HTMLButtonElement).click();
    await flush();
    board.opts.onCellClick(0, 0);
    await flush();
    expect(board.states.at(-1)?.walls).toEqual([{ x: 0, y: 0 }]);

    (root.querySelector('[data-tool="PORTAL"]') as HTMLButtonElement).click();
    await flush();
    board.opts.onCellClick(1, 1);
    await flush();
    board.opts.onCellClick(2, 2);
    await flush();
    expect(board.states.at(-1)?.portals).toEqual([{ a: { x: 1, y: 1 }, b: { x: 2, y: 2 } }]);

    // Switch to ANSWER tool → jumps to Step 3 and appends cell to active answer.
    (root.querySelector('[data-tool="ANSWER"]') as HTMLButtonElement).click();
    await flush();
    expect((root.querySelector('#ed-step-3') as HTMLElement).hidden).toBe(false);
    board.opts.onCellClick(9, 7);
    await flush();
    expect((root.querySelector('.pz-answer') as HTMLInputElement).value).toBe('J8');

    // Submitting without title jumps to Step 2 with aria-invalid.
    (root.querySelector('#ed-form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    expect((root.querySelector('#ed-step-2') as HTMLElement).hidden).toBe(false);
    expect(root.querySelector('#ed-title')?.getAttribute('aria-invalid')).toBe('true');
    expect(posted).toHaveLength(0);

    // Fill title and submit → POST /api/puzzles succeeds and clears dirty state.
    const titleInput = root.querySelector('#ed-title') as HTMLInputElement;
    titleInput.value = 'My New Puzzle';
    titleInput.dispatchEvent(new Event('input', { bubbles: true }));
    await flush();

    (root.querySelector('#ed-form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({
      title: 'My New Puzzle',
      boardSize: 15,
      answers: [[{ x: 9, y: 7 }]],
      layout: { walls: [{ x: 0, y: 0 }], portals: [{ a: { x: 1, y: 1 }, b: { x: 2, y: 2 } }] },
    });

    // After successful submit, navigating away does NOT prompt confirm again.
    expect(navigate('/puzzles')).toBe(true);
    expect(confirmOpen()).toBe(false);

    // Unmount cleans up BoardRenderer.
    render(null, root);
    await flush();
    expect(board.destroy).toHaveBeenCalledTimes(1);
  });

  test('live debounced setup import reports invalid tokens without wiping valid board, and edit mode PUTs updates', async () => {
    h.setUser(MEMBER);
    me.value = MEMBER;
    navigate('/puzzles/new?id=edit-1', { replace: true, force: true });

    let putBody: any = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url) === '/api/puzzles/edit-1' && (!init || !init.method || init.method === 'GET')) {
        return jsonRes({
          puzzle: {
            id: 'edit-1', title: 'Existing', prompt: 'Solve', rule: 'standard', boardSize: 15, toMove: 'BLACK',
            mode: 'sequence', level: 'hard', status: 'approved', tags: ['attack'],
            stones: [{ x: 7, y: 7, color: 'BLACK' }, { x: 8, y: 7, color: 'WHITE' }],
            walls: [], portals: [], answers: [[{ x: 9, y: 7 }]],
          },
        });
      }
      if (String(url) === '/api/puzzles/edit-1' && init?.method === 'PUT') {
        putBody = JSON.parse(String(init.body));
        return jsonRes({ id: 'edit-1' });
      }
      return jsonRes({}, 404);
    });

    render(<PuzzlesEditor />, root);
    await flush();

    // Requeue note visible for approved puzzle.
    expect((root.querySelector('#ed-edit-note') as HTMLElement).hidden).toBe(false);
    expect((root.querySelector('#ed-title') as HTMLInputElement).value).toBe('Existing');
    expect((root.querySelector('.pz-answer') as HTMLInputElement).value).toBe('J8');

    // Type bad coordinate into setup textarea and wait debounce → error alert, existing stones kept.
    vi.useFakeTimers();
    const ta = root.querySelector('#ed-import') as HTMLTextAreaElement;
    ta.value = 'z99';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(350);
    await Promise.resolve();
    vi.useRealTimers();
    await flush(2);

    expect((root.querySelector('#ed-import-err') as HTMLElement).hidden).toBe(false);
    expect(ta.getAttribute('aria-invalid')).toBe('true');
    expect(h.boards[0]!.states.at(-1)?.board[7][7]).toBe(1);

    // Submit PUT.
    (root.querySelector('#ed-form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    expect(putBody).toMatchObject({ title: 'Existing', rule: 'standard', level: 'hard', tags: ['attack'] });
  });
});
