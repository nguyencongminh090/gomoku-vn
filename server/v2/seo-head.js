'use strict';

/**
 * seo-head.js — the <head> SEO tags of a v2 page served at `/` (#599, V2_ROOT).
 *
 * v1's own page for the same URL is rendered with the same pure functions its routes use (seoHtml / staticSeoHtml in
 * server/seo/page-meta.js), and its SEO tags are copied: title, description, robots, canonical, hreflang, Open Graph,
 * Twitter, JSON-LD. One source, so the cutover changes no title, canonical or noindex that Google already knows.
 */

const fs = require('fs');
const path = require('path');
const { renderEntity, staticSeoHtml, clubVisible } = require('../seo/page-meta');

const CLIENT = path.join(__dirname, '..', '..', 'client');

/** v2 route name → how v1 renders that URL. `raw`: v1 serves the file as is. */
const V1_PAGE = {
  home: { file: 'index.html', page: 'home' },
  login: { file: 'login.html', page: 'login' },
  rankings: { file: 'rankings.html', page: 'rankings' },
  clubs: { file: 'clubs.html', page: 'clubs' },
  club: { file: 'club.html', page: 'club' },
  puzzles: { file: 'puzzles.html', page: 'puzzles' },
  puzzles_play: { file: 'puzzle.html', kind: 'puzzle', params: (q) => ({ id: q.get('id') || '' }) },
  replay: { file: 'replay.html', kind: 'replay', params: (q) => ({ id: q.get('id') || '', source: q.get('source') === 'tournament' ? 'tournament' : undefined }) },
  profile: { file: 'profile.html', kind: 'profile', params: (q) => ({ username: q.get('u') || '' }), rawUnless: 'u' },
  tournament: { file: 'tournament.html', kind: 'tournament', params: (q) => ({ id: q.get('id') || '' }) },
  'tournament-match': { file: 'tournament-match.html', raw: true },
  room: { file: 'room.html', raw: true },
  social: { file: 'social.html', raw: true },
  settings: { file: 'settings.html', raw: true },
  admin: { file: 'admin.html', raw: true },
  puzzles_mine: { file: 'puzzles-mine.html', raw: true },
  puzzles_editor: { file: 'puzzle-editor.html', raw: true },
};

const TAG = new RegExp([
  '<title>[\\s\\S]*?</title>',
  '<meta\\s+name="(?:description|robots|twitter:[a-z:]+)"[^>]*>',
  '<meta\\s+property="og:[a-z:_]+"[^>]*>',
  '<link\\s+rel="(?:canonical|alternate)"[^>]*>',
  '<script\\s+type="application/ld\\+json">[\\s\\S]*?</script>',
].join('|'), 'g');

/** The SEO tags of an HTML document's <head>, one per line, in document order. */
function seoTags(html) {
  const end = html.indexOf('</head>');
  return (end < 0 ? html : html.slice(0, end)).match(TAG) || [];
}

/**
 * The SEO tags v1 sends for route `name` with `query` (the v2 router's query: `/u/x` → u=x, `/replay/x` → id=x …),
 * and whether that URL names an entity that doesn't exist (HTTP 404). `tags` is null for a v2-only route (lab,
 * missing), which the caller serves as noindex. `summary`: the entity's visible text for the shell (#615).
 * @param {string} name
 * @param {URLSearchParams} query
 * @param {'vi'|'en'} lang
 * @param {string} [clientDir]
 */
function v1Seo(name, query, lang, clientDir = CLIENT) {
  const spec = V1_PAGE[name];
  if (!spec) return { tags: null, missing: false };
  const file = path.join(clientDir, spec.file);
  let html; let missing = false; let summary = null;
  if (spec.page) {
    html = staticSeoHtml(file, spec.page, lang);
    missing = name === 'club' && !!query.get('slug') && !clubVisible(query.get('slug'));
  } else if (spec.kind && !(spec.rawUnless && !query.get(spec.rawUnless))) {
    ({ html, missing, summary } = renderEntity(file, spec.kind, spec.params(query), lang));
  } else html = fs.readFileSync(file, 'utf8');
  return { tags: seoTags(html), missing, summary };
}

const v1SeoTags = (...args) => v1Seo(...args).tags;

module.exports = { V1_PAGE, seoTags, v1Seo, v1SeoTags };
