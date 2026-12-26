'use strict';

/**
 * shell.js — the v2 page's static first paint (#589). The SPA shows nothing until its JS and dictionary have loaded,
 * so the server puts the nav and the page heading of the requested route into #app, in the reader's language, and
 * preloads that route's chunk + dictionary. main.tsx waits for both, then Preact's render() reuses these nodes.
 *
 * The markup must be App's first render for the route (same elements, same order), or Preact replaces it and the
 * page moves: client-v2/tests/shell.test.tsx checks the nodes survive. The nav's right part (theme / bell / account)
 * depends on localStorage, so it is left out: it appears whole, nothing that is already on screen moves.
 *
 * `manifest` is dist/shell.json, written by client-v2/vite.config.ts: { routes: {name: {js, css}}, i18n: {vi, en},
 * text: {vi: {key: text}, en: {…}}, hero: {x1, x2, type?} } (hero: the landing photo's URLs as the built CSS writes them, #606).
 */

/** The texts the shell needs; the build copies exactly these into shell.json. */
const SHELL_KEYS = [
  'shell.lobby', 'shell.rooms', 'tabs.tournaments', 'lobby.rankings', 'lobby.clubs', 'shell.learn', 'shell.tournaments_short', 'shell.me', 'shell.nav', 'shell.nav_mobile', 'v2.lab', 'rankings.h1', 'login.btn_login',
  'settings.page_title', 'social.chat_title', 'replay.info',
  'puzzles.eyebrow', 'puzzles.path_h1', 'puzzles.path_lead', 'puzzles.mine_h1', 'puzzles.editor_h1',
  'landing.eyebrow', 'landing.title', 'landing.pitch', 'landing.cta_guest', 'landing.cta_signin',
  'landing.f_rooms_t', 'landing.f_rooms_d', 'landing.f_ranked_t', 'landing.f_ranked_d',
  'landing.f_puzzles_t', 'landing.f_puzzles_d', 'landing.f_clubs_t', 'landing.f_clubs_d',
  'landing.guides_nav', 'landing.guides_all', 'landing.guides_caro', 'landing.guides_renju', 'landing.guides_wp',
  'home.slogan',
  'home2.play', 'hs.h1_a', 'hs.h1_b', 'hs.lead', 'hs.guest', 'hs.h2',
  ...['learn', 'rank', 'tour', 'club'].flatMap((id) => [`hs.${id}_t`, `hs.${id}_d`, `hs.${id}_go`]),
  'clubs.dir_title', 'clubs.dir_lead', 'clubs.rail', 'clubs.discover', 'puzzles.back', 'history.loading',
];

/** Same as client-v2/src/nav.tsx LINKS / TABS / activeTab. */
const LINKS = [['lobby', '/', 'shell.lobby'], ['rooms', '/#rooms', 'shell.rooms'], ['tournaments', '/tournaments', 'tabs.tournaments'],
  ['rankings', '/rankings', 'lobby.rankings'], ['clubs', '/clubs', 'lobby.clubs'], ['learn', '/puzzles', 'shell.learn']];
const TABS = [['lobby', '/', 'ph-bold-house', 'shell.lobby'], ['rooms', '/#rooms', 'ph-regular-door-open', 'shell.rooms'],
  ['rankings', '/rankings', 'ph-regular-crown-simple', 'lobby.rankings'], ['tournaments', '/tournaments', 'ph-regular-trophy', 'shell.tournaments_short'],
  ['me', '/login', 'ph-regular-user-circle', 'shell.me']];
const ACTIVE = { home: 'lobby', rankings: 'rankings', tournament: 'tournaments', 'tournament-match': 'tournaments', clubs: 'clubs', club: 'clubs',
  puzzles: 'learn', puzzles_mine: 'learn', puzzles_play: 'learn', puzzles_editor: 'learn', replay: 'learn',
  settings: 'me', social: 'me', admin: 'me' };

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

const icon = (n) => `<svg class="icon" width="18" height="18" aria-hidden="true"><use href="/assets/icons/phosphor-sprite.svg?v=1d6d0a18#${n}"></use></svg>`;

/** The language the client will pick: URL prefix (#548), then the cookie v2's setLang writes (localStorage is not sent). */
function shellLang(req) {
  if (req.lang === 'en') return 'en';
  if (/^\/en(\/|$)/.test(req.originalUrl || '')) return 'en';
  const m = /(?:^|;\s*)play3cr_lang=(vi|en)(?:;|$)/.exec(String(req.headers.cookie || ''));
  return m ? m[1] : 'vi';
}

/**
 * #615: the crawlable link to the same page in the other language. Same element as client-v2/src/seed.tsx LangLink.
 * `path` is the app path of the page. Only the signed-out landing draws it: on other pages it read as a stray line.
 */
function langLink(lang, app, path) {
  const [to, label, href] = lang === 'en' ? ['vi', 'Tiếng Việt', `${app}${path}`] : ['en', 'English', `/en${app}${path}`];
  return `<p class="lang-alt"><a href="${esc(href)}" hreflang="${to}" lang="${to}">${label}</a></p>`;
}

/** #615: an entity page's visible text, the same words as its <head> meta. Same elements as seed.tsx SeedSummary. */
function seedHtml({ path, title, text }) {
  return `<div class="seed" data-seed="${esc(path)}"><h1>${esc(title)}</h1><p>${esc(text)}</p></div>`;
}

/** Same as the <Panel>s of client-v2/src/pages/home-still.tsx: [text id, app path, nav text, wide]. */
const PANELS = [['learn', '/puzzles', 'shell.learn', true], ['rank', '/rankings', 'lobby.rankings', false],
  ['tour', '/tournaments', 'tabs.tournaments', false], ['club', '/clubs', 'lobby.clubs', true]];

/**
 * The home page of a visitor without a session (#549, #602, #613, #724): an empty frame of the phone home screen, the desktop
 * home (client-v2/src/pages/home-still.tsx: the page's one h1, lead, Vào chơi, four panels without their live data), then the
 * text crawlers read. CSS shows one of the two frames per width (home.css, home-still.css). client-v2/src/pages/home.tsx renders
 * over all of it; the frame is a viewport tall (home.css .lp-first) so the text does not move, and the phone's hero
 * photo (#606) paints from it.
 */
function landingHtml(t, pre, alt, langPre = '') {
  const cards = [['rooms', '/#rooms'], ['ranked', '/rankings'], ['puzzles', '/puzzles'], ['clubs', '/clubs']]
    .map(([k, to]) => `<li><h2><a href="${pre}${to}">${t(`landing.f_${k}_t`)}</a></h2><p>${t(`landing.f_${k}_d`)}</p></li>`).join('');
  const guides = [
    ['/rules', 'landing.guides_all'],
    ['/guides/caro-rules', 'landing.guides_caro'],
    ['/guides/renju', 'landing.guides_renju'],
    ['/guides/wall-portal', 'landing.guides_wp'],
  ].map(([to, k]) => `<a href="${langPre}${to}">${t(k)}</a>`).join('');
  // The desktop home, the same elements as home-still.tsx before any data: Preact keeps these nodes.
  const arrow = '<svg class="icon" aria-hidden="true"><use href="/assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-arrow-right"></use></svg>';
  const panels = PANELS.map(([id, to, nav, wide]) => `<article class="hs-panel${wide ? ' hs-wide' : ''} hs-${id}"><div class="hs-txt"><div><p class="hs-k">${t(nav)}</p>`
    + `<h3><a href="${pre}${to}">${t(`hs.${id}_t`)}</a></h3><p>${t(`hs.${id}_d`)}</p></div>`
    + `<span class="hs-go" aria-hidden="true"><span>${t(`hs.${id}_go`)}</span>${arrow}</span></div><div class="hs-spec"></div></article>`).join('');
  const desktop = '<div class="hs"><section class="hs-banner" aria-labelledby="hs-h1"><div class="hs-pic" aria-hidden="true"></div><div class="hs-words">'
    + `<h1 id="hs-h1">${t('hs.h1_a')} <br>${t('hs.h1_b')}</h1><p class="hs-lead">${t('hs.lead')}</p>`
    + `<div class="hs-enter"><a class="hs-play" data-testid="home-play" href="${pre}/#rooms"><span>${t('home2.play')}</span>${arrow}</a><p class="hs-pulse" data-testid="home-stats"></p></div>`
    + `<p class="hs-note">${t('hs.guest')}</p></div></section>`
    + `<section class="hs-content" aria-labelledby="hs-h2"><h2 id="hs-h2">${t('hs.h2')}</h2><div class="hs-panels">${panels}</div></section></div>`;
  // The empty divs keep Preact's node order, so the .hq-main that already shows the photo is the one it keeps.
  const first = '<div class="lobby-layout lobby-layout--single lp-first hs-layout"><main class="lobby hs-main" role="main">'
    + '<section class="lobby-home hq" id="screen-home" aria-labelledby="home-brand">'
    + `<div class="hq-hello"><span class="hq-hi" id="home-hello">${t('landing.eyebrow')}</span></div>`
    + '<div class="hnews" hidden></div><div class="ppanel hp-mine" hidden></div>'
    + `<div class="hq-main"><p class="hh-title" id="home-brand">Play<b>3CR</b></p><p class="hh-sub">${t('home.slogan')}</p></div>`
    + `</section>${desktop}</main></div>`;
  // The h1 is the desktop banner's; the phone's client render (home.tsx LandingIntro) makes this title its h1 again.
  return `${first}<section id="public-landing" class="lp-about" aria-labelledby="pland-title" data-testid="public-landing">`
    + `<h2 class="lp-title" id="pland-title">${t('landing.title')}</h2>`
    + `<p class="lp-pitch">${t('landing.pitch')}</p>`
    + `<ul class="lp-features">${cards}</ul>`
    + `<div class="lp-cta"><button type="button" class="pland__guest" id="pland-guest" data-testid="landing-guest">${t('landing.cta_guest')}</button>`
    + `<a class="pland__signin" href="${pre}/login">${t('landing.cta_signin')}</a></div>`
    + `<p class="pland__err" id="pland-err" role="alert" hidden></p>`
    + `<nav class="lp-guides" aria-label="${t('landing.guides_nav')}">${guides}</nav>${alt}</section>`;
}

/**
 * #app's static content for route `name`. The room page needs the session, so it gets the nav only.
 * `app` is where the SPA lives: '/v2' (prototype) or '' (root, #599); client-v2/src/router.ts href() does the same.
 * `signedIn`: the request carries a session cookie (#602).
 * `summary`: {path, title, text} of the entity this URL names (#615); null renders as before.
 */
function shellHtml(name, lang, text, app = '/v2', signedIn = false, summary = null) {
  const t = (k) => esc(text[k] ?? k);
  const pre = (lang === 'en' ? '/en' : '') + app;
  // The server sees no hash: '/#rooms' paints the lobby lit and App moves the class.
  const on = ACTIVE[name] || '';
  const mark = (id) => (id === on ? 'class="is-active" aria-current="page"' : 'class=""');
  const links = LINKS.map(([id, to, k]) => `<a ${mark(id)} href="${pre}${to}">${t(k)}</a>`).join('');
  const tabs = TABS.map(([id, to, glyph, k]) => `<a ${mark(id)} href="${pre}${id === 'me' && signedIn ? '/profile' : to}">`
    + `${icon(glyph)}<span>${t(k)}</span></a>`).join('');
  const banner = '<div id="status-banner" class="status-banner" aria-live="polite"></div>';
  // Login has no nav (client/login.html); app.css keeps it hidden until its stylesheet is on the page.
  if (name === 'login' || ((name === 'room' || name === 'tournament-match') && !signedIn)) {
    return `${banner}<div class="page-split"><aside class="split-left"><div class="brand-content">`
      + '<img src="/assets/brand/logo-mark.svg?v=fbb8e8f7" alt="" width="48" height="48" class="brand-logo anim-entry delay-100">'
      + '<div class="brand-eyebrow anim-entry delay-100">Phiên bản Web</div><h1 class="brand-title anim-entry delay-200">Play3CR</h1></div></aside></div>';
  }
  // The room and the tournament match have v1's own bar, built by their page: only the banner is static.
  if (name === 'room' || name === 'tournament-match') return banner;
  const nav = banner
    + `<div id="pl-shell"><header class="pnav"><a class="pnav__brand" href="${pre}/"><span class="pnav__word">Play<b>3CR</b></span></a>`
    + `<nav class="pnav__links" aria-label="${t('shell.nav')}">${links}</nav></header>`
    + `<nav class="ptabbar" aria-label="${t('shell.nav_mobile')}">${tabs}</nav></div>`;
  const loading = `<p class="pnote">${t('history.loading')}</p>`;
  switch (name) {
    case 'rankings': return `${nav}<div class="rk-page"><main class="papp"><div class="pintro"><h1 id="rk-h1">${t('rankings.h1')}</h1><p class="muted small"></p></div></main></div>`;
    // The server only sees the cookie: with one, no landing (a signed-in visitor must not see it flash).
    case 'home': return nav + (signedIn ? '<div class="lobby-layout lobby-layout--single"><main class="lobby" role="main" data-testid="rooms-section"></main></div>' : landingHtml(t, pre, langLink(lang, app, '/'), lang === 'en' ? '/en' : ''));
    case 'settings': return `${nav}<main class="papp pset" role="main"><div class="pintro"><h1>${t('settings.page_title')}</h1><p class="pnote" role="status"></p></div></main>`;
    case 'social': return `${nav}<main class="papp sc" role="main"><h1 class="sc-sr">${t('social.chat_title')}</h1></main>`;
    case 'replay': return `${nav}<main id="view-replay" class="rp rp-page" role="main" aria-labelledby="rp-title"><div class="rp-bg rp-bg--panel" aria-hidden="true"></div><div class="rp-bg rp-bg--card" aria-hidden="true"></div><h1 id="rp-title" class="rp-sr">${t('replay.info')}</h1></main>`;
    case 'puzzles': return `${nav}<div class="pz-page pz-index"><main class="papp" role="main"><section class="pz-hero pz-panel" aria-labelledby="pz-h1"><div><p class="pz-eyebrow">${t('puzzles.eyebrow')}</p><h1 id="pz-h1">${t('puzzles.path_h1')}</h1><p class="pz-lead">${t('puzzles.path_lead')}</p><p id="pz-total" class="pz-help"></p></div></section></main></div>`;
    case 'puzzles_mine': return `${nav}<div class="pz-page"><main class="papp" role="main"><section class="pz-hero pz-panel" aria-labelledby="mn-h1"><div><p class="pz-eyebrow">${t('puzzles.eyebrow')}</p><h1 id="mn-h1">${t('puzzles.mine_h1')}</h1><p id="mn-count" class="pz-help"></p></div></section></main></div>`;
    case 'puzzles_editor': return `${nav}<div class="pz-page"><main class="papp" role="main"><p class="pz-back"></p><div class="pintro"><h1 id="ed-h1" class="pz-title">${t('puzzles.editor_h1')}</h1></div></main></div>`;
    case 'lab': return `${nav}<main class="papp v2-home"><h1>${t('v2.lab')}</h1></main>`;
    // The rail of a reader with no clubs yet, then pages/clubs.tsx's own heading.
    case 'clubs': return `${nav}<main class="cl-hq cl-hq--dir" id="cl-app" role="main"><nav class="cl-rail" id="cb-rail" aria-label="${t('clubs.rail')}">`
      + `<a class="cl-rail__btn is-on" aria-label="${t('clubs.discover')}" aria-current="page" href="${pre}/clubs">${icon('ph-regular-magnifying-glass')}</a></nav>`
      + `<section class="cl-mid"><div class="cl-dir"><div class="cl-dir__in"><h1 class="cl-dir__title">${t('clubs.dir_title')}</h1><p class="cl-lead">${t('clubs.dir_lead')}</p></div></div></section></main>`;
    // Entity pages: the page's loading state plus the summary (pages/profile, puzzles_play, tournament).
    case 'profile': return summary ? `${nav}<main class="papp pprofile" role="main">${seedHtml(summary)}<p class="pnote" role="status"></p></main>` : nav;
    case 'puzzles_play': return summary ? `${nav}<div class="pz-page"><main class="papp" role="main"><p class="pz-back"><a class="mback" href="${pre}/puzzles">${icon('ph-regular-arrow-left')}<span>${t('puzzles.back')}</span></a></p>`
      + `<div id="pz-error" class="pnote" hidden></div>${seedHtml(summary)}</main></div>` : nav;
    case 'tournament': return summary ? `${nav}<div class="lobby-layout lobby-layout--single"><main class="lobby tm4-detail" role="main">${seedHtml(summary)}${loading}</main></div>` : nav;
    default: return nav;
  }
}

/** A CSS file some non-admin route also loads (puzzle-board for admin's puzzle tab). */
const sharedCss = (manifest, f) => Object.entries(manifest.routes || {}).some(([k, v]) => k !== 'admin' && (v.css || []).includes(f));

/** The v2 index.html's own <title> and noindex, replaced by v1's SEO tags at `/` (#599). */
const OWN_HEAD = /[ \t]*<title>[\s\S]*?<\/title>\s*|[ \t]*<meta name="robots" content="noindex" \/>\s*/g;

/**
 * index.html → the page for (route, lang): <html lang>, route CSS + module preloads, static #app content.
 * opts.base: URL prefix of the built files (always '/v2/': one artifact serves both modes).
 * opts.app: where the SPA's pages live ('/v2' or '' at the root, #599).
 * opts.signedIn: see shellHtml.
 * opts.list: the tournament route without ?id (its list); signed out it is the landing (#604 E3).
 * opts.seo: v1's SEO tags for this URL (server/v2/seo-head.js); given, they replace index.html's title + noindex.
 */
function renderShell(indexHtml, manifest, name, lang, { base = '/v2/', app = '/v2', seo = null, signedIn = false, list = false, summary = null } = {}) {
  // F598: admin is gated behind /api/admin/me — never preload its chunks in the public static shell.
  const r = name === 'admin' ? { js: [], css: [] } : (manifest.routes?.[name] || { js: [], css: [] });
  const dict = manifest.i18n?.[lang];
  // #606: the phone landing's LCP element is a CSS background, found only once home.css has arrived. Same candidates as
  // its image-set; no crossorigin (a CSS image is a no-cors request); desktop never downloads the photo. Because #app
  // already carries the full signed-out landing HTML, omit JS modulepreloads and deprioritise the entry script there so
  // ~130 kB of JS does not compete with CSS and the hero photo on a slow mobile pipe.
  const publicLanding = name === 'home' && !signedIn;
  const { hero } = manifest;
  const heroType = hero?.type ? ` type="${hero.type}"` : '';
  const heroLink = publicLanding && hero
    ? `<link rel="preload" as="image"${heroType} href="${hero.x2}" imagesrcset="${hero.x1} 1x, ${hero.x2} 2x" media="(max-width: 860px)" fetchpriority="high">`
    : '';
  const headEnd = indexHtml.indexOf('</head>');
  const hasHeadScript = headEnd >= 0 && /<script\b/.test(indexHtml.slice(0, headEnd));
  const head = [
    ...(heroLink && !hasHeadScript ? [heroLink] : []),
    // #684: index.html preloads the latin subset; Vietnamese pages need this one too (English ones often do not).
    ...(lang === 'vi' ? ['<link rel="preload" as="font" type="font/woff2" href="/vendor/fonts/nunito/nunito-vietnamese.woff2" crossorigin>'] : []),
    ...r.css.map((f) => `<link rel="stylesheet" crossorigin href="${base}${f}">`),
    ...(publicLanding ? [] : [...(dict ? [dict] : []), ...r.js].map((f) => `<link rel="modulepreload" crossorigin href="${base}${f}">`)),
    // #604: every route's CSS files, so the SPA can switch off the sheets of pages no longer shown (client-v2/src/route-css.ts).
    // Admin: only the files another route lists too (F598: its own chunk names stay out of the public shell).
    `<script type="application/json" id="v2-route-css">${JSON.stringify(Object.fromEntries(Object.entries(manifest.routes || {}).map(([k, v]) => [k, k === 'admin' ? (v.css || []).filter((f) => sharedCss(manifest, f)) : v.css || []]))).replace(/</g, '\\u003c')}</script>`,
  ].join('\n  ');
  // B603: replacer functions only. A string replacement would expand `$&`, `$'` … found in names and titles.
  let html = seo ? indexHtml.replace(OWN_HEAD, '').replace('</head>', () => `  ${seo.join('\n  ')}\n</head>`) : indexHtml;
  if (publicLanding) {
    html = html.replace(/<script type="module"(?=\s)(?![^>]*\bfetchpriority=)/, () => '<script type="module" fetchpriority="low"');
    if (heroLink && hasHeadScript) html = html.replace(/<script\b/, (m) => `${heroLink}\n  ${m}`);
  }
  // #731: a signed-in page opens a socket, so its first script asks for the ticket while the app is still loading. Not async: that ran
  // it after the stylesheets and the first layout, 140 ms later on a slow phone.
  if (signedIn) html = html.replace(/<script\b/, (m) => `<script src="/js/early-ticket.js?v=4f0c8b40"></script>\n  ${m}`);
  // v1's lobby has its own body class; the platform class `pl` is not on it (client-v2/src/pages/home.tsx).
  // Signed out, v1's tournament list is index.html's landing (#604 E3); the client renders Home there (pages/tournament.tsx).
  const look = name === 'tournament' && list && !signedIn ? 'home' : name;
  const bodyClass = look === 'home' ? `zen-lobby pshell${signedIn ? '' : ' is-home'}` : signedIn && name === 'room' ? 'arena-room' : signedIn && name === 'tournament-match' ? 'arena-room tmatch-room' : look === 'tournament' && summary ? 'pshell tm4-page' : '';
  const page = bodyClass ? html.replace('<body class="pl pshell">', () => `<body class="${bodyClass}">`) : html;
  return page
    .replace(/<html lang="[a-z]+"/, () => `<html lang="${lang}"${signedIn ? ' class="gvn-session"' : ''}`)
    .replace('</head>', () => `  ${head}\n</head>`)
    .replace('<div id="app"></div>', () => `<div id="app">${shellHtml(look, lang, manifest.text?.[lang] || {}, app, signedIn, summary)}</div>`);
}

module.exports = { SHELL_KEYS, ROUTES, routeFor, shellLang, shellHtml, renderShell };
