/**
 * router.ts — routes on the History API. `/x` and `/en/x` are the same route in two languages. The SPA lives at `/v2`
 * (prototype) or at `/` (#599): the same build serves both, so the base is read from the URL the page opened on.
 */
import { signal } from '@preact/signals';

export type RouteName =
  | 'home' | 'login' | 'rankings' | 'room' | 'lab' | 'social' | 'settings' | 'profile' | 'replay'
  | 'clubs' | 'club' | 'tournament' | 'tournament-match' | 'admin'
  | 'puzzles' | 'puzzles_play' | 'puzzles_mine' | 'puzzles_editor' | 'missing';
/** `hash` picks a view inside a page, as in v1 (`/#rooms`). */
export interface Route { name: RouteName; query: URLSearchParams; hash: string }

// .html names: where the shared v1 SocketClient sends a signed-out or kicked tab (relative URLs).
const PATHS: Record<string, RouteName> = {
  '/': 'home', '/index.html': 'home', '/login': 'login', '/login.html': 'login', '/rankings': 'rankings', '/rankings.html': 'rankings', '/room': 'room', '/room.html': 'room', '/lab': 'lab',
  '/social': 'social', '/social.html': 'social', '/settings': 'settings', '/settings.html': 'settings', '/profile': 'profile', '/profile.html': 'profile',
  '/replay': 'replay', '/replay.html': 'replay', '/clubs': 'clubs', '/clubs.html': 'clubs',
  '/tournaments': 'tournament', '/tournaments.html': 'tournament', '/tournament': 'tournament', '/tournament.html': 'tournament',
  '/tournament-match': 'tournament-match', '/tournament-match.html': 'tournament-match',
  '/admin': 'admin', '/admin.html': 'admin',
  '/puzzles': 'puzzles', '/puzzles.html': 'puzzles',
  '/puzzles/mine': 'puzzles_mine', '/puzzles-mine.html': 'puzzles_mine',
  '/puzzles/new': 'puzzles_editor', '/puzzle-editor.html': 'puzzles_editor',
  '/puzzle': 'puzzles_play', '/puzzle.html': 'puzzles_play',
};
const PREFIX = /^(?:\/en(?=\/|$))?(?:\/v2(?=\/|$))?/;

/** '/v2' when the page was opened under the prototype prefix, '' at the root. */
export const appBase = (): string => (/^(?:\/en)?\/v2(?=\/|$)/.test(location.pathname) ? '/v2' : '');

export function parse(url: { pathname: string; search: string; hash?: string }): Route {
  return { ...match(url), hash: url.hash ?? '' };
}

function match(url: { pathname: string; search: string }): Omit<Route, 'hash'> {
  const p = url.pathname.replace(PREFIX, '').replace(/(.)\/+$/, '$1') || '/';
  const query = new URLSearchParams(url.search);
  // /u/<username> (v1's public profile URL) → the profile route with the name in `u`; bare /profile is the viewer's own.
  const u = /^\/u\/([^/]+)$/.exec(p);
  if (u) {
    try { query.set('u', decodeURIComponent(u[1]!)); } catch { return { name: 'missing', query }; }
    return { name: 'profile', query };
  }
  const c = /^\/c\/([^/]+)$/.exec(p);
  if (c) {
    try { query.set('slug', decodeURIComponent(c[1]!)); } catch { return { name: 'missing', query }; }
    return { name: 'club', query };
  }
  const rp = /^\/replay\/([^/]+)$/.exec(p);
  if (rp) {
    try { query.set('id', decodeURIComponent(rp[1]!)); } catch { return { name: 'missing', query }; }
    return { name: 'replay', query };
  }
  const pz = /^\/puzzle\/([^/]+)$/.exec(p);
  if (pz) {
    try { query.set('id', decodeURIComponent(pz[1]!)); } catch { return { name: 'missing', query }; }
    return { name: 'puzzles_play', query };
  }
  return { name: PATHS[p] ?? 'missing', query };
}

export const route = signal<Route>(parse(location));

type NavGuard = (to: string) => boolean;
const navGuards = new Set<NavGuard>();
let lastUrl = location.pathname + location.search + location.hash;

/** Register a guard called before SPA route changes; return false to cancel navigation. */
export function registerNavGuard(guard: NavGuard): () => void {
  navGuards.add(guard);
  return () => { navGuards.delete(guard); };
}

function allowNavigate(to: string): boolean {
  for (const guard of navGuards) {
    if (!guard(to)) return false;
  }
  return true;
}

// #609: while a room is shown, the system Back button / swipe must not leave it. navigate() (menu, Leave) still does.
let backBlocked: (() => void) | null = null;

/** History state of an entry that has another entry of this app under it. */
const APP = { app: true };

/**
 * Block history traversal until the returned release() runs. A page opened straight on this URL (invite link, reload
 * after one) has nothing under it, so Back would leave the site: put Home there. Done only after a tap or key press —
 * Chrome's Back skips entries added by a page the user never touched.
 */
export function lockBack(onBlocked: () => void): () => void {
  backBlocked = onBlocked;
  const events = ['pointerup', 'keydown'] as const;
  const disarm = () => events.forEach((e) => window.removeEventListener(e, arm, true));
  const arm = () => {
    disarm();
    if (history.state?.app) return;
    const here = location.pathname + location.search + location.hash;
    history.replaceState(null, '', href('/'));
    history.pushState(APP, '', here);
  };
  if (!history.state?.app) {
    if ((navigator as any).userActivation?.hasBeenActive) arm();
    else events.forEach((e) => window.addEventListener(e, arm, true));
  }
  return () => { disarm(); backBlocked = null; };
}

/** App path ('/rankings?x=1') → real URL, keeping the language prefix of the current one. */
export function href(to: string): string {
  return (/^\/en(\/|$)/.test(location.pathname) ? '/en' : '') + appBase() + to;
}

export function navigate(to: string, opts: { replace?: boolean; force?: boolean } = {}): boolean {
  if (!opts.force && !allowNavigate(to)) return false;
  const target = href(to);
  if (opts.replace) history.replaceState(history.state, '', target);
  else history.pushState(APP, '', target);
  lastUrl = location.pathname + location.search + location.hash;
  route.value = parse(location);
  if (!opts.replace) window.scrollTo(0, 0);
  return true;
}

export function startRouter(): void {
  // '/v2' without the slash would resolve v1's relative 'login.html' to the v1 page.
  if (/\/v2$/.test(location.pathname)) history.replaceState(null, '', location.pathname + '/' + location.search);
  lastUrl = location.pathname + location.search + location.hash;
  route.value = parse(location);
  window.addEventListener('popstate', () => {
    const next = location.pathname + location.search + location.hash;
    // Guards get an app path (as navigate() passes), so a guard can ask and then navigate(to, { force: true }).
    if (backBlocked || !allowNavigate((location.pathname.replace(PREFIX, '') || '/') + location.search + location.hash)) {
      history.pushState(APP, '', lastUrl);
      backBlocked?.();
      return;
    }
    lastUrl = next;
    route.value = parse(location);
  });
}

/** Same route under the other language's prefix (#548: the URL language wins on reload). */
export function switchPrefix(l: 'vi' | 'en'): void {
  history.replaceState(history.state, '', (l === 'en' ? '/en' : '') + location.pathname.replace(/^\/en(?=\/|$)/, '') + location.search + location.hash);
  lastUrl = location.pathname + location.search + location.hash;
}

export const roomPath = (id: string): string => `/room?id=${encodeURIComponent(id)}`;

export const clubPath = (slug: string, channel?: string): string => `/c/${encodeURIComponent(slug)}${channel ? `#ch=${channel}` : ''}`;

export const profilePath = (username: string): string => `/u/${encodeURIComponent(username)}`;

export const puzzlePath = (id: string): string => `/puzzle/${encodeURIComponent(id)}`;

export const puzzleEditPath = (id?: string): string => (id ? `/puzzles/new?id=${encodeURIComponent(id)}` : '/puzzles/new');

export function replayPath(id: string, opts: { source?: 'tournament'; move?: number } = {}): string {
  const q = new URLSearchParams();
  if (opts.source === 'tournament') q.set('source', 'tournament');
  if (typeof opts.move === 'number' && Number.isInteger(opts.move) && opts.move > 0) q.set('move', String(opts.move));
  const qs = q.toString();
  return `/replay/${encodeURIComponent(id)}${qs ? `?${qs}` : ''}`;
}

export function tournamentPath(id?: string, opts: { ready?: string; report?: string; pairing?: string } = {}): string {
  if (!id) return '/tournaments';
  const q = new URLSearchParams({ id });
  if (opts.ready) q.set('ready', opts.ready);
  if (opts.report) q.set('report', opts.report);
  if (opts.pairing) q.set('pairing', opts.pairing);
  return `/tournament?${q.toString()}`;
}

export function tournamentMatchPath(tournamentId: string, pairingId: string): string {
  return `/tournament-match?${new URLSearchParams({ tournamentId, pairingId }).toString()}`;
}
