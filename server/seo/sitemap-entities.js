'use strict';

/**
 * sitemap-entities.js — per-entity URLs for /sitemap.xml (#546).
 * Same index rules as page-meta.js: approved puzzles; profiles with ≥1 rated game and
 * hide_history = 0; non-club, non-draft tournaments (#547). Replays are noindex, so never listed.
 * Capped under the 50 000-URL sitemap limit (each entity twice: vi + en); the newest rows win.
 */

const { stmt } = require('../db/connection');
const { pagePath } = require('./urls');

// Every entity is listed twice (vi + /en, #548): 2 × 22 000 + fixed paths stays under 50 000.
const CAP = { puzzle: 4000, profile: 14000, tournament: 4000 };

function day(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** @returns {{path: string, lastmod: string|null}[]} */
function sitemapEntities() {
  const out = [];
  for (const r of stmt(`SELECT id, COALESCE(updated_at, created_at) AS t FROM puzzles
      WHERE status = 'approved' ORDER BY created_at DESC LIMIT ?`).all(CAP.puzzle)) {
    out.push({ path: `/puzzle/${encodeURIComponent(r.id)}`, lastmod: day(r.t) });
  }
  for (const r of stmt(`SELECT u.username FROM users u
      WHERE COALESCE(u.hide_history, 0) = 0
        AND EXISTS (SELECT 1 FROM ratings r WHERE r.user_id = u.id AND r.games > 0)
      ORDER BY u.created_at DESC LIMIT ?`).all(CAP.profile)) {
    out.push({ path: `/u/${encodeURIComponent(r.username)}`, lastmod: null });
  }
  for (const r of stmt(`SELECT id, COALESCE(completed_at, cancelled_at, started_at, created_at) AS t FROM tournaments
      WHERE club_id IS NULL AND status != 'draft' ORDER BY created_at DESC LIMIT ?`).all(CAP.tournament)) {
    out.push({ path: `${pagePath('/tournament')}?id=${encodeURIComponent(r.id)}`, lastmod: day(r.t) });
  }
  return out;
}

module.exports = { sitemapEntities, CAP };
