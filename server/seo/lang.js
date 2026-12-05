'use strict';

/**
 * lang.js — per-language URLs (#548, features/seo-i18n).
 *
 * Every page also lives under `/en/…` (user decision 2026-12-05). `enPrefix()` strips the prefix
 * before any other route, so the rest of the app sees the plain path and `req.lang` tells the meta
 * builders which language to render. Vietnamese stays at the unprefixed (already indexed) URLs.
 * hreflang: vi, en, x-default → vi; canonical is the page's own-language URL.
 */

const { SITE_ORIGIN } = require('../middleware/seo');

const LANGS = ['vi', 'en'];
const EN_RE = /^\/en(?=\/|$|\?)/;

/** Express middleware: `/en/x?y` → `/x?y` with `req.lang = 'en'`; everything else `req.lang = 'vi'`. */
function enPrefix() {
  return (req, res, next) => {
    if (EN_RE.test(req.url)) {
      const rest = req.url.slice(3);
      req.url = rest.startsWith('/') ? rest : '/' + rest; // '/en' → '/', '/en?x' → '/?x'
      req.lang = 'en';
    } else {
      req.lang = 'vi';
    }
    res.locals.lang = req.lang;
    next();
  };
}

/** Absolute URL of app path `p` (may carry a query) in `lang`. */
function langUrl(p, lang) {
  return SITE_ORIGIN + (lang === 'en' ? '/en' : '') + p;
}

/** hreflang alternates for an indexable page at app path `p`. */
function alternates(p) {
  return [
    { hreflang: 'vi', href: langUrl(p, 'vi') },
    { hreflang: 'en', href: langUrl(p, 'en') },
    { hreflang: 'x-default', href: langUrl(p, 'vi') },
  ];
}

/** `<html lang="…">` of a served template set to `lang`. */
function setHtmlLang(html, lang) {
  return html.replace(/<html([^>]*?)\slang="[^"]*"/i, `<html$1 lang="${lang}"`);
}

const OG_LOCALE = { vi: 'vi_VN', en: 'en_US' };

module.exports = { LANGS, EN_RE, enPrefix, langUrl, alternates, setHtmlLang, OG_LOCALE };
