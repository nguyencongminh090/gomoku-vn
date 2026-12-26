# Hero words and staging: what 11 large sites do (2026-12-26)

Use when writing or staging a home page hero. Written for [Home round VIII](../../../features/home-redesign-v8/planning.md).
Source: each site's signed-out home page, opened in Chromium at 1440 x 900 on 2026-12-26 (English), first screen plus three scrolls.
Quotes are the words on the page that day. "What it means for us" is our reading, not the sites' own claim.

| Site | The headline promises | What proves it | How features are introduced |
|---|---|---|---|
| [Chess.com](https://www.chess.com/) | the activity plus a rank: "Play Chess Online on the #1 Site!" | "Join 300+ million players", a real board beside the words | one full row each, verb first: "Improve Your Game with Lessons", "Level Up With Chess Puzzles", "Watch the Best in the World Compete" |
| [Lichess](https://lichess.org/) | no headline; the time-control grid is the hero, "free (really), libre, no-ads" is small text | live counts (113,643 players, 48,499 games), running events with player counts | real content in place: today's puzzle, a live game, open tournaments |
| [Online-Go](https://online-go.com/) | no headline; opens on a wall of live boards | the boards themselves, "170 live games" | menu only. A newcomer is told nothing |
| [Board Game Arena](https://en.boardgamearena.com/) | the activity and the speed: "Play your favorite boardgames online. Instantly." | three totals under the button (250K+, 1.5K+, 11M+) | four cards of icon plus phrase, then real game boxes. The boxes are remembered, the icons are not |
| [GeoGuessr](https://www.geoguessr.com/) | the feeling: "Explore the world!", then what happens to you: "Get dropped anywhere..." | "100 million players", store rating, the game in motion behind | one full-colour screen per verb: explore, play with friends, compete. The sign-up panel never leaves |
| [Duolingo](https://www.duolingo.com/) | the activity and the feeling: "The most fun way to learn languages, chess, and more!" | the list of courses along the bottom edge | alternating rows, two or three words each, one character per row |
| [Discord](https://discord.com/) | what it is, in the reader's words: "Group chat that's all fun & games" | the product shown in use | benefit as a situation: "Hop in when you're free, no need to call", "See who's around to chill" |
| [Strava](https://www.strava.com/) | what the community does for you: "Community-Powered Motivation" | member total, people photographed | left to the pages behind the menu |
| [Figma](https://www.figma.com/) | an action: "Build with the full-stack creative canvas" | the sentence types itself inside the product's own canvas, then customer names | a small working piece of the product for each claim |
| [Linear](https://linear.app/) | the reader's own verbs: "Where your teams plan, build, and review software" | the real interface directly below | sections named after the same verbs: Intake, Plan, Build, Review |
| [Stripe](https://stripe.com/) | the outcome, then the scope in the same sentence | a live figure above the headline: share of global GDP | the paragraph is the feature list; tiles show each product working |

Not usable: Twitch's featured slot was age-gated in the capture. Its rows of live channels with viewer counts did load, the same pattern as Online-Go.

## What repeats
1. **The activity is named in the headline** by seven of the nine sites that have one. A wordmark or a mood alone appears nowhere.
2. **Proof is a number or the product itself, next to the claim.** Never an adjective.
3. **Features are verbs or situations with a piece of the real thing**, not nouns with icons.
4. **One filled action** on the first screen. Most of these sites keep a single filled button there; Duolingo and GeoGuessr also bring it back while you scroll. That second part was only seen on those two, so treat it as an option, not a rule.
5. **Live-only heroes need scale.** Lichess and Online-Go can open on live content because it never runs out.

## What it means for us
- Say "Caro" and what one does here in the first line. Put the community in the proof, not in the promise.
- On 2026-12-26 at about 00:45 our own home showed 0 online, 0 live games, 1 puzzle and 2 clubs, but also 5,392 finished games and
  83 ranked players. So the number that can always carry a hero is **games played** (`GET /api/games`, public), and the online count joins it when it is large enough to help.
- A finished game replaces a "sample game": `GET /api/games/:id` has every move. Without its last move it is a real "find the winning move" puzzle.
- Lead with verbs: vào chơi, xem, giải, leo hạng, dự giải, lập hội.
- Do not print a small count as if it were a boast. Below about 10 people online, show the last game and an open seat.
