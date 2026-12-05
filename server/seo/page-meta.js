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

/** Short stable hash of the fields drawn on an OG card — its `?v=` (FB/Zalo cache per URL). */
function cardVersion(card) {
  return crypto.createHash('sha1').update(JSON.stringify(card)).digest('hex').slice(0, 10);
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
  return {
    kind: 'replay', id: row.id, tournament: tour, black, white, winner,
    reason: REASON_LABEL[row.reason] || '', moves, boardSize: row.board_size,
    date: dateVi(row.ended_at || row.started_at),
  };
}

function loadProfile(username) {
  const u = stmt('SELECT id, username, display_name, hide_history FROM users WHERE username = ? COLLATE NOCASE')
    .get(String(username || '').slice(0, 40));
  if (!u) return null;
  const ratings = stmt('SELECT category, rating, games FROM ratings WHERE user_id = ? AND games > 0 ORDER BY games DESC, rating DESC').all(u.id);
  const top = ratings[0] || null;
  return {
    kind: 'profile', username: u.username, name: clean(u.display_name, 40) || u.username,
    rating: top ? Math.round(top.rating) : null,
    category: top ? (CATEGORY_LABEL[top.category] || top.category) : null,
    ratedGames: ratings.reduce((s, r) => s + r.games, 0),
    indexable: ratings.length > 0 && !u.hide_history,
  };
}

function loadPuzzle(id) {
  const key = String(id || '').slice(0, 64);
  const row = /^\d{1,9}$/.test(key)
    ? stmt('SELECT id, number, title, prompt, rule, board_size, level, status FROM puzzles WHERE number = ?').get(Number(key))
    : stmt('SELECT id, number, title, prompt, rule, board_size, level, status FROM puzzles WHERE id = ?').get(key);
  if (!row || row.status !== 'approved') return null; // same gate as PuzzleService.getPuzzle for logged-out
  const title = clean(row.title, 60);
  return {
    kind: 'puzzle', id: row.id, number: row.number, name: row.number ? `${title} #${row.number}` : title,
    prompt: clean(row.prompt, 140), rule: CATEGORY_LABEL[row.rule] || row.rule, boardSize: row.board_size,
  };
}

const TOUR_STATUS = { active: 'Đang diễn ra', completed: 'Đã kết thúc', cancelled: 'Đã hủy' };
const TOUR_FORMAT = { swiss: 'Hệ Thụy Sĩ', round_robin: 'Vòng tròn', double_elim: 'Loại kép' };

function loadTournament(id) {
  const row = stmt('SELECT id, name, format, status, organizer_name, created_at, started_at, completed_at, club_id FROM tournaments WHERE id = ?')
    .get(String(id || '').slice(0, 64));
  // Club-hosted and draft tournaments stay generic (decision Q3).
  if (!row || row.club_id || row.status === 'draft') return null;
  const players = stmt('SELECT COUNT(*) AS n FROM tournament_players WHERE tournament_id = ? AND withdrawn = 0').get(row.id).n;
  return {
    kind: 'tournament', id: row.id, name: clean(row.name, 60) || 'Giải đấu',
    status: row.status, statusLabel: TOUR_STATUS[row.status] || row.status,
    format: TOUR_FORMAT[row.format] || row.format, players,
    organizer: clean(row.organizer_name, 40),
    startedAt: row.started_at || row.created_at, completedAt: row.completed_at,
    date: dateVi(row.started_at || row.created_at),
  };
}

// ── Meta per kind ───────────────────────────────────────────────────────────

function ogImageUrl(card) {
  const key = card.kind === 'profile' ? card.username : card.id;
  const src = card.kind === 'replay' && card.tournament ? '&src=t' : '';
  return `${SITE_ORIGIN}/og/${card.kind}/${encodeURIComponent(key)}.png?v=${cardVersion(card)}${src}`;
}

function resultSentence(c) {
  if (c.winner === 'draw') return 'Hòa';
  if (!c.winner) return 'Chưa có kết quả';
  return `${c.winner === 'BLACK' ? c.black : c.white} thắng${c.reason ? ` (${c.reason})` : ''}`;
}

function replayMeta(c) {
  const url = `${SITE_ORIGIN}/replay/${encodeURIComponent(c.id)}${c.tournament ? '?source=tournament' : ''}`;
  const parts = [`Ván Caro ${c.black} (Đen) gặp ${c.white} (Trắng) trên ${SITE}.`, `${resultSentence(c)}.`];
  if (c.moves) parts.push(`${c.moves} nước.`);
  if (c.date) parts.push(`Ngày ${c.date}.`);
  return {
    title: `${SITE} — ${c.black} vs ${c.white}`, description: parts.join(' '), url,
    robots: 'noindex, follow', ogType: 'website', imageAlt: `${c.black} vs ${c.white}: ${resultSentence(c)}`,
  };
}

function profileMeta(c) {
  const url = `${SITE_ORIGIN}/u/${encodeURIComponent(c.username)}`;
  const desc = c.rating != null
    ? `Hồ sơ người chơi Caro ${c.name} trên ${SITE}: Elo ${c.rating} (${c.category}), ${c.ratedGames} ván xếp hạng.`
    : `Hồ sơ người chơi Caro ${c.name} trên ${SITE}.`;
  const meta = {
    title: `${SITE} — ${c.name}`, description: desc, url, ogType: 'profile',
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

function puzzleMeta(c) {
  const url = `${SITE_ORIGIN}/puzzle/${encodeURIComponent(c.id)}`;
  const desc = `Puzzle Caro ${c.name} trên ${SITE}: luật ${c.rule}, bàn ${c.boardSize}×${c.boardSize}.${c.prompt ? ' ' + c.prompt : ''}`;
  return { title: `${SITE} — ${c.name}`, description: clean(desc, 200), url, ogType: 'website', robots: null, imageAlt: c.name };
}

const EVENT_STATUS = { active: 'EventScheduled', completed: 'EventScheduled', cancelled: 'EventCancelled' };

function tournamentMeta(c) {
  const url = `${SITE_ORIGIN}/tournament.html?id=${encodeURIComponent(c.id)}`;
  const desc = `Giải đấu Caro ${c.name} trên ${SITE}: ${c.format}, ${c.players} người chơi, ${c.statusLabel.toLowerCase()}`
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
  return { title: `${SITE} — ${c.name}`, description: desc, url, ogType: 'website', robots: null, imageAlt: c.name, jsonLd: event };
}

const LOADERS = {
  replay: (p) => loadReplay(p.id, p.source),
  profile: (p) => loadProfile(p.username),
  puzzle: (p) => loadPuzzle(p.id),
  tournament: (p) => loadTournament(p.id),
};
const META = { replay: replayMeta, profile: profileMeta, puzzle: puzzleMeta, tournament: tournamentMeta };

/** Card data for one entity, or null when it doesn't exist / isn't public. */
function loadCard(kind, params) {
  const fn = LOADERS[kind];
  return fn ? fn(params || {}) : null;
}

/** Full meta (incl. OG image URL) for one entity, or null. */
function metaFor(kind, params) {
  const card = loadCard(kind, params);
  if (!card) return null;
  return { ...META[kind](card), image: ogImageUrl(card) };
}

// ── Head rendering + template injection ─────────────────────────────────────

function buildHead(m) {
  const e = escapeHtml;
  const lines = [
    `<title>${e(m.title)}</title>`,
    `<meta name="description" content="${e(m.description)}" />`,
  ];
  if (m.robots) lines.push(`<meta name="robots" content="${e(m.robots)}" />`);
  lines.push(
    `<link rel="canonical" href="${e(m.url)}" />`,
    `<meta property="og:site_name" content="${SITE}" />`,
    `<meta property="og:type" content="${e(m.ogType || 'website')}" />`,
    `<meta property="og:title" content="${e(m.title)}" />`,
    `<meta property="og:description" content="${e(m.description)}" />`,
    `<meta property="og:url" content="${e(m.url)}" />`,
    `<meta property="og:image" content="${e(m.image)}" />`,
    '<meta property="og:image:type" content="image/png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${e(m.imageAlt || m.title)}" />`,
    '<meta property="og:locale" content="vi_VN" />',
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
  const inner = block == null
    ? html.slice(a + OPEN.length, b) + '  <meta name="robots" content="noindex, follow" />\n  '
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

/**
 * Express handler serving `file` with per-entity meta.
 * @param {string} file absolute template path
 * @param {string} kind replay|profile|puzzle|tournament
 * @param {(req)=>object} paramsOf request → loader params
 * @param {(res)=>void} [setHeaders] the HTML cache policy used by the other page routes
 */
function seoPage(file, kind, paramsOf, setHeaders) {
  return (req, res, next) => {
    let html;
    try { html = readTemplate(file); } catch (err) { return next(err); }
    let meta = null;
    try { meta = metaFor(kind, paramsOf(req)); } catch (_) { meta = null; } // DB hiccup → generic page, never a 500
    if (setHeaders) setHeaders(res);
    res.type('html').send(injectHead(html, meta ? buildHead(meta) : null));
  };
}

module.exports = {
  OPEN, CLOSE, escapeHtml, jsonLdText, clean, cardVersion, dateVi,
  loadCard, metaFor, buildHead, injectHead, seoPage, resultSentence, ogImageUrl,
  _templates: templates,
};
