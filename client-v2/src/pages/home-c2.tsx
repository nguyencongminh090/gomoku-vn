/**
 * home-c2.tsx — #623 desktop Trang chủ (≥861px), signed in and the signed-out landing alike: four viewport-tall slides
 * (owner-approved mockup features/home-redesign-v2/c2-thu-mot-nuoc.html). Phones keep home-screen.tsx.
 *   1. Copy + Vào chơi; a CSS-3D wooden slab (the real BoardRenderer SVG on its face) replaying a sample game.
 *   2. Live strip; on scroll the slab flies into the first live thumbnail (FLIP), or into an empty "Mở bàn" slot.
 *   3. "Còn một nước nữa": Học, Xếp hạng, Giải đấu, Hội nhóm are stones 1-4; stone 5 is a second Vào chơi.
 *   4. Signed out: C2About (about + rule links), rendered by home.tsx after the frame: in the spot of the server's intro,
 *      so the first render reuses that node (server/v2/shell.js landingHtml, which also paints slide 1 before this renders).
 * No WebGL: 3D is CSS transforms on the real SVG. Reduced motion: replay frozen on move 17, no tilt, no morph, stones shown.
 * Motion writes CSS custom properties / transforms on elements Preact renders without a `style` prop, so a re-render
 * (a home:live push) never wipes them.
 */
import './home-c2.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import learnImg from '../assets/home/learn.webp';
import rankImg from '../assets/home/rankings.webp';
import tourImg from '../assets/home/tournaments.webp';
import clubsImg from '../assets/home/clubs.webp';
import { lang, t } from '../i18n';
import { href, navigate, roomPath, tournamentMatchPath, tournamentPath } from '../router';
import { LangLink } from '../seed';
import { BoardRenderer } from '../v1';
import { MiniBoard, type HomeLiveGame, type HomePayload, type HomeThumb } from './home-screen';

const SPRITE = '/assets/icons/phosphor-sprite.svg';
const Ic = ({ name }: { name: string }) => <svg class="icon" aria-hidden="true"><use href={`${SPRITE}#${name}`} /></svg>;
const SAFE_LINK = /^\/(?![/\\])[^\s\\]*$/;

/** The sample game (same as the C3 mockup): black wins on move 25. */
export const C2_GAME: ReadonlyArray<readonly [number, number]> = [[7, 7], [8, 8], [6, 6], [5, 5], [8, 6], [6, 8], [7, 6], [9, 6], [5, 6], [4, 6], [7, 5], [7, 8],
  [7, 4], [7, 3], [6, 5], [8, 5], [5, 4], [8, 7], [6, 4], [4, 4], [8, 4], [9, 4], [6, 3], [6, 7], [6, 2]];
/** The frame shown when nothing moves (reduced motion). */
export const C2_STILL = 17;
const N = 15;
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;
const EMPTY_THUMB: HomeThumb = { cols: 9, rows: 7, cells: '.'.repeat(63), last: -1 };

/** Board state after the first `k` moves, with the five-line once the game is won. */
export function c2Frame(k: number) {
  const grid = Array.from({ length: N }, () => Array<number>(N).fill(0));
  C2_GAME.slice(0, k).forEach(([x, y], i) => { grid[y]![x] = i % 2 ? 2 : 1; });
  let winLine: Array<{ x: number; y: number }> | null = null;
  if (k === C2_GAME.length) {
    const [x, y] = C2_GAME[k - 1]!;
    const c = grid[y]![x];
    for (const [dx, dy] of DIRS) {
      const cells = [{ x, y }];
      for (let i = 1; grid[y + dy * i]?.[x + dx * i] === c; i++) cells.push({ x: x + dx * i, y: y + dy * i });
      for (let i = 1; grid[y - dy * i]?.[x - dx * i] === c; i++) cells.push({ x: x - dx * i, y: y - dy * i });
      if (cells.length >= 5) { winLine = cells; break; }
    }
  }
  const [lx, ly] = C2_GAME[k - 1]!;
  return { board: grid, lastMove: { x: lx, y: ly }, winLine };
}

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = (n: number) => new Intl.NumberFormat(lang.value === 'en' ? 'en-US' : 'vi-VN').format(n);

/** Teasers that /api/home does not carry: top Elo (and the member's own), active club count. Public endpoints only. */
function useTeasers(member: boolean) {
  const [elo, setElo] = useState<{ top: number | null; mine: number | null }>({ top: null, mine: null });
  const [clubs, setClubs] = useState<number | null>(null);
  const [myClubs, setMyClubs] = useState(0); // #626: stone 4 is placed once the member is in a club
  useEffect(() => {
    const ac = new AbortController();
    const get = (u: string) => fetch(u, { credentials: 'same-origin', signal: ac.signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    // Guests are not asked for /rankings/me: it answers 401, a console error.
    void Promise.all([get('/api/rankings?limit=1'), member ? get('/api/rankings/me') : null]).then(([list, me]) => {
      if (ac.signal.aborted) return;
      const cat = list?.category as string | undefined;
      const mine = cat ? me?.ratings?.[cat]?.rating : undefined;
      setElo({ top: typeof list?.players?.[0]?.rating === 'number' ? list.players[0].rating : null, mine: typeof mine === 'number' ? mine : null });
    });
    // Guests are not asked for /clubs/mine either: it is member-only (401 = console error).
    if (member) void get('/api/clubs/mine').then((j) => { if (!ac.signal.aborted && Array.isArray(j?.clubs)) setMyClubs(j.clubs.length); });
    void get('/api/clubs?limit=1').then((j) => { if (!ac.signal.aborted && typeof j?.pagination?.total === 'number') setClubs(j.pagination.total); });
    return () => ac.abort();
  }, [member]);
  return { elo, clubs, myClubs };
}

export interface HomeC2Props {
  data: HomePayload | null;
  displayName: string | null;
  member: boolean;
  /** Signed out: the landing (eyebrow, landing h1, slide 4). */
  landing: boolean;
  elsewhere: string | null;
  /** Open a room or the room list; signed out it signs in as a guest first (home.tsx asGuest). */
  enter(path: string): void;
  busy?: boolean;
  error?: string;
}

const FX_MS = 1300;
const OUT_MS = 450;
type LiveFx = { pulse: ReadonlySet<string>; enter: ReadonlySet<string>; gone: ReadonlyArray<{ g: HomeLiveGame; at: number }> };
const NO_FX: LiveFx = { pulse: new Set(), enter: new Set(), gone: [] };

/**
 * #627: what changed between two home:live pushes. The feed replaces the whole array, so games are matched by roomId:
 * a changed `thumb.last`/`moves` pulses that card's last-move ring once, a new roomId fades in, a vanished one stays
 * (faded out, in its old slot) for OUT_MS so the strip never jumps. `still` (reduced motion) skips all of it.
 */
function useLiveFx(live: HomeLiveGame[], src: unknown, ready: boolean, still: boolean): { rows: Array<{ g: HomeLiveGame; out: boolean }>; fx: LiveFx } {
  const prev = useRef<HomeLiveGame[] | null>(null);
  const [fx, setFx] = useState<LiveFx>(NO_FX);
  useLayoutEffect(() => {
    if (!ready) return undefined;
    const before = prev.current;
    prev.current = live;
    if (still || !before) return undefined;
    const old = new Map(before.map((g) => [g.roomId, g]));
    const now = new Set(live.map((g) => g.roomId));
    const pulse = new Set<string>(); const enter = new Set<string>();
    for (const g of live) {
      const o = old.get(g.roomId);
      if (!o) enter.add(g.roomId);
      else if (o.thumb?.last !== g.thumb?.last || o.moves !== g.moves) pulse.add(g.roomId);
    }
    const gone = before.flatMap((g, at) => (now.has(g.roomId) ? [] : [{ g, at }]));
    if (!pulse.size && !enter.size && !gone.length) return undefined;
    setFx({ pulse, enter, gone });
    const timer = setTimeout(() => setFx(NO_FX), gone.length ? OUT_MS : FX_MS);
    return () => clearTimeout(timer);
  }, [src, ready, still]); // `src` = the pushed array (stable between renders); `live` is re-filtered every render
  const rows = live.map((g) => ({ g, out: false }));
  for (const { g, at } of fx.gone) rows.splice(Math.min(at, rows.length), 0, { g, out: true });
  return { rows, fx };
}

export function HomeC2(p: HomeC2Props) {
  const { data } = p;
  const root = useRef<HTMLElement>(null);
  const [still] = useState(reducedMotion);
  const [paused, setPaused] = useState(false);
  const [move, setMove] = useState(still ? C2_STILL : 3);
  const renderMove = useRef<((n: number) => void) | undefined>(undefined);
  const [fiveIn, setFiveIn] = useState(still);
  const teasers = useTeasers(p.member);

  const st = data?.stats;
  const live = (data?.live ?? []).filter((g) => g?.black && g?.white).slice(0, 3);
  const { rows, fx } = useLiveFx(live, data?.live, !!data, still);
  const news = (data?.news ?? []).filter((n) => n?.body).slice(0, 1);
  const g = data?.myGame;
  const matches = data?.myMatches ?? [];
  const learn = data?.learn;
  const openTours = (data?.tournaments ?? []).filter((x) => x.status === 'draft').length;
  const h1 = p.landing ? t('landing.title') : p.member && p.displayName ? t('home2.hi_in', { name: p.displayName }) : t('home2.hi_anon');

  // ── Slide 1: the replay on the real BoardRenderer, wood look pinned for everyone. ──
  useEffect(() => {
    const el = root.current;
    const face = el?.querySelector<HTMLElement>('.c2-face');
    if (!el || !face || typeof BoardRenderer !== 'function') return undefined;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    face.replaceChildren(svg);
    const base = (window as unknown as { BoardPrefs?: { get(): object } }).BoardPrefs?.get() ?? {};
    const b = new BoardRenderer(svg, { boardSize: N, clickMode: 'single', prefs: { ...base, theme: 'stone', coords: 'edge' } }) as unknown as {
      setState(s: object): void; resize(): void; destroy?(): void;
    };
    renderMove.current = (k) => {
      b.setState({ boardSize: N, interactive: false, isMyTurn: false, ...c2Frame(k) });
    };
    b.resize();
    return () => { renderMove.current = undefined; b.destroy?.(); face.replaceChildren(); };
  }, []);

  useEffect(() => { renderMove.current?.(move); }, [move]);
  useEffect(() => {
    if (still || paused) return;
    const timer = window.setTimeout(() => setMove(move >= C2_GAME.length ? 3 : move + 1),
      move === C2_GAME.length ? 3200 : 1100);
    return () => clearTimeout(timer);
  }, [move, paused, still]);

  // ── Pointer tilt: the slab leans a few degrees toward the pointer (fine pointers only). ──
  useEffect(() => {
    const s1 = root.current?.querySelector<HTMLElement>('.c2-s1');
    const stage = root.current?.querySelector<HTMLElement>('.c2-stage');
    if (still || !s1 || !stage || typeof window.matchMedia !== 'function' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return undefined;
    const move = (e: PointerEvent) => {
      const r = s1.getBoundingClientRect();
      stage.style.setProperty('--px', ((e.clientX - r.left) / r.width * 2 - 1).toFixed(3));
      stage.style.setProperty('--py', ((e.clientY - r.top) / r.height * 2 - 1).toFixed(3));
    };
    const leave = () => { stage.style.setProperty('--px', '0'); stage.style.setProperty('--py', '0'); };
    s1.addEventListener('pointermove', move);
    s1.addEventListener('pointerleave', leave);
    return () => { s1.removeEventListener('pointermove', move); s1.removeEventListener('pointerleave', leave); };
  }, []);

  // ── Slide 1 → 2 morph: FLIP from the slab to the first live thumbnail (or the empty slot), driven by scroll. ──
  const hasLive = live.length > 0;
  useEffect(() => {
    const el = root.current;
    const fly = el?.querySelector<HTMLElement>('.c2-fly');
    const stage = el?.querySelector<HTMLElement>('.c2-stage');
    const s1 = el?.querySelector<HTMLElement>('.c2-s1');
    const s2 = el?.querySelector<HTMLElement>('.c2-s2');
    const target = el?.querySelector<HTMLElement>('.c2-target');
    if (still || !el || !fly || !stage || !s1 || !s2 || !target) return undefined;
    let M: { dx: number; dy: number; sc: number; s0: number; s1: number } | null = null;
    const measure = () => {
      // The slab's own untransformed box (not the figure, which also holds the caption).
      fly.style.transform = '';
      const a = fly.getBoundingClientRect();
      const b = target.getBoundingClientRect();
      const y = window.scrollY;
      // #pl-shell is sticky (platform-shell.css, #624): slide 2 lands right under it (at the top if it ever scrolls away).
      const shell = document.getElementById('pl-shell');
      const nav = shell && getComputedStyle(shell).position === 'sticky' ? shell.getBoundingClientRect().height : 0;
      // Start once the hero starts leaving; land exactly when slide 2 sits under the sticky nav.
      const s0 = window.innerHeight * 0.06;
      const land = Math.max(s0 + 200, s2.getBoundingClientRect().top + y - nav);
      if (!(a.width > 0) || !(b.width > 0)) { M = null; return; }
      M = { dx: (b.left + b.width / 2) - (a.left + a.width / 2), dy: (b.top + b.height / 2) - (a.top + a.height / 2), sc: b.width / a.width, s0, s1: land };
    };
    const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
    const apply = () => {
      if (!M) { fly.style.transform = ''; fly.style.opacity = ''; s2.style.setProperty('--ghost', '1'); return; }
      const pr = Math.min(1, Math.max(0, (window.scrollY - M.s0) / (M.s1 - M.s0)));
      const e = ease(pr);
      fly.style.transform = pr ? `translate(${(M.dx * e).toFixed(1)}px, ${(M.dy * e).toFixed(1)}px) scale(${(1 + (M.sc - 1) * e).toFixed(4)})` : '';
      stage.style.setProperty('--flat', e.toFixed(3));
      // Crossfade over the last 25%: the sample board hands over to the real thumbnail.
      const f = Math.min(1, Math.max(0, (pr - 0.75) / 0.25));
      fly.style.opacity = (1 - f).toFixed(3);
      s2.style.setProperty('--ghost', (0.2 + 0.8 * f).toFixed(3)); // a faint ghost: the waiting card never reads as a broken image
      stage.classList.toggle('is-flying', pr > 0 && pr < 1);
      s1.style.setProperty('--cue', Math.max(0, 1 - window.scrollY / 60).toFixed(2));
    };
    // measure() clears the transform, so every measure is followed by apply() in the same frame.
    const remeasure = () => { measure(); apply(); };
    let raf = 0;
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; apply(); }); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', remeasure);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => remeasure()) : null;
    ro?.observe(el);
    let alive = true;
    void document.fonts?.ready.then(() => { if (alive) remeasure(); });
    remeasure();
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', remeasure);
      ro?.disconnect();
      fly.style.transform = ''; fly.style.opacity = '';
      stage.classList.remove('is-flying');
      stage.style.removeProperty('--flat');
      s2.style.removeProperty('--ghost');
    };
  }, [hasLive, live[0]?.roomId]);

  // ── Slide 3: the stones drop one by one when the line comes into view, then the five-line draws. ──
  useEffect(() => {
    const five = root.current?.querySelector('.c2-five');
    if (fiveIn || !five) return undefined;
    if (typeof IntersectionObserver !== 'function') { setFiveIn(true); return undefined; }
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { setFiveIn(true); io.disconnect(); } }, { threshold: 0.35 });
    io.observe(five);
    return () => io.disconnect();
  }, []);

  const go = (path: string) => (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    p.enter(path);
  };
  const link = (to: string) => (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(to);
  };
  const play = (id: string) => (
    <a class="hr-play" id={id} data-testid={id} href={href('/#rooms')} aria-disabled={p.busy || undefined} onClick={go('/#rooms')}>
      <Ic name="ph-regular-door-open" /><span>{t('home2.play')}</span>
    </a>
  );
  const count = (n: number | null | undefined) => (typeof n === 'number' ? fmt(n) : '–');

  const mineRows: Array<{ key: string; title: string; meta: string; action: string; to: string; enter?: boolean }> = [];
  if (g) mineRows.push({ key: 'game', title: g.opponent ? t('home.vs', { name: g.opponent }) : (g.roomName || g.roomId), meta: g.state === 'playing' ? t(g.myTurn ? 'home.your_turn' : 'home.opp_turn') : t('home.waiting'), action: t('home.go_game'), to: roomPath(g.roomId), enter: true });
  else if (p.elsewhere) mineRows.push({ key: 'elsewhere', title: t('v2.back_to_game'), meta: '', action: t('v2.back'), to: roomPath(p.elsewhere) });
  for (const m of matches) {
    mineRows.push({ key: m.pairingId, title: m.tournamentName, meta: [m.roundIndex != null ? t('home.round', { n: m.roundIndex + 1 }) : '', t('home.vs', { name: m.opponent })].filter(Boolean).join(', '),
      action: t('home.details'), to: m.state === 'InProgress' ? tournamentMatchPath(m.tournamentId, m.pairingId) : tournamentPath(m.tournamentId) });
  }

  // #626: a stone is placed (solid) once the member has done that thing; guests keep the public numbers on hollow stones.
  const myTours = (data?.tournaments ?? []).filter((x) => x.registered).length;
  const placed = p.member ? [(learn?.solved ?? 0) >= 1, teasers.elo.mine != null, myTours > 0, teasers.myClubs > 0] : [false, false, false, false];
  const nPlaced = placed.filter(Boolean).length;
  const mineN = (n: number, key: string) => <><b>{fmt(n)}</b><span>{t(key)}</span></>;
  const stones = [
    { key: 'learn', img: learnImg, to: '/puzzles', n: learn?.solved != null && p.member ? <><b>{count(learn.solved)}</b><span>{t('home2.n_solved', { total: count(learn.total) })}</span></> : <><b>{count(learn?.total)}</b><span>{t('home2.n_puzzles')}</span></> },
    { key: 'rank', img: rankImg, to: '/rankings', n: p.member && teasers.elo.mine != null ? <><b>{count(teasers.elo.mine)}</b><span>{t('home2.n_my_elo')}</span></> : <><b>{count(teasers.elo.top)}</b><span>{t('home2.n_top_elo')}</span></> },
    { key: 'tour', img: tourImg, to: '/tournaments', n: <><b>{data ? fmt(openTours) : '–'}</b><span>{t('home2.n_tour')}</span></> },
    { key: 'clubs', img: clubsImg, to: '/clubs', n: <><b>{count(teasers.clubs)}</b><span>{t('home2.n_clubs')}</span></> },
  ].map((s, i) => {
    if (!p.member) return s;
    if (!placed[i]) return { ...s, next: true, n: t(`home2.next_${s.key}`) };
    return s.key === 'tour' ? { ...s, n: mineN(myTours, 'home2.n_tour_mine') } : s.key === 'clubs' ? { ...s, n: mineN(teasers.myClubs, 'home2.n_clubs_mine') } : s;
  });
  const fiveLead = !p.member ? t('home2.five_lead_out') : nPlaced < 4 ? t('home2.five_lead_n', { n: nPlaced }) : t('home2.five_lead');

  return (
    <div class="c2-root" ref={root as never}>
      <section class="c2-s c2-s1" aria-labelledby="c2-h1">
        <div class="c2-copy">
          {p.landing && <p class="hr-eyebrow"><span>{t('landing.eyebrow')}</span></p>}
          <div>
            <h1 class="hr-h1 c2-h1" id="c2-h1">{h1}</h1>
            <svg class="hr-stroke" viewBox="0 0 220 14" aria-hidden="true"><path d="M3 9 C 40 3, 70 12, 110 7 S 180 3, 217 8" /></svg>
          </div>
          <p class="hr-lead">{t(p.landing ? 'home2.lead_out' : 'home2.lead_in')}</p>
          <div class="c2-cta">{play('c2-play')}</div>
          {p.error && <p class="c2-err" role="alert">{p.error}</p>}
          <ul class="hr-stats" data-testid="home-stats">
            <li class="hr-stat"><span class="hr-dot" aria-hidden="true" /><b>{count(st?.online)}</b><span>{t('home2.online')}</span></li>
            {!!st?.playing && <li class="hr-stat"><span class="hr-dot" aria-hidden="true" /><b>{fmt(st.playing)}</b><span>{t('home2.playing')}</span></li>}
          </ul>
          {/* At most two rows (the game, else the first match): slide 1 must still fit 1366×650. */}
          {mineRows.length > 0 && (
            <div class="c2-mine" data-testid="active-game-banner">
              <h2 class="c2-mine__h">{t('home.my_games')}</h2>
              {mineRows.slice(0, 2).map((r) => (
                <a key={r.key} class="c2-mine__row" href={href(r.to)} data-testid={r.key === 'game' || r.key === 'elsewhere' ? 'resume-my-game' : undefined}
                  onClick={r.enter ? go(r.to) : link(r.to)}>
                  <span class="c2-mine__t">{r.title}</span>{r.meta && <span class="c2-mine__m">{r.meta}</span>}<span class="hr-link">{r.action}<Ic name="ph-regular-arrow-right" /></span>
                </a>
              ))}
            </div>
          )}
          {news.map((n) => {
            const body = <><span class="hr-pill">{t('home.news')}</span><span class="c2-news__b">{n.body}</span></>;
            return SAFE_LINK.test(n.link || '')
              ? <a key={n.id} class="c2-news" data-testid="home-news" href={n.link!}>{body}</a>
              : <p key={n.id} class="c2-news" data-testid="home-news">{body}</p>;
          })}
        </div>
        <figure class="c2-stage">
          <div class="c2-fly" role="img" aria-label={t('home2.board_alt')}>
            <div class="c2-tilt">
              <span class="c2-slab c2-slab--front" aria-hidden="true" /><span class="c2-slab c2-slab--right" aria-hidden="true" />
              {/* inert: the replay is a picture (wrapper role=img); BoardRenderer's SVG would take Tab focus and hover. */}
              <div class="c2-face" inert />
            </div>
          </div>
          <figcaption class="c2-cap">
            <span class="hr-pill">{t('home2.sample')}</span><span class="c2-mv">{t('home2.move', { n: move })}</span>
            {!still && <button type="button" class="hr-link" onClick={() => setPaused(!paused)}>
              {t(paused ? 'home2.resume' : 'home2.pause')}
            </button>}
          </figcaption>
        </figure>
        <a class="c2-cue" href="#c2-s2" onClick={(e) => { e.preventDefault(); root.current?.querySelector('#c2-s2')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); }}>
          {t('home2.scroll')}<Ic name="ph-regular-arrow-down" />
        </a>
      </section>

      <section class="c2-s c2-s2" id="c2-s2" aria-labelledby="c2-live-h">
        <header class="c2-s__head">
          <div>
            <h2 class="hr-h2 c2-live__h" id="c2-live-h"><span class={`hr-dot${hasLive ? '' : ' hr-dot--idle'}`} aria-hidden="true" />{t('home2.live_title')}</h2>
            {hasLive && <p class="hr-lead">{t('home2.live_lead')}</p>}
          </div>
          {hasLive && <a class="hr-link" href={href('/#rooms')} onClick={go('/#rooms')}>{t('home2.see_all')}<Ic name="ph-regular-arrow-right" /></a>}
        </header>
        {hasLive ? (
          <ul class="c2-live__list" data-testid="home-live-list">
            {rows.map(({ g: x, out }, i) => (
              <li key={x.roomId} class={out ? 'c2-out' : fx.enter.has(x.roomId) ? 'c2-in' : undefined}>
                <a class={`c2-g${fx.pulse.has(x.roomId) ? ' c2-pulse' : ''}`} href={href(roomPath(x.roomId))} aria-label={t('home2.live_aria', { black: x.black, white: x.white, n: x.viewers || 0 })} onClick={go(roomPath(x.roomId))} tabIndex={out ? -1 : undefined}>
                  <span class={`c2-g__b${i === rows.findIndex((r) => !r.out) ? ' c2-target' : ''}`}><MiniBoard th={x.thumb} i={i} /></span>
                  <span class="c2-g__t">
                    <span class="c2-g__p"><i class="c2-st c2-st--b" aria-hidden="true" /><span class="hr-name c2-g__n">{x.black}</span></span>
                    <span class="c2-g__p"><i class="c2-st c2-st--w" aria-hidden="true" /><span class="hr-name c2-g__n">{x.white}</span></span>
                    <span class="hr-meta"><span><Ic name="ph-regular-eye" /> {x.viewers || 0}</span><span>{t('home2.moves', { n: x.moves || 0 })}</span></span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <div class="c2-slot">
            <span class="c2-g__b c2-target"><MiniBoard th={EMPTY_THUMB} i={9} /></span>
            <div class="c2-slot__t">
              <h3 class="c2-slot__h">{t('home2.slot_t')}</h3>
              <p>{t('home2.slot_d')}</p>
              <a class="hr-link" href={href('/#rooms')} onClick={go('/#rooms')}>{t('home2.open')}<Ic name="ph-regular-arrow-right" /></a>
            </div>
          </div>
        )}
      </section>

      <section class="c2-s c2-s3" aria-labelledby="c2-five-h">
        <header class="c2-s__head c2-s__head--c"><h2 class="hr-h2" id="c2-five-h">{t('home2.five_h')}</h2><p class="hr-lead">{fiveLead}</p></header>
        <ol class={`c2-five${fiveIn ? ' is-in' : ''}`}>
          {stones.map((s, i) => (
            <li key={s.key} class={`c2-five__col${placed[i] && placed[i + 1] ? ' has-seg' : ''}${i === 3 && nPlaced === 4 ? ' has-seg has-seg--open' : ''}`} style={{ '--k': String(i) }}>
              <span class={`c2-five__stone${placed[i] ? '' : ' is-hollow'}`} aria-hidden="true">{i + 1}</span>
              <img class="hr-spot c2-five__img" src={s.img} width={960} height={640} alt="" loading="lazy" decoding="async" />
              <h3 class="c2-five__t">{t(`home2.${s.key}`)}{placed[i] && <span class="c2-sr">, {t('home2.done_sr')}</span>}</h3>
              <p class="c2-five__d">{t(`home2.${s.key}_d`)}</p>
              <p class={`c2-five__n${'next' in s ? ' is-next' : ''}`}>{s.n}</p>
              <a class="hr-link" href={href(s.to)} onClick={link(s.to)}>{t(`home2.go_${s.key}`)}<Ic name="ph-regular-arrow-right" /></a>
            </li>
          ))}
          <li class="c2-five__col c2-five__col--me" style={{ '--k': '4' }}>
            <span class="c2-five__stone c2-five__stone--me" aria-hidden="true">5</span>
            <div class="c2-five__slot">
              <h3 class="c2-five__t">{t('home2.five_t')}</h3>
              <p class="c2-five__d">{t('home2.five_d')}</p>
              {play('c2-play2')}
            </div>
          </li>
        </ol>
      </section>

    </div>
  );
}

/** Slide 4 (signed out): the crawlable intro. Same place and id as the server's #public-landing, which it replaces. */
export function C2About() {
  const gp = lang.value === 'en' ? '/en' : '';
  return (
    <section id="public-landing" class="c2-main c2-about" aria-labelledby="c2-about-h" data-testid="public-landing">
      <div class="c2-s4">
        <h2 class="hr-h2" id="c2-about-h">{t('home2.about')}</h2>
        <p class="hr-lead">{t('landing.pitch')}</p>
        <nav class="c2-guides" aria-label={t('landing.guides_nav')}>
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
