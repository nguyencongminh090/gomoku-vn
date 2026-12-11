'use strict';

/**
 * og-image.js — per-entity link-preview image, 1200×630 PNG (#546).
 *
 * GET /og/<kind>/<key>.png?v=<hash>[&src=t][&lang=en]  kind = replay | profile | puzzle | tournament
 *
 * A text card (decision Q4: names/result/date, no board), SVG → PNG with `sharp` (already a
 * dependency; no headless browser). Same visibility gate as the page meta (`loadCard`): a hidden or
 * missing entity is a 404 *before* any rendering, so random ids cost one indexed lookup.
 * Rendered PNGs are cached on disk by (kind, key, content hash); at most RENDER_CONCURRENCY renders
 * run at once and the cache directory is pruned to MAX_FILES (oldest first).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
const sharp = require('sharp');
const { getClientIpFromReq } = require('../utils/get-client-ip');
const { loadCard, cardVersion, escapeHtml: x, resultSentence } = require('./page-meta');
const en = require('./meta-en');

const W = 1200; const H = 630;
const KINDS = new Set(['replay', 'profile', 'puzzle', 'tournament']);
const RENDER_CONCURRENCY = 2;
const MAX_FILES = Number(process.env.OG_CACHE_MAX_FILES) || 5000;
const FONT = "Inter, 'Noto Sans', 'DejaVu Sans', sans-serif";
const C = { bg: '#161512', grid: '#2A2824', ink: '#F5F1E8', muted: '#A8A29E', accent: '#0F766E', gold: '#D6A84F' };

function cacheDir() {
  return process.env.OG_CACHE_DIR || path.join(__dirname, '..', 'data', 'og');
}

// ── SVG card ────────────────────────────────────────────────────────────────

/** Font size that keeps `text` on one line inside `width` px (≈0.56 em per char, Vietnamese diacritics included). */
function fit(text, width, max, min) {
  const n = Math.max(1, [...String(text)].length);
  return Math.max(min, Math.min(max, Math.floor(width / (n * 0.56))));
}

/** Truncate to what `size` px can hold in `width`. */
function cut(text, width, size) {
  const chars = [...String(text)];
  const room = Math.floor(width / (size * 0.5));
  return chars.length > room ? chars.slice(0, Math.max(1, room - 1)).join('') + '…' : chars.join('');
}

function txt(xp, yp, size, fill, body, weight = 400) {
  return `<text x="${xp}" y="${yp}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}">${x(body)}</text>`;
}

/**
 * Lines of the card body per kind: { label, rows: [{text, size, weight, fill, stone?, base, suffix, avail, min}] }.
 * Sizes here are a char-count estimate; `fitRows` corrects them with real text measurement before rendering.
 */
function cardLines(c, lang) {
  const TW = W - 160;
  const L = lang === 'en';
  const raw = c.raw || {};
  if (c.kind === 'replay') {
    const win = (side) => (c.winner === side ? '  ✓' : '');
    const row = (name, side) => {
      const s = fit(name + win(side), TW - 70, 64, 40);
      return { text: cut(name, TW - 70, s) + win(side), size: s, weight: 700, fill: C.ink, stone: side,
        base: name, suffix: win(side), avail: TW - 70, min: 36 };
    };
    const meta = [L ? en.resultSentence(c) : resultSentence(c), c.moves ? `${c.moves} ${L ? 'moves' : 'nước'}` : '', L ? en.dateEn(raw.at) : c.date].filter(Boolean).join(', ');
    const n = L ? en.names(c) : c;
    return {
      label: L ? (c.tournament ? 'TOURNAMENT GAME' : 'GAME') : c.tournament ? 'VÁN ĐẤU GIẢI' : 'VÁN ĐẤU',
      rows: [row(n.black, 'BLACK'), row(n.white, 'WHITE'),
        { text: cut(meta, TW, 34), size: 34, fill: C.muted, base: meta, suffix: '', avail: TW, min: 34 }],
    };
  }
  const title = (t) => {
    const s = fit(t, TW, 76, 48);
    return { text: cut(t, TW, s), size: s, weight: 800, fill: C.ink, base: t, suffix: '', avail: TW, min: 44 };
  };
  const sub = (t, fill = C.muted) => ({ text: cut(t, TW, 36), size: 36, fill, base: t, suffix: '', avail: TW, min: 36 });
  if (c.kind === 'profile') {
    const cat = L ? en.CATEGORY[raw.category] || raw.category : c.category;
    const rated = L ? `Elo ${c.rating} (${cat}), ${c.ratedGames} rated games` : `Elo ${c.rating} (${cat}), ${c.ratedGames} ván xếp hạng`;
    return {
      label: L ? 'PLAYER' : 'NGƯỜI CHƠI',
      rows: [title(c.name), sub('@' + c.username),
        c.rating != null ? sub(rated, C.ink) : sub(L ? 'No rated games yet' : 'Chưa có ván xếp hạng')],
    };
  }
  if (c.kind === 'puzzle') {
    const board = `${c.boardSize}×${c.boardSize}`;
    return {
      label: 'PUZZLE',
      // The prompt is author text (usually Vietnamese): left off the English card.
      rows: [title(c.name), sub(L ? `${en.CATEGORY[raw.rule] || raw.rule} rules, ${board} board` : `Luật ${c.rule}, bàn ${board}`, C.ink),
        ...(c.prompt && !L ? [sub(c.prompt)] : [])],
    };
  }
  const date = L ? en.dateEn(c.startedAt) : c.date;
  return {
    label: L ? 'TOURNAMENT' : 'GIẢI ĐẤU',
    rows: [title(L && raw.named === false ? 'Tournament' : c.name),
      sub(L ? `${en.FORMAT[raw.format] || raw.format}, ${c.players} players` : `${c.format}, ${c.players} người chơi`, C.ink),
      sub([L ? en.STATUS[c.status] || c.status : c.statusLabel, date ? `${L ? 'started' : 'bắt đầu'} ${date}` : ''].filter(Boolean).join(', '))],
  };
}

/** Real rendered width (px) of one line, via Pango — the same fontconfig fonts librsvg draws with. */
async function measure(text, size, weight = 400) {
  const markup = `<span font_family="${FONT.split(',')[0]}" font_weight="${weight}" size="${Math.round(size * 1024)}">${x(text)}</span>`;
  const m = await sharp({ text: { text: markup, dpi: 72, rgba: true } }).metadata();
  return m.width || 0;
}

/**
 * Make every row fit its width for real: shrink the font (down to `min`), then truncate with "…"
 * (binary search on length). The char-count estimate misses wide glyphs ("WWWW…") and narrow ones.
 */
async function fitRows(rows, measureFn = measure) {
  for (const r of rows) {
    if (r.base == null) continue;
    const full = r.base + r.suffix;
    let w = await measureFn(full, r.size, r.weight);
    if (w <= r.avail) { r.text = full; continue; }
    r.size = Math.max(r.min, Math.floor(r.size * r.avail / w));
    w = await measureFn(full, r.size, r.weight);
    if (w <= r.avail) { r.text = full; continue; }
    const chars = [...r.base];
    let lo = 1; let hi = chars.length - 1; let best = 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (await measureFn(chars.slice(0, mid).join('') + '…' + r.suffix, r.size, r.weight) <= r.avail) { best = mid; lo = mid + 1; } else hi = mid - 1;
    }
    r.text = chars.slice(0, best).join('').trimEnd() + '…' + r.suffix;
  }
  return rows;
}

/** @param {object} c card @param {{label, rows}} [lines] pre-fitted lines (default: estimate only) */
function cardSvg(c, lines = cardLines(c)) {
  const { label, rows } = lines;
  const CELL = 42; const grid = [];
  for (let gx = CELL / 2; gx < W; gx += CELL) grid.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${H}"/>`);
  for (let gy = CELL / 2; gy < H; gy += CELL) grid.push(`<line x1="0" y1="${gy}" x2="${W}" y2="${gy}"/>`);
  const out = [];
  let y = 230 + Math.round(rows[0].size * 0.95); // first baseline clears the label at y=196
  for (const r of rows) {
    let left = 80;
    if (r.stone) {
      const fill = r.stone === 'BLACK' ? '#0B0B0A' : C.ink;
      out.push(`<circle cx="${left + 24}" cy="${y - r.size * 0.36}" r="24" fill="${fill}" stroke="${C.muted}" stroke-width="2"/>`);
      left += 70;
    }
    out.push(txt(left, y, r.size, r.fill, r.text, r.weight));
    y += Math.round(r.size * 1.45);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" fill="${C.bg}"/>
  <g stroke="${C.grid}" stroke-width="1.5" opacity="0.6">${grid.join('')}</g>
  <rect x="0" y="0" width="12" height="${H}" fill="${C.accent}"/>
  <rect x="80" y="72" width="64" height="64" rx="16" fill="${C.ink}"/>
  ${txt(97, 119, 40, C.bg, 'P', 800)}
  ${txt(164, 118, 44, C.ink, 'Play3CR', 800)}
  ${txt(80, 196, 28, C.gold, label, 700)}
  ${out.join('\n  ')}
  ${txt(80, H - 56, 28, C.muted, 'play3cr.win', 600)}
</svg>`;
}

// ── Render + disk cache ─────────────────────────────────────────────────────

let active = 0;
const waiting = [];
function withSlot(fn) {
  return new Promise((resolve, reject) => {
    const run = () => {
      active += 1;
      Promise.resolve().then(fn).then(resolve, reject).finally(() => {
        active -= 1;
        const nxt = waiting.shift();
        if (nxt) nxt();
      });
    };
    if (active < RENDER_CONCURRENCY) run(); else waiting.push(run);
  });
}

const inflight = new Map();
let writesSincePrune = 0;

function fileFor(kind, key, v) {
  const h = crypto.createHash('sha1').update(`${kind}\0${key}`).digest('hex').slice(0, 16);
  return path.join(cacheDir(), `${kind}-${h}-${v}.png`);
}

async function prune(dir) {
  const names = (await fs.promises.readdir(dir)).filter((n) => n.endsWith('.png'));
  if (names.length <= MAX_FILES) return;
  const stats = await Promise.all(names.map(async (n) => {
    try { return { n, t: (await fs.promises.stat(path.join(dir, n))).mtimeMs }; } catch (_) { return null; }
  }));
  const old = stats.filter(Boolean).sort((a, b) => a.t - b.t).slice(0, names.length - Math.floor(MAX_FILES * 0.9));
  await Promise.all(old.map((s) => fs.promises.unlink(path.join(dir, s.n)).catch(() => {})));
}

/** PNG bytes for a card, from disk or freshly rendered (one render per file at a time). */
async function pngFor(card, key, lang) {
  const v = cardVersion(card, lang); // part of the file name: vi and en never collide
  const file = fileFor(card.kind, key, v);
  try { return await fs.promises.readFile(file); } catch (_) { /* miss */ }
  if (inflight.has(file)) return inflight.get(file);
  const p = withSlot(async () => {
    const lines = cardLines(card, lang);
    await fitRows(lines.rows);
    const buf = await sharp(Buffer.from(cardSvg(card, lines))).png({ compressionLevel: 9, palette: true }).toBuffer();
    const dir = path.dirname(file);
    await fs.promises.mkdir(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.promises.writeFile(tmp, buf);
    await fs.promises.rename(tmp, file); // atomic: readers never see a half-written PNG
    writesSincePrune += 1;
    if (writesSincePrune >= 100) { writesSincePrune = 0; prune(dir).catch(() => {}); }
    return buf;
  }).finally(() => inflight.delete(file));
  inflight.set(file, p);
  return p;
}

// ── Router ──────────────────────────────────────────────────────────────────

function paramsFor(kind, key, query) {
  if (kind === 'profile') return { username: key };
  if (kind === 'replay') return { id: key, source: query.src === 't' ? 'tournament' : undefined };
  return { id: key };
}

function ogImageRouter() {
  const router = express.Router();
  router.use(rateLimit({
    windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false,
    keyGenerator: (req) => ipKeyGenerator(getClientIpFromReq(req) || ''),
  }));
  router.get('/:kind/:file', async (req, res, next) => {
    const { kind } = req.params;
    const m = /^(.{1,64})\.png$/.exec(req.params.file);
    if (!KINDS.has(kind) || !m) return res.status(404).type('text/plain').send('Not found');
    const key = m[1];
    let card;
    try { card = loadCard(kind, paramsFor(kind, key, req.query)); } catch (err) { return next(err); }
    if (!card) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(404).type('text/plain').send('Not found');
    }
    const lang = req.query.lang === 'en' ? 'en' : 'vi';
    try {
      const buf = await pngFor(card, kind === 'replay' && card.tournament ? `t:${key}` : key, lang);
      // Exact current version → immutable (a change makes a new ?v=); anything else → short TTL.
      res.setHeader('Cache-Control', req.query.v === cardVersion(card, lang)
        ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
      res.type('png').send(buf);
    } catch (err) { next(err); }
  });
  return router;
}

module.exports = { ogImageRouter, cardSvg, cardLines, fitRows, measure, pngFor, fileFor, KINDS, _state: { inflight } };
