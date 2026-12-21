import './home-k1.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { lang, t } from '../i18n';
import { href, roomPath, tournamentMatchPath, tournamentPath } from '../router';
import { LangLink } from '../seed';
import { Link } from '../ui';
import { BoardRenderer } from '../v1';
import type { HomeLiveGame, HomePayload } from './home-screen';

interface Props {
  data: HomePayload | null;
  member: boolean;
  elsewhere: string | null;
  enter(path: string): void;
  busy: boolean;
  error: string;
}

// K1's printed position. The pen points to (16,12), just beyond the four blue marks.
const moves = [[14,12],[15,13],[13,11],[13,13],[14,11],[14,10],[12,12],[11,12],
  [13,12],[12,11],[15,10],[16,13],[15,12],[12,13],[11,14],[16,14],[13,14],
  [12,10],[17,14],[13,10],[15,14],[15,9]] as const;

function Notebook() {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!svg.current || typeof BoardRenderer !== 'function') return;
    const board = Array.from({ length: 25 }, () => Array<number>(25).fill(0));
    moves.forEach(([x, y], i) => { board[y]![x] = 1 + i % 2; });
    const renderer = new BoardRenderer(svg.current, { boardSize: 25, prefs: {
      theme: 'paper', coords: 'edge', showMoveNumbers: false, showLastMove: false,
      paper: { style: 'hand', bg: '#ffffff', grid: '#bed0dd', xColor: '#0d479f', oColor: '#c5233b' },
    } });
    renderer.setState({ boardSize: 25, board, interactive: false, isMyTurn: false });
    renderer.resize();
    return () => renderer.destroy();
  }, []);
  return <div class="photo" aria-hidden="true" inert>
    <div class="print"><div class="sheet"><svg ref={svg} /></div></div>
  </div>;
}

function Arrow() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 12h16m-7-7 7 7-7 7" />
  </svg>;
}

function Broadcast({ games, go }: { games: HomeLiveGame[]; go: (path: string) => (e: MouseEvent) => void }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); toggle.current?.focus(); }
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  const watch = (g: HomeLiveGame) => {
    const path = roomPath(g.roomId);
    const viewers = t('k1.viewers', { n: g.viewers ?? 0 });
    return <a key={g.roomId} class={open ? 'game' : 'featured'} href={href(path)} onClick={go(path)}
      aria-label={t('home2.live_aria', { black: g.black, white: g.white, n: g.viewers ?? 0 })}>
      <strong><bdi>{g.black}</bdi> — <bdi>{g.white}</bdi>{open && <Arrow />}</strong>
      {open ? <small>{t('home2.moves', { n: g.moves ?? 0 })} · {viewers}</small> : <><span>{viewers}</span><Arrow /></>}
    </a>;
  };
  return <section class={open ? 'broadcast open' : 'broadcast'} aria-label={t('home2.live_title')}>
    <button ref={toggle} class="toggle" aria-expanded={open} aria-controls="k1-games" onClick={() => setOpen(!open)}>
      <span>{open ? t('k1.close') : t('k1.live', { n: games.length })}</span>
      <i aria-hidden="true"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path d="M3 12h18M12 3v18" /></svg></i>
    </button>
    {!open && watch(games[0]!)}
    <div id="k1-games" hidden={!open} data-testid="home-live-list">{open && games.map(watch)}</div>
  </section>;
}

export function HomeK1({ data, member, elsewhere, enter, busy, error }: Props) {
  const games = (data?.live ?? []).filter(g => g?.black && g?.white && g.roomId).slice(0, 3);
  const game = data?.myGame;
  const room = game?.roomId || elsewhere;
  const matches = data?.myMatches ?? [];
  const online = data?.stats?.online;
  const go = (path: string) => (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!busy) enter(path);
  };
  return <div class="k1">
    <Notebook />
    {(room || matches.length > 0) && <aside data-testid="active-game-banner" aria-label={t('home.my_games')}>
      {room && <a href={href(roomPath(room))} onClick={go(roomPath(room))} data-testid="resume-my-game">
        {t('v2.back_to_game')} {game?.opponent ? t('home.vs', { name: game.opponent }) : game?.roomName || room} ↗
      </a>}
      {matches.map(m => <Link key={m.pairingId} to={m.state === 'InProgress'
        ? tournamentMatchPath(m.tournamentId, m.pairingId) : tournamentPath(m.tournamentId)}>
        {m.tournamentName} · {t('home.vs', { name: m.opponent })} ↗
      </Link>)}
    </aside>}
    <section class="copy" aria-labelledby="invitation">
      <div class="online" data-testid="home-stats"><b>{online?.toLocaleString(lang.value) ?? '–'}</b> {t('k1.online')}</div>
      <h1 id="invitation">{t('k1.invite')} <br /><span>{t('k1.game')}<svg class="swash" aria-hidden="true" viewBox="0 0 224 30" preserveAspectRatio="none">
        <path d="M4 23Q62 -4 219 8Q226 9 219 12Q144 15 98 26" fill="none" stroke="currentColor" stroke-width="4.4" stroke-linecap="round" />
      </svg></span>{t('k1.end')}</h1>
      <div class="entry">
        <a class="play" data-testid="home-play" href={href('/#rooms')} aria-disabled={busy || undefined} onClick={go('/#rooms')}>
          {t('home2.play')} <i aria-hidden="true"><Arrow /></i>
        </a>
        <small>{t(member ? 'k1.rooms' : 'k1.guest')}</small>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
    {games.length ? <Broadcast games={games} go={go} /> : data?.live && <div class="broadcast">{t('k1.empty')}</div>}
  </div>;
}

export function HomeAbout() {
  const gp = lang.value === 'en' ? '/en' : '';
  return (
    <section id="public-landing" class="k1-main k1-about" aria-labelledby="k1-about-h" data-testid="public-landing">
      <div class="k1-s4">
        <h2 class="hr-h2" id="k1-about-h">{t('home2.about')}</h2>
        <p class="hr-lead">{t('landing.pitch')}</p>
        <nav class="k1-guides" aria-label={t('landing.guides_nav')}>
          <a class="hr-tonal" href={`${gp}/rules`}>{t('landing.guides_all')}</a>
          <a class="hr-tonal" href={`${gp}/guides/caro-rules`}>{t('landing.guides_caro')}</a>
          <a class="hr-tonal" href={`${gp}/guides/renju`}>{t('landing.guides_renju')}</a>
          <a class="hr-tonal" href={`${gp}/guides/wall-portal`}>{t('landing.guides_wp')}</a>
        </nav>
        <LangLink to="/" />
      </div>
    </section>
  );
}
