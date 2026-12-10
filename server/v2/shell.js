'use strict';

/**
 * shell.js — the v2 page's static first paint (#589). The SPA shows nothing until its JS and dictionary have loaded,
 * so the server puts the nav and the page heading of the requested route into #app, in the reader's language, and
 * preloads that route's chunk + dictionary. main.tsx waits for both, then Preact's render() reuses these nodes.
 *
 * The markup must be App's first render for the route (same elements, same order), or Preact replaces it and the
 * page moves: client-v2/tests/shell.test.tsx checks the nodes survive. The nav's right part (name / login / language)
 * depends on localStorage, so it is left out: it appears whole, nothing that is already on screen moves.
 *
 * `manifest` is dist/shell.json, written by client-v2/vite.config.ts: { routes: {name: {js, css}}, i18n: {vi, en},
 * text: {vi: {key: text}, en: {…}} }.
 */

/** The texts the shell needs; the build copies exactly these into shell.json. */
const SHELL_KEYS = [
  'shell.lobby', 'lobby.rankings', 'shell.learn', 'shell.tournaments_short', 'shell.clubs_short', 'v2.lab', 'rankings.h1', 'login.btn_login',
  'settings.page_title', 'social.chat_title', 'replay.info',
  'puzzles.eyebrow', 'puzzles.path_h1', 'puzzles.path_lead', 'puzzles.mine_h1', 'puzzles.editor_h1',
  'landing.eyebrow', 'landing.title', 'landing.pitch', 'landing.cta_guest', 'landing.cta_signin',
  'landing.f_rooms_t', 'landing.f_rooms_d', 'landing.f_ranked_t', 'landing.f_ranked_d',
  'landing.f_puzzles_t', 'landing.f_puzzles_d', 'landing.f_clubs_t', 'landing.f_clubs_d',
];

/** Same as client-v2/src/app.tsx NAV. */
const NAV = [['home', '/', 'shell.lobby'], ['rankings', '/rankings', 'lobby.rankings'], ['puzzles', '/puzzles', 'shell.learn'],
  ['tournament', '/tournaments', 'shell.tournaments_short'], ['clubs', '/clubs', 'shell.clubs_short'], ['lab', '/lab', 'v2.lab']];

const isNavActive = (navName, here) => navName === here
  || (navName === 'puzzles' && (here === 'puzzles_mine' || here === 'puzzles_play' || here === 'puzzles_editor'));

/** Same table as client-v2/src/router.ts PATHS. */
const ROUTES = {
  '/': 'home', '/index.html': 'home', '/login': 'login', '/login.html': 'login', '/rankings': 'rankings', '/rankings.html': 'rankings', '/room': 'room', '/room.html': 'room', '/lab': 'lab',
  '/social': 'social', '/social.html': 'social', '/settings': 'settings', '/settings.html': 'settings', '/profile': 'profile', '/profile.html': 'profile',
  '/replay': 'replay', '/replay.html': 'replay', '/clubs': 'clubs', '/clubs.html': 'clubs',
  '/tournaments': 'tournament', '/tournaments.html': 'tournament', '/tournament': 'tournament', '/tournament.html': 'tournament',
  '/tournament-match': 'tournament-match', '/tournament-match.html': 'tournament-match',
  '/admin': 'admin', '/admin.html': 'admin',
  '/puzzles': 'puzzles', '/puzzles.html': 'puzzles',
  '/puzzles/mine': 'puzzles_mine', '/puzzles-mine.html': 'puzzles_mine',
  '/puzzles/new': 'puzzles_editor', '/puzzle-editor.html': 'puzzles_editor',
  '/puzzle': 'puzzles_play', '/puzzle.html': 'puzzles_play',
};

/** Route name for an app path (`/u/<username>` → profile, `/replay/<id>` → replay, `/c/<slug>` → club, `/puzzle/<id>` → puzzles_play), or null. */
const routeFor = (p) => ROUTES[p]
  ?? (/^\/u\/[^/]+$/.test(p) ? 'profile'
    : (/^\/replay\/[^/]+$/.test(p) ? 'replay'
      : (/^\/c\/[^/]+$/.test(p) ? 'club'
        : (/^\/puzzle\/[^/]+$/.test(p) ? 'puzzles_play' : null))));

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The language the client will pick: URL prefix (#548), then the cookie v2's setLang writes (localStorage is not sent). */
function shellLang(req) {
  if (req.lang === 'en') return 'en';
  if (/^\/en(\/|$)/.test(req.originalUrl || '')) return 'en';
  const m = /(?:^|;\s*)play3cr_lang=(vi|en)(?:;|$)/.exec(String(req.headers.cookie || ''));
  return m ? m[1] : 'vi';
}

/**
 * The home page of a visitor without a session (#549, #602): the h1 and body crawlers read. Same elements as the
 * signed-out branch of client-v2/src/pages/home.tsx.
 */
function landingHtml(t, pre) {
  const cards = ['rooms', 'ranked', 'puzzles', 'clubs']
    .map((k) => `<li><h2>${t(`landing.f_${k}_t`)}</h2><p>${t(`landing.f_${k}_d`)}</p></li>`).join('');
  return '<main class="papp v2-home"><section class="v2-land" data-testid="public-landing">'
    + `<span class="v2-land__eyebrow">${t('landing.eyebrow')}</span>`
    + `<h1 class="v2-land__title">${t('landing.title')}</h1>`
    + `<p class="v2-land__pitch">${t('landing.pitch')}</p>`
    + `<div class="v2-row"><button type="button" class="pbtn pbtn--primary" data-testid="landing-guest">${t('landing.cta_guest')}</button>`
    + `<a class="pbtn" href="${pre}/login">${t('landing.cta_signin')}</a></div>`
    + `<ul class="v2-land__grid">${cards}</ul></section></main>`;
}

/**
 * #app's static content for route `name`. The room page needs the session, so it gets the nav only.
 * `app` is where the SPA lives: '/v2' (prototype) or '' (V2_ROOT, #599); client-v2/src/router.ts href() does the same.
 * `signedIn`: the request carries a session cookie (#602).
 */
function shellHtml(name, lang, text, app = '/v2', signedIn = false) {
  const t = (k) => esc(text[k] ?? k);
  const pre = (lang === 'en' ? '/en' : '') + app;
  const links = NAV.map(([n, to, k]) => (isNavActive(n, name)
    ? `<a class="is-active" aria-current="page" href="${pre}${to}">${t(k)}</a>`
    : `<a class="" href="${pre}${to}">${t(k)}</a>`)).join('');
  const nav = '<div id="status-banner" class="status-banner" aria-live="polite"></div>'
    + `<nav class="pnav v2-nav"><a class="pnav__brand" href="${pre}/"><span class="pnav__word">Play<b>3CR</b></span></a>`
    + `<div class="pnav__links">${links}</div></nav>`;
  switch (name) {
    case 'rankings': return `${nav}<div class="rk-page"><main class="papp"><div class="pintro"><h1 id="rk-h1">${t('rankings.h1')}</h1><p class="muted small"></p></div></main></div>`;
    // The server only sees the cookie: with one, no landing (a signed-in visitor must not see it flash).
    case 'home': return nav + (signedIn ? '<main class="papp v2-home"><div class="v2-home__head"><h1>Play3CR</h1></div></main>' : landingHtml(t, pre));
    case 'login': return `${nav}<main class="papp v2-login"><h1>${t('login.btn_login')}</h1></main>`;
    case 'settings': return `${nav}<main class="papp pset" role="main"><div class="pintro"><h1>${t('settings.page_title')}</h1><p class="pnote" role="status"></p></div></main>`;
    case 'social': return `${nav}<main class="papp sc" role="main"><h1 class="sc-sr">${t('social.chat_title')}</h1></main>`;
    case 'replay': return `${nav}<main id="view-replay" class="rp rp-page" role="main" aria-labelledby="rp-title"><div class="rp-bg rp-bg--panel" aria-hidden="true"></div><div class="rp-bg rp-bg--card" aria-hidden="true"></div><h1 id="rp-title" class="rp-sr">${t('replay.info')}</h1></main>`;
    case 'puzzles': return `${nav}<div class="pz-page pz-index"><main class="papp" role="main"><section class="pz-hero pz-panel" aria-labelledby="pz-h1"><div><p class="pz-eyebrow">${t('puzzles.eyebrow')}</p><h1 id="pz-h1">${t('puzzles.path_h1')}</h1><p class="pz-lead">${t('puzzles.path_lead')}</p><p id="pz-total" class="pz-help"></p></div></section></main></div>`;
    case 'puzzles_mine': return `${nav}<div class="pz-page"><main class="papp" role="main"><section class="pz-hero pz-panel" aria-labelledby="mn-h1"><div><p class="pz-eyebrow">${t('puzzles.eyebrow')}</p><h1 id="mn-h1">${t('puzzles.mine_h1')}</h1><p id="mn-count" class="pz-help"></p></div></section></main></div>`;
    case 'puzzles_editor': return `${nav}<div class="pz-page"><main class="papp" role="main"><p class="pz-back"></p><div class="pintro"><h1 id="ed-h1" class="pz-title">${t('puzzles.editor_h1')}</h1></div></main></div>`;
    case 'lab': return `${nav}<main class="papp v2-home"><h1>${t('v2.lab')}</h1></main>`;
    default: return nav;
  }
}

/** The v2 index.html's own <title> and noindex, replaced by v1's SEO tags at `/` (#599). */
const OWN_HEAD = /[ \t]*<title>[\s\S]*?<\/title>\s*|[ \t]*<meta name="robots" content="noindex" \/>\s*/g;

/**
 * index.html → the page for (route, lang): <html lang>, route CSS + module preloads, static #app content.
 * opts.base: URL prefix of the built files (always '/v2/': one artifact serves both modes).
 * opts.app: where the SPA's pages live ('/v2' or '' at the root, #599).
 * opts.signedIn: see shellHtml.
 * opts.seo: v1's SEO tags for this URL (server/v2/seo-head.js); given, they replace index.html's title + noindex.
 */
function renderShell(indexHtml, manifest, name, lang, { base = '/v2/', app = '/v2', seo = null, signedIn = false } = {}) {
  // F598: admin is gated behind /api/admin/me — never preload its chunks in the public static shell.
  const r = name === 'admin' ? { js: [], css: [] } : (manifest.routes?.[name] || { js: [], css: [] });
  const dict = manifest.i18n?.[lang];
  const head = [
    ...r.css.map((f) => `<link rel="stylesheet" crossorigin href="${base}${f}">`),
    ...[...(dict ? [dict] : []), ...r.js].map((f) => `<link rel="modulepreload" crossorigin href="${base}${f}">`),
  ].join('\n  ');
  // B603: replacer functions only. A string replacement would expand `$&`, `$'` … found in names and titles.
  const html = seo ? indexHtml.replace(OWN_HEAD, '').replace('</head>', () => `  ${seo.join('\n  ')}\n</head>`) : indexHtml;
  return html
    .replace(/<html lang="[a-z]+"/, () => `<html lang="${lang}"`)
    .replace('</head>', () => `  ${head}\n</head>`)
    .replace('<div id="app"></div>', () => `<div id="app">${shellHtml(name, lang, manifest.text?.[lang] || {}, app, signedIn)}</div>`);
}

module.exports = { SHELL_KEYS, ROUTES, routeFor, shellLang, shellHtml, renderShell };
