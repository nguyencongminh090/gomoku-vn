# SEO per-language URLs (#548 phase B) — planning

Links: [user story](user_story.md) · [sequence](diagram/uml_diagram/sequence.md) · [language state](diagram/language-state.md)
Knowledge: `docs/knowledge/seo-public-pages.md` (keyword table) · SKILLS_TREE `webx-i18n-l10n`
("one URL per language (path prefix or domain), linked with hreflang") · Google Search Central
"Managing multi-regional and multilingual sites" + "Localized versions" (read 2026-12-05).

## Phase A (done on `feature/seo-keywords`, not committed)
Keyword-led vi titles/descriptions on all public templates + entity meta; client no longer overwrites
the served title (fix-log 2026-12-05 #548). Keyword table is provisional until GSC has ~2 weeks of data.

## Options for the English URL

| | A. `/en/…` prefix | B. `?lang=en` | C. `en.play3cr.win` |
|---|---|---|---|
| Google | subdirectory: "Easy to set up, low maintenance" | URL parameters: **"Not recommended"** | subdomain: easy; ambiguous lang/country |
| Server | 1 middleware strips `/en` for a whitelist of public routes, sets `req.lang`; static pages need a `seo:head` block + handler | read `req.query.lang` in the same handlers | host routing + CF tunnel hostname + `NOINDEX_HOSTS` care |
| Client breakage | every path parser anchored at `^/`: profile.js:15/537 (`location.replace('/')`!), club.js:13, puzzle.js:279, replay.js:617, replay-report.js:21, lobby-home.js:782, `isRoomPage`, platform-shell nav → one `appPath()` helper | `replaceState` rebuilds drop `lang`: rankings.js:304, tournament-detail.js:350, replay.js:362, puzzles.js:233 (cosmetic: language persists in localStorage) | cookies are host-only → login per subdomain; `originGuard` allowlist; socket CORS |
| Reversible | URLs become indexed → permanent once shipped | same | same, plus DNS |
| Cost | M–L | M | L |

**Recommendation: A (`/en/` prefix).** Google's documented preference over parameters; same host, so
auth cookie/socket/CSP untouched; the parser breakage is mechanical and testable (one helper + jsdom
tests per page). B is cheaper but is the one structure Google labels "not recommended"; C has the
largest blast radius (auth cookie scope) for no gain.

## Shared work (any option)
- Server meta in two languages: en templates for the 4 entity kinds + 6 static pages; `og:locale`
  en_US vs vi_VN (`buildHead` hardcodes vi_VN); `<html lang>` set by the server.
- `hreflang` vi / en / x-default(→ vi) in every indexable page head, canonical = own-language URL.
- Sitemap: `xmlns:xhtml`, both language URLs, each with the full alternate set incl. itself.
- i18n.js: URL language wins over localStorage on `/en` URLs; switcher on public pages navigates to
  the alternate URL instead of switching in place (no auto-redirect by guessed language).
- Internal links on en pages point to vi URLs today → Googlebot discovers en pages via sitemap only;
  rewriting nav links to keep `/en` is a follow-up.

## Found during phase A (not in #548 scope)
- Logged-out `/` ends on `/login.html` (client redirect), so the sitemap's `/` renders as the login
  page for Google. A public landing for logged-out visitors would be its own item.

## Open questions (user)
1. **URL scheme:** A `/en/` (rec.) · B `?lang=en` · C `en.` subdomain?
2. **Plain vi URL + saved English:** keep showing English to that user (rec.: yes, current behaviour;
   Google never has a saved choice) · or force Vietnamese on vi URLs?
3. **Scope of English URLs:** only indexable public pages (`/`, login, rankings, puzzles, puzzle,
   clubs, tournament, `/u/`) (rec.) · or every page incl. room/settings?

## Decisions (user, 2026-12-05)
1. **`/en/…` prefix.** 2. Plain vi URL + saved English → **keep English**. 3. **Every page** has an
`/en` URL (not only public ones).
Consequences: one server middleware strips `/en` for every non-API path (`req.lang`); every client
path parser tolerates the prefix; switching language rewrites the URL with `history.replaceState`
(no reload — room pages hold a live game); opening an `/en` URL saves English so root-absolute links
keep the language. hreflang/sitemap only for indexable pages.

## Status (2026-12-05)
Built on `feature/seo-keywords` (uncommitted): `server/seo/lang.js`, `server/seo/meta-en.js`,
`staticSeoPage` + `seo:head` blocks on 6 static pages, sitemap alternates, i18n.js URL language,
path parsers. Tests: `server/tests/seo-public-pages.test.js` (English URLs), `client/tests/page-title-server-meta.test.js`.
Follow-ups (not built): English titles for settings/social/other app pages (dict has none; they keep
the vi title); logged-out `/` lands on login; DOM nav hrefs keep vi URLs; OG card text vi only.
