/** #672: the v1 clubs-pages guards (club page, chat, commands, mentions, polls, unread dot) on the v2 club page. */
import { render } from 'preact';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { raw } from './css-sheets';
import { answerConfirm, mountConfirmHost } from './confirm-host';

vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: { getUser: () => null, setUser() {}, hasBelievedSession: () => false, logout: async () => true },
    SocketClient: { shared: () => { throw new Error('no socket'); } },
  };
});

const { parse, route } = await import('../src/router');
const { me } = await import('../src/socket');
const { setLang, t } = await import('../src/i18n');
const { default: Club } = await import('../src/pages/club');

const flush = () => vi.advanceTimersByTimeAsync(400);
const tick = () => vi.advanceTimersByTimeAsync(8000);
const app = () => document.getElementById('app')!;
const $ = <E extends HTMLElement = HTMLElement>(sel: string) => app().querySelector<E>(sel)!;
const $$ = (sel: string) => [...app().querySelectorAll<HTMLElement>(sel)];
const texts = (sel: string) => $$(sel).map((n) => n.textContent);
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as any;
const AT = '2026-12-10T03:00:00.000Z';

const DEFAULTS = { cmdPin: true, cmdChallenge: true, cmdPoll: true, cmdCalendar: true, notifyMention: true, notifyAll: false, notifyPin: false, notifyPoll: false, remindEvents: true, unreadDot: true };
const mem = (username: string, displayName: string, role: string, extra = {}) => ({ username, displayName, avatarUrl: null, role, rating: 1500, rank: 1, ...extra });
const roster = (mine: string) => [mem('own', 'Own', 'owner'), mem('off', 'Off', 'officer'), mem('mem', '<b>Mem</b>', 'member', { rating: null, rank: 3 })].map((m) => ({ ...m, mine: m.username === mine }));
const clubAs = (myRole: string | null, over: Record<string, unknown> = {}) => ({
  slug: 'caro', name: '<i>Caro</i>', color: 'teal', tag: 'HN', avatarUrl: null, bannerUrl: null, description: 'desc', announcement: '', joinPolicy: 'invite',
  members: 3, avgRating: 1500, rank: 3, myRole, leaderboard: roster(myRole === 'owner' ? 'own' : myRole === 'officer' ? 'off' : myRole === 'member' ? 'mem' : ''),
  pending: [], invites: [], history: [], sanctions: [], weekly: [], events: [], tournaments: [], chat: { ...DEFAULTS }, lastMessageId: 0, ...over,
});
const msg = (id: number, extra: Record<string, unknown> = {}) => ({ id, kind: 'text', text: `tin ${id}`, username: 'own', displayName: 'Own', avatarUrl: null, mine: false, createdAt: AT, ...extra });

interface Call { url: string; method: string; body: any }
let calls: Call[] = [];
type Reply = (c: Call) => unknown;

/** One club page boot. `reply` answers first; otherwise the club, its messages and an empty /mine. */
async function open(club: ReturnType<typeof clubAs>, { msgs = [] as unknown[], hash = '', reply = (() => undefined) as Reply, signedOut = false } = {}) {
  render(null, app());
  calls = [];
  me.value = signedOut ? null : { userId: 'u1', displayName: 'Me', isGuest: false };
  history.replaceState(null, '', `/v2/c/caro${hash}`);
  route.value = parse(location);
  vi.mocked(globalThis.fetch).mockImplementation(async (input: any, init?: RequestInit) => {
    const c = { url: String(input), method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body };
    calls.push(c);
    const own = reply(c);
    if (own !== undefined) return (await own) as Response;
    if (c.url === '/api/clubs/mine') return json({ clubs: [{ slug: 'other', name: 'Other', role: 'member', members: 3 }, { slug: 'caro', name: 'Caro', role: 'member', members: 2 }] });
    if (c.method !== 'GET') return json({});
    if (c.url.includes('/messages')) return json({ messages: c.url.includes('after=') ? [] : msgs });
    if (c.url.includes('/events')) return json({ events: [] });
    return json(club);
  });
  render(<Club />, app());
  await flush();
}
const writes = () => calls.filter((c) => c.method !== 'GET');
const click = async (sel: string | HTMLElement) => { (typeof sel === 'string' ? $(sel) : sel).click(); await flush(); };
const input = () => $<HTMLInputElement>('#cb-chat-input');
async function type(v: string, caret = v.length) {
  const i = input();
  i.value = v;
  i.setSelectionRange(caret, caret);
  i.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
}
async function key(k: string, init: KeyboardEventInit = {}) {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  input().dispatchEvent(ev);
  await flush();
  return ev;
}
const submit = async (sel = '#cb-chat-form') => { $(sel).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await flush(); };
const hintNames = () => texts('#cb-chat-hints .cl-hint b');
const fill = async (sel: string, v: string, ev = 'input') => { const i = $<HTMLInputElement>(sel); i.value = v; i.dispatchEvent(new Event(ev, { bubbles: true })); await flush(); };

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 10, 5) });
  vi.stubGlobal('scrollTo', () => {});
  vi.spyOn(globalThis, 'fetch');
  document.body.innerHTML = '<div id="app"></div>';
  await setLang('vi');
});
afterEach(async () => {
  render(null, app());
  await flush();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
});

describe('club page', () => {
  test('a visitor gets the gate: names stay text, three numbers, "request" for an invite club, no staff tools, no chat request', async () => {
    await open(clubAs(null));
    expect(calls.map((c) => c.url)).toContain('/api/clubs/caro?category=freestyle');
    expect($('#cb-name').textContent).toBe('<i>Caro</i>');
    expect($('#cb-gate-name').textContent).toBe('<i>Caro</i>');
    expect(app().querySelector('#cb-name i, #cb-gate-name i')).toBeNull();
    expect($('#cb-join').textContent).toBe(t('clubs.request'));
    expect(texts('#cb-stats dd')).toEqual(['3', '1500', '#3']);
    expect(app().querySelector('#cb-ch-settings, #cb-me, #cb-chat-input')).toBeNull();
    expect($('.cl-skel').getAttribute('aria-hidden')).toBe('true');
    await click('#cb-ch-chat');
    expect(calls.some((c) => c.url.includes('/messages'))).toBe(false);
    await click('#cb-ch-board');
    expect($$('#cb-body tr')[2]!.children[2]!.textContent).toBe('—');
    await open(clubAs(null, { invited: true }));
    expect($('#cb-join').textContent).toBe(t('clubs.accept_invite'));
  });

  test('a pending requester sees the note and cancel; cancel POSTs /leave without a confirm', async () => {
    mountConfirmHost();
    await open(clubAs('pending'));
    expect(app().querySelector('#cb-join, #cb-leave, #cb-chat-input')).toBeNull();
    expect($('#cb-pending-note').textContent).toBe(t('clubs.pending_note'));
    await click('#cb-cancel');
    expect(writes()).toEqual([expect.objectContaining({ url: '/api/clubs/caro/leave', method: 'POST' })]);
  });

  test('my row: members and officers can leave, the owner never can; a refused action says why in the centre', async () => {
    await open(clubAs('owner'));
    expect($('#cb-me-name').textContent).toBe('Own');
    expect(app().querySelector('#cb-leave')).toBeNull();
    mountConfirmHost();
    await open(clubAs('member'), { reply: (c) => (c.url.endsWith('/leave') ? json({ code: 'CLUB_X', error: 'Không rời được.' }, 409) : undefined) });
    $('#cb-leave').click();
    await answerConfirm(flush);
    await flush();
    expect($('#cb-msg').textContent).toBe('Không rời được.');
    expect($('#cb-msg').closest('.cl-mid')).not.toBeNull();
  });

  test('channels: opens on chat, a click writes #ch= on the club path, a reload restores it, arrows wrap over the visible ones', async () => {
    await open(clubAs('member'));
    expect($$('#cb-channels [aria-current="true"]').map((b) => b.id)).toEqual(['cb-ch-chat']);
    expect($('#cb-head-title').textContent).toBe(t('clubs.ch_chat'));
    expect($('#cb-head-sub').textContent).toBe(t('clubs.chsub_chat'));
    await click('#cb-ch-board');
    expect(location.pathname).toBe('/v2/c/caro');
    expect(location.hash).toBe('#ch=board');
    expect($('#cb-app').dataset.ch).toBe('board');
    expect(app().querySelectorAll('.cl-mid .cl-panel')).toHaveLength(1);
    await open(clubAs('member'), { hash: '#ch=board' });
    expect($('#cb-panel-board')).not.toBeNull();
    for (const [from, k, to] of [['chat', 'ArrowDown', 'events'], ['chat', 'ArrowUp', 'members']] as const) {
      $(`#cb-ch-${from}`).focus();
      $('#cb-channels').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      expect(document.activeElement!.id).toBe(`cb-ch-${to}`);
    }
  });

  test.each([
    ['#tab=overview', null, 'chat'], ['#tab=members', null, 'members'], ['#tab=manage', null, 'chat'], ['#tab=manage', 'officer', 'requests'],
    ['#ch=requests', 'owner', 'requests'], ['#ch=settings', 'member', 'chat'], ['#ch=settings', 'pending', 'chat'], ['#ch=settings', null, 'chat'],
  ])('old and staff-only hashes: %s as %s lands on %s', async (hash, role, want) => {
    await open(clubAs(role), { hash });
    expect($('#cb-app').dataset.ch).toBe(want);
  });

  test('a reload of the data keeps the channel; staff tools sit in their channels and the board has no buttons', async () => {
    const two = clubAs('owner', { pending: [{ username: 'p', displayName: 'P' }, { username: 'q', displayName: 'Q' }] });
    await open(two, { hash: '#ch=settings' });
    expect($('#cb-pending-count').textContent).toBe('2');
    expect($('#cb-panel-settings').contains($('#cb-manage'))).toBe(true);
    expect($('#cb-panel-settings').contains($('#cb-delete'))).toBe(true);
    await submit('#cb-form');
    expect($('#cb-app').dataset.ch).toBe('settings');
    await click('#cb-ch-requests');
    expect($('#cb-pending').querySelectorAll('button')).toHaveLength(4);
    expect($('#cb-invite-form')).not.toBeNull();
    await click('#cb-ch-log');
    expect($('#cb-history')).not.toBeNull();
    await click('#cb-ch-board');
    expect(app().querySelectorAll('#cb-board-wrap button')).toHaveLength(0);
  });

  test('member management per role: owner kicks, promotes, transfers; officer only kicks; a visitor gets no action column', async () => {
    const buttons = () => $$('#cb-members-body tr').map((tr) => [...tr.querySelectorAll('button')].map((b) => b.textContent));
    await open(clubAs('owner'), { hash: '#ch=members' });
    expect(buttons()[0]).toEqual([]);
    expect(buttons()[2]).toEqual([t('clubs.challenge'), t('clubs.kick'), t('clubs.promote'), t('clubs.transfer')]);
    await open(clubAs('officer'), { hash: '#ch=members' });
    expect(buttons()[2]).toEqual([t('clubs.challenge'), t('clubs.kick')]);
    await open(clubAs('member'), { hash: '#ch=members' });
    expect(buttons()[0]).toEqual([t('clubs.challenge')]);
    expect(buttons()[2]).toEqual([]);
    await open(clubAs(null), { hash: '#ch=members' });
    expect(app().querySelector('#cb-actions-th')).toBeNull();
    expect(app().querySelectorAll('#cb-members-body button')).toHaveLength(0);
  });

  test('roster: role filter and search drive the rows; staff rows without a box keep an empty slot; bulk is staff-only', async () => {
    await open(clubAs('officer'), { hash: '#ch=members' });
    for (const tr of $$('#cb-members-body tr')) expect(tr.firstElementChild!.firstElementChild!.matches('input[type="checkbox"], .cl-check-slot')).toBe(true);
    expect($('#cb-member-search').closest('label')!.classList.contains('psearch')).toBe(true);
    expect($('#cb-member-search').closest('label')!.firstElementChild).not.toBe($('#cb-member-search'));
    for (const id of ['cb-role-filter', 'cb-member-sort']) expect($(`#${id}`).closest('.pform')!.closest('.cl-filter')).not.toBeNull();
    for (const id of ['cb-bulk-action', 'cb-minutes']) expect($(`#${id}`).closest('.pform.cl-filter__bulk')).not.toBeNull();
    await fill('#cb-role-filter', 'officer', 'change');
    expect($$('#cb-members-body tr')).toHaveLength(1);
    await fill('#cb-role-filter', '', 'change');
    await fill('#cb-member-search', 'zzz-nobody');
    expect($$('#cb-members-body tr')).toHaveLength(0);
    await open(clubAs('member'), { hash: '#ch=members' });
    expect(app().querySelector('#cb-bulk, #cb-sanctions, input[type="checkbox"]')).toBeNull();
  });

  test('members pane: two groups with counts and profile links, names stay text, approve/reject for staff only', async () => {
    const pending = [{ username: 'p q', displayName: 'P' }];
    for (const role of [null, 'member']) {
      await open(clubAs(role, { pending }));
      expect(app().querySelector('#cb-mem-pending')).toBeNull();
    }
    expect(texts('#cb-staff .cl-u b')).toEqual(['Own', 'Off']);
    expect(texts('#cb-plain .cl-u b')).toEqual(['<b>Mem</b>']);
    expect(app().querySelector('#cb-plain b b')).toBeNull();
    expect(texts('#cb-staff-n, #cb-plain-n')).toEqual(['2', '1']);
    expect(texts('#cb-plain .cl-u small')).toEqual([t('clubs.unrated')]);
    expect($('#cb-staff .cl-u a').getAttribute('href')).toBe('/v2/u/own');
    await open(clubAs('officer', { pending }));
    const [ok, no] = $$('#cb-mem-pending button');
    expect([ok!.getAttribute('aria-label'), no!.getAttribute('aria-label')]).toEqual([t('clubs.approve'), t('clubs.reject')]);
    await click(ok!);
    await click($$('#cb-mem-pending button')[1]!);
    expect(writes().map((c) => [c.method, c.url])).toEqual([['POST', '/api/clubs/caro/members/p%20q/approve'], ['DELETE', '/api/clubs/caro/members/p%20q']]);
  });

  test('a big club shows 50 plain members and a button to the members channel', async () => {
    const many = Array.from({ length: 60 }, (_, i) => mem(`u${i}`, `U${i}`, 'member', { rating: null }));
    await open(clubAs(null, { leaderboard: many }));
    expect($$('#cb-plain .cl-u')).toHaveLength(50);
    await click('#cb-mem-more');
    expect($('#cb-app').dataset.ch).toBe('members');
  });

  test('rail signed out: no /mine request; only this club (current), discover, no "create"', async () => {
    await open(clubAs(null), { signedOut: true });
    expect(calls.some((c) => c.url.includes('/mine'))).toBe(false);
    const rail = $$('#cb-rail .cl-rail__club');
    expect(rail.map((a) => [a.textContent, a.getAttribute('aria-current'), a.getAttribute('aria-label')])).toEqual([['HN', 'page', '<i>Caro</i>']]);
    expect(app().querySelector('#cb-rail a[href="/v2/clubs"]')).not.toBeNull();
    expect(app().querySelector('#cb-rail a[href="/v2/clubs#create"]')).toBeNull();
  });

  test('rail: my clubs with this one current and "create"', async () => {
    await open(clubAs('member'));
    expect($$('#cb-rail .cl-rail__club').map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page']);
    expect($$('#cb-rail .cl-rail__club').map((a) => a.getAttribute('href'))).toEqual(['/v2/c/other', '/v2/c/caro']);
    expect(app().querySelector('#cb-rail a[href="/v2/clubs#create"]')).not.toBeNull();
  });

  test('banner: a seeded pattern on the club colour, the same every visit; an image replaces it; unknown colours fall back to blue', async () => {
    await open(clubAs(null));
    const svg = $('#cb-banner-gen svg');
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.style.getPropertyValue('--cc')).toBe('var(--club-teal)');
    const first = svg.innerHTML;
    await open(clubAs(null));
    expect($('#cb-banner-gen svg').innerHTML).toBe(first);
    expect($('#cb-count').textContent).toBe(t('clubs.members', { n: 3 }));
    expect($('#cb-avatar').textContent).toBe('HN');
    expect($('#cb-avatar .pav').classList.contains('pav--c-teal')).toBe(true);
    await open(clubAs(null, { color: 'url(x)', avatarUrl: '/api/clubs/caro/avatar?v=3', bannerUrl: '/api/clubs/caro/banner?v=4' }));
    expect(app().querySelector('#cb-banner-gen')).toBeNull();
    expect($('#cb-banner').style.backgroundImage).toContain('/api/clubs/caro/banner?v=4');
    expect($('#cb-avatar .pav').style.backgroundImage).toContain('/api/clubs/caro/avatar?v=3');
    expect($('#cb-app').style.getPropertyValue('--cc')).toBe('var(--club-blue)');
  });

  test('tournaments: empty note; rows are text links with one span per fact; team events name both clubs', async () => {
    await open(clubAs(null), { hash: '#ch=tournaments' });
    expect($('#cb-tournaments').textContent).toBe(t('clubs.no_tournaments'));
    expect(app().querySelector('#cb-tournament-new')).toBeNull();
    const tournaments = [
      { id: 't<1>', name: '<b>Cup</b>', format: 'swiss', status: 'draft', createdAt: AT, players: 3 },
      { id: 'tm', name: 'Giao lưu', format: 'team', status: 'active', createdAt: AT, players: 4, teams: [{ name: 'CLB Caro' }, { name: 'CLB Renju' }] },
    ];
    await open(clubAs('officer', { tournaments }), { hash: '#ch=tournaments' });
    const [cup, team] = $$('#cb-tournaments a.prow');
    expect(cup!.querySelector('.prow__t')!.textContent).toBe('<b>Cup</b>');
    expect(cup!.querySelector('b')).toBeNull();
    expect(cup!.getAttribute('href')).toContain('t%3C1%3E');
    expect([...cup!.querySelectorAll('.prow__meta > span')].map((s) => s.textContent).slice(0, 2)).toEqual([t('clubs.tstatus_draft'), `3 ${t('clubs.tplayers')}`]);
    expect([...team!.querySelectorAll('.prow__meta > span')].map((s) => s.textContent)).toEqual(expect.arrayContaining(['Đấu đội CLB', 'CLB Caro đấu CLB Renju']));
    expect($('#cb-tournaments').textContent).not.toContain('·');
    expect($('#cb-tournaments').classList.contains('prows--tickets')).toBe(true);
    await click('#cb-tournament-new');
    expect(sessionStorage.getItem('gvn_club_tournament')).toBe('caro');
  });

  test('board: the weekly chip swaps the table, an empty week says so; activity is member-only and never a joined string', async () => {
    const weekly = [{ rank: 1, username: 'mem', displayName: 'Mem', wins: 4, played: 6 }];
    const activity = { activity: [{ username: 'mai', displayName: 'Mai', games: 3 }], recent: [{ black: 'Own', white: 'Mai', endedAt: AT, result: 'BLACK' }] };
    await open(clubAs(null, { weekly }), { hash: '#ch=board' });
    expect(app().querySelector('#cb-activity')).toBeNull();
    expect(calls.some((c) => c.url.endsWith('/activity'))).toBe(false);
    expect($('#cb-rating-summary').textContent).toBe('Điểm trung bình của nhóm là 1500 từ 2 thành viên đã xếp hạng, hạng #3.');
    expect($$('#cb-tabs .pchip')).toHaveLength(5);
    await click($$('#cb-tabs .pchip')[4]!);
    expect($$('#cb-tabs .pchip')[4]!.getAttribute('aria-selected')).toBe('true');
    expect(app().querySelector('#cb-board-wrap')).toBeNull();
    expect($$('#cb-weekly-body td').map((td) => (td.querySelector('a') ?? td).textContent)).toEqual(['1', 'Mem', '4', '6']);
    await open(clubAs('member'), { hash: '#ch=board', reply: (c) => (c.url.endsWith('/activity') ? json(activity) : undefined) });
    expect($('#cb-activity-list .prow__t').textContent).toBe('Mai');
    expect(texts('#cb-activity-list .prow__meta > span')).toEqual(['3 ván trong tuần']);
    expect($('#cb-recent .prow__t').textContent).toBe('Own – Mai');
    expect($$('#cb-recent .prow__meta > span')).toHaveLength(2);
    expect($('#cb-recent .prow__meta > span').textContent).toBe('Own thắng');
    await click($$('#cb-tabs .pchip')[4]!);
    expect($('#cb-weekly-empty')).not.toBeNull();
  });

  test('staff forms: announcement/tag/colour save together, colour is a radiogroup; invite posts, suggests, revokes and shows errors', async () => {
    await open(clubAs('owner', { announcement: 'Họp tối nay', invites: [{ username: 'zed', displayName: 'Zed' }] }), {
      hash: '#ch=settings',
    });
    expect($<HTMLTextAreaElement>('#cb-announce-input').value).toBe('Họp tối nay');
    expect($<HTMLInputElement>('#cb-tag-input').value).toBe('HN');
    expect($$('#cb-colors [role=radio]')).toHaveLength(8);
    expect($$('#cb-colors [aria-checked=true]')).toHaveLength(1);
    await click($$('#cb-colors [role=radio]')[4]!);
    await fill('#cb-tag-input', 'ab');
    await submit('#cb-form');
    expect(writes().find((c) => c.method === 'PUT')!.body).toMatchObject({ color: 'purple', tag: 'ab', announcement: 'Họp tối nay' });
    await open(clubAs('owner', { invites: [{ username: 'zed', displayName: 'Zed' }] }), {
      hash: '#ch=requests',
      reply: (c) => {
        if (c.url.startsWith('/api/friends/search')) return json({ results: [{ username: 'nguyen_a', displayName: 'Nguyễn A' }] });
        if (c.method === 'POST' && c.url.includes('/invites/')) return json({ error: 'Không tìm thấy người chơi.' }, 404);
        return undefined;
      },
    });
    await click('#cb-invites button');
    expect(writes().at(-1)).toMatchObject({ method: 'DELETE', url: '/api/clubs/caro/invites/zed' });
    await fill('#cb-invite-name', 'Ngu');
    expect(calls.some((c) => c.url === '/api/friends/search?q=Ngu')).toBe(true);
    expect($$('#cb-invite-sugg button')).toHaveLength(1);
    await click('#cb-invite-sugg button');
    expect($<HTMLInputElement>('#cb-invite-name').value).toBe('nguyen_a');
    await submit('#cb-invite-form');
    expect(writes().at(-1)).toMatchObject({ method: 'POST', url: '/api/clubs/caro/invites/nguyen_a' });
    expect($('#cb-invite-msg').textContent).toBe('Không tìm thấy người chơi.');
  });

  test('#706: invite suggestions show Name (@username), tell same names apart, keep HTML as text and invite the picked one', async () => {
    const results = [{ username: 'nguyen_a', displayName: 'Nguyễn A' }, { username: 'nguyen_b', displayName: 'Nguyễn A' }, { username: 'bold', displayName: '<b>Ngu</b>' }];
    await open(clubAs('owner'), { hash: '#ch=requests', reply: (c) => (c.url.startsWith('/api/friends/search') ? json({ results }) : undefined) });
    await fill('#cb-invite-name', 'Ngu');
    expect(texts('#cb-invite-sugg .prow__t')).toEqual(['Nguyễn A (@nguyen_a)', 'Nguyễn A (@nguyen_b)', '<b>Ngu</b> (@bold)']);
    expect($$('#cb-invite-sugg b')).toHaveLength(0);
    await click($$('#cb-invite-sugg button')[1]!);
    expect($<HTMLInputElement>('#cb-invite-name').value).toBe('nguyen_b');
    await submit('#cb-invite-form');
    expect(writes().at(-1)).toMatchObject({ method: 'POST', url: '/api/clubs/caro/invites/nguyen_b' });
  });

  describe('#709: a pick does not search again', () => {
    const results = [{ username: 'nguyen_a', displayName: 'Nguyễn A' }];
    const searches = () => calls.filter((c) => c.url.startsWith('/api/friends/search')).map((c) => c.url.split('q=')[1]);
    /** Types without advancing past the 250 ms debounce. */
    const typeName = async (v: string, ms = 0) => { const i = $<HTMLInputElement>('#cb-invite-name'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); await vi.advanceTimersByTimeAsync(ms); };
    const boot = (search: () => unknown = () => json({ results })) => open(clubAs('owner'), { hash: '#ch=requests', reply: (c) => (c.url.startsWith('/api/friends/search') ? search() : undefined) });

    test('the list stays closed and no second request goes out; typing again searches, under 2 characters clears', async () => {
      await boot();
      await fill('#cb-invite-name', 'Ngu');
      await click('#cb-invite-sugg button');
      expect($<HTMLInputElement>('#cb-invite-name').value).toBe('nguyen_a');
      expect($$('#cb-invite-sugg')).toHaveLength(0);
      expect(searches()).toEqual(['Ngu']);
      await fill('#cb-invite-name', 'nguyen');
      expect(searches()).toEqual(['Ngu', 'nguyen']);
      expect($$('#cb-invite-sugg button')).toHaveLength(1);
      await fill('#cb-invite-name', 'n');
      expect($$('#cb-invite-sugg')).toHaveLength(0);
      expect(searches()).toEqual(['Ngu', 'nguyen']);
    });

    test('#717: a pick puts the focus back in the field, and that starts no search', async () => {
      await boot();
      await fill('#cb-invite-name', 'Ngu');
      const pick = $('#cb-invite-sugg button');
      pick.focus(); // a synthetic click moves no focus
      expect(document.activeElement).toBe(pick);
      await click(pick);
      const settled = () => {
        expect(document.activeElement).toBe($('#cb-invite-name'));
        expect($$('#cb-invite-sugg')).toHaveLength(0);
        expect(searches()).toEqual(['Ngu']);
      };
      settled();
      await vi.advanceTimersByTimeAsync(1000);
      settled();
    });

    // A held Enter picks the suggestion, then auto-repeats in the now-focused field, which would submit the form.
    test('#717: an auto-repeated Enter in the field does not submit, a fresh one still may', async () => {
      await boot();
      const enter = (repeat: boolean) => new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true });
      expect([true, false].map((repeat) => !$('#cb-invite-name').dispatchEvent(enter(repeat)))).toEqual([true, false]);
    });

    test('a pick cancels the search still waiting on the debounce', async () => {
      await boot();
      await fill('#cb-invite-name', 'Ng');
      await typeName('Ngu', 100);
      await click('#cb-invite-sugg button');
      expect(searches()).toEqual(['Ng']);
      expect($$('#cb-invite-sugg')).toHaveLength(0);
    });

    test('a response that arrives after the pick does not reopen the list', async () => {
      let late: ((r: unknown) => void) | undefined;
      let n = 0;
      await boot(() => (++n === 1 ? json({ results }) : new Promise((r) => { late = r; })));
      await fill('#cb-invite-name', 'Ng');
      await fill('#cb-invite-name', 'Ngu');
      await click('#cb-invite-sugg button');
      late!(json({ results }));
      await flush();
      expect($$('#cb-invite-sugg')).toHaveLength(0);
      expect(searches()).toEqual(['Ng', 'Ngu']);
    });

    test('a response whose body is still being read at the pick does not reopen the list', async () => {
      let late: ((b: unknown) => void) | undefined;
      let n = 0;
      await boot(() => (++n === 1 ? json({ results }) : { ok: true, status: 200, json: () => new Promise((r) => { late = r; }) }));
      await fill('#cb-invite-name', 'Ng');
      await fill('#cb-invite-name', 'Ngu');
      await click('#cb-invite-sugg button');
      late!({ results });
      await flush();
      expect($$('#cb-invite-sugg')).toHaveLength(0);
    });

    test('a successful invite cancels the waiting search', async () => {
      await boot();
      await typeName('nguyen_a', 100);
      await submit('#cb-invite-form');
      expect($<HTMLInputElement>('#cb-invite-name').value).toBe('');
      expect(searches()).toEqual([]);
      expect($$('#cb-invite-sugg')).toHaveLength(0);
    });
  });

  test('images: a change button per image, remove only for an existing one; a cancelled crop uploads nothing', async () => {
    const open_ = vi.fn(async () => null);
    vi.stubGlobal('AvatarCrop', { open: open_ });
    await open(clubAs('officer', { bannerUrl: '/api/clubs/caro/banner?v=4' }), { hash: '#ch=settings' });
    expect($$('.cb-images__row').map((r) => r.querySelectorAll('button').length)).toEqual([0, 1]);
    expect($('#cb-avatar-pick')).not.toBeNull();
    const file = $<HTMLInputElement>('#cb-banner-file');
    Object.defineProperty(file, 'files', { value: [new File(['x'], 'b.png')], configurable: true });
    file.dispatchEvent(new Event('change', { bubbles: true }));
    await flush();
    expect(open_).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ aspect: 4, outWidth: 1920, titleKey: 'clubs.banner_crop_title' }));
    expect(writes()).toHaveLength(0);
    await click($$('.cb-images__row button')[0]!);
    expect(writes()[0]).toMatchObject({ method: 'DELETE', url: '/api/clubs/caro/banner' });
  });

  test('log and sanctions render as separate facts, never a joined "a · b" string', async () => {
    const history_ = [{ type: 'role', detail: 'officer', at: AT, actor: { username: 'own', displayName: 'Own' }, target: { username: 'mem', displayName: 'Mem' } }];
    await open(clubAs('owner', { history: history_, sanctions: [{ username: 'xau', kind: 'ban' }] }), { hash: '#ch=log' });
    expect($('#cb-history .prow__t').textContent).toBe(t('clubs.log_role', { actor: 'Own', target: 'Mem', role: t('clubs.role_officer') }));
    expect($$('#cb-history .prow__meta > span')).toHaveLength(1);
    await click('#cb-ch-members');
    expect($('#cb-sanctions .prow__t').textContent).toBe('xau');
    expect(texts('#cb-sanctions .prow__meta > span')).toEqual(['Bị cấm']);
    for (const src of [raw('src/pages/club.tsx'), raw('src/club-chat.tsx')]) expect(src).not.toMatch(/join\(['"] · ['"]\)|\+ ' · ' \+/);
  });
});

describe('chat stream', () => {
  test('messages load once, render as decoded text, one separator per day, the role only for owner/officer', async () => {
    const list = [
      msg(1, { text: 'hi &lt;b&gt;x&lt;/b&gt;', createdAt: '2026-12-09T03:00:00.000Z' }),
      msg(2, { username: 'mem', displayName: 'Mem' }),
      msg(3, { username: 'mem', displayName: 'Mem', mine: true }),
    ];
    await open(clubAs('member'), { msgs: list });
    expect(calls.filter((c) => c.url.includes('/messages'))).toHaveLength(1);
    expect($('.cb-chat__text').textContent).toBe('hi <b>x</b>');
    expect(app().querySelector('#cb-chat-log .cb-chat__text b')).toBeNull();
    expect($$('#cb-chat-log .cl-day')).toHaveLength(2);
    expect($('#cb-chat-log').firstElementChild!.classList.contains('cl-day')).toBe(true);
    expect($$('.cb-chat__msg').map((r) => r.querySelector('.cl-role')?.textContent)).toEqual([t('clubs.role_owner'), undefined, undefined]);
    expect($('a.cb-chat__name').getAttribute('href')).toBe('/v2/u/own');
  });

  test('announcement shows only when set', async () => {
    await open(clubAs('member', { announcement: 'Họp tối nay' }));
    expect($('#cb-announce-text').textContent).toBe('Họp tối nay');
    await open(clubAs('member'));
    expect(app().querySelector('#cb-announce')).toBeNull();
  });

  test('pin and challenge are system rows: tile, title, text or term pills, no avatar', async () => {
    await open(clubAs('member'), {
      msgs: [msg(1, { kind: 'pin', text: 'Họp &lt;8h&gt;' }), msg(2, { kind: 'challenge', text: '', username: 'mem', displayName: 'Mem', meta: { to: { displayName: 'Own' }, rule: 'caro', time: '3+2' } })],
    });
    const [pin, ch] = $$('.cb-chat__msg--sys');
    expect(pin!.querySelector('.cb-chat__tile')).not.toBeNull();
    expect(pin!.querySelector('.cb-chat__sys-t')!.textContent).toContain(t('clubs.sys_pin', { name: 'Own' }));
    expect(pin!.querySelector('.cb-chat__text')!.textContent).toBe('Họp <8h>');
    expect(ch!.querySelector('.cb-chat__sys-t')!.textContent).toContain(t('clubs.sys_challenge', { name: 'Mem', to: 'Own' }));
    expect([...ch!.querySelectorAll('.cb-chat__terms .cl-count')].map((n) => n.textContent)).toEqual([t('rule.caro'), '3+2', t('clubs.sys_unrated')]);
    expect(app().querySelector('.cb-chat__msg--sys .cl-av40')).toBeNull();
  });

  test('@member is highlighted and a mention of me marks the row; unknown names and e-mail addresses stay plain', async () => {
    await open(clubAs('member'), { msgs: [msg(1, { text: 'hi @Mem and @own, mail a@own.vn @nobody &lt;b&gt;' }), msg(2, { text: 'plain' })] });
    const [first, second] = $$('.cb-chat__msg');
    expect([...first!.querySelectorAll('.cb-chat__at')].map((n) => [n.textContent, n.classList.contains('is-me')])).toEqual([['@Mem', true], ['@own', false]]);
    expect(first!.querySelector('.cb-chat__text')!.textContent).toBe('hi @Mem and @own, mail a@own.vn @nobody <b>');
    expect(first!.classList.contains('is-mentioned')).toBe(true);
    expect(second!.classList.contains('is-mentioned')).toBe(false);
  });

  test.each([['own', true, true], ['own', false, false], ['mem', true, false]])('@all from %s with notifyAll=%s is highlighted: %s', async (who, notifyAll, lit) => {
    await open(clubAs('member', { chat: { ...DEFAULTS, notifyAll } }), { msgs: [msg(1, { text: '@all họp', username: who })] });
    expect(!!app().querySelector('.cb-chat__at.is-me')).toBe(lit);
  });

  // The server delivers the words that reached me (ClubService recipients), for @all that is ['all', 'tatca'], not my name.
  test.each([['@all họp', ['all', 'tatca']], ['@officers họp', ['officers']], ['@mem họp', ['mem']]])('#703: "%s" delivered to me marks the row', async (text, mentioned) => {
    await open(clubAs('member'), { msgs: [msg(1, { text, mentioned })] });
    expect($('.cb-chat__at').classList.contains('is-me')).toBe(true);
    expect($('.cb-chat__msg').classList.contains('is-mentioned')).toBe(true);
  });

  test('#703: a group word not delivered to me does not mark the row', async () => {
    await open(clubAs('member'), { msgs: [msg(1, { text: '@officers họp', mentioned: [] })] });
    expect($('.cb-chat__at').classList.contains('is-me')).toBe(false);
    expect($('.cb-chat__msg').classList.contains('is-mentioned')).toBe(false);
  });

  test('#703: my own messages and system rows are never marked', async () => {
    const mentioned = ['all', 'tatca'];
    await open(clubAs('member'), { msgs: [msg(1, { text: '@all họp', username: 'mem', mine: true, mentioned }), msg(2, { kind: 'pin', text: '@all họp', mentioned })] });
    expect($$('.cb-chat__msg').map((r) => r.classList.contains('is-mentioned'))).toEqual([false, false]);
  });

  test('delete: staff only on rows they outrank; the dialog names the author; the row goes in place', async () => {
    const list = [msg(7, { username: 'mem', displayName: 'Mem' }), msg(8)];
    await open(clubAs('officer'), { msgs: list });
    expect($$('[data-act=delete]').map((b) => b.closest<HTMLElement>('.cb-chat__msg')!.dataset.id)).toEqual(['7']);
    await click('[data-act=delete]');
    expect($('#cb-dlg-delete-h').textContent).toBe(t('clubs.delete_title_other', { name: 'Mem' }));
    expect($('#cb-dlg-delete .cb-warn').textContent).toBe(t('clubs.delete_warn_staff'));
    expect(writes()).toHaveLength(0);
    const before = calls.length;
    await click('#cb-dlg-delete-ok');
    expect(calls.slice(before).map((c) => [c.method, c.url])).toEqual([['DELETE', '/api/clubs/caro/messages/7']]);
    expect($$('.cb-chat__msg').map((r) => r.dataset.id)).toEqual(['8']);
    await open(clubAs('member'), { msgs: [msg(9, { username: 'mem', mine: true })] });
    await click('[data-act=delete]');
    expect($('#cb-dlg-delete .cb-warn').textContent).toBe(t('clubs.delete_warn_own'));
    await click($$('#cb-dlg-delete button')[1]!);
    expect(writes()).toHaveLength(0);
  });

  test('#705: deleting my own message asks "delete this message?", not "delete <my name>\'s message?"', async () => {
    await open(clubAs('member'), { msgs: [msg(9, { username: 'mem', displayName: 'Mem', mine: true })] });
    await click('[data-act=delete]');
    expect($('#cb-dlg-delete-h').textContent).toBe(t('clubs.confirm_delete_message'));
  });

  test('edit: ↑ picks my last message, Esc cancels, unchanged sends nothing, a slash edit stays text, a refusal keeps the draft', async () => {
    await open(clubAs('member'), { msgs: [msg(1, { username: 'mem', mine: true, text: 'cũ &lt;xưa&gt;' }), msg(2)], reply: (c) => (c.method === 'PATCH' ? json({ code: 'CLUB_MUTED', error: 'muted' }, 403) : undefined) });
    await key('ArrowUp');
    expect(input().value).toBe('cũ <xưa>');
    expect($('#cb-edit-orig').textContent).toBe('cũ <xưa>');
    expect($('#cb-chat-send').getAttribute('aria-label')).toBe(t('clubs.edit_save'));
    await submit();
    expect(writes()).toHaveLength(0);
    expect(app().querySelector('#cb-editbar')).toBeNull();
    await key('ArrowUp');
    await key('Escape');
    expect(input().value).toBe('');
    expect($('#cb-chat-send').getAttribute('aria-label')).toBe(t('clubs.chat_send'));
    await key('ArrowUp');
    await type('/ghim mới');
    expect(app().querySelector('#cb-chat-hints')).toBeNull();
    await submit();
    expect(writes()).toEqual([{ url: '/api/clubs/caro/messages/1', method: 'PATCH', body: { text: '/ghim mới' } }]);
    expect($('#cb-editbar')).not.toBeNull();
    expect(input().value).toBe('/ghim mới');
    expect($('#cb-msg').textContent).not.toBe('');
  });

  test('tick: the rev cursor comes from GET replies only, edits patch rows in place, a removed row leaves', async () => {
    let next: any = { messages: [], rev: 5 };
    await open(clubAs('member'), {
      reply: (c) => {
        if (c.method === 'PATCH') return json({ text: 'mới', editedAt: AT });
        if (c.url.includes('before=')) return json({ messages: [], rev: 99 });
        if (c.url.includes('after=')) return json(next);
        if (c.url.includes('/messages')) return json({ messages: Array.from({ length: 50 }, (_, i) => msg(11 + i, i === 49 ? { username: 'mem', mine: true } : {})), rev: 5 });
        return undefined;
      },
    });
    const gets = () => calls.filter((c) => c.method === 'GET' && c.url.includes('/messages'));
    await key('ArrowUp');
    await type('mới');
    await submit();
    await tick();
    expect(gets().at(-1)!.url).toMatch(/&visible=[\d,]+&rev=5$/);
    await click('#cb-chat-older');
    const row11 = $('[data-id="11"]');
    next = { messages: [], rev: 6, edited: [{ id: 11, text: 'đã đổi &lt;x&gt;', editedAt: AT, mentioned: [] }] };
    await tick();
    expect(gets().at(-1)!.url).toMatch(/&rev=5$/);
    expect($('[data-id="11"]')).toBe(row11);
    expect($('[data-id="11"] .cb-chat__text').textContent).toBe('đã đổi <x>');
    expect($('[data-id="11"] .cb-chat__edited')).not.toBeNull();
    next = { messages: [], rev: 6 };
    await tick();
    expect(gets().at(-1)!.url).toMatch(/&rev=6$/);
    next = { messages: [], removed: [60] };
    await tick();
    expect(app().querySelector('[data-id="60"]')).toBeNull();
  });

  test('#702: the row I am editing is removed by a tick, so edit mode ends', async () => {
    await open(clubAs('member'), {
      reply: (c) => {
        if (c.url.includes('after=')) return json({ messages: [], removed: [1] });
        if (c.url.includes('/messages')) return json({ messages: [msg(1, { username: 'mem', mine: true })] });
        return undefined;
      },
    });
    await key('ArrowUp');
    await type('sửa dở');
    expect($('#cb-editbar')).not.toBeNull();
    await tick();
    expect(app().querySelector('[data-id="1"]')).toBeNull();
    expect(app().querySelector('#cb-editbar')).toBeNull();
    expect(input().value).toBe('');
    expect($('#cb-chat-send').getAttribute('aria-label')).toBe(t('clubs.chat_send'));
  });

  test('#702: a tick that removes another row leaves my edit and its unsaved text', async () => {
    await open(clubAs('member'), {
      reply: (c) => {
        if (c.url.includes('after=')) return json({ messages: [], removed: [2] });
        if (c.url.includes('/messages')) return json({ messages: [msg(1, { username: 'mem', mine: true }), msg(2)] });
        return undefined;
      },
    });
    await key('ArrowUp');
    await type('sửa dở');
    await tick();
    expect(app().querySelector('[data-id="2"]')).toBeNull();
    expect($('#cb-editbar')).not.toBeNull();
    expect(input().value).toBe('sửa dở');
  });

  test('a tick that left before my PATCH cannot repaint the row with the older text', async () => {
    let release!: () => void;
    await open(clubAs('member'), {
      reply: (c) => {
        if (c.method === 'PATCH') return json({ text: 'mới', editedAt: AT });
        if (c.url.includes('after=')) return new Promise((r) => { release = () => r(json({ messages: [], edited: [{ id: 1, text: 'giữa', editedAt: AT }] })); });
        if (c.url.includes('/messages')) return json({ messages: [msg(1, { username: 'mem', mine: true, text: 'cũ' })], rev: 2 });
        return undefined;
      },
    });
    await tick();
    await key('ArrowUp');
    await type('mới');
    await submit();
    release();
    await flush();
    expect($('[data-id="1"] .cb-chat__text').textContent).toBe('mới');
  });

  test('report: a preset reason sends its label and the form says it was sent', async () => {
    const prompt = vi.fn();
    vi.stubGlobal('prompt', prompt);
    await open(clubAs('member'), { msgs: [msg(2)] });
    await click('[data-act=report]');
    expect($<HTMLInputElement>('#cb-report-form input:checked').value).toBe('abuse');
    expect(app().querySelector('#cb-report-more')).toBeNull();
    await submit('#cb-report-form');
    expect(writes()).toEqual([{ url: '/api/clubs/caro/messages/2/report', method: 'POST', body: { reason: t('clubs.report_abuse') } }]);
    expect($('#cb-msg').textContent).toBe(t('clubs.report_sent'));
    expect(prompt).not.toHaveBeenCalled();
  });

  test('#699: every message has a ⋯ button, the only control the touch CSS leaves reachable (edit / report / delete on a phone)', async () => {
    expect(raw('src/shared/css/club.css')).toContain('.cb-tools > :not(.cb-tools__more) { display: none; }');
    await open(clubAs('member'), { msgs: [msg(1, { username: 'mem', mine: true }), msg(2)] });
    expect($$('.cb-tools')).toHaveLength(2);
    for (const bar of $$('.cb-tools')) expect(bar.querySelector('.cb-tools__more')).not.toBeNull();
  });
});

describe('#699 message actions (menu, phone sheet, keyboard, focus)', () => {
  const row = (id: number) => $(`.cb-chat__msg[data-id="${id}"]`);
  const more = (id: number) => row(id).querySelector<HTMLButtonElement>('.cb-tools__more')!;
  const acts = (box: Element) => [...box.querySelectorAll<HTMLElement>('[data-act]')].map((b) => b.dataset.act);
  const focused = () => document.activeElement as HTMLElement;
  const press = async (el: Element, k: string) => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await flush(); };
  const mine = (id: number, extra = {}) => msg(id, { username: 'mem', displayName: 'Mem', mine: true, ...extra });
  const sheet = () => app().querySelector<HTMLDialogElement>('#cb-sheet-actions');
  const touch = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('pointer: coarse'), addEventListener() {}, removeEventListener() {} }));
  const ptr = (type: string, el: Element, x = 10, y = 10) => el.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { pointerType: 'touch', clientX: x, clientY: y }));
  const context = (el: Element) => { const ev = new Event('contextmenu', { bubbles: true, cancelable: true }); el.dispatchEvent(ev); return ev; };
  const textOf = (id: number) => row(id).querySelector('.cb-chat__text')!;

  test('toolbar per role, ⋯ last; one tab stop with roving focus (Left/Right/Home/End)', async () => {
    await open(clubAs('member'), { msgs: [mine(1), msg(2), mine(3, { kind: 'poll', poll: null })] });
    expect([1, 2, 3].map((id) => acts(row(id).querySelector('.cb-tools')!))).toEqual([['edit', 'delete', 'more'], ['report', 'more'], ['delete', 'more']]);
    expect(more(2).getAttribute('aria-haspopup')).toBe('menu');
    const btns = [...row(1).querySelectorAll<HTMLButtonElement>('.cb-tools button')];
    expect(btns.map((b) => b.tabIndex)).toEqual([0, -1, -1]);
    btns[0]!.focus();
    await press(btns[0]!, 'ArrowRight');
    expect(focused()).toBe(btns[1]);
    expect(btns.map((b) => b.tabIndex)).toEqual([-1, 0, -1]);
    await press(btns[1]!, 'End');
    expect(focused()).toBe(btns[2]);
    await press(btns[2]!, 'ArrowRight');
    expect(focused()).toBe(btns[0]);
    await open(clubAs('owner'), { msgs: [msg(4, { username: 'mem', displayName: 'Mem' })] });
    expect(acts(row(4).querySelector('.cb-tools')!)).toEqual(['report', 'delete', 'more']);
  });

  test('desktop ⋯ opens a menu without "select text"; arrows move; Esc returns focus to ⋯; an outside click closes it', async () => {
    await open(clubAs('member'), { msgs: [mine(1), msg(2)] });
    await click(more(1));
    const menu = row(1).querySelector('.cb-menu')!;
    expect(menu.getAttribute('role')).toBe('menu');
    expect(acts(menu)).toEqual(['edit', 'copy', 'delete']);
    expect(more(1).getAttribute('aria-expanded')).toBe('true');
    expect(row(1).classList.contains('is-hover')).toBe(true);
    expect(focused()).toBe(menu.firstElementChild);
    await press(focused(), 'ArrowDown');
    expect(focused().dataset.act).toBe('copy');
    await press(focused(), 'Escape');
    expect(app().querySelector('.cb-menu')).toBeNull();
    expect(more(1).getAttribute('aria-expanded')).toBe('false');
    expect(focused()).toBe(more(1));
    await click(more(2));
    expect(acts(row(2).querySelector('.cb-menu')!)).toEqual(['copy', 'report']);
    await click('#cb-chat-log');
    expect(app().querySelector('.cb-menu')).toBeNull();
    await click(more(1));
    await click(row(1).querySelector<HTMLElement>('.cb-menu [data-act=edit]')!);
    expect(app().querySelector('.cb-menu')).toBeNull();
    expect(input().value).toBe('tin 1');
    expect(focused()).toBe(input());
  });

  test('phone: a 450 ms hold opens the sheet; moving > 8 px, scrolling or pointercancel cancels; the lifting tap keeps it open', async () => {
    touch();
    await open(clubAs('member'), { msgs: [mine(1, { text: 'xin &lt;chào&gt;' }), msg(2)] });
    expect([more(1).tabIndex, row(1).querySelector<HTMLElement>('[data-act=edit]')!.tabIndex]).toEqual([0, -1]);
    for (const cancel of [() => ptr('pointermove', textOf(1), 30, 10), () => $('#cb-stream').dispatchEvent(new Event('scroll')), () => ptr('pointercancel', textOf(1)), () => ptr('pointerup', textOf(1))]) {
      ptr('pointerdown', textOf(1));
      cancel();
      await vi.advanceTimersByTimeAsync(500);
      expect(sheet()).toBeNull();
    }
    ptr('pointerdown', textOf(1));
    await vi.advanceTimersByTimeAsync(449);
    expect(sheet()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(sheet()!.open).toBe(true);
    expect(sheet()!.closest('.cl-hq')).not.toBeNull();
    expect(row(1).classList.contains('is-selected')).toBe(true);
    expect($('#cb-sheet-quote > div').textContent).toBe('Memxin <chào>');
    expect(acts($('#cb-sheet-list'))).toEqual(['edit', 'copy', 'select', 'delete']);
    expect(focused()).toBe(sheet()); // touch: no ring on an item
    await click(sheet()!); // the finger lifting after the hold
    expect(sheet()).not.toBeNull();
    ptr('pointerdown', sheet()!);
    await click(sheet()!); // a tap that started on the backdrop
    expect(sheet()).toBeNull();
    expect(row(1).classList.contains('is-selected')).toBe(false);
    expect(focused()).toBe(more(1));
  });

  test('phone: the click from lifting the finger that opened the sheet never fires an item under it', async () => {
    touch();
    await open(clubAs('member'), { msgs: [mine(1)] });
    const lift = async (el: Element) => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })); await flush(); };
    ptr('pointerdown', textOf(1)); // pressed on the row, outside the sheet
    await vi.advanceTimersByTimeAsync(450);
    await flush();
    await lift($('#cb-sheet-list [data-act=delete]'));
    expect(app().querySelector('#cb-dlg-delete')).toBeNull();
    expect(sheet()!.open).toBe(true);
    ptr('pointerdown', $('#cb-sheet-list [data-act=delete]')); // a real tap on the item
    await lift($('#cb-sheet-list [data-act=delete]'));
    expect($<HTMLDialogElement>('#cb-dlg-delete').open).toBe(true);
    // Opened by ⋯ no finger is down, so a click with no press (assistive tech) works at once.
    $<HTMLDialogElement>('#cb-dlg-delete').close();
    await flush();
    await click(more(1));
    await lift($('#cb-sheet-list [data-act=delete]'));
    expect($<HTMLDialogElement>('#cb-dlg-delete').open).toBe(true);
  });

  test('phone: contextmenu opens the same sheet; Esc closes it; "select text" gives the row back its native menu until a tap elsewhere', async () => {
    touch();
    await open(clubAs('member'), { msgs: [mine(1), msg(2)] });
    expect(context(textOf(2)).defaultPrevented).toBe(true);
    await flush();
    expect(acts($('#cb-sheet-list'))).toEqual(['copy', 'select', 'report']);
    sheet()!.close(); // Esc / Android back: the browser closes the dialog and fires "close"
    await flush();
    expect(sheet()).toBeNull();
    expect(focused()).toBe(more(2));
    context(textOf(2));
    await flush();
    await click('#cb-sheet-list [data-act=select]');
    expect(sheet()).toBeNull();
    expect(row(2).classList.contains('is-selecting')).toBe(true);
    expect(String(window.getSelection())).toBe('tin 2');
    expect(context(textOf(2)).defaultPrevented).toBe(false);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await flush();
    expect(row(2).classList.contains('is-selecting')).toBe(false);
  });

  test('phone: ⋯ (keyboard / screen reader) focuses the first item; copy writes the decoded text; edit moves to the composer', async () => {
    touch();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    await open(clubAs('member'), { msgs: [msg(2, { text: 'a &lt;b&gt;' }), mine(3)] });
    await click(more(2));
    expect(focused().dataset.act).toBe('copy');
    await click(focused());
    expect(writeText).toHaveBeenCalledWith('a <b>');
    expect($('#cb-msg').textContent).toBe(t('clubs.copied'));
    expect(focused()).toBe(more(2));
    await click(more(3));
    await click('#cb-sheet-list [data-act=edit]');
    expect(sheet()).toBeNull();
    expect(input().value).toBe('tin 3');
    expect(focused()).toBe(input());
  });

  test('delete focuses Cancel; Cancel and a refusal return to ⋯; a deletion focuses the composer (also from the phone sheet)', async () => {
    let refuse = true;
    touch();
    await open(clubAs('member'), { msgs: [mine(1), mine(2)], reply: (c) => (c.method === 'DELETE' && refuse ? json({ error: 'no' }, 403) : undefined) });
    await click(more(1));
    await click('#cb-sheet-list [data-act=delete]');
    expect(focused().id).toBe('cb-dlg-delete-cancel');
    expect($('#cb-dlg-delete .cb-quote > div').textContent).toBe('Memtin 1');
    expect($<HTMLDialogElement>('#cb-dlg-delete').open).toBe(true);
    await click('#cb-dlg-delete-cancel');
    expect(focused()).toBe(more(1));
    await click(row(1).querySelector<HTMLElement>('[data-act=delete]')!);
    $<HTMLDialogElement>('#cb-dlg-delete').close(); // Esc / Android back
    await flush();
    expect(app().querySelector('#cb-dlg-delete')).toBeNull();
    expect(focused()).toBe(more(1));
    await click(row(1).querySelector<HTMLElement>('[data-act=delete]')!);
    await click('#cb-dlg-delete-ok');
    expect(focused()).toBe(more(1));
    refuse = false;
    await click(row(1).querySelector<HTMLElement>('[data-act=delete]')!);
    await click('#cb-dlg-delete-ok');
    expect($$('.cb-chat__msg').map((r) => r.dataset.id)).toEqual(['2']);
    expect(focused()).toBe(input());
  });

  test('report focuses the chosen reason; Cancel and a sent report return to ⋯', async () => {
    await open(clubAs('member'), { msgs: [msg(2)] });
    await click(more(2));
    await click(row(2).querySelector<HTMLElement>('.cb-menu [data-act=report]')!);
    expect(focused()).toBe($('#cb-report-form input:checked'));
    expect($('#cb-dlg-report').closest('.cl-hq')).not.toBeNull();
    for (const close of [() => $('#cb-dlg-report-cancel').click(), () => $('#cb-dlg-report-x').click(), () => $<HTMLDialogElement>('#cb-dlg-report').close()]) {
      close(); // the last one is Esc / Android back
      await flush();
      expect(app().querySelector('#cb-dlg-report')).toBeNull();
      expect(focused()).toBe(more(2));
      await click('[data-act=report]');
    }
    await click('#cb-dlg-report-cancel');
    await click('[data-act=report]');
    await submit('#cb-report-form');
    expect(app().querySelector('#cb-report-form')).toBeNull();
    expect(focused()).toBe(more(2));
  });
});

describe('commands and mentions', () => {
  test('"/" lists only the enabled commands this member may use; /ghim is staff-only', async () => {
    await open(clubAs('member'));
    await type('/');
    expect(hintNames()).toEqual(['/binhchon', '/lich', '/giaohuu']);
    expect(input().getAttribute('aria-expanded')).toBe('true');
    await open(clubAs('officer'));
    await type('/');
    expect(hintNames()).toEqual(['/binhchon', '/lich', '/giaohuu', '/ghim']);
    await type('/b');
    expect(hintNames()).toEqual(['/binhchon']);
    await open(clubAs('owner', { chat: { ...DEFAULTS, cmdChallenge: false, cmdPoll: false, cmdCalendar: false } }));
    await type('/');
    expect(hintNames()).toEqual(['/ghim']);
    for (const v of ['/ghim hello', 'hello /', '/help', '/trogiup', '/mute', '/duoi']) {
      await type(v);
      expect(app().querySelector('#cb-chat-hints'), v).toBeNull();
    }
    expect(app().querySelector('#cb-poll-new')).toBeNull();
  });

  test('a hint row has a tile, arguments, description and alias; arrows + Enter fill it without sending; Esc and blur close; IME keys pass', async () => {
    await open(clubAs('member'));
    await type('/b');
    const row = $('#cb-chat-hints [role=option]');
    expect(row.querySelector('.cl-hint__tile')!.firstElementChild).not.toBeNull();
    expect(row.querySelector('.cl-hint__args')!.textContent).toBe(t('clubs.cmd_poll_args'));
    expect(row.querySelector('.cl-hint__desc')!.textContent).toBe(t('clubs.cmd_poll'));
    expect(row.querySelector('.cl-hint__alias')!.textContent).toBe(`${t('clubs.cmd_alias')} /poll`);
    await type('/');
    expect((await key('Enter', { isComposing: true })).defaultPrevented).toBe(false);
    expect(input().value).toBe('/');
    await key('ArrowDown');
    expect($('#cb-chat-hints [aria-selected=true] b').textContent).toBe('/lich');
    expect(input().getAttribute('aria-activedescendant')).toBe('cb-hint-1');
    await key('Enter');
    expect(input().value).toBe('/lich ');
    expect(app().querySelector('#cb-chat-hints')).toBeNull();
    expect(writes()).toHaveLength(0);
    await type('/');
    await key('Escape');
    expect(app().querySelector('#cb-chat-hints')).toBeNull();
    await type('@');
    input().focus();
    input().blur();
    await flush();
    expect(app().querySelector('#cb-chat-hints')).toBeNull();
  });

  test('a fully typed "/lich" sends on Enter; a command that needs arguments only fills; /lich hint differs for staff', async () => {
    await open(clubAs('member'));
    await type('/l');
    expect($('.cl-hint__desc').textContent).toBe(t('clubs.cmd_calendar'));
    expect($('.cl-hint__args').textContent).toBe('');
    await type('/lich');
    expect((await key('Enter')).defaultPrevented).toBe(false);
    expect(app().querySelector('#cb-chat-hints')).toBeNull();
    await type('/binhchon');
    await key('Enter');
    expect(input().value).toBe('/binhchon');
    await type('/bi');
    await key('Enter');
    expect(input().value).toBe('/binhchon ');
    await open(clubAs('owner'));
    await type('/l');
    expect($('.cl-hint__desc').textContent).toBe(t('clubs.cmd_calendar_staff'));
    expect($('.cl-hint__args').textContent).toBe(t('clubs.cmd_calendar_args'));
  });

  test.each(['/trogiup', '/help'])('%s opens the popup without a request', async (word) => {
    await open(clubAs('member'));
    await type(word);
    await submit();
    expect(input().value).toBe('/');
    expect(hintNames()).toEqual(['/binhchon', '/lich', '/giaohuu']);
    expect(writes()).toHaveLength(0);
  });

  test('a removed command is posted, refused, and the text stays', async () => {
    await open(clubAs('member'), { reply: (c) => (c.method === 'POST' ? json({ code: 'CLUB_COMMAND_UNKNOWN' }, 400) : undefined) });
    await type('/duoi @mem');
    await submit();
    expect(writes()).toHaveLength(1);
    expect(input().value).toBe('/duoi @mem');
    expect(app().querySelector('#cb-msg a')).toBeNull();
  });

  test('a bare /lich opens the calendar with no chat post; staff /lich with an argument opens the sheet prefilled in Vietnam time', async () => {
    await open(clubAs('member'));
    await type('/lich');
    await submit();
    expect(location.hash).toBe('#ch=events');
    expect(writes()).toHaveLength(0);
    await open(clubAs('owner'));
    await type('/lich 25/12 20:00 Mới');
    await submit();
    expect(location.hash).toBe('#ch=events');
    expect(writes()).toHaveLength(0);
    expect($<HTMLInputElement>('#cb-event-title').value).toBe('Mới');
    expect($<HTMLInputElement>('#cb-event-date').value).toBe('2026-12-25');
    expect($<HTMLInputElement>('#cb-event-time').value).toBe('20:00');
  });

  const people = [
    mem('own', 'Own', 'owner'), mem('mem', 'Mem', 'member', { mine: true }), mem('anhld', 'Đức Anh', 'officer'), mem('maihoa92', 'Hoa Mai', 'member'), mem('nfd', 'Lê Hoà'.normalize('NFD'), 'member'),
  ];
  const names = () => hintNames().map((s) => s!.normalize('NFC'));
  test.each([
    ['@duc', ['Đức Anh'], ['Đức']], ['@Đức', ['Đức Anh'], ['Đức']], ['@anh', ['Đức Anh'], ['Anh']], ['@maih', ['Hoa Mai'], []], ['@hoa', ['Hoa Mai', 'Lê Hoà'], ['Hoa', 'Hoà']], ['@ow', ['Own'], ['Ow']],
  ])('%s matches display name or username, folded', async (q, expected, marked) => {
    await open(clubAs('member', { leaderboard: people }));
    await type(q);
    expect(names()).toEqual(expected);
    expect(texts('#cb-chat-hints mark').map((s) => s!.normalize('NFC'))).toEqual(marked);
  });

  test('mention rows show @username and role; click inserts, press does not; the listbox is labelled and counted', async () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this.id); };
    try {
      await open(clubAs('member', { leaderboard: people }));
      await type('hi @duc');
      const row = $('#cb-chat-hints [role=option]');
      expect(row.querySelector('.cl-hint__sub')!.textContent).toBe('@anhld');
      expect(row.querySelector('.cl-role')!.textContent).toBe(t('clubs.role_officer'));
      expect(row.querySelector('.cl-hint__av')).not.toBeNull();
      const press = new Event('pointerdown', { cancelable: true, bubbles: true });
      row.dispatchEvent(press);
      expect(press.defaultPrevented).toBe(true);
      await click(row);
      expect(input().value).toBe('hi @anhld ');
      await type('@');
      expect($('#cb-chat-hints').getAttribute('aria-label')).toBe(t('clubs.mention_list'));
      expect($('#cb-hint-count').textContent).toBe(t('clubs.hint_count', { n: 5 }));
      await key('ArrowUp');
      expect(scrolled.at(-1)).toBe('cb-hint-4');
      await type('/');
      expect($('#cb-chat-hints').getAttribute('aria-label')).toBe(t('clubs.cmd_list'));
    } finally { delete (Element.prototype as any).scrollIntoView; }
  });

  test('a group mention is inserted at the caret and keeps the rest of the draft', async () => {
    await open(clubAs('member'));
    await type('Chào @off hôm nay', 9);
    await click($$('#cb-chat-hints [role=option]').at(-1)!);
    expect(input().value).toBe('Chào @officers hôm nay');
  });

  test.each([['@aaa @bbb @ccc @ddd', false], ['@aaa @bbb @ccc @ddd @eee', true], ['@aaa @bbb @ccc @ddd @AAA @officers @all', false]])('mention cap note for "%s": %s', async (text, shown) => {
    await open(clubAs('member'));
    await type(text);
    expect(!!app().querySelector('#cb-mention-cap')).toBe(shown);
  });

  test('chat toggles reflect the club settings and are saved with the form', async () => {
    await open(clubAs('owner', { chat: { ...DEFAULTS, notifyAll: true } }), { hash: '#ch=settings' });
    const boxes = Object.fromEntries($$('#cb-chatset input[data-chat]').map((b) => [b.dataset.chat!, b as HTMLInputElement]));
    expect(Object.keys(boxes).sort()).toEqual(Object.keys(DEFAULTS).sort());
    expect([boxes.notifyAll!.checked, boxes.notifyPin!.checked, boxes.cmdPin!.checked]).toEqual([true, false, true]);
    await click(boxes.cmdPin!);
    await submit('#cb-form');
    expect(writes()[0]!.body.chatSettings).toEqual({ ...DEFAULTS, notifyAll: true, cmdPin: false });
  });
});

describe('polls', () => {
  const POLL = { options: ['20h', '21h &lt;tối&gt;'], counts: [1, 3], total: 4, myOption: null as number | null, closesAt: '2026-12-11T10:00:00.000Z', closed: false, canClose: false };
  const row = (poll: object, id = 7) => msg(id, { kind: 'poll', text: 'Mấy giờ &lt;?&gt;', poll });
  const opts = () => $$('.cb-poll__opt') as HTMLButtonElement[];

  test('a system row with server counts as bars and no voter names', async () => {
    await open(clubAs('member'), { msgs: [row(POLL)] });
    expect($('.cb-chat__msg--sys .cb-chat__sys-t').textContent).toContain(t('clubs.sys_poll', { name: 'Own' }));
    expect($('.cb-poll__q').textContent).toBe('Mấy giờ <?>');
    expect(texts('.cb-poll__label')).toEqual(['20h', '21h <tối>']);
    expect(texts('.cb-poll__n')).toEqual([t('clubs.poll_votes', { n: 1 }), t('clubs.poll_votes', { n: 3 })]);
    expect(opts().map((b) => b.style.getPropertyValue('--pct'))).toEqual(['25%', '75%']);
    expect(opts().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    expect($('.cb-poll').dataset.open).toBe('1');
    expect(texts('.cb-poll__link')).toEqual([t('clubs.poll_voters')]);
    expect(app().querySelector('.cb-poll [href]')).toBeNull();
  });

  test('a tap votes, a second tap takes it back; the card repaints from the server reply', async () => {
    await open(clubAs('member'), { msgs: [row(POLL)], reply: (c) => (c.url.endsWith('/vote') ? json({ poll: c.body.option === null ? POLL : { ...POLL, counts: [2, 3], total: 5, myOption: 0 } }) : undefined) });
    await click(opts()[0]!);
    expect(writes()[0]).toMatchObject({ url: '/api/clubs/caro/messages/7/vote', body: { option: 0 } });
    expect(opts()[0]!.getAttribute('aria-pressed')).toBe('true');
    expect(opts()[0]!.classList.contains('is-mine')).toBe(true);
    expect(texts('.cb-poll__n')[0]).toBe(t('clubs.poll_votes', { n: 2 }));
    await click(opts()[0]!);
    expect(writes()[1]!.body).toEqual({ option: null });
    expect(opts()[0]!.getAttribute('aria-pressed')).toBe('false');
  });

  test('closed: disabled and labelled; creator/staff close it after a confirm', async () => {
    await open(clubAs('member'), { msgs: [row({ ...POLL, closed: true })] });
    expect(opts().every((b) => b.disabled)).toBe(true);
    expect($('.cb-poll').dataset.open).toBe('0');
    expect(texts('.cb-poll__foot .cl-count')).toEqual([t('clubs.poll_total', { n: 4 }), t('clubs.poll_closed')]);
    mountConfirmHost();
    await open(clubAs('owner'), { msgs: [row({ ...POLL, canClose: true })], reply: (c) => (c.url.endsWith('/close') ? json({ poll: { ...POLL, closed: true } }) : undefined) });
    expect(texts('.cb-poll__link')).toEqual([t('clubs.poll_voters'), t('clubs.poll_close')]);
    ($$('.cb-poll__link')[1]!).click();
    await answerConfirm(flush);
    await flush();
    expect(writes()).toEqual([expect.objectContaining({ url: '/api/clubs/caro/messages/7/close', method: 'POST' })]);
    expect(opts().every((b) => b.disabled)).toBe(true);
  });

  test('the tick asks for open cards only and patches them in place', async () => {
    await open(clubAs('member'), {
      reply: (c) => {
        if (c.url.includes('after=')) return json({ messages: [], polls: { 7: { ...POLL, counts: [4, 3], total: 7 } } });
        if (c.url.includes('/messages')) return json({ messages: [row(POLL), row({ ...POLL, closed: true }, 8)] });
        return undefined;
      },
    });
    const before = $('.cb-poll');
    await tick();
    expect(calls.at(-1)!.url).toBe('/api/clubs/caro/messages?after=8&visible=7,8&polls=7');
    expect($('.cb-poll')).toBe(before);
    expect(texts('.cb-poll__n')[0]).toBe(t('clubs.poll_votes', { n: 4 }));
  });

  /** A card whose ticks are held: `answer()` releases the oldest one with the given state. `act` answers the writes. */
  async function heldTicks(act: (c: Call) => unknown, { poll = POLL as object, role = 'member', msgs = [row(poll)] } = {}) {
    const held: Array<(p: object) => void> = [];
    await open(clubAs(role), {
      reply: (c) => {
        if (c.method !== 'GET') return act(c);
        if (c.url.includes('polls=')) return new Promise((r) => { held.push((p) => r(json({ messages: [], polls: { 7: p } }))); });
        if (c.url.includes('/messages')) return json({ messages: msgs });
        return undefined;
      },
    });
    return async (p: object = poll) => { held.shift()!(p); await flush(); };
  }
  const VOTED = { ...POLL, counts: [2, 3], total: 5, myOption: 0 };
  const pressed = () => opts()[0]!.getAttribute('aria-pressed');

  test('#701: a tick reply that lands after my vote does not repaint the card with the older state', async () => {
    const answer = await heldTicks(() => json({ poll: VOTED }));
    await tick();
    await click(opts()[0]!);
    expect(pressed()).toBe('true');
    await answer();
    expect(pressed()).toBe('true');
    // A tick that leaves after the vote still brings other people's votes.
    await tick();
    await answer({ ...VOTED, counts: [2, 9], total: 11 });
    expect(texts('.cb-poll__n')[1]).toBe(t('clubs.poll_votes', { n: 9 }));
  });

  test('#701: a tick that left while my vote was unanswered does not repaint the card either', async () => {
    let answerVote!: () => void;
    const answer = await heldTicks(() => new Promise((r) => { answerVote = () => r(json({ poll: VOTED })); }));
    await click(opts()[0]!);
    await tick();
    answerVote();
    await flush();
    expect(pressed()).toBe('true');
    await answer();
    expect(pressed()).toBe('true');
  });

  test('#701: a tick that left before I closed the poll does not reopen it', async () => {
    mountConfirmHost();
    const poll = { ...POLL, canClose: true };
    const answer = await heldTicks(() => json({ poll: { ...poll, closed: true } }), { poll, role: 'owner' });
    await tick();
    ($$('.cb-poll__link')[1]!).click();
    await answerConfirm(flush);
    await flush();
    expect($('.cb-poll').dataset.open).toBe('0');
    await answer();
    expect($('.cb-poll').dataset.open).toBe('0');
    expect(opts().every((b) => b.disabled)).toBe(true);
  });

  test('#701: a refused vote does not freeze the card, even for a tick already on its way', async () => {
    const answer = await heldTicks(() => json({ code: 'CLUB_POLL_CLOSED', error: 'x' }, 409));
    await tick();
    await click(opts()[0]!);
    await answer({ ...POLL, counts: [4, 3], total: 7 });
    expect(texts('.cb-poll__n')[0]).toBe(t('clubs.poll_votes', { n: 4 }));
  });

  test('#701: an open poll past the 200 rows the tick lists as visible still updates after my vote', async () => {
    const msgs = [...Array.from({ length: 200 }, (_, i) => msg(i + 1)), row(POLL, 500)];
    await open(clubAs('member'), {
      msgs,
      reply: (c) => {
        if (c.method !== 'GET') return json({ poll: VOTED });
        if (c.url.includes('polls=')) return json({ messages: [], polls: { 500: { ...VOTED, counts: [2, 9], total: 11 } } });
        return undefined;
      },
    });
    await click(opts()[0]!);
    await tick();
    expect(texts('.cb-poll__n')[1]).toBe(t('clubs.poll_votes', { n: 9 }));
  });

  test('the sheet previews a real card (all disabled), grows to six options, and a server error is shown', async () => {
    await open(clubAs('member'), { reply: (c) => (c.url.endsWith('/polls') ? json({ code: 'CLUB_POLL_LIMIT', error: 'Đã đủ 3' }, 409) : undefined) });
    await click('#cb-poll-new');
    await fill('#cb-question', 'Mấy giờ <?>');
    await fill('#cb-poll-form input[aria-label$=" 1"]', '20h');
    expect($('#cb-poll-preview .cb-poll__q').textContent).toBe('Mấy giờ <?>');
    expect(texts('#cb-poll-preview .cb-poll__label')).toEqual(['20h']);
    expect($$('#cb-poll-preview button').every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    for (let i = 0; i < 4; i += 1) await click('#cb-add-option');
    expect($$('#cb-poll-form input[aria-label]')).toHaveLength(6);
    expect(app().querySelector('#cb-add-option')).toBeNull();
    for (let i = 1; i < 6; i += 1) await fill(`#cb-poll-form input[aria-label$=" ${i + 1}"]`, `${20 + i}h`);
    await submit('#cb-poll-form');
    expect($('#cb-msg').textContent).toBe(t('clubs.err_CLUB_POLL_LIMIT') === 'clubs.err_CLUB_POLL_LIMIT' ? 'Đã đủ 3' : t('clubs.err_CLUB_POLL_LIMIT'));
    expect($('#cb-poll-form')).not.toBeNull();
  });

  test('#700: "/binhchon Q | A | B" opens the sheet with the question and options split', async () => {
    await open(clubAs('member'));
    await type('/binhchon Q | A | B');
    await submit();
    expect($<HTMLInputElement>('#cb-question').value).toBe('Q');
    expect($$('#cb-poll-form input[aria-label]').map((i) => (i as HTMLInputElement).value)).toEqual(['A', 'B']);
  });
});

describe('#700 poll sheet editing and validation (v1 B479)', () => {
  const opts = () => $$('#cb-poll-form input[aria-label]') as HTMLInputElement[];
  const values = () => opts().map((i) => i.value);
  const btn = (row: number, move: string) => $$('.cb-opt')[row]!.querySelector<HTMLButtonElement>(`[data-move="${move}"]`)!;
  const disabled = (move: string) => opts().map((_, i) => btn(i, move).disabled);
  const errs = () => texts('#cb-options .cb-opt__err'); // the question error shares the class
  const summary = () => $('#cb-poll-summary');
  const links = () => $$('#cb-poll-summary a');
  const polls = () => writes().filter((c) => c.url.endsWith('/polls'));
  const publish = () => submit('#cb-poll-form');
  const sheet = async (reply?: Reply) => { await open(clubAs('member'), { reply }); await click('#cb-poll-new'); };
  const fillAll = async (q: string, ...o: string[]) => {
    await fill('#cb-question', q);
    for (const [i, v] of o.entries()) {
      if (!opts()[i]) await click('#cb-add-option');
      await fill(`#cb-opt-${i}`, v);
    }
  };
  const enter = async (i: number, init: KeyboardEventInit = {}) => {
    const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
    opts()[i]!.dispatchEvent(ev);
    await flush();
    return ev;
  };

  test.each([
    ['/binhchon  Ăn   gì ', 'Ăn gì', ['', '']],
    ['/binhchon Q | | A |  ', 'Q', ['A', '']],
    ['/binhchon | A | B', '', ['A', 'B']],
    ['/binhchon', '', ['', '']],
    ['/poll Q|a|b|c', 'Q', ['a', 'b', 'c']],
  ])('slash form %j fills the sheet and posts nothing', async (text, question, options) => {
    await open(clubAs('member'));
    await type(text);
    await submit();
    expect($<HTMLInputElement>('#cb-question').value).toBe(question);
    expect(values()).toEqual(options);
    expect(document.activeElement).toBe($('#cb-question'));
    expect(writes()).toEqual([]);
  });

  test('a slash form past the limits keeps every part and flags it at once', async () => {
    await open(clubAs('member'));
    await type(`/binhchon Q | ${'a'.repeat(51)} | b | c | d | e | f | g`);
    await submit();
    expect(values()).toEqual(['a'.repeat(51), 'b', 'c', 'd', 'e', 'f', 'g']);
    expect(errs()[0]).toBe(t('clubs.poll_err_long_option', { max: 50 }));
    expect(errs()[6]).toBe(t('clubs.poll_err_too_many', { max: 6 }));
    expect(btn(6, 'remove').disabled).toBe(false);
    await fill('#cb-question', 'q'.repeat(141));
    expect($('#cb-question-err').textContent).toBe(t('clubs.poll_err_long_question', { max: 140 }));
  });

  test('a seventh option blocks the publish until it is removed', async () => {
    await open(clubAs('member'));
    await type('/binhchon Q | 1 | 2 | 3 | 4 | 5 | 6 | 7');
    await submit();
    await publish();
    expect(polls()).toEqual([]);
    expect(document.activeElement).toBe(opts()[6]);
    await click(btn(6, 'remove'));
    await publish();
    expect(polls().map((c) => c.body.options)).toEqual([['1', '2', '3', '4', '5', '6']]);
  });

  test('options reorder and remove by button; the ends and the two-option floor are disabled; focus follows', async () => {
    await sheet();
    expect(disabled('up')).toEqual([true, false]);
    expect(disabled('down')).toEqual([false, true]);
    expect(disabled('remove')).toEqual([true, true]);
    await fillAll('Q', 'A', 'B', 'C');
    expect(disabled('remove')).toEqual([false, false, false]);
    expect(btn(0, 'up').getAttribute('aria-label')).toBe(t('clubs.move_up'));
    expect(btn(0, 'down').getAttribute('aria-label')).toBe(t('clubs.move_down'));
    expect(btn(0, 'remove').getAttribute('aria-label')).toBe(t('clubs.remove_option'));
    await click(btn(2, 'up'));
    expect(values()).toEqual(['A', 'C', 'B']);
    expect(document.activeElement).toBe(btn(1, 'up'));
    await click(btn(1, 'up'));
    expect(values()).toEqual(['C', 'A', 'B']);
    expect(document.activeElement).toBe(opts()[0]); // "up" is disabled at the top
    await click(btn(0, 'down'));
    expect(values()).toEqual(['A', 'C', 'B']);
    expect(document.activeElement).toBe(btn(1, 'down'));
    await click(btn(1, 'down'));
    expect(values()).toEqual(['A', 'B', 'C']);
    expect(document.activeElement).toBe(opts()[2]);
    expect(texts('.cb-opt__n')).toEqual(['1', '2', '3']);
    await click(btn(1, 'remove'));
    expect(values()).toEqual(['A', 'C']);
    expect(document.activeElement).toBe(opts()[1]); // the row that moved up
    expect(disabled('remove')).toEqual([true, true]);
    await click('#cb-add-option');
    expect(document.activeElement).toBe(opts()[2]);
    await click(btn(2, 'remove'));
    expect(document.activeElement).toBe(opts()[1]); // the last row gone: the one before
  });

  test('Enter in an option moves on or adds one, and never submits', async () => {
    await sheet();
    expect((await enter(0)).defaultPrevented).toBe(true);
    expect(opts()).toHaveLength(2);
    expect(document.activeElement).toBe(opts()[1]);
    await enter(1);
    expect(opts()).toHaveLength(3);
    expect(document.activeElement).toBe(opts()[2]);
    expect((await enter(2, { isComposing: true })).defaultPrevented).toBe(false); // IME commit is not ours
    expect(opts()).toHaveLength(3);
    for (let i = 2; i < 5; i += 1) await enter(i);
    expect((await enter(5)).defaultPrevented).toBe(true);
    expect(opts()).toHaveLength(6);
    expect(polls()).toEqual([]);
  });

  test('a failed submit marks each field, links them in a summary and focuses the first', async () => {
    await sheet();
    expect(summary().hidden).toBe(true);
    expect(errs()).toEqual(['', '']);
    expect($<HTMLFormElement>('#cb-poll-form').noValidate).toBe(true);
    await publish();
    expect(polls()).toEqual([]);
    expect(summary().hidden).toBe(false);
    expect(summary().getAttribute('role')).toBe('alert');
    expect(summary().textContent).toContain(t('clubs.poll_err_summary', { n: 3 }));
    expect(links().map((a) => a.textContent)).toEqual([t('clubs.poll_err_ref_question'), t('clubs.poll_err_ref_option', { n: 1 }), t('clubs.poll_err_ref_option', { n: 2 })]);
    expect($('#cb-question-err').textContent).toBe(t('clubs.poll_err_usage_question', { max: 140 }));
    expect($('#cb-question').getAttribute('aria-describedby')).toBe('cb-question-err');
    expect(errs()).toEqual([t('clubs.poll_err_usage_option'), t('clubs.poll_err_usage_option')]);
    expect(opts()[0]!.getAttribute('aria-describedby')).toBe($$('#cb-options .cb-opt__err')[0]!.id);
    expect(opts()[0]!.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe($('#cb-question'));
    await click(links()[2]!);
    expect(document.activeElement).toBe(opts()[1]);
    await fill('#cb-question', 'Q');
    await publish();
    expect(document.activeElement).toBe(opts()[0]); // a second attempt focuses the first field still wrong
    await fillAll('Q', 'A', 'B');
    expect(summary().hidden).toBe(true);
    expect(opts()[0]!.hasAttribute('aria-describedby')).toBe(false);
    expect($('#cb-question').getAttribute('aria-invalid')).toBe('false');
  });

  test('a duplicate (folded like the server) shows while typing and marks both rows', async () => {
    await sheet();
    await fillAll('Q', 'Tự do', 'x', ' tự DO ');
    expect(opts().map((i) => i.getAttribute('aria-invalid'))).toEqual(['true', 'false', 'true']);
    expect(errs()).toEqual(['', '', t('clubs.poll_err_duplicate', { n: 1 })]);
    await fill('#cb-opt-2', 'Tu do'); // diacritics are not stripped
    expect(errs()).toEqual(['', '', '']);
  });

  test('the client blocks exactly what server validatePoll refuses', async () => {
    const { validatePoll } = await import('../../server/managers/ClubChatCommands.js' as string);
    const cases = [['Q', 'A', 'B'], ['', 'A', 'B'], ['  ', 'A', 'B'], ['Q', 'A', ' '], ['Q', 'A', ' a'], ['Q', 'Đỏ', 'đỎ'], ['Q', 'a  b', 'a b'],
      ['Q', 'a'.repeat(50), 'B'], ['Q', 'a'.repeat(51), 'B'], ['q'.repeat(140), 'A', 'B'], ['q'.repeat(141), 'A', 'B'], ['Q', '1', '2', '3', '4', '5', '6']];
    for (const [q = '', ...o] of cases) {
      await sheet();
      await fillAll(q, ...o);
      await publish();
      expect([q, o, polls().length]).toEqual([q, o, validatePoll(q, o).error ? 0 : 1]);
    }
  });

  test('question, option and list counters follow the inputs', async () => {
    await sheet();
    expect([$('#cb-question-n').textContent, $('#cb-options-n').textContent]).toEqual(['0/140', '2/6']);
    await fillAll('Mấy giờ', '20h', '21h', '22h');
    expect([$('#cb-question-n').textContent, $('#cb-options-n').textContent]).toEqual(['7/140', '3/6']);
    expect(texts('.cb-opt__count')).toEqual(['3/50', '3/50', '3/50']);
  });

  test('the server error also lands in the sheet and clears on the next edit', async () => {
    await sheet((c) => (c.url.endsWith('/polls') ? json({ code: 'CLUB_POLL_LIMIT', error: 'Đã đủ 3' }, 409) : undefined));
    await fillAll('Q', 'A', 'B');
    await publish();
    expect(summary().hidden).toBe(false);
    expect(summary().textContent).toBe($('#cb-msg').textContent);
    expect(summary().textContent).not.toBe('');
    await fill('#cb-opt-0', 'C');
    expect(summary().hidden).toBe(true);
  });

  test('it is a modal dialog: a publish goes once and closes it, Cancel and close return focus to the opener', async () => {
    let answer = () => {};
    await sheet((c) => (c.url.endsWith('/polls') ? new Promise((r) => { answer = () => r(json({})); }) : undefined));
    expect($('#cb-poll-form').closest('dialog')!.hasAttribute('open')).toBe(true);
    await fillAll('Q', ' A ', 'B');
    await publish();
    await publish(); // still in flight
    expect(polls().map((c) => c.body)).toEqual([{ question: 'Q', options: [' A ', 'B'] }]);
    answer();
    await flush();
    expect(app().querySelector('#cb-poll-form')).toBeNull();
    expect(document.activeElement).toBe($('#cb-poll-new'));
    for (const close of ['#cb-poll-cancel', '#cb-poll-x']) {
      await click('#cb-poll-new');
      expect(values()).toEqual(['', '']); // a fresh sheet each time
      await click(close);
      expect(app().querySelector('#cb-poll-form')).toBeNull();
      expect(document.activeElement).toBe($('#cb-poll-new'));
    }
    await type('/binhchon Q | A | B');
    await submit();
    await click('#cb-poll-cancel');
    expect(document.activeElement).toBe(input());
  });
});

describe('unread dot', () => {
  const dot = () => app().querySelector('#cb-chat-unread');
  const newer = (list: unknown[], club = clubAs('member')): [ReturnType<typeof clubAs>, { hash: string; reply: Reply }] =>
    [club, { hash: '#ch=events', reply: (c) => (c.url.includes('/messages') ? json({ messages: list }) : undefined) }];

  test('away from the chat it asks only after the cursor; my own messages never light it', async () => {
    localStorage.setItem('gvn_club_seen_caro', '4');
    const list = [msg(5, { mine: true })];
    await open(...newer(list));
    await tick();
    expect(calls.at(-1)!.url).toBe('/api/clubs/caro/messages?after=0');
    expect(dot()).toBeNull();
    list.push(msg(6));
    await tick();
    expect(calls.at(-1)!.url).toBe('/api/clubs/caro/messages?after=5');
    expect(dot()).not.toBeNull();
    await click('#cb-ch-chat');
    expect(dot()).toBeNull();
    expect($$('.cb-chat__msg')).toHaveLength(2);
  });

  test('a first visit records the baseline even for an empty chat', async () => {
    await open(...newer([msg(1)]));
    expect(localStorage.getItem('gvn_club_seen_caro')).toBe('0');
    await tick();
    expect(dot()).not.toBeNull();
  });

  test('off in settings, or for a visitor: no poll and no dot', async () => {
    localStorage.setItem('gvn_club_seen_caro', '1');
    for (const club of [clubAs('member', { chat: { ...DEFAULTS, unreadDot: false } }), clubAs(null)]) {
      await open(...newer([msg(9)], club));
      await tick();
      await tick();
      expect(calls.some((c) => c.url.includes('/messages'))).toBe(false);
      expect(dot()).toBeNull();
    }
  });
});

describe('club css', () => {
  const club = () => raw('src/shared/css/club.css');
  test('every colour swatch is painted and opts out of forced colours', async () => {
    await open(clubAs('owner'), { hash: '#ch=settings' });
    const platform = raw('src/shared/css/platform.css');
    const keys = $$('#cb-colors .pswatch').map((b) => [...b.classList].find((c) => c.startsWith('pav--c-'))!);
    expect(keys.length).toBeGreaterThanOrEqual(8);
    for (const k of keys) expect(platform).toMatch(new RegExp(`\\.pswatch\\.${k}\\b[^{]*\\{[^}]*background-color: var\\(--club-`));
    expect(platform).toMatch(/\.pswatch \{[^}]*forced-color-adjust: none/);
  });
  test('layout: members pane drops at 1180px; phone keeps a short banner, ends at the tab bar, fills its column, stacks member rows', () => {
    const css = club();
    expect(css).toMatch(/@media \(max-width: 1180px\) \{[^@]*\.cl-mem \{ display: none; \}/);
    const phone = css.slice(css.indexOf('@media (max-width: 860px)'));
    expect(phone).toMatch(/\.cl-banner \{ height: 72px; \}/);
    expect(phone).toMatch(/body\.pshell\.cl-body \{ padding-bottom: 0; \}/);
    expect(phone).toMatch(/height: calc\(100dvh - var\(--cl-nav-h\) - var\(--ptabbar-h\) - env\(safe-area-inset-bottom\)\)/);
    expect(phone).toMatch(/#cb-members-body tr \{ display: grid;/);
    expect(phone).toMatch(/#cb-members-body td:nth-child\(3\) \{ grid-column: 1 \/ -1; display: flex; flex-wrap: wrap;/);
    expect(css.slice(css.indexOf('@media (max-width: 860px) {\n  body.pshell.cl-body'))).toMatch(/\.cl-mid \{ flex: 1;/);
  });
  test('controls: tonal buttons, shared field height, filter bar, motion without layout properties and off on reduced motion', () => {
    const css = club();
    expect(css).toMatch(/\.cl-filter \{[^}]*display: flex/);
    expect(css).toMatch(/\.cl-filter \.psearch \{[^}]*min-height: 44px/);
    expect(css).toMatch(/\.cl-hq \.pbtn \{[^}]*box-shadow: none/);
    expect(css).toMatch(/\.cl-hq \.pbtn:hover:not\(:disabled\) \{ opacity: 1;/);
    expect(css).toMatch(/:is\(\.pform__row, \.cb-inline, \.cl-filter__bulk\) > \.pbtn \{ min-height: var\(--ctl-h-md\); \}/);
    expect(css).not.toMatch(/transition:\s*all/);
    expect(css).toMatch(/@property --pct/);
    expect(css).toMatch(/@starting-style \{ dialog\.cl-editor\[open\]/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.cl-hq \*, \.cl-hq \*::before, \.cl-hq \*::after \{ animation: none !important; transition: none !important; \}/);
    for (const [, body] of css.matchAll(/@keyframes [\w-]+ \{([^}]*\})/g)) expect(body).not.toMatch(/\b(width|height|top|left|margin)\s*:/);
  });
});
