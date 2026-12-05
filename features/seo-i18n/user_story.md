# SEO per-language URLs (#548 phase B) — user story

Links: [planning](planning.md) · [sequence](diagram/uml_diagram/sequence.md) · [language state](diagram/language-state.md)

## Actors
- **Googlebot**: crawls from the US, no cookies/localStorage carried, no `Accept-Language`; renders JS.
- **English-speaking player** searching "gomoku online", "five in a row".
- **Vietnamese player** searching "cờ caro online" (today's only indexed audience).
- **Existing player** who chose English in Settings (`localStorage.play3cr_lang = 'en'`).

## Stories
1. As an English searcher, I find an English Play3CR result whose title/snippet is English, and the page opens in English.
2. As a Vietnamese searcher, nothing changes: same URLs, same Vietnamese titles.
3. As a player on an English URL, switching to Tiếng Việt takes me to the Vietnamese URL of the same page (and back).
4. As an existing English user opening a plain (vi) URL, I still read English (my saved choice).

## Rules
- One URL per language; meta language follows the URL, never localStorage (Google: "different URLs
  for each language version … rather than cookies or browser settings").
- Each version lists itself + every other version (`hreflang` vi, en, x-default → vi); return links required.
- Never auto-redirect by guessed language (Google: "Avoid automatically redirecting users").
- Canonical = the page's own language URL.

## Hard constraints
- Existing vi URLs unchanged (indexed). English is additive.
- Same visibility/noindex rules as #546 for both languages; replays stay noindex.
- No SSR framework; meta injected into the marked `<!--seo:head-->` block (F546).
- Auth cookie, `originGuard`, Cloudflare tunnel and `<base href="/">` keep working.
