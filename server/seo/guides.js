'use strict';

/**
 * guides.js — server-rendered bilingual static HTML pages for /rules & /guides/* (#616).
 *
 * Full article copy, comparison tables, pure-CSS board diagrams, BreadcrumbList JSON-LD,
 * canonical + hreflang and CTAs are emitted directly in the first HTML response (zero JS required).
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { escapeHtml, buildHead } = require('./page-meta');
const { SITE_ORIGIN } = require('../middleware/seo');
const { langUrl, alternates } = require('./lang');
const { DIAGRAMS, UI, GUIDE_BY_PATH, GUIDES, LEGAL_PATHS } = require('./guides-content');

// #638 4b: `assets/`, `css/guides.css` come from public/, `shared/css/*` from v2's shared copies (both served by server/index.js).
const PUBLIC_DIR = path.join(__dirname, '..', '..', 'public');
const SHARED_DIR = path.join(__dirname, '..', '..', 'client-v2', 'src');
const DEFAULT_IMAGE = `${SITE_ORIGIN}/assets/brand/og-default.png`;
const VALID_MODES = new Set(['dark', 'light']);
const VALID_SKINS = new Set(['arena', 'zen', 'bento']);

const CSS_FILES = [
  'shared/css/main.css',
  'shared/css/tokens.css',
  'shared/css/components.css',
  'shared/css/platform-shell.css',
  'shared/css/platform.css',
  'shared/css/rules-guide.css',
  'css/guides.css',
];

const hashCache = new Map();
function assetUrl(rel) {
  const full = path.join(rel.startsWith('shared/') ? SHARED_DIR : PUBLIC_DIR, rel);
  try {
    const st = fs.statSync(full);
    const hit = hashCache.get(rel);
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.url;
    const v = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex').slice(0, 8);
    const url = `/${rel}?v=${v}`;
    hashCache.set(rel, { mtimeMs: st.mtimeMs, size: st.size, url });
    return url;
  } catch (_) {
    return `/${rel}`;
  }
}

function readCookie(header, name) {
  const m = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(String(header || ''));
  return m ? m[1].trim() : '';
}

function themeAttrs(req) {
  const mode = readCookie(req?.headers?.cookie, 'gvn_mode');
  const skin = readCookie(req?.headers?.cookie, 'gvn_skin');
  return [
    VALID_MODES.has(mode) ? ` data-mode="${mode}"` : '',
    VALID_SKINS.has(skin) ? ` data-skin="${skin}"` : '',
  ].join('');
}

/** Pure-CSS board grid (matches client/js/room-rules-guide.js + client/css/rules-guide.css). */
function boardHtml(diag) {
  const rows = diag.rows;
  const n = rows[0].length;
  const mid = (rows.length - 1) / 2;
  let cells = '';
  rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      let cls = 'rg-c';
      let inner = '';
      if (ch === 'x' || ch === 'o') cls += ` rg-c--${ch}`;
      else if (ch === 'X') cls += ' rg-c--x rg-c--win';
      else if (ch === '#') cls += ' rg-c--wall';
      else if (ch === '@') cls += ' rg-c--portal';
      else if (ch === '*') cls += ' rg-c--ghost';
      else if (/[1-9]/.test(ch)) { cls += ` rg-c--${Number(ch) % 2 ? 'x' : 'o'} rg-c--num`; inner = `<b>${ch}</b>`; }
      if (diag.zones) cls += ` rg-c--z${Math.min(4, Math.max(Math.abs(r - mid), Math.abs(c - (n - 1) / 2)))}`;
      cells += `<span class="${cls}">${inner}</span>`;
    });
  });
  return `<span class="rg-board${diag.leftEdge ? ' rg-board--edge' : ''}" style="--rg-cols:${n}" aria-hidden="true">${cells}</span>`;
}

function exampleHtml(ex) {
  const diag = DIAGRAMS[ex.diagram];
  if (!diag) return '';
  const mark = diag.tone === 'ok' ? '✓' : diag.tone === 'no' ? '✗' : '';
  return `<figure class="rg-ex rg-ex--${diag.tone}">${boardHtml(diag)}`
    + `<figcaption>${mark ? `<b class="rg-ex__mark" aria-hidden="true">${mark}</b>` : ''}${escapeHtml(ex.caption)}</figcaption></figure>`;
}

const icon = (n) => `<svg class="icon" width="18" height="18" aria-hidden="true"><use href="/assets/icons/phosphor-sprite.svg?v=1d6d0a18#${n}"></use></svg>`;

function breadcrumbsFor(guide, lang) {
  const ui = UI[lang];
  const copy = guide[lang];
  const items = [
    { name: ui.home, path: '/' },
    ...(guide.path === '/rules' || guide.kind === 'legal'
      ? [{ name: copy.crumb, path: guide.path }]
      : [{ name: ui.rules, path: '/rules' }, { name: copy.crumb, path: guide.path }]),
  ];
  return items;
}

function breadcrumbJsonLd(items, lang) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: langUrl(item.path, lang),
    })),
  };
}

function sectionHtml(sec) {
  const e = escapeHtml;
  const parts = [`<section class="gd-section" id="${e(sec.id)}" aria-labelledby="h-${e(sec.id)}">`];
  parts.push(`<h2 id="h-${e(sec.id)}">${e(sec.heading)}</h2>`);
  for (const p of sec.paragraphs || []) parts.push(`<p>${e(p)}</p>`);
  if (sec.list && sec.list.length) {
    const tag = sec.ordered ? 'ol' : 'ul';
    parts.push(`<${tag}>${sec.list.map((li) => `<li>${e(li)}</li>`).join('')}</${tag}>`);
  }
  if (sec.table) {
    const ths = sec.table.headers.map((h) => `<th scope="col">${e(h)}</th>`).join('');
    const trs = sec.table.rows.map((r) => `<tr>${r.map((c) => `<td>${e(c)}</td>`).join('')}</tr>`).join('');
    parts.push(`<div class="gd-tbl-wrap"><table class="gd-tbl"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`);
  }
  if (sec.examples && sec.examples.length) {
    parts.push(`<div class="rg"><div class="rg-exs">${sec.examples.map(exampleHtml).join('')}</div></div>`);
  }
  if (sec.note) parts.push(`<p class="gd-note">${e(sec.note)}</p>`);
  parts.push('</section>');
  return parts.join('\n      ');
}

/**
 * Pure HTML builder for a guide page in `lang` ('vi' | 'en').
 * @param {string} routePath '/rules' | '/guides/caro-rules' | ...
 * @param {'vi'|'en'} lang
 * @param {{ headers?: Record<string, string> }} [req]
 * @returns {string | null}
 */
function renderGuideHtml(routePath, lang = 'vi', req = null) {
  const guide = GUIDE_BY_PATH.get(routePath);
  if (!guide) return null;
  const l = lang === 'en' ? 'en' : 'vi';
  const ui = UI[l];
  const copy = guide[l];
  const pre = l === 'en' ? '/en' : '';
  const otherLang = l === 'en' ? 'vi' : 'en';
  const otherHref = `${otherLang === 'en' ? '/en' : ''}${guide.path}`;
  const crumbs = breadcrumbsFor(guide, l);

  const headBlock = buildHead({
    title: copy.title,
    description: copy.description,
    url: langUrl(guide.path, l),
    alternates: alternates(guide.path),
    ogType: 'article',
    image: DEFAULT_IMAGE,
    imageAlt: ui.imageAlt,
    lang: l,
    jsonLd: breadcrumbJsonLd(crumbs, l),
  });

  const legal = guide.kind === 'legal';
  const rankingsHref = `${pre}${'/rankings'}`;
  const clubsHref = `${pre}${'/clubs'}`;
  const tournamentsHref = `${pre}${'/tournament'}`;
  const loginHref = `${pre}${'/login'}`;

  const navLinks = [
    [ui.home, `${pre}/`, false],
    [ui.rooms, `${pre}/#rooms`, false],
    [ui.tournaments, tournamentsHref, false],
    [ui.rankings, rankingsHref, false],
    [ui.clubs, clubsHref, false],
    [ui.puzzles, `${pre}/puzzles`, false],
    [ui.rules, `${pre}/rules`, !legal],
  ].map(([label, href, active]) => `<a href="${escapeHtml(href)}"${active ? ' class="is-active" aria-current="page"' : ''}>${escapeHtml(label)}</a>`).join('');

  const tabLinks = [
    [ui.home, `${pre}/`, 'ph-bold-house'],
    [ui.rooms, `${pre}/#rooms`, 'ph-regular-door-open'],
    [ui.rankings, rankingsHref, 'ph-regular-crown-simple'],
    [ui.tournamentsShort, tournamentsHref, 'ph-regular-trophy'],
    [ui.me, loginHref, 'ph-regular-user-circle'],
  ].map(([label, href, glyph]) => `<a href="${escapeHtml(href)}">${icon(glyph)}<span>${escapeHtml(label)}</span></a>`).join('');

  const crumbHtml = crumbs.map((c, idx) => (idx === crumbs.length - 1
    ? `<li><span aria-current="page">${escapeHtml(c.name)}</span></li>`
    : `<li><a href="${escapeHtml(pre + c.path)}">${escapeHtml(c.name)}</a></li>`
  )).join('');

  const relatedCards = (guide.related || [])
    .map((k) => GUIDES.find((g) => g.key === k))
    .filter(Boolean)
    .map((g) => {
      const gc = g[l];
      return `<li class="gd-card"><h3>${escapeHtml(gc.cardTitle)}</h3><p>${escapeHtml(gc.cardDesc)}</p>`
        + `<a class="gd-card__link" href="${escapeHtml(pre + g.path)}">${escapeHtml(ui.readGuide)}</a></li>`;
    }).join('\n        ');

  const stylesheets = CSS_FILES.map((f) => `  <link rel="stylesheet" href="${escapeHtml(assetUrl(f))}" />`).join('\n');

  return `<!DOCTYPE html>
<html lang="${l}"${themeAttrs(req)}>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  ${headBlock}
  <link rel="preload" href="/vendor/fonts/nunito/nunito-latin.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="icon" type="image/svg+xml" href="${escapeHtml(assetUrl('assets/brand/favicon.svg'))}" />
  <meta name="theme-color" content="#161512" />
${stylesheets}
</head>
<body class="pl pshell">
  <div id="pl-shell">
    <header class="pnav">
      <a class="pnav__brand" href="${escapeHtml(pre)}/"><span class="pnav__word">Play<b>3CR</b></span></a>
      <nav class="pnav__links" aria-label="${escapeHtml(ui.siteNav)}">${navLinks}</nav>
      <div class="pnav__right">
        <a class="pnav__lang" href="${escapeHtml(otherHref)}" hreflang="${otherLang}" lang="${otherLang}">${escapeHtml(ui.otherLangShort)}</a>
        <a class="pnav__login" href="${escapeHtml(loginHref)}">${escapeHtml(ui.login)}</a>
      </div>
    </header>
    <nav class="ptabbar" aria-label="${escapeHtml(ui.mobileNav)}">${tabLinks}</nav>
  </div>

  <main class="gd-main" role="main">
    <nav class="gd-crumb" aria-label="${escapeHtml(ui.breadcrumbLabel)}">
      <ol>${crumbHtml}</ol>
    </nav>

    <article>
      <header class="gd-hero">
        ${legal ? '' : `<p class="gd-eyebrow">${escapeHtml(ui.eyebrow)}</p>`}
        <h1>${escapeHtml(copy.h1)}</h1>
        <p class="gd-lead">${escapeHtml(copy.lead)}</p>
        ${legal ? '' : `<div class="gd-hero-acts">
          <a class="gd-btn gd-btn--primary" href="${escapeHtml(pre)}/#rooms">${escapeHtml(ui.playCta)}</a>
          <a class="gd-btn" href="${escapeHtml(pre)}/puzzles">${escapeHtml(ui.puzzleCta)}</a>
        </div>`}
      </header>

      ${copy.sections.map(sectionHtml).join('\n      ')}
    </article>

    ${legal ? '' : `<section class="gd-section" aria-labelledby="gd-related-h">
      <h2 id="gd-related-h">${escapeHtml(ui.relatedHeading)}</h2>
      <ul class="gd-cards">
        ${relatedCards}
      </ul>
    </section>

    <section class="gd-cta" aria-labelledby="gd-cta-h">
      <div>
        <h2 id="gd-cta-h">${escapeHtml(ui.ctaHeading)}</h2>
        <p>${escapeHtml(ui.ctaBody)}</p>
      </div>
      <div class="gd-cta__acts">
        <a class="gd-btn gd-btn--primary" href="${escapeHtml(pre)}/#rooms">${escapeHtml(ui.playCta)}</a>
        <a class="gd-btn" href="${escapeHtml(pre)}/puzzles">${escapeHtml(ui.puzzleCta)}</a>
      </div>
    </section>`}

    <footer class="gd-foot">
      <nav class="gd-foot__nav" aria-label="${escapeHtml(ui.rules)}">
        <a href="${escapeHtml(pre)}/rules">${escapeHtml(ui.allRulesLink)}</a>
        <a href="${escapeHtml(pre)}/guides/caro-rules">Caro VN &amp; Swap2</a>
        <a href="${escapeHtml(pre)}/guides/renju">Renju</a>
        <a href="${escapeHtml(pre)}/guides/wall-portal">Wall &amp; Portal</a>
      </nav>
      <a href="${escapeHtml(otherHref)}" hreflang="${otherLang}" lang="${otherLang}">${escapeHtml(ui.otherLangLabel)}</a>
    </footer>
  </main>
</body>
</html>
`;
}

/**
 * Express router for `/rules` and `/guides/:slug` (with `/en/...` handled upstream by `enPrefix()`).
 * Unknown slugs under `/guides/*` answer 404 (never fall through to the login page).
 */
function guidesRouter(setHeaders) {
  const router = express.Router();
  const send = (req, res, routePath) => {
    const html = renderGuideHtml(routePath, req.lang === 'en' ? 'en' : 'vi', req);
    if (!html) return res.status(404).type('text/plain').send('Not found');
    if (setHeaders) setHeaders(res);
    res.setHeader('Vary', 'Cookie');
    return res.status(200).type('html').send(html);
  };
  router.get('/rules', (req, res) => send(req, res, '/rules'));
  for (const p of LEGAL_PATHS) router.get(p, (req, res) => send(req, res, p));
  router.get('/guides', (req, res) => res.redirect(301, `${req.lang === 'en' ? '/en' : ''}/rules`));
  router.get('/guides/:slug', (req, res) => send(req, res, `/guides/${req.params.slug}`));
  return router;
}

module.exports = { renderGuideHtml, guidesRouter, breadcrumbsFor, boardHtml };
