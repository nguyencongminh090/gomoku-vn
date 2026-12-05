# Public landing for logged-out visitors — user story

Related: [planning](planning.md) · [sequence](diagram/uml_diagram/sequence.md) · todo [F549](../../docs/todo/F549-public-landing-logged-out.md) · origin [seo-i18n planning](../seo-i18n/planning.md)

## Actors
- **Search crawler** (Googlebot, Bingbot): no cookies, renders JS, indexes what it sees.
- **New visitor** from search / a shared link: not signed in, no session.
- **Returning player**: has a session; must keep landing straight in the lobby.

## Stories
1. As a crawler on `/` or `/en/`, I see the page's real content (title, description, what the site
   offers) in its own language, not the login page.
2. As a new visitor, I understand what Play3CR is and can start playing (guest or sign-in) in one click.
3. As a returning player, nothing changes: `/` is the lobby, no extra click, no flash of the landing.

## Rules / hard constraints
- GSC evidence 2026-12-05: live test of `https://play3cr.win/en/` → user-declared canonical
  `https://play3cr.win/en/login.html`. Cause: `lobby.js:31` → `GvnSession.requireAuth()`
  (`session.js:127`) does `location.replace('login.html')` when no believed session.
- Same visibility rule as the logged-out API (`docs/knowledge/seo-public-pages.md`): show only what a
  logged-out visitor may see.
- Server meta, hreflang, canonical from #546/#548 stay the source of truth for `/` and `/en/`.
- No crawler/user-agent sniffing (cloaking): crawler and human visitor get the same page.
