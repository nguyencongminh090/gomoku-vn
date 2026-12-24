/** app.tsx — the shell that stays mounted: nav, connection banner, way back to a running game. */
import { h, type ComponentType } from 'preact';
import { Suspense } from 'preact/compat';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { lang, t } from './i18n';
import { Nav } from './nav';
import { elsewhere, notice } from './room-store';
import { pendingMatch, tmatchElsewhere } from './tmatch-store';
import { Countdown, mmss } from './countdown';
import { navigate, roomPath, route, tournamentMatchPath, type RouteName } from './router';
import { me, onClient, onDisconnect } from './socket';
import { scopeRouteCss } from './route-css';
import { DmDrawer, ToastStack } from './shell-ui';
import { ConfirmHost } from './confirm-dialog';
import { Button } from './ui';

/**
 * preact/compat's lazy() suspends on its first render even when the chunk is already loaded, and the Suspense
 * fallback would replace the server's static shell (#589). This one renders at once after preload().
 * A failed import (a deploy replaced the chunk, a network drop) is not thrown: nothing above Page catches it, so the
 * whole app would unmount. Page shows LoadFailed instead; once that unmounts (the user went to another page) the next
 * render of this page calls load() again.
 */
export function lazyPage(load: () => Promise<{ default: ComponentType }>) {
  let Comp: ComponentType | null = null;
  let failed = false;
  let pending: Promise<void> | null = null;
  const preload = () => (pending ??= (failed = false, load().then((m) => { Comp = m.default; }, () => { failed = true; pending = null; })));
  const Page = () => {
    if (Comp) return h(Comp, null);
    if (failed) return <LoadFailed onUnmount={() => { failed = false; }} />;
    throw preload();
  };
  return Object.assign(Page, { preload });
}

/** A reload, not an in-page retry: a browser may keep the failed module, and a new deploy means new chunk names. */
function LoadFailed({ onUnmount }: { onUnmount: () => void }) {
  useLayoutEffect(() => onUnmount, []); // layout: registered at once, so an unmount right after the render still retries
  return (
    <main class="papp" data-testid="page-load-failed">
      <div role="alert">
        <h1>{t('v2.page_load_failed')}</h1>
        <Button variant="primary" onClick={() => location.reload()}>{t('v2.reload')}</Button>
      </div>
    </main>
  );
}

const Home = lazyPage(() => import('./pages/home'));
const Login = lazyPage(() => import('./pages/login'));
const Rankings = lazyPage(() => import('./pages/rankings'));
const Room = lazyPage(() => import('./pages/room'));
const Lab = lazyPage(() => import('./pages/lab'));
const Social = lazyPage(() => import('./pages/social'));
const Settings = lazyPage(() => import('./pages/settings'));
const Profile = lazyPage(() => import('./pages/profile'));
const Replay = lazyPage(() => import('./pages/replay'));
const Clubs = lazyPage(() => import('./pages/clubs'));
const Club = lazyPage(() => import('./pages/club'));
const Tournament = lazyPage(() => import('./pages/tournament'));
const TournamentMatch = lazyPage(() => import('./pages/tournament-match'));
const Puzzles = lazyPage(() => import('./pages/puzzles'));
const PuzzlesPlay = lazyPage(() => import('./pages/puzzles_play'));
const PuzzlesMine = lazyPage(() => import('./pages/puzzles_mine'));
const PuzzlesEditor = lazyPage(() => import('./pages/puzzles_editor'));

/** Loads the chunk of the route the document opened on, so the first render already has it. Never rejects. */
export function preloadPage(name: RouteName): Promise<void> {
  if ((name === 'room' || name === 'tournament-match') && !me.value) return Login.preload();
  const pages: Partial<Record<RouteName, { preload(): Promise<void> }>> = {
    home: Home, login: Login, rankings: Rankings, room: Room, lab: Lab, social: Social, settings: Settings, profile: Profile, replay: Replay, clubs: Clubs, club: Club,
    tournament: Tournament, 'tournament-match': TournamentMatch,
    puzzles: Puzzles, puzzles_play: PuzzlesPlay, puzzles_mine: PuzzlesMine, puzzles_editor: PuzzlesEditor,
  };
  const page = pages[name] ?? null;
  return page ? page.preload() : Promise.resolve();
}

/** SocketClient writes the text and toggles .visible itself. */
function StatusBanner() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const offClient = onClient((c) => { if (el.current) c.bindStatusBanner(el.current); });
    const offDisc = onDisconnect(() => {
      if (!el.current) return;
      el.current.classList.remove('visible');
      el.current.textContent = '';
    });
    return () => { offClient(); offDisc(); };
  }, []);
  return <div ref={el} id="status-banner" class="status-banner" aria-live="polite" />;
}

const ADMIN_TAB_PERMS = ['engine.run', 'puzzle.review', 'cheat.review', 'rating.integrity', 'user.manage', 'club.manage', 'news.manage'] as const;

interface AdminIdentity { role: string; permissions: string[] }
type AdminMod = { default: ComponentType<AdminIdentity> };

/**
 * F598: gate /v2/admin behind /api/admin/me BEFORE dynamically importing ./pages/admin so
 * non-admins never download admin code or admin i18n chunks.
 */
function AdminGate() {
  const cur = me.value;
  const userId = cur?.userId ?? null;
  const isGuest = cur?.isGuest ?? false;
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'denied'; key: 'admin.login' | 'admin.forbidden' | 'admin.error' }
    | { kind: 'ready'; Comp: ComponentType<AdminIdentity>; identity: AdminIdentity }
  >(() => (!userId || isGuest ? { kind: 'denied', key: 'admin.login' } : { kind: 'loading' }));

  useEffect(() => {
    if (!userId || isGuest) {
      setState({ kind: 'denied', key: 'admin.login' });
      return undefined;
    }
    let alive = true;
    setState({ kind: 'loading' });
    (async () => {
      let info: AdminIdentity;
      try {
        const res = await fetch('/api/admin/me', { credentials: 'same-origin', cache: 'no-store' });
        if (!alive) return;
        if (res.status === 401 || res.status === 403) { setState({ kind: 'denied', key: 'admin.login' }); return; }
        if (!res.ok) { setState({ kind: 'denied', key: 'admin.error' }); return; }
        info = await res.json();
      } catch {
        if (alive) setState({ kind: 'denied', key: 'admin.error' });
        return;
      }
      if (!alive) return;
      const perms = Array.isArray(info?.permissions) ? info.permissions : [];
      if (!ADMIN_TAB_PERMS.some((p) => perms.includes(p))) {
        setState({ kind: 'denied', key: 'admin.forbidden' });
        return;
      }
      try {
        const mod: AdminMod = await import('./pages/admin');
        if (!alive) return;
        setState({ kind: 'ready', Comp: mod.default, identity: { role: info.role, permissions: perms } });
      } catch {
        if (alive) setState({ kind: 'denied', key: 'admin.error' });
      }
    })();
    return () => { alive = false; };
  }, [userId, isGuest]);

  if (state.kind === 'ready') return h(state.Comp, state.identity);
  return (
    <main class="papp adm" role="main" aria-busy={state.kind === 'loading' || undefined}>
      <div class="pintro"><h1>{t('admin.h1')}</h1></div>
      {state.kind === 'denied' && <p id="adm-msg" class="pnote" role="alert" data-testid="admin-denied">{t(state.key)}</p>}
    </main>
  );
}

/** The routes that show Login: it is v1's page of its own, without the nav. server/v2/shell.js does the same. */
const showsLogin = (name: RouteName): boolean => name === 'login' || ((name === 'room' || name === 'tournament-match') && !me.value);

/** The page shown for the current route. */
const pageName = (): RouteName => (showsLogin(route.value.name) ? 'login' : route.value.name);

function Page() {
  const r = route.value;
  if (showsLogin(r.name)) return <Login />;
  switch (r.name) {
    case 'home': return <Home />;
    case 'rankings': return <Rankings />;
    case 'room': return <Room />;
    case 'lab': return <Lab />;
    case 'social': return <Social />;
    case 'settings': return <Settings />;
    case 'profile': return <Profile />;
    case 'replay': return <Replay />;
    case 'clubs': return <Clubs />;
    case 'club': return <Club />;
    case 'tournament': return <Tournament />;
    case 'tournament-match': return <TournamentMatch />;
    case 'admin': return <AdminGate />;
    case 'puzzles': return <Puzzles />;
    case 'puzzles_play': return <PuzzlesPlay />;
    case 'puzzles_mine': return <PuzzlesMine />;
    case 'puzzles_editor': return <PuzzlesEditor />;
    default: return <main class="papp"><h1>{t('v2.not_found')}</h1></main>;
  }
}

/** Static pages whose title is an i18n key; entity pages (profile ?u, club, puzzle) set their own. */
const TITLES: Partial<Record<RouteName, string>> = {
  home: 'lobby.title', login: 'login.title', rankings: 'rankings.title', puzzles: 'puzzles.title', clubs: 'clubs.title',
};

/** Routes whose title names an entity or a game: a language switch must not replace it with a generic one (#704). */
const OWN_TITLE: ReadonlySet<RouteName> = new Set(['room', 'tournament', 'club', 'profile', 'replay', 'puzzles_play']);

/**
 * #614: client-side navigation keeps the previous page's title otherwise. The page the document opened on keeps the
 * server's (already in the right language) until the language is switched (#704). Inside Suspense, after the old page's
 * own title cleanup; `opened` is App's because the boundary is remounted per page.
 */
function TitleSync({ name, opened }: { name: RouteName; opened: { current: RouteName | null } }) {
  const l = lang.value; // setLang has the new texts in before it sets this
  const was = useRef(l);
  useEffect(() => {
    const switched = was.current !== l;
    was.current = l;
    if (switched ? OWN_TITLE.has(name) : opened.current === name) return;
    opened.current = null;
    const key = TITLES[name];
    document.title = key ? t(key) : 'Play3CR';
  }, [name, l]);
  return null;
}

/**
 * Mounted next to Page inside Suspense: its layout effect runs only once the page's chunk (and so its CSS) is in,
 * then the sheets of other routes go off (route-css.ts). Login brings its own inline sheet: no route sheet is on.
 */
function CssScope({ name }: { name: RouteName }) {
  useLayoutEffect(() => { scopeRouteCss(name); }, [name]);
  return null;
}

// #625: Preact 11 moves reused roots into order but leaves unmatched shell nodes
// at the end. A stable ref on the final, inert child runs once at mount.
function trimShell(end: HTMLTemplateElement | null) {
  while (end?.nextSibling) end.nextSibling.remove();
}

export function App() {
  const name = pageName();
  const opened = useRef<RouteName | null>(name);
  return (
    <>
      <div class="v2-pills">
        <StatusBanner />
        {elsewhere.value && (
          <div class="status-banner visible v2-return v2-return--game" role="alert">
            <span>{t('v2.back_to_game')}</span>
            <Button variant="primary" onClick={() => navigate(roomPath(elsewhere.value!))}>{t('v2.back')}</Button>
          </div>
        )}
        {tmatchElsewhere.value && (
          <div class="status-banner visible v2-return" role="alert" data-testid="tmatch-return">
            <span>{t('v2.back_to_game')}</span>
            <Button variant="primary" onClick={() => navigate(tournamentMatchPath(tmatchElsewhere.value!.tournamentId, tmatchElsewhere.value!.pairingId))}>{t('v2.back')}</Button>
          </div>
        )}
        {pendingMatch.value && (
          <div class="status-banner visible v2-return" role="alert" data-testid="tmatch-pending">
            <span>
              {t('tmatch.pending_match', { name: pendingMatch.value.opponentName || '—' })}{' '}
              <Countdown until={pendingMatch.value.noShowAt ?? null} text={(ms) => t('tmatch.pending_left', { time: mmss(ms) })}
                onEnd={() => { pendingMatch.value = null; }} testid="tmatch-pending-countdown" />
            </span>
            <Button variant="primary" data-testid="tmatch-pending-join" onClick={() => navigate(tournamentMatchPath(pendingMatch.value!.tournamentId, pendingMatch.value!.pairingId))}>{t('tmatch.pending_join')}</Button>
          </div>
        )}
        {notice.value && <p class="status-banner visible v2-notice" role="status">{notice.value}</p>}
      </div>
      {!showsLogin(route.value.name) && route.value.name !== 'room' && route.value.name !== 'tournament-match' && <Nav />}
      {/* key (#668): Page reads `route` itself, so while suspended it would render the next page into Suspense's detached
          parking div, which never returns to #app. A new boundary per page drops the parked one. */}
      <Suspense key={name} fallback={<main class="papp" aria-busy="true" />}><Page /><CssScope name={name} /><TitleSync name={name} opened={opened} /></Suspense>
      <DmDrawer />
      <ToastStack />
      <ConfirmHost />
      <template ref={trimShell} />
    </>
  );
}
