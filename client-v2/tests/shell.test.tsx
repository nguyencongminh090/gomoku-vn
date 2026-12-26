/** #589: the server's static shell is App's first render — Preact keeps its nodes instead of replacing them. */
import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import vi_ from 'virtual:i18n/vi';
import en_ from 'virtual:i18n/en';
import { OWN } from '../src/texts';
import * as shellMod from '../../server/v2/shell.js';

const session = vi.hoisted(() => ({ user: null as null | { userId: string; displayName: string; isGuest: boolean }, offline: false }));
vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: { getUser: () => session.user, setUser() {}, hasBelievedSession: () => false, logout: async () => true },
    // offline: connect() gives up quietly, for the signed-in pages that open a socket on mount (#704)
    SocketClient: { shared: () => { if (session.offline) return { socket: null }; throw new Error('no socket'); } },
  };
});

const { me } = await import('../src/socket');
const { captureSeed } = await import('../src/seed');
const { shellHtml, SHELL_KEYS } = ((shellMod as any).default ?? shellMod) as { shellHtml: (n: string, l: string, t: object, app?: string, signedIn?: boolean, summary?: object | null) => string; SHELL_KEYS: string[] };
const { App, preloadPage } = await import('../src/app');
const { navigate } = await import('../src/router');
const { setLang } = await import('../src/i18n');

const text = (l: 'vi' | 'en') => {
  const all: Record<string, string> = { ...(l === 'vi' ? vi_ : en_), ...OWN[l] };
  return Object.fromEntries(SHELL_KEYS.map((k) => [k, all[k]]));
};

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {});
  vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}) as any); // rankings data never arrives
});
afterEach(() => {
  render(null, document.getElementById('app')!);
  vi.restoreAllMocks();
});

test.each([
  ['rankings', '/rankings', 'vi'], ['rankings', '/rankings', 'en'], ['login', '/login', 'en'], ['lab', '/lab', 'vi'], // home: #623 tests below
  ['settings', '/settings', 'vi'], ['settings', '/settings', 'en'], ['social', '/social', 'vi'],
  ['replay', '/replay/g1', 'vi'], ['replay', '/replay/g1', 'en'],
  ['puzzles', '/puzzles', 'vi'], ['puzzles', '/puzzles', 'en'],
  ['puzzles_mine', '/puzzles/mine', 'vi'], ['puzzles_editor', '/puzzles/new', 'en'],
] as const)('%s (%s, %s): nav, links and heading are the same nodes after render', async (name, path, l) => {
  document.body.innerHTML = `<div id="app">${shellHtml(name, l, text(l))}</div>`;
  const app = document.getElementById('app')!;
  const before = { nav: app.querySelector('header'), tabbar: app.querySelector('.ptabbar'), links: [...app.querySelectorAll('.pnav__links a, .ptabbar a')], h1: app.querySelector('h1'), banner: app.firstElementChild };
  const h1Text = before.h1?.textContent;
  const litBefore = before.links.filter((a) => a.classList.contains('is-active')).map((a) => a.textContent); // text now: the nodes are reused and mutated by render
  navigate(path, { replace: true });
  await Promise.all([setLang(l), preloadPage(name)]);

  render(<App />, app);

  expect(app.firstElementChild).toBe(before.banner);
  expect(app.querySelector('header')).toBe(before.nav);
  expect(app.querySelector('.ptabbar')).toBe(before.tabbar);
  expect([...app.querySelectorAll('.pnav__links a, .ptabbar a')]).toEqual(before.links);
  expect(app.querySelector('h1')).toBe(before.h1);
  expect(app.querySelector('h1')!.textContent).toBe(h1Text);
  expect(app.querySelector('[aria-busy]')).toBeNull(); // no Suspense fallback
  const lit = (root: ParentNode) => [...root.querySelectorAll('.pnav__links a.is-active, .ptabbar a.is-active')].map((a) => a.textContent);
  expect(lit(app)).toEqual(name === 'login' ? [] : litBefore);
});

test.each([['/v2', '/v2/rankings'], ['', '/rankings']] as const)('#599: shell links under app base "%s" are the links App renders', async (base, at) => {
  history.replaceState(null, '', at);
  document.body.innerHTML = `<div id="app">${(shellHtml as any)('rankings', 'vi', text('vi'), base)}</div>`;
  const app = document.getElementById('app')!;
  const hrefs = () => [...app.querySelectorAll('.pnav__links a')].map((a) => a.getAttribute('href'));
  const before = hrefs();
  expect(before).toContain(`${base}/rankings`);
  await Promise.all([setLang('vi'), preloadPage('rankings')]);
  render(<App />, app);
  expect(hrefs().slice(0, before.length)).toEqual(before);
});

test('#625: first render removes unmatched shell roots and keeps the heading', async () => {
  document.body.innerHTML = `<div id="app">${shellHtml('lab', 'vi', text('vi'))}<aside>stale</aside>tail</div>`;
  const app = document.getElementById('app')!;
  const heading = app.querySelector('h1')!;
  navigate('/lab', { replace: true });
  await Promise.all([setLang('vi'), preloadPage('lab')]);
  render(<App />, app);
  expect(app.querySelector('h1')).toBe(heading);
  expect(app.textContent).not.toContain('stale');
  expect(app.textContent).not.toContain('tail');
});

const homeShell = (l: 'vi' | 'en', signedIn: boolean) => {
  document.body.innerHTML = `<div id="app">${(shellHtml as any)('home', l, text(l), '', signedIn)}</div>`;
  return document.getElementById('app')!;
};
const LANDING = '#public-landing, #public-landing *';

// Phones (no matchMedia here = phone). #724: the server's h1 is the desktop banner's, so the intro title is an h2 in the
// shell and the phone's render makes it the h1 (below the fold); every other landing node is kept.
test.each(['vi', 'en'] as const)('#602: signed-out home shell is the landing App renders, node for node (%s)', async (l) => {
  const app = homeShell(l, false);
  const title = l === 'vi' ? vi_['landing.title'] : en_['landing.title'];
  const kept = () => [...app.querySelectorAll(LANDING)].filter((e) => !e.classList.contains('lp-title'));
  const before = kept();
  const words = app.querySelector('#public-landing')!.textContent;
  const signIn = () => app.querySelector('#public-landing a')!.getAttribute('href');
  const photo = app.querySelector('.hq-main'); // #606: the node that painted the hero is kept
  history.replaceState(null, '', l === 'en' ? '/en/' : '/');
  const href = signIn();
  expect(app.querySelector('h1')!.id).toBe('hs-h1');
  expect(app.querySelector('h2.lp-title')!.textContent).toBe(title);
  navigate('/', { replace: true }); // keeps the /en prefix set above
  await Promise.all([setLang(l), preloadPage('home')]);
  render(<App />, app);
  expect([...app.querySelectorAll('h1')].map((h) => [h.id, h.textContent])).toEqual([['pland-title', title]]);
  const after = kept();
  expect(after).toHaveLength(before.length);
  after.forEach((el, i) => expect(el).toBe(before[i]));
  expect(signIn()).toBe(href);
  expect(app.querySelector('#public-landing')!.textContent).toBe(words);
  expect(app.querySelector('.hq-main')).toBe(photo);
  expect(app.querySelectorAll('h1')).toHaveLength(1);
  const pre = l === 'en' ? '/en' : '';
  expect([...app.querySelectorAll('.lp-guides a')].map((a) => a.getAttribute('href')))
    .toEqual([`${pre}/rules`, `${pre}/guides/caro-rules`, `${pre}/guides/renju`, `${pre}/guides/wall-portal`]);
});

test.each(['vi', 'en'] as const)('#724: desktop keeps every node of the server page: banner, panels, intro frame (%s)', async (l) => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: /min-width: 861px/.test(q), addEventListener() {}, removeEventListener() {} }));
  try {
    const app = homeShell(l, false);
    // The puzzle drawing and the live rows arrive with the script, inside the empty .hs-spec boxes.
    const own = () => [...app.querySelectorAll('.hs, .hs *')].filter((e) => !e.parentElement!.closest('.hs-spec'));
    const before = { own: own(), nav: app.querySelector('header'), main: app.querySelector('main.lobby'), intro: app.querySelector('#public-landing') };
    const words = before.own.map((e) => (e.matches('.hs-spec, .hs-spec *') || e.querySelector('.hs-spec') ? '' : e.textContent));
    const links = () => [...app.querySelectorAll('.hs a')].map((a) => a.getAttribute('href'));
    history.replaceState(null, '', l === 'en' ? '/en/' : '/');
    const hrefs = links();
    expect(before.own.length).toBeGreaterThan(50);
    expect(app.querySelectorAll('h1')).toHaveLength(1);
    navigate('/', { replace: true });
    await Promise.all([setLang(l), preloadPage('home')]);
    render(<App />, app);
    const after = own();
    expect(after).toHaveLength(before.own.length);
    after.forEach((el, i) => expect(el).toBe(before.own[i]));
    expect(after.map((e) => (e.matches('.hs-spec, .hs-spec *') || e.querySelector('.hs-spec') ? '' : e.textContent))).toEqual(words);
    expect(links()).toEqual(hrefs);
    expect(app.querySelector('header')).toBe(before.nav);
    expect(app.querySelector('main.lobby')).toBe(before.main);
    expect(app.querySelector('#public-landing')).toBe(before.intro);
    expect(app.querySelectorAll('#public-landing')).toHaveLength(1);
    expect(app.querySelector('#screen-home')).toBeNull();
    expect([...app.querySelectorAll('h1')].map((e) => [e.id, e.textContent])).toEqual([['hs-h1', l === 'vi' ? 'Cộng đồng cờ Caro trực tuyến' : 'The online Gomoku community']]);
  } finally { vi.unstubAllGlobals(); }
});

test.each([true, false])('#602/#625: signed-in App keeps the home frame and drops any intro (shell signed in: %s)', async (signedIn) => {
  session.user = me.value = { userId: 'u1', displayName: 'Ana', isGuest: false };
  try {
    const app = homeShell('vi', signedIn);
    expect(app.querySelectorAll('[data-testid=public-landing]')).toHaveLength(signedIn ? 0 : 1);
    const main = app.querySelector('main.lobby')!;
    expect(main).not.toBeNull();
    navigate('/', { replace: true });
    await Promise.all([setLang('vi'), preloadPage('home')]);
    render(<App />, app);
    expect(app.querySelector('main.lobby')).toBe(main);
    expect(app.querySelector('#public-landing')).toBeNull();
  } finally { session.user = me.value = null; }
});

test('#614: the opened page keeps the server title; client navigation retitles static routes', async () => {
  document.body.innerHTML = '<div id="app"></div>';
  document.title = 'Server title';
  navigate('/lab', { replace: true });
  await Promise.all([setLang('vi'), preloadPage('lab'), preloadPage('rankings'), preloadPage('puzzles')]);
  render(<App />, document.getElementById('app')!);
  await new Promise((r) => setTimeout(r, 50));
  expect(document.title).toBe('Server title');
  navigate('/rankings');
  await vi.waitFor(() => expect(document.title).toBe(vi_['rankings.title']));
  navigate('/puzzles');
  await vi.waitFor(() => expect(document.title).toBe(vi_['puzzles.title']));
  navigate('/lab'); // no title of its own: the site name, not the previous page's
  await vi.waitFor(() => expect(document.title).toBe('Play3CR'));
});

// #672, v1 page-title-server-meta: switching language retitled the page at once (the login page has that switch).
test('#704: a language switch retitles the page it happens on', async () => {
  document.body.innerHTML = '<div id="app"></div>';
  navigate('/lab', { replace: true });
  await Promise.all([setLang('vi'), preloadPage('lab'), preloadPage('rankings')]);
  render(<App />, document.getElementById('app')!);
  navigate('/rankings');
  await vi.waitFor(() => expect(document.title).toBe(vi_['rankings.title']));
  try {
    await setLang('en');
    await vi.waitFor(() => expect(document.title).toBe((en_ as Record<string, string>)['rankings.title']), { timeout: 300 });
  } finally { await setLang('vi'); }
});

/** Opens `path` as the document's own page (server title in place), waits, then switches to English and lets effects run. */
async function openThenSwitch(path: string, page: Parameters<typeof preloadPage>[0]) {
  document.body.innerHTML = '<div id="app"></div>';
  navigate(path, { replace: true });
  await Promise.all([setLang('vi'), preloadPage(page)]);
  document.title = 'Server title';
  render(<App />, document.getElementById('app')!);
  await new Promise((r) => setTimeout(r, 50));
  expect(document.title).toBe('Server title'); // #614: no switch, no change
  await setLang('en');
  await new Promise((r) => setTimeout(r, 100));
}

test.each([
  ['rankings', '/rankings', (en_ as Record<string, string>)['rankings.title']],
  ['login', '/login', (en_ as Record<string, string>)['login.title']],
  ['settings', '/settings', 'Play3CR'], // no title key: the server's was in the old language
  ['tournament-match', '/tournament-match?tournamentId=t1&pairingId=p1', 'Play3CR'], // the same; its ⚙ switches language
] as const)('#704: the opened %s page is retitled by a language switch', async (name, path, title) => {
  if (name === 'settings' || name === 'tournament-match') { session.user = me.value = { userId: 'u1', displayName: 'Ana', isGuest: false }; session.offline = true; } // signed out, it redirects
  try {
    await openThenSwitch(path, name);
    expect(document.title).toBe(title);
  } finally { session.user = me.value = null; session.offline = false; await setLang('vi'); }
});

test.each([
  ['room', '/room?id=r1'], ['tournament', '/tournament?id=t1'],
  ['club', '/c/abc'], ['profile', '/u/ana'], ['replay', '/replay/g1'], ['puzzles_play', '/puzzle/p1'],
] as const)('#704: a language switch leaves the %s title alone', async (name, path) => {
  session.user = me.value = { userId: 'u1', displayName: 'Ana', isGuest: false }; // else room routes show Login
  session.offline = true;
  try {
    await openThenSwitch(path, name);
    expect(document.title).toBe('Server title');
  } finally { session.user = me.value = null; session.offline = false; await setLang('vi'); }
});

test.each([
  ['profile', '/u/ana', 'vi'], ['profile', '/u/ana', 'en'], ['puzzles_play', '/puzzle/p1', 'vi'], ['tournament', '/tournament?id=t1', 'en'],
] as const)('#615: %s summary (%s, %s) is still there, node for node, while the data loads', async (name, path, l) => {
  history.replaceState(null, '', l === 'en' ? `/en${path}` : path);
  document.body.innerHTML = `<div id="app">${shellHtml(name, l, text(l), '', false, { path, title: 'A <b> $& name', text: 'Summary line' })}</div>`;
  const app = document.getElementById('app')!;
  const before = [...app.querySelectorAll('.seed, .seed *')];
  captureSeed();
  navigate(path, { replace: true });
  await Promise.all([setLang(l), preloadPage(name)]);
  render(<App />, app);
  const after = [...app.querySelectorAll('.seed, .seed *')];
  expect(after).toHaveLength(before.length);
  after.forEach((el, i) => expect(el).toBe(before[i]));
  expect(app.querySelector('h1')!.textContent).toBe('A <b> $& name');
  expect(app.querySelector('.lang-alt')).toBeNull();
});

test('#615: the signed-out landing keeps the link to /en/', () => {
  document.body.innerHTML = `<div id="app">${shellHtml('home', 'vi', text('vi'), '')}</div>`;
  expect(document.querySelector('.lang-alt a')!.getAttribute('href')).toBe('/en/');
});

test.each([['clubs', '/clubs'], ['rankings', '/rankings'], ['puzzles', '/puzzles']] as const)('%s: no stray other-language link; the shell heading survives render', async (name, path) => {
  history.replaceState(null, '', path);
  document.body.innerHTML = `<div id="app">${shellHtml(name, 'vi', text('vi'), '')}</div>`;
  const app = document.getElementById('app')!;
  const h1 = app.querySelector('h1');
  const words = h1!.textContent;
  expect(app.querySelector('.lang-alt')).toBeNull();
  navigate(path, { replace: true });
  await Promise.all([setLang('vi'), preloadPage(name)]);
  render(<App />, app);
  expect(app.querySelector('h1')).toBe(h1);
  expect(h1!.textContent).toBe(words);
  expect(app.querySelector('.lang-alt')).toBeNull();
});

test('#641: only the signed-in member’s canonical profile keeps the mobile Me link active', async () => {
  const { activeTab, myChip } = await import('../src/nav');
  const original = myChip.value;
  const profile = (u: string) => activeTab({ name: 'profile', query: new URLSearchParams({ u }), hash: '' });
  try {
    me.value = { userId: 'u1', displayName: 'Ana', isGuest: false };
    myChip.value = { id: 'u1', username: 'ana1', rating: '', avatarUrl: null };
    expect(profile('ana1')).toBe('me');
    expect(profile('ana2')).toBe('');
    me.value = null;
    expect(profile('ana1')).toBe('');
  } finally {
    me.value = null;
    myChip.value = original;
  }
});

test('#641: the Settings page keeps the mobile Me tab lit', async () => {
  const { activeTab } = await import('../src/nav');
  for (const name of ['settings', 'social', 'admin'] as const) expect(activeTab({ name, query: new URLSearchParams(), hash: '' })).toBe('me');
});

test('#641: leaving the lit mobile tab for a page with no tab clears the raised icon (--lift)', async () => {
  document.body.innerHTML = '<div id="app"></div>';
  const app = document.getElementById('app')!;
  navigate('/rankings', { replace: true });
  await Promise.all([setLang('vi'), preloadPage('rankings'), preloadPage('clubs')]);
  render(<App />, app);
  const tab = app.querySelector<HTMLElement>('.ptabbar a.is-active')!;
  expect(tab).not.toBeNull();
  tab.style.setProperty('--lift', '1'); // what FlowGlass's draw loop leaves on the lit tab
  navigate('/clubs');
  await new Promise((r) => setTimeout(r, 0));
  expect(app.querySelector('.ptabbar a.is-active')).toBeNull();
  expect(tab.style.getPropertyValue('--lift')).toBe('');
});
