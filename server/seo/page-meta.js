'use strict';

/**
 * page-meta.js — server-rendered <head> meta for public entity pages (#546).
 *
 * Link-preview bots (FB, Zalo, Discord) never run JS, so replay / profile / puzzle / tournament
 * pages get their title, description, og:*, canonical, robots and JSON-LD injected into the
 * `<!--seo:head-->…<!--/seo:head-->` block of the static template. The rest of the file (asset
 * `?v=` hashes included) is sent byte-for-byte.
 *
 * Visibility follows the logged-out API of each entity (features/seo-public-pages/planning.md):
 *   replay      public by id; always `noindex, follow` (decision Q1)
 *   profile     index only with ≥1 rated game and hide_history = 0 (Q2)
 *   puzzle      approved only, else generic page + noindex
 *   tournament  non-club, non-draft: indexable + Event JSON-LD (logged-out page reads the public API, #547)
 * Missing / hidden entity → the template's generic block plus `noindex`.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { stmt } = require('../db/connection');
const { decodeMoves } = require('../db/moves-codec');
const { resolveWinnerSeat } = require('../db/games');
const { SITE_ORIGIN } = require('../middleware/seo');
const { langUrl, alternates, setHtmlLang, OG_LOCALE } = require('./lang');
const { META_EN, GENERIC_EN, STATIC_EN } = require('./meta-en');
const { pagePath } = require('./urls');

const OPEN = '<!--seo:head-->';
const CLOSE = '<!--/seo:head-->';
const SITE = 'Play3CR';
const CATEGORY_LABEL = { freestyle: 'Tự do', standard: 'Tiêu chuẩn', caro: 'Caro', renju: 'Renju' };
const REASON_LABEL = { timeout: 'hết giờ', resign: 'đầu hàng', resignation: 'đầu hàng', abandon: 'bỏ ván', disconnect: 'mất kết nối' };

// ── Escaping ────────────────────────────────────────────────────────────────

/** Text/attribute-safe HTML escape. Every injected value goes through this. */
function escapeHtml(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** JSON for a <script type="application/ld+json"> body: `<`, `>`, `&`, U+2028/9 can't break out. */
function jsonLdText(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** Collapse whitespace/control chars and cap length (user text: names, titles). */
function clean(s, max = 80) {
  const t = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

/** Short stable hash of the fields drawn on an OG card — its `?v=` (FB/Zalo cache per URL). The vi hash has no suffix, so shared previews stay valid. */
function cardVersion(card, lang) {
  return crypto.createHash('sha1').update(JSON.stringify(card) + (lang === 'en' ? 'en' : '')).digest('hex').slice(0, 10);
}

function dateVi(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  // Vietnam time (UTC+7, no DST) so a game at 23:30 local isn't dated the day before.
  const v = new Date(d.getTime() + 7 * 3600 * 1000);
  return `${p(v.getUTCDate())}/${p(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
}

// ── Entity loaders (DB) ─────────────────────────────────────────────────────

/** Raw codes for the English meta (#548); non-enumerable so the OG card hash `v` is unchanged. */
function withRaw(card, raw) {
  Object.defineProperty(card, 'raw', { value: raw, enumerable: false });
  return card;
}

function movesCount(moves) {
  if (Array.isArray(moves)) return moves.length;
  try { const a = JSON.parse(moves || '[]'); return Array.isArray(a) ? a.length : 0; } catch (_) { return 0; }
}

/**
 * A finished game as card data. `source` 'tournament' reads tournament_games (a separate table,
 * reached by /replay/<id>?source=tournament), anything else the casual `games` table.
 */
function loadReplay(id, source) {
  const key = String(id || '').slice(0, 64);
  if (!key) return null;
  const tour = source === 'tournament';
  const row = tour
    ? stmt('SELECT id, black_player_name, white_player_name, winner, reason, board_size, moves, started_at, ended_at FROM tournament_games WHERE id = ?').get(key)
    : stmt(`SELECT id, black_player_id, white_player_id, black_player_name, white_player_name, winner, winner_color,
              reason, board_size, moves, started_at, ended_at FROM games WHERE id = ?`).get(key);
  if (!row) return null;
  let moves = movesCount(row.moves);
  if (!tour) {
    // F521: casual moves may live only in the binary side table.
    const bin = stmt('SELECT data FROM game_moves WHERE game_id = ?').get(key);
    if (bin) { try { moves = decodeMoves(bin.data).length; } catch (_) { /* keep the JSON count */ } }
  }
  const black = clean(row.black_player_name, 40) || 'Đen';
  const white = clean(row.white_player_name, 40) || 'Trắng';
  // Casual rows may hold a legacy winner (player id / name); resolveWinnerSeat is the one normalizer.
  const draw = row.winner === 'draw' || row.winner_color === 'DRAW';
  const seat = tour ? (row.winner === 'BLACK' || row.winner === 'WHITE' ? row.winner : null) : resolveWinnerSeat(row);
  const winner = draw ? 'draw' : seat;
  return withRaw({
    kind: 'replay', id: row.id, tournament: tour, black, white, winner,
    reason: REASON_LABEL[row.reason] || '', moves, boardSize: row.board_size,
    date: dateVi(row.ended_at || row.started_at),
  }, { reason: row.reason, at: row.ended_at || row.started_at, namedBlack: !!row.black_player_name, namedWhite: !!row.white_player_name });
}

function loadProfile(username) {
  const u = stmt('SELECT id, username, display_name, hide_history FROM users WHERE username = ? COLLATE NOCASE')
    .get(String(username || '').slice(0, 40));
  if (!u) return null;
  const ratings = stmt('SELECT category, rating, games FROM ratings WHERE user_id = ? AND games > 0 ORDER BY games DESC, rating DESC').all(u.id);
  const top = ratings[0] || null;
  return withRaw({
    kind: 'profile', username: u.username, name: clean(u.display_name, 40) || u.username,
    rating: top ? Math.round(top.rating) : null,
    category: top ? (CATEGORY_LABEL[top.category] || top.category) : null,
    ratedGames: ratings.reduce((s, r) => s + r.games, 0),
    indexable: ratings.length > 0 && !u.hide_history,
  }, { category: top ? top.category : null, heading: u.display_name || u.username });
}

function loadPuzzle(id) {
  const key = String(id || '').slice(0, 64);
  const row = /^\d{1,9}$/.test(key)
    ? stmt('SELECT id, number, title, prompt, rule, board_size, level, status FROM puzzles WHERE number = ?').get(Number(key))
    : stmt('SELECT id, number, title, prompt, rule, board_size, level, status FROM puzzles WHERE id = ?').get(key);
  if (!row || row.status !== 'approved') return null; // same gate as PuzzleService.getPuzzle for logged-out
  const title = clean(row.title, 60);
  return withRaw({
    kind: 'puzzle', id: row.id, number: row.number, name: row.number ? `${title} #${row.number}` : title,
    prompt: clean(row.prompt, 140), rule: CATEGORY_LABEL[row.rule] || row.rule, boardSize: row.board_size,
  }, { rule: row.rule, heading: row.number ? `${row.title} #${row.number}` : row.title });
}

const TOUR_STATUS = { active: 'Đang diễn ra', completed: 'Đã kết thúc', cancelled: 'Đã hủy' };
const TOUR_FORMAT = { swiss: 'Hệ Thụy Sĩ', round_robin: 'Vòng tròn', double_elim: 'Loại kép' };

function loadTournament(id) {
  const row = stmt('SELECT id, name, format, status, organizer_name, created_at, started_at, completed_at, club_id FROM tournaments WHERE id = ?')
    .get(String(id || '').slice(0, 64));
  // Club-hosted and draft tournaments stay generic (decision Q3).
  if (!row || row.club_id || row.status === 'draft') return null;
  const players = stmt('SELECT COUNT(*) AS n FROM tournament_players WHERE tournament_id = ? AND withdrawn = 0').get(row.id).n;
  return withRaw({
    kind: 'tournament', id: row.id, name: clean(row.name, 60) || 'Giải đấu',
    status: row.status, statusLabel: TOUR_STATUS[row.status] || row.status,
    format: TOUR_FORMAT[row.format] || row.format, players,
    organizer: clean(row.organizer_name, 40),
    startedAt: row.started_at || row.created_at, completedAt: row.completed_at,
    date: dateVi(row.started_at || row.created_at),
  }, { format: row.format, named: !!clean(row.name, 60), heading: row.name || 'Giải đấu' });
}

// ── Meta per kind ───────────────────────────────────────────────────────────

// #548: keyword first, brand last; title ≤ 60 and description ≤ 160 chars (the entity name gives way).
const TITLE_MAX = 60;
const DESC_MAX = 160;
const TITLE_SUFFIX = {
  replay: ' — Ván Cờ Caro — Play3CR',
  profile: ' — Kỳ thủ Cờ Caro — Play3CR',
  puzzle: ' — Puzzle Cờ Caro — Play3CR',
  tournament: ' — Giải đấu Cờ Caro — Play3CR',
};
function entityTitle(kind, name) {
  const suffix = TITLE_SUFFIX[kind];
  return clean(name, TITLE_MAX - suffix.length) + suffix;
}

function ogImageUrl(card, lang) {
  const key = card.kind === 'profile' ? card.username : card.id;
  const src = card.kind === 'replay' && card.tournament ? '&src=t' : '';
  return `${SITE_ORIGIN}/og/${card.kind}/${encodeURIComponent(key)}.png?v=${cardVersion(card, lang)}${src}${lang === 'en' ? '&lang=en' : ''}`;
}

function resultSentence(c) {
  if (c.winner === 'draw') return 'Hòa';
  if (!c.winner) return 'Chưa có kết quả';
  return `${c.winner === 'BLACK' ? c.black : c.white} thắng${c.reason ? ` (${c.reason})` : ''}`;
}

function replayMeta(c, url) {
  const parts = [`Ván cờ caro online ${c.black} (Đen) gặp ${c.white} (Trắng) trên ${SITE}.`, `${resultSentence(c)}.`];
  if (c.moves) parts.push(`${c.moves} nước.`);
  if (c.date) parts.push(`Ngày ${c.date}.`);
  return {
    title: entityTitle('replay', `${c.black} vs ${c.white}`), description: clean(parts.join(' '), DESC_MAX), url,
    robots: 'noindex, follow', ogType: 'website', imageAlt: `${c.black} vs ${c.white}: ${resultSentence(c)}`,
  };
}

function profileMeta(c, url) {
  const desc = c.rating != null
    ? `Hồ sơ kỳ thủ cờ caro ${c.name} trên ${SITE}: Elo ${c.rating} (${c.category}), ${c.ratedGames} ván xếp hạng.`
    : `Hồ sơ kỳ thủ cờ caro ${c.name} trên ${SITE}.`;
  const meta = {
    title: entityTitle('profile', c.name), description: clean(desc, DESC_MAX), url, ogType: 'profile',
    robots: c.indexable ? null : 'noindex, follow', imageAlt: `${c.name} trên ${SITE}`,
  };
  // JSON-LD only for what the page shows to everyone (name, handle); stats may be hidden.
  if (c.indexable) {
    meta.jsonLd = {
      '@context': 'https://schema.org', '@type': 'ProfilePage', url,
      mainEntity: { '@type': 'Person', name: c.name, alternateName: c.username, url },
    };
  }
  return meta;
}

function puzzleMeta(c, url) {
  const desc = `Puzzle cờ caro ${c.name} trên ${SITE}: luật ${c.rule}, bàn ${c.boardSize}×${c.boardSize}.${c.prompt ? ' ' + c.prompt : ''}`;
  return { title: entityTitle('puzzle', c.name), description: clean(desc, DESC_MAX), url, ogType: 'website', robots: null, imageAlt: c.name };
}

const EVENT_STATUS = { active: 'EventScheduled', completed: 'EventScheduled', cancelled: 'EventCancelled' };

function tournamentMeta(c, url) {
  const desc = `Giải đấu cờ caro ${c.name} trên ${SITE}: ${c.format}, ${c.players} người chơi, ${c.statusLabel.toLowerCase()}`
    + `${c.date ? `, bắt đầu ${c.date}` : ''}.`;
  // #547: the page renders logged-out from GET /api/tournaments/:id/public, so it is indexable.
  const event = {
    '@context': 'https://schema.org', '@type': 'Event', name: c.name, description: desc, url,
    eventStatus: `https://schema.org/${EVENT_STATUS[c.status] || 'EventScheduled'}`,
    eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
    location: { '@type': 'VirtualLocation', url },
  };
  if (c.startedAt) event.startDate = c.startedAt;
  if (c.completedAt) event.endDate = c.completedAt;
  if (c.organizer) event.organizer = { '@type': 'Person', name: c.organizer };
  return { title: entityTitle('tournament', c.name), description: clean(desc, DESC_MAX), url, ogType: 'website', robots: null, imageAlt: c.name, jsonLd: event };
}

const LOADERS = {
  replay: (p) => loadReplay(p.id, p.source),
  profile: (p) => loadProfile(p.username),
  puzzle: (p) => loadPuzzle(p.id),
  tournament: (p) => loadTournament(p.id),
};
const META = { replay: replayMeta, profile: profileMeta, puzzle: puzzleMeta, tournament: tournamentMeta };

/** App path (no origin, no /en) of an entity's page. */
const PATH_OF = {
  replay: (c) => `/replay/${encodeURIComponent(c.id)}${c.tournament ? '?source=tournament' : ''}`,
  profile: (c) => `/u/${encodeURIComponent(c.username)}`,
  puzzle: (c) => `/puzzle/${encodeURIComponent(c.id)}`,
  tournament: (c) => `${pagePath('/tournament')}?id=${encodeURIComponent(c.id)}`,
};

/** Card data for one entity, or null when it doesn't exist / isn't public. */
function loadCard(kind, params) {
  const fn = LOADERS[kind];
  return fn ? fn(params || {}) : null;
}

/**
 * Full meta (incl. OG image URL) for one entity in `lang` (vi|en), or null. Canonical = own-language
 * URL; indexable pages also carry hreflang alternates (#548) and the OG card is drawn in `lang` (#615).
 * `summary` is the visible text the v2 shell puts in <body> (#615).
 */
function metaFor(kind, params, lang = 'vi') {
  const card = loadCard(kind, params);
  if (!card) return null;
  const p = PATH_OF[kind](card);
  const build = lang === 'en' ? META_EN[kind] : META[kind];
  const m = { ...build(card, langUrl(p, lang)), image: ogImageUrl(card, lang), lang };
  m.summary = { title: (card.raw && card.raw.heading) || card.name, text: m.description, path: p };
  if (!m.robots) m.alternates = alternates(p);
  if (m.jsonLd && m.jsonLd['@type'] === 'Event') m.jsonLd.image = m.image; // #614
  return m;
}

// ── Head rendering + template injection ─────────────────────────────────────

const otherLocale = (lang) => `<meta property="og:locale:alternate" content="${OG_LOCALE[lang === 'en' ? 'vi' : 'en']}" />`;

/** `/` only (#614): the site and who runs it, both visible on the home page. */
function siteJsonLd(lang) {
  const url = langUrl('/', lang);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: SITE, url, inLanguage: lang },
      { '@type': 'Organization', name: SITE, url: `${SITE_ORIGIN}/`, logo: `${SITE_ORIGIN}/assets/brand/logo-mark.svg` },
    ],
  };
}

function buildHead(m) {
  const e = escapeHtml;
  const lines = [
    `<title>${e(m.title)}</title>`,
    `<meta name="description" content="${e(m.description)}" />`,
  ];
  if (m.robots) lines.push(`<meta name="robots" content="${e(m.robots)}" />`);
  if (m.url) lines.push(`<link rel="canonical" href="${e(m.url)}" />`);
  for (const alt of m.alternates || []) lines.push(`<link rel="alternate" hreflang="${e(alt.hreflang)}" href="${e(alt.href)}" />`);
  lines.push(
    `<meta property="og:site_name" content="${SITE}" />`,
    `<meta property="og:type" content="${e(m.ogType || 'website')}" />`,
    `<meta property="og:title" content="${e(m.title)}" />`,
    `<meta property="og:description" content="${e(m.description)}" />`,
    ...(m.url ? [`<meta property="og:url" content="${e(m.url)}" />`] : []),
    `<meta property="og:image" content="${e(m.image)}" />`,
    '<meta property="og:image:type" content="image/png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${e(m.imageAlt || m.title)}" />`,
    `<meta property="og:locale" content="${OG_LOCALE[m.lang] || OG_LOCALE.vi}" />`,
    ...(m.alternates ? [otherLocale(m.lang)] : []),
    '<meta name="twitter:card" content="summary_large_image" />',
  );
  if (m.jsonLd) lines.push(`<script type="application/ld+json">${jsonLdText(m.jsonLd)}</script>`);
  return lines.join('\n  ');
}

/** Replace the marked block; `block` null keeps the generic one and adds noindex. */
function injectHead(html, block) {
  const a = html.indexOf(OPEN);
  const b = html.indexOf(CLOSE, a + OPEN.length);
  if (a < 0 || b < 0) return html; // unmarked template: serve as-is
  const kept = html.slice(a + OPEN.length, b);
  const inner = block == null
    ? kept + (kept.includes('name="robots"') ? '' : '  <meta name="robots" content="noindex, follow" />\n  ')
    : `\n  ${block}\n  `;
  return html.slice(0, a + OPEN.length) + inner + html.slice(b);
}

// Templates are re-read when their mtime changes (cache-bust --write rewrites them in place).
const templates = new Map();
function readTemplate(file) {
  const st = fs.statSync(file);
  const hit = templates.get(file);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.html;
  const html = fs.readFileSync(file, 'utf8');
  templates.set(file, { mtimeMs: st.mtimeMs, size: st.size, html });
  return html;
}

const DEFAULT_IMAGE = `${SITE_ORIGIN}/assets/brand/og-default.png`;

/**
 * `file` with per-entity meta in `lang` (vi|en). Pure: the v1 route (seoPage) and the v2 root shell (#599) both
 * call it, so both send the same <head>. Throws only when the template can't be read.
 * @param {string} file absolute template path
 * @param {string} kind replay|profile|puzzle|tournament
 * @param {object} params loader params
 * @param {'vi'|'en'} lang
 */
function renderEntity(file, kind, params, lang) {
  const html = readTemplate(file);
  let meta = null;
  let failed = false;
  try { meta = metaFor(kind, params, lang); } catch (_) { failed = true; } // DB hiccup → generic page, never a 500
  // #614: 404 for an entity the logged-out API doesn't show (the loaders apply the same gates). A bare page
  // without id/username is not an entity.
  const missing = !meta && !failed && !!(params.id || params.username);
  if (!meta && lang === 'en') meta = { ...GENERIC_EN[kind], image: DEFAULT_IMAGE, robots: 'noindex, follow', lang };
  const out = injectHead(html, meta ? buildHead(meta) : null);
  return { html: lang === 'en' ? setHtmlLang(out, 'en') : out, missing, summary: (meta && meta.summary) || null };
}

const seoHtml = (file, kind, params, lang) => renderEntity(file, kind, params, lang).html;

/** Is `/c/<slug>` a club a logged-out visitor can open? A DB error counts as yes. */
function clubVisible(slug) {
  try {
    const row = stmt('SELECT hidden FROM clubs WHERE slug = ?').get(String(slug || '').toLowerCase().slice(0, 60));
    return !!row && !row.hidden;
  } catch (_) { return true; }
}

/**
 * A static page (lobby, login, rankings, puzzles, clubs, club) in `lang` (#548). vi: the template's own block +
 * hreflang; en: the block rebuilt from STATIC_EN. Pure, shared with the v2 root shell (#599).
 */
function staticSeoHtml(file, page, lang) {
  const html = readTemplate(file);
  const def = STATIC_EN[page];
  const p = def.path && pagePath(def.path);
  const jsonLd = page === 'home' ? siteJsonLd(lang) : null;
  if (lang === 'en') {
    const m = {
      title: def.title, description: def.description, url: p ? langUrl(p, 'en') : null, robots: def.robots, jsonLd,
      alternates: p ? alternates(p) : null, ogType: 'website', image: DEFAULT_IMAGE,
      imageAlt: 'Play3CR — Play gomoku online', lang: 'en',
    };
    return setHtmlLang(injectHead(html, buildHead(m)), 'en');
  }
  if (!p) return html;
  // The template's canonical + og:url are the `.html` form; V2_ROOT serves the clean one.
  const own = p === def.path ? html.split(`"${SITE_ORIGIN}${def.path}.html"`).join(`"${SITE_ORIGIN}${p}"`) : html;
  const extra = [
    ...alternates(p).map((x) => `<link rel="alternate" hreflang="${escapeHtml(x.hreflang)}" href="${escapeHtml(x.href)}" />`),
    otherLocale('vi'),
    ...(jsonLd ? [`<script type="application/ld+json">${jsonLdText(jsonLd)}</script>`] : []),
  ].join('\n  ');
  const at = own.indexOf(CLOSE);
  return at < 0 ? own : `${own.slice(0, at)}${extra}\n  ${own.slice(at)}`;
}

/**
 * Express handler serving `file` with per-entity meta.
 * @param {string} file absolute template path
 * @param {string} kind replay|profile|puzzle|tournament
 * @param {(req)=>object} paramsOf request → loader params
 * @param {(res)=>void} [setHeaders] the HTML cache policy used by the other page routes
 */
function seoPage(file, kind, paramsOf, setHeaders) {
  return (req, res, next) => {
    let page;
    try { page = renderEntity(file, kind, paramsOf(req), req.lang === 'en' ? 'en' : 'vi'); } catch (err) { return next(err); }
    if (setHeaders) setHeaders(res);
    res.status(page.missing ? 404 : 200).type('html').send(page.html);
  };
}

/** Express handler for a static page in the request's language (#548); see staticSeoHtml. */
function staticSeoPage(file, page, setHeaders, isMissing) {
  return (req, res, next) => {
    let html;
    try { html = staticSeoHtml(file, page, req.lang === 'en' ? 'en' : 'vi'); } catch (err) { return next(err); }
    if (setHeaders) setHeaders(res);
    res.status(isMissing && isMissing(req) ? 404 : 200).type('html').send(html);
  };
}

module.exports = {
  OPEN, CLOSE, TITLE_MAX, DESC_MAX, entityTitle, escapeHtml, jsonLdText, clean, cardVersion, dateVi,
  loadCard, metaFor, buildHead, injectHead, renderEntity, clubVisible, seoHtml, staticSeoHtml, seoPage, staticSeoPage, resultSentence, ogImageUrl, PATH_OF,
  _templates: templates,
};
