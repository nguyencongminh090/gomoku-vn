/**
 * home-still.tsx — desktop Trang chủ (≥861px, #724, direction "Tĩnh vật"): banner, content, about.
 * Design: features/home-redesign-v10/still.html. server/v2/shell.js landingHtml draws the banner, the heading and the
 * panels' words before JS; same elements in the same order here, so Preact keeps them and nothing moves.
 */
import './home-still.css';
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import type { RankingPlayer, RankingsResponse } from '../../../server/contracts/rankings';
import { Crest, type ClubRef } from '../club-crest';
import { lang, t } from '../i18n';
import { href, navigate, roomPath, tournamentMatchPath, tournamentPath } from '../router';
import { LangLink } from '../seed';
import { me } from '../socket';
import { SPRITE } from '../sprite';
import type { HomeMyGame, HomeMyMatch, HomePayload } from './home-screen';

interface Props {
  data: HomePayload | null;
  elsewhere: string | null;
  enter(path: string): void;
  busy: boolean;
  error: string;
}

/** From this many people online the count leads; below it the finished games do (a member alone would read "1 online"). */
const CROWD = 3;
/** An open round robin gives N-1 matches at once (#550), already sorted by what comes next. */
const MATCHES = 2;

interface Club extends ClubRef { members: number }
interface Feed { games?: number; players?: RankingPlayer[]; mine?: RankingPlayer | null; clubs?: Club[] }
/** What /api/home does not carry. Kept between visits, so coming back shows the last answer at once. 0 = none or failed. */
const feed = signal<Feed>({});

const num = (n: number) => n.toLocaleString(lang.value);

async function load(url: string, take: (d: any) => Feed, failed: Feed, live: () => boolean) {
  let part = failed;
  try {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (r.ok) part = take(await r.json());
  } catch { /* the section keeps its words and link */ }
  if (live()) feed.value = { ...feed.value, ...part };
}

function useFeed(viewer: string | null) {
  useEffect(() => {
    let on = true;
    const live = () => on;
    void load('/api/games?limit=1', (d) => ({ games: d?.pagination?.total ?? 0 }), { games: 0 }, live);
    void load(`/api/rankings?limit=4${viewer ? '&context=1' : ''}`, (d: Partial<RankingsResponse>) => ({
      players: d?.players ?? [], mine: d?.nearby?.find((p) => p.userId === viewer) ?? null,
    }), { players: [], mine: null }, live);
    void load('/api/clubs?limit=3', (d) => ({ clubs: d?.clubs ?? [] }), { clubs: [] }, live);
    return () => { on = false; };
  }, [viewer]);
}

const Arrow = () => <svg class="icon" aria-hidden="true"><use href={`${SPRITE}#ph-regular-arrow-right`} /></svg>;
const Name = ({ children }: { children: string }) => <span class="hs-nm" title={children}><bdi>{children}</bdi></span>;

type Go = (path: string) => (e: MouseEvent) => void;

/** An unfinished game or a due match: one quiet line each, only when it applies. */
function Resume({ game, room, matches, go }: { game?: HomeMyGame | null; room: string | null; matches: HomeMyMatch[]; go: Go }) {
  if (!room && !matches.length) return null;
  const row = (path: string, lead: string, name: string, act: string, testid?: string) => (
    <a key={path} href={href(path)} onClick={go(path)} data-testid={testid}>
      <span class="hs-nm" title={`${lead} ${name}`}>{lead} <b><bdi>{name}</bdi></b></span><span class="hs-go">{act}<Arrow /></span>
    </a>
  );
  return (
    <aside class="hs-resume" data-testid="active-game-banner" aria-label={t('home.my_games')}>
      {room && (game?.state === 'playing' && game.opponent
        ? row(roomPath(room), t('hs.game_vs'), game.opponent, t('hs.game_go'), 'resume-my-game')
        : row(roomPath(room), t('hs.room_open'), game?.roomName || room, t('hs.room_go'), 'resume-my-game'))}
      {matches.slice(0, MATCHES).map((m) => (m.state === 'InProgress'
        ? row(tournamentMatchPath(m.tournamentId, m.pairingId), t('hs.match_vs', { cup: m.tournamentName }), m.opponent, t('hs.match_go'))
        : row(`${tournamentPath(m.tournamentId)}`, t('hs.match_vs', { cup: m.tournamentName }), m.opponent, t('hs.match_see'))))}
    </aside>
  );
}

function Pulse({ online, games }: { online?: number; games?: number }) {
  const people = online === 1 ? t('hs.online_1') : t('hs.online');
  const crowd = (online ?? 0) >= CROWD;
  // Both figures decide the wording: nothing is drawn until they are known, so no line is swapped for another.
  const known = online !== undefined && (crowd || games !== undefined);
  return (
    <p class="hs-pulse" data-testid="home-stats">
      {known && (crowd || !games
        ? online! > 0 && <><b>{crowd && <i class="hs-dot" aria-hidden="true" />}{num(online!)}</b> <span>{people}</span></>
        : <><b>{num(games)}</b> <span>{t('hs.games')}{online! > 0 && <><br />{num(online!)} {people}</>}</span></>)}
    </p>
  );
}

/** The position in the picture's palette, cropped to 9x7. A drawing, not a puzzle from the database: the caption says so. */
const POSITION = [[8,7],[9,6],[7,6],[8,6],[7,7],[6,7],[9,7],[7,8],[6,5],[9,8],[5,6],[8,8],[10,8],[7,4],[6,8],[10,7],[8,5],[5,4],[7,5],[6,6],[9,5],[10,5]] as const;
const GRID = [...Array.from({ length: 9 }, (_, i) => `M${i * 10 + 5} 0V70`), ...Array.from({ length: 7 }, (_, i) => `M0 ${i * 10 + 5}H90`)].join('');
function Position() {
  return (
    <>
      <svg class="hs-pos" viewBox="0 0 90 70" role="img" aria-label={`${t('hs.sample')}: ${t('hs.sample_task')}`}>
        <path d={GRID} />
        {POSITION.map(([x, y], i) => <circle key={i} class={i % 2 ? 'hs-w' : 'hs-b'} cx={(x - 3) * 10 + 5} cy={(y - 3) * 10 + 5} r="4.3" />)}
      </svg>
      <p class="hs-cap"><b>{t('hs.sample_task')}</b><span>{t('hs.sample')}</span></p>
    </>
  );
}

function Ladder({ players, mine }: { players: RankingPlayer[]; mine?: RankingPlayer | null }) {
  const top = players.slice(0, 4);
  const rows = mine && !top.some((p) => p.userId === mine.userId) ? [...top.slice(0, 3), mine] : top;
  const self = me.value?.userId;
  return (
    <>
      <p class="hs-cap"><span>{t('hs.ladder', { rule: t('rankings.cat_freestyle') })}</span></p>
      <ol class="hs-rows">
        {rows.map((p) => (
          <li key={p.userId} class={p.userId === self ? 'hs-self' : undefined}><i>{p.rank}</i><Name>{p.displayName}</Name><b>{num(p.rating)}</b></li>
        ))}
      </ol>
    </>
  );
}

function Tournaments({ list }: { list: NonNullable<HomePayload['tournaments']> }) {
  return (
    <ul class="hs-rows">
      {list.slice(0, 2).map((x) => (
        <li key={x.tournamentId}>
          <span class="hs-two"><b><Name>{x.name}</Name></b><small>{t(`tournaments.format_${x.format}`)}</small></span>
          {/* A team event counts teams, which /api/home does not send. */}
          <small class="hs-end">{!!x.playerCount && x.format !== 'team' && <>{t(x.playerCount === 1 ? 'hs.players_1' : 'hs.players', { n: num(x.playerCount) })}<br /></>}
            {t(x.registered ? 'tournaments.status_registered' : x.status === 'active' ? 'tournaments.filter_active' : 'tournaments.filter_upcoming')}</small>
        </li>
      ))}
    </ul>
  );
}

/** Same words and order as server/v2/shell.js PANELS. */
function Panel({ id, to, nav, wide, go, children }: { id: string; to: string; nav: string; wide?: boolean; go: Go; children?: ComponentChildren }) {
  const more = <span class="hs-go" aria-hidden="true"><span>{t(`hs.${id}_go`)}</span><Arrow /></span>;
  return (
    <article class={wide ? `hs-panel hs-wide hs-${id}` : `hs-panel hs-${id}`}>
      <div class="hs-txt"><div><p class="hs-k">{t(nav)}</p><h3><a href={href(to)} onClick={go(to)}>{t(`hs.${id}_t`)}</a></h3><p>{t(`hs.${id}_d`)}</p></div>{more}</div>
      <div class="hs-spec">{children}</div>
    </article>
  );
}

export function HomeStill({ data, elsewhere, enter, busy, error }: Props) {
  const user = me.value;
  useFeed(user && !user.isGuest ? user.userId : null);
  const { games, players, mine, clubs } = feed.value;
  const plain = (e: MouseEvent) => !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  const go: Go = (path) => (e) => { if (plain(e)) { e.preventDefault(); navigate(path); } };
  /** Needs a session: a signed-out visitor becomes a guest first. */
  const join: Go = (path) => (e) => { if (plain(e)) { e.preventDefault(); if (!busy) enter(path); } };
  const tours = data?.tournaments ?? [];
  return (
    <div class="hs">
      <Resume game={data?.myGame} room={data?.myGame?.roomId || elsewhere} matches={data?.myMatches ?? []} go={join} />
      <section class="hs-banner" aria-labelledby="hs-h1">
        <div class="hs-pic" aria-hidden="true" />
        <div class="hs-words">
          <h1 id="hs-h1">{t('hs.h1_a')} <br />{t('hs.h1_b')}</h1>
          <p class="hs-lead">{t('hs.lead')}</p>
          <div class="hs-enter">
            <a class="hs-play" data-testid="home-play" href={href('/#rooms')} aria-disabled={busy || undefined} onClick={join('/#rooms')}><span>{t('home2.play')}</span><Arrow /></a>
            <Pulse online={data?.stats?.online} games={games} />
          </div>
          {!user && <p class="hs-note">{t('hs.guest')}</p>}
          {error && <p class="hs-err" role="alert">{error}</p>}
        </div>
      </section>
      <section class="hs-content" aria-labelledby="hs-h2">
        <h2 id="hs-h2">{t('hs.h2')}</h2>
        <div class="hs-panels">
          <Panel id="learn" to="/puzzles" nav="shell.learn" wide go={go}><Position /></Panel>
          <Panel id="rank" to="/rankings" nav="lobby.rankings" go={go}>{!!players?.length && <Ladder players={players} mine={mine} />}</Panel>
          {/* Signed out, /tournaments is this same landing (#604): enter as a guest to reach the list. */}
          <Panel id="tour" to="/tournaments" nav="tabs.tournaments" go={join}>{tours.length > 0 && <Tournaments list={tours} />}</Panel>
          <Panel id="club" to="/clubs" nav="lobby.clubs" wide go={go}>
            {!!clubs?.length && <ul class="hs-rows">{clubs.map((c) => (
              <li key={c.slug}><Crest c={c} /><b><Name>{c.name}</Name></b><small>{t(c.members === 1 ? 'hs.members_1' : 'hs.members', { n: num(c.members) })}</small></li>
            ))}</ul>}
          </Panel>
        </div>
      </section>
    </div>
  );
}

/** Under the content for everyone. Signed out it is also the indexed landing text, over the server's #public-landing. */
export function HomeAbout({ enter, busy }: Pick<Props, 'enter' | 'busy'>) {
  const gp = lang.value === 'en' ? '/en' : '';
  const { games } = feed.value;
  const landing = me.value ? {} : { id: 'public-landing', 'data-testid': 'public-landing' };
  const plain = (e: MouseEvent) => !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  /** `guest`: the page needs a session, so a signed-out visitor becomes a guest first (as in HomeStill). */
  const page = (to: string, label: string, guest = false) => (
    <li><a href={href(to)} onClick={(e) => { if (!plain(e)) return; e.preventDefault(); if (!guest) navigate(to); else if (!busy) enter(to); }}>{t(label)}</a></li>
  );
  const doc = (to: string, label: string) => <li><a href={`${gp}${to}`}>{t(label)}</a></li>;
  return (
    <section {...landing} class="hs-about" aria-labelledby="hs-about-h">
      <div class="hs-cols">
        <div class="hs-what">
          <h2 id="hs-about-h">{t('home2.about')}</h2>
          <p>{t('hs.pitch')}</p>
          {!!games && <p class="hs-fact"><b>{num(games)}</b> {t('hs.games')}</p>}
        </div>
        <nav class="hs-col" aria-labelledby="hs-platform">
          <h3 id="hs-platform">{t('hs.platform')}</h3>
          <ul>
            {page('/#rooms', 'hs.nav_rooms', true)}
            {page('/puzzles', 'hs.nav_puzzles')}
            {page('/rankings', 'hs.nav_rankings')}
            {page('/tournaments', 'tabs.tournaments', true)}
            {page('/clubs', 'lobby.clubs')}
          </ul>
        </nav>
        <nav class="hs-col hs-guides" aria-labelledby="hs-rules">
          <h3 id="hs-rules">{t('hs.rules')}</h3>
          <ul>
            {doc('/rules', 'hs.rules_all')}
            {doc('/guides/caro-rules', 'hs.rules_caro')}
            {doc('/guides/renju', 'hs.rules_renju')}
            {doc('/guides/wall-portal', 'hs.rules_wp')}
          </ul>
        </nav>
        <nav class="hs-col" aria-labelledby="hs-support">
          <h3 id="hs-support">{t('hs.support')}</h3>
          <ul>
            {doc('/terms', 'hs.terms')}
            {doc('/privacy', 'hs.privacy')}
            {doc('/fair-play', 'hs.fair_play')}
            <li><a href="mailto:nguyenminhfptu@gmail.com">Email</a></li>
            <li><a href="https://www.facebook.com/nigimh" target="_blank" rel="noopener noreferrer">Facebook</a></li>
          </ul>
        </nav>
      </div>
      <div class="hs-foot"><span>© {new Date().getFullYear()} Play3CR · {t('hs.developer')}</span><LangLink to="/" /></div>
    </section>
  );
}
