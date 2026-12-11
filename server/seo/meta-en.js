'use strict';

/**
 * meta-en.js — English <head> text for /en/… pages (#548, features/seo-i18n).
 *
 * Same card data and rules as the Vietnamese builders in page-meta.js (visibility, robots,
 * JSON-LD), English words. Keyword first, brand last; title ≤ 60, description ≤ 160.
 * Entity builders take (card, url); `card.raw` holds the untranslated codes.
 * Static/generic page titles must equal the en i18n keys (client/js/i18n.js) — a test checks it.
 */

const SITE = 'Play3CR';
const TITLE_MAX = 60;
const DESC_MAX = 160;

function clean(s, max) {
  const t = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

const TITLE_SUFFIX = {
  replay: ' — Gomoku Game — Play3CR',
  profile: ' — Gomoku Player — Play3CR',
  puzzle: ' — Gomoku Puzzle — Play3CR',
  tournament: ' — Gomoku Tournament — Play3CR',
};
function entityTitle(kind, name) {
  const suffix = TITLE_SUFFIX[kind];
  return clean(name, TITLE_MAX - suffix.length) + suffix;
}

const CATEGORY = { freestyle: 'Freestyle', standard: 'Standard', caro: 'Caro', renju: 'Renju' };
const REASON = { timeout: 'on time', resign: 'by resignation', resignation: 'by resignation', abandon: 'by abandonment', disconnect: 'by disconnection' };
const STATUS = { active: 'ongoing', completed: 'finished', cancelled: 'cancelled' };
const FORMAT = { swiss: 'Swiss system', round_robin: 'round robin', double_elim: 'double elimination' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 5, 2026" in Vietnam time (UTC+7, as the vi date). */
function dateEn(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  const v = new Date(d.getTime() + 7 * 3600 * 1000);
  return `${MONTHS[v.getUTCMonth()]} ${v.getUTCDate()}, ${v.getUTCFullYear()}`;
}

const raw = (c) => c.raw || {};

function names(c) {
  return { black: raw(c).namedBlack === false ? 'Black' : c.black, white: raw(c).namedWhite === false ? 'White' : c.white };
}

function resultSentence(c) {
  if (c.winner === 'draw') return 'Draw';
  if (!c.winner) return 'No result';
  const n = names(c);
  const how = REASON[raw(c).reason];
  return `${c.winner === 'BLACK' ? n.black : n.white} won${how ? ` ${how}` : ''}`;
}

function replayMeta(c, url) {
  const n = names(c);
  const parts = [`Online gomoku game ${n.black} (Black) vs ${n.white} (White) on ${SITE}.`, `${resultSentence(c)}.`];
  if (c.moves) parts.push(`${c.moves} moves.`);
  const date = dateEn(raw(c).at);
  if (date) parts.push(`${date}.`);
  return {
    title: entityTitle('replay', `${n.black} vs ${n.white}`), description: clean(parts.join(' '), DESC_MAX), url,
    robots: 'noindex, follow', ogType: 'website', imageAlt: `${n.black} vs ${n.white}: ${resultSentence(c)}`,
  };
}

function profileMeta(c, url) {
  const cat = CATEGORY[raw(c).category] || raw(c).category;
  const desc = c.rating != null
    ? `Gomoku player profile of ${c.name} on ${SITE}: Elo ${c.rating} (${cat}), ${c.ratedGames} rated games.`
    : `Gomoku player profile of ${c.name} on ${SITE}.`;
  const meta = {
    title: entityTitle('profile', c.name), description: clean(desc, DESC_MAX), url, ogType: 'profile',
    robots: c.indexable ? null : 'noindex, follow', imageAlt: `${c.name} on ${SITE}`,
  };
  if (c.indexable) {
    meta.jsonLd = {
      '@context': 'https://schema.org', '@type': 'ProfilePage', url,
      mainEntity: { '@type': 'Person', name: c.name, alternateName: c.username, url },
    };
  }
  return meta;
}

function puzzleMeta(c, url) {
  const rule = CATEGORY[raw(c).rule] || raw(c).rule;
  // The prompt is author text (usually Vietnamese): kept out of the English description.
  const desc = `Gomoku puzzle ${c.name} on ${SITE}: ${rule} rules, ${c.boardSize}×${c.boardSize} board. Find the winning move.`;
  return { title: entityTitle('puzzle', c.name), description: clean(desc, DESC_MAX), url, ogType: 'website', robots: null, imageAlt: c.name };
}

const EVENT_STATUS = { active: 'EventScheduled', completed: 'EventScheduled', cancelled: 'EventCancelled' };

function tournamentMeta(c, url) {
  const name = raw(c).named === false ? 'Tournament' : c.name;
  const date = dateEn(c.startedAt);
  const desc = `Gomoku tournament ${name} on ${SITE}: ${FORMAT[raw(c).format] || raw(c).format}, ${c.players} players, `
    + `${STATUS[c.status] || c.status}${date ? `, started ${date}` : ''}.`;
  const event = {
    '@context': 'https://schema.org', '@type': 'Event', name, description: desc, url,
    eventStatus: `https://schema.org/${EVENT_STATUS[c.status] || 'EventScheduled'}`,
    eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
    location: { '@type': 'VirtualLocation', url },
  };
  if (c.startedAt) event.startDate = c.startedAt;
  if (c.completedAt) event.endDate = c.completedAt;
  if (c.organizer) event.organizer = { '@type': 'Person', name: c.organizer };
  return { title: entityTitle('tournament', name), description: clean(desc, DESC_MAX), url, ogType: 'website', robots: null, imageAlt: name, jsonLd: event };
}

const META_EN = { replay: replayMeta, profile: profileMeta, puzzle: puzzleMeta, tournament: tournamentMeta };

/** Entity page whose entity is missing/hidden: generic English text (served with noindex). */
const GENERIC_EN = {
  replay: { title: 'Gomoku Game Replay — Play3CR', description: 'Replay an online gomoku (caro) game move by move on Play3CR.', i18n: 'replay.title' },
  profile: { title: 'Gomoku Player Profile — Play3CR', description: 'Gomoku player profile on Play3CR: Elo rating, results and game history.', i18n: 'profile.title' },
  puzzle: { title: 'Gomoku Puzzle — Play3CR', description: 'Solve a gomoku (caro) puzzle on Play3CR: find the winning move in a set position.' },
  tournament: { title: 'Gomoku Tournament — Play3CR', description: 'Online gomoku (caro) tournament on Play3CR: standings, pairings and every game.' },
};

/** Static pages; `path` = clean app path of an indexable page (canonical + hreflang, urls.pagePath), null = none. */
const STATIC_EN = {
  home: { path: '/', i18n: 'lobby.title', title: 'Play Gomoku Online Free (Caro, Five in a Row) — Play3CR', description: 'Play gomoku (caro, five in a row) online for free on Play3CR: join a room, climb the Elo rankings, solve puzzles, enter tournaments and clubs.' },
  login: { path: '/login', i18n: 'login.title', title: 'Log in to Play Gomoku Online — Play3CR', description: 'Log in to Play3CR to play gomoku (caro) online for free: rated games, puzzles, tournaments, Wall and Portal rules.' },
  rankings: { path: '/rankings', i18n: 'rankings.title', title: 'Gomoku Rankings: Elo Leaderboard — Play3CR', description: 'Elo leaderboard of online gomoku (caro) players on Play3CR, per rule set, updated after every game.' },
  puzzles: { path: '/puzzles', title: 'Gomoku Puzzles: Tactics Training — Play3CR', i18n: 'puzzles.title', description: 'Gomoku (caro) puzzles on Play3CR: solve set positions and train winning tactics, free.' },
  clubs: { path: '/clubs', i18n: 'clubs.title', title: 'Gomoku Clubs — Play3CR', description: 'Find and join gomoku (caro) clubs on Play3CR: chat, internal tournaments and club rankings.' },
  club: { path: null, robots: 'noindex, follow', i18n: 'clubs.title', title: 'Gomoku Clubs — Play3CR', description: 'A gomoku (caro) club on Play3CR: members, chat and internal tournaments.' },
};

module.exports = { CATEGORY, FORMAT, STATUS, names, resultSentence, META_EN, GENERIC_EN, STATIC_EN, TITLE_SUFFIX_EN: TITLE_SUFFIX, entityTitleEn: entityTitle, dateEn };
