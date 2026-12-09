/** app.tsx — the shell that stays mounted: nav, connection banner, way back to a running game. */
import { h, type ComponentType } from 'preact';
import { Suspense } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import { lang, setLang, t } from './i18n';
import { elsewhere, notice } from './room-store';
import { tmatchElsewhere } from './tmatch-store';
import { navigate, roomPath, route, switchPrefix, tournamentMatchPath, type RouteName } from './router';
import { canAdmin } from './shell-store';
import { logout, me, onClient, onDisconnect } from './socket';
import { Link } from './ui';
import { DmDrawer, ShellNavActions, ToastStack } from './shell-ui';

/**
 * preact/compat's lazy() suspends on its first render even when the chunk is already loaded, and the Suspense
 * fallback would replace the server's static shell (#589). This one renders at once after preload().
 */
function lazyPage(load: () => Promise<{ default: ComponentType }>) {
  let Comp: ComponentType | null = null;
  let error: unknown = null;
  let pending: Promise<void> | null = null;
  const preload = () => (pending ??= load().then((m) => { Comp = m.default; }, (e) => { error = e; }));
  const Page = () => {
    if (Comp) return h(Comp, null);
    if (error) throw error;
    throw preload();
  };
  return Object.assign(Page, { preload });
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

const NAV: Array<[RouteName, string, string]> = [
  ['home', '/', 'shell.lobby'],
  ['rankings', '/rankings', 'lobby.rankings'],
  ['puzzles', '/puzzles', 'shell.learn'],
  ['tournament', '/tournaments', 'shell.tournaments_short'],
  ['clubs', '/clubs', 'shell.clubs_short'],
  ['lab', '/lab', 'v2.lab'],
];

const isNavActive = (navName: RouteName, here: RouteName): boolean =>
  navName === here || (navName === 'puzzles' && (here === 'puzzles_mine' || here === 'puzzles_play' || here === 'puzzles_editor'));

function toggleLang() {
  const next = lang.value === 'vi' ? 'en' : 'vi';
  switchPrefix(next);
  void setLang(next);
}

function Nav() {
  const here = route.value.name;
  return (
    <nav class="pnav v2-nav">
      <Link to="/" class="pnav__brand"><span class="pnav__word">Play<b>3CR</b></span></Link>
      <div class="pnav__links">
        {NAV.map(([name, to, key]) => {
          const active = isNavActive(name, here);
          return <Link key={name} to={to} class={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined}>{t(key)}</Link>;
        })}
      </div>
      <div class="pnav__right">
        <button type="button" class="pbtn" onClick={toggleLang}>{lang.value === 'vi' ? 'EN' : 'VI'}</button>
        <ShellNavActions />
        {me.value && !me.value.isGuest && canAdmin.value && <Link to="/admin" class="pbtn" data-testid="nav-admin">{t('shell.menu_admin')}</Link>}
        {me.value && !me.value.isGuest && <Link to="/social" class="pbtn" data-testid="nav-social">{t('shell.menu_social')}</Link>}
        <Link to="/settings" class="pbtn" data-testid="nav-settings">{t('settings.page_title')}</Link>
        {me.value
          ? <><Link to="/profile" class="v2-me" data-testid="me">{me.value.displayName}</Link>
              <button type="button" class="pbtn" onClick={async () => { if (await logout()) navigate('/login'); }}>{t('nav.logout')}</button></>
          : <Link to="/login" class="pnav__login">{t('login.btn_login')}</Link>}
      </div>
    </nav>
  );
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

const ADMIN_TAB_PERMS = ['puzzle.review', 'cheat.review', 'rating.integrity', 'user.manage', 'club.manage', 'news.manage'] as const;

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

function Page() {
  const r = route.value;
  if (r.name === 'login' || ((r.name === 'room' || r.name === 'tournament-match') && !me.value)) return <Login />;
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

export function App() {
  return (
    <>
      <StatusBanner />
      <Nav />
      {elsewhere.value && (
        <div class="v2-return" role="alert">
          <span>{t('v2.back_to_game')}</span>
          <button type="button" class="pbtn pbtn--primary" onClick={() => navigate(roomPath(elsewhere.value!))}>{t('v2.back')}</button>
        </div>
      )}
      {tmatchElsewhere.value && (
        <div class="v2-return" role="alert" data-testid="tmatch-return">
          <span>{t('v2.back_to_game')}</span>
          <button type="button" class="pbtn pbtn--primary" onClick={() => navigate(tournamentMatchPath(tmatchElsewhere.value!.tournamentId, tmatchElsewhere.value!.pairingId))}>{t('v2.back')}</button>
        </div>
      )}
      {notice.value && <p class="v2-notice" role="status">{notice.value}</p>}
      <Suspense fallback={<main class="papp" aria-busy="true" />}><Page /></Suspense>
      <DmDrawer />
      <ToastStack />
    </>
  );
}
