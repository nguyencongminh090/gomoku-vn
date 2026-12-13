/**
 * nav.tsx — v1's Arena shell (client/js/platform-shell.js, #604): top nav, account menu and the phone tab bar, with
 * v1's classes so platform-shell.css styles them. server/v2/shell.js emits the same header + tab bar before JS.
 */
import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import solar from './assets/solar-nav.svg?no-inline';
import { FlowGlass } from './flow-glass';
import { t } from './i18n';
import { navigate, route, type Route } from './router';
import { canAdmin } from './shell-store';
import { ShellNavActions } from './shell-ui';
import { logout, me } from './socket';
import { Icon, Link } from './ui';

const w = window as any;

/** The member's picture and best rating on the account chip; settings writes the picture here after a change. */
export const myChip = signal<{ id: string; username?: string; avatarUrl: string | null; rating: string }>({ id: '', avatarUrl: null, rating: '' });

const LINKS: Array<[string, string, string]> = [
  ['lobby', '/', 'shell.lobby'],
  ['rooms', '/#rooms', 'shell.rooms'],
  ['tournaments', '/tournaments', 'tabs.tournaments'],
  ['rankings', '/rankings', 'lobby.rankings'],
  ['clubs', '/clubs', 'lobby.clubs'],
  ['learn', '/puzzles', 'shell.learn'],
];
const TABS: Array<[string, string, string, string]> = [
  ['lobby', '/', 'home-2', 'shell.lobby'],
  ['rooms', '/#rooms', 'widget-2', 'shell.rooms'],
  ['rankings', '/rankings', 'ranking', 'lobby.rankings'],
  ['tournaments', '/tournaments', 'cup', 'shell.tournaments_short'],
  ['me', '/login', 'user-rounded', 'shell.me'],
];
const CATS = ['caro', 'standard', 'freestyle', 'renju'];

/** Which link / tab is lit for a route. */
export function activeTab(r: Route): string {
  switch (r.name) {
    // Signed out, v1's index.html shows the landing for #rooms and ?tab=tournaments too, with Trang chủ lit (#604).
    case 'home': return r.hash === '#rooms' && me.value ? 'rooms' : 'lobby';
    case 'rankings': return 'rankings';
    case 'tournament': return me.value || r.query.get('id') ? 'tournaments' : 'lobby';
    case 'tournament-match': return 'tournaments';
    case 'clubs': case 'club': return 'clubs';
    case 'puzzles': case 'puzzles_mine': case 'puzzles_play': case 'puzzles_editor': case 'replay': return 'learn';
    case 'profile': {
      // /profile resolves to the same /u/:username URL as a public profile.
      const name = r.query.get('u');
      if (!name) return 'me';
      const chip = myChip.value;
      return chip.id === me.value?.userId && chip.username === name ? 'me' : '';
    }
    // Settings, Social and Admin sit in the account menu, so the mobile bar keeps Me lit instead of an empty crest.
    case 'settings': case 'social': case 'admin': return 'me';
    default: return '';
  }
}

/** The member's most-played rating, e.g. "Caro VN 1612"; '' when unrated. */
function bestRating(ratings: Record<string, { rating: number; games: number }> | undefined): string {
  let best: { c: string; rating: number; games: number } | null = null;
  for (const c of CATS) {
    const r = ratings?.[c];
    if (r && (!best || r.games > best.games)) best = { c, ...r };
  }
  return best ? `${t(`rankings.cat_${best.c}`)} ${Math.round(best.rating)}` : '';
}

/** Sun glyph for the colour-mode button (the sprite has no sun/moon): ring + 8 rays. */
function Sun() {
  return (
    <svg class="icon" width="18" height="18" viewBox="0 0 256 256" aria-hidden="true">
      <g fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round">
        <circle cx="128" cy="128" r="56" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const a = (i * Math.PI) / 4;
          const at = (d: number) => [(128 + d * Math.cos(a)).toFixed(1), (128 + d * Math.sin(a)).toFixed(1)] as const;
          const [x1, y1] = at(84); const [x2, y2] = at(104);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
      </g>
    </svg>
  );
}

const toggleMode = () => w.setColorMode?.(w.getColorMode?.() === 'light' ? 'dark' : 'light');

/** User chip + dropdown (B211). */
function Account() {
  const user = me.value!;
  const member = !user.isGuest;
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const chip = myChip.value.id === user.userId ? myChip.value : null;

  useEffect(() => {
    if (!member) return undefined;
    let live = true;
    void fetch('/api/rankings/me', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => { if (live && m) myChip.value = { id: user.userId, username: m.username, avatarUrl: m.avatarUrl ?? null, rating: bestRating(m.ratings) }; })
      .catch(() => { /* the chip keeps the initials */ });
    return () => { live = false; };
  }, [user.userId]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  useEffect(() => { setOpen(false); }, [route.value]);

  const item = (to: string, icon: string, label: string, testid: string, cls = '') => (
    <Link to={to} class={`pnav__item${cls}`} data-testid={testid}><Icon name={icon} /><span>{label}</span></Link>
  );
  const url = chip?.avatarUrl ?? null;

  return (
    <div class="pnav__acct" ref={wrap}>
      <button type="button" class="pnav__me" data-testid="me" aria-haspopup="true" aria-expanded={open}
        aria-label={t('shell.account_menu')} onClick={() => setOpen((o) => !o)}>
        <span class="pav" style={url ? { backgroundImage: `url("${url}")` } : undefined}>{url ? '' : user.displayName.trim().slice(0, 2).toUpperCase()}</span>
        <span class="pnav__name">{user.displayName}</span>
        <Icon name="ph-regular-caret-down" />
      </button>
      <div class="pnav__menu" role="menu" hidden={!open}>
        <div class="pnav__who">{user.displayName}<small>{member ? chip?.rating || t('shell.unrated') : t('nav.guest_badge')}</small></div>
        {member && item('/profile', 'ph-regular-user-circle', t('shell.menu_profile'), 'nav-profile')}
        {member && item('/social', 'ph-regular-chat-circle', t('shell.menu_social'), 'nav-social')}
        {item('/settings', 'ph-regular-gear-six', t('gset.title'), 'nav-settings')}
        {member && canAdmin.value && item('/admin', 'ph-regular-shield-check', t('shell.menu_admin'), 'nav-admin', ' pnav__item--staff')}
        <hr />
        {member
          ? <button type="button" class="pnav__item" role="menuitem" data-testid="nav-logout"
              onClick={async () => { if (await logout()) navigate('/login'); }}>
              <Icon name="ph-regular-sign-out" /><span>{t('gset.btn_logout')}</span>
            </button>
          : item('/login', 'ph-regular-user-plus', t('gset.btn_create_account'), 'nav-signup')}
      </div>
    </div>
  );
}

export function Nav() {
  const user = me.value;
  const on = activeTab(route.value);
  const mark = (id: string) => ({ class: id === on ? 'is-active' : '', 'aria-current': id === on ? ('page' as const) : undefined });
  return (
    <div id="pl-shell">
      <header class="pnav">
        <Link to="/" class="pnav__brand"><span class="pnav__word">Play<b>3CR</b></span></Link>
        <nav class="pnav__links" aria-label={t('shell.nav')}>
          {LINKS.map(([id, to, key]) => <Link key={id} to={to} {...mark(id)}>{t(key)}</Link>)}
        </nav>
        <div class="pnav__right">
          <button type="button" class="pnav__mode" aria-label={t('shell.toggle_mode')} onClick={toggleMode}><Sun /></button>
          <ShellNavActions />
          {user ? <Account /> : <Link to="/login" class="pnav__login">{t('shell.login')}</Link>}
        </div>
      </header>
      <nav class="ptabbar ptabbar--flow" aria-label={t('shell.nav_mobile')}>
        {TABS.map(([id, to, icon, key]) => (
          <Link key={id} to={id === 'me' && user && !user.isGuest ? '/profile' : to} {...mark(id)}>
            <svg class="icon" width="24" height="24" aria-hidden="true">
              <use href={`${solar}#${icon}-${on === id ? 'bold-duotone' : 'linear'}`} />
            </svg>
            <span>{t(key)}</span>
          </Link>
        ))}
        {TABS.some(([id]) => id === on) && <FlowGlass navigation active={on} count={TABS.length} />}
      </nav>
    </div>
  );
}
