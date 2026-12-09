/** app.tsx — the shell that stays mounted: nav, connection banner, way back to a running game. */
import { h, type ComponentType } from 'preact';
import { Suspense } from 'preact/compat';
import { useEffect, useRef } from 'preact/hooks';
import { lang, setLang, t } from './i18n';
import { elsewhere, notice } from './room-store';
import { tmatchElsewhere } from './tmatch-store';
import { navigate, roomPath, route, switchPrefix, tournamentMatchPath, type RouteName } from './router';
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

/** Loads the chunk of the route the document opened on, so the first render already has it. Never rejects. */
export function preloadPage(name: RouteName): Promise<void> {
  if ((name === 'room' || name === 'tournament-match') && !me.value) return Login.preload();
  const pages: Partial<Record<RouteName, { preload(): Promise<void> }>> = {
    home: Home, login: Login, rankings: Rankings, room: Room, lab: Lab, social: Social, settings: Settings, profile: Profile, replay: Replay, clubs: Clubs, club: Club,
    tournament: Tournament, 'tournament-match': TournamentMatch,
  };
  const page = pages[name] ?? null;
  return page ? page.preload() : Promise.resolve();
}

const NAV: Array<[RouteName, string, string]> = [['home', '/', 'shell.lobby'], ['rankings', '/rankings', 'lobby.rankings'], ['tournament', '/tournaments', 'shell.tournaments_short'], ['clubs', '/clubs', 'shell.clubs_short'], ['lab', '/lab', 'v2.lab']];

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
        {NAV.map(([name, to, key]) => (
          <Link key={name} to={to} class={name === here ? 'is-active' : ''} aria-current={name === here ? 'page' : undefined}>{t(key)}</Link>
        ))}
      </div>
      <div class="pnav__right">
        <button type="button" class="pbtn" onClick={toggleLang}>{lang.value === 'vi' ? 'EN' : 'VI'}</button>
        <ShellNavActions />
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
