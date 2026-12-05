# Public landing — planning

Related: [user story](user_story.md) · [sequence](diagram/uml_diagram/sequence.md) · todo [F549](../../docs/todo/F549-public-landing-logged-out.md)

## Decisions (user, 2026-12-05)
Q1 **A** (landing on `/` itself) · Q2 **static** pitch only · Q3 **both** CTAs (guest + sign in) · Q4 **reuse** lobby hero style (`zen-hero`, `home-hero.css`), no design-workflow round.

## Questions as asked
1. **Where does the logged-out content live?**
   A. `/` itself renders a landing for no-session visitors; signed-in visitors get the lobby (rec.: the
      indexed URL is the one that ranks, no redirect).
   B. New `/welcome` (+ `/en/welcome`) page; `/` redirects there when signed out (canonical moves).
   C. Richer `login.html` and let it stand in for `/` (keeps the canonical mismatch).
2. **Content:** static pitch (what is caro/gomoku, modes, free) · plus live public data (online count,
   top rankings, recent public replays, puzzles) via logged-out APIs?
3. **Primary CTA:** "Play now as guest" (`POST /api/auth/guest` → lobby) · "Sign in" · both?
4. **Design:** goes through `design-workflow` (mockups → `ui/<direction>`) or reuse lobby hero style?

## Sequencing (after answers)
1. Decide Q1–Q4 → formalize F549 Scope.
2. Server: no change to meta (already per-language); maybe server-rendered landing body for no-JS.
3. Client: replace the bounce in `lobby.js` for the chosen option; i18n vi + en.
4. Tests: jsdom (no session → landing, session → lobby), server meta test, real-browser logged-out pass.
5. Deploy → GSC live test `/` + `/en/` shows own canonical → Request indexing both.
