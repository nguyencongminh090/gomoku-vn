# Tournaments redesign — user stories

Base stories (organizer, pairing, scheduling) stay in [../tournament/user_story.md](../tournament/user_story.md).
This file holds only what the redesign changes. Plan: [planning.md](planning.md).

## Actors
- **Player**: Vietnamese Caro player, casual to club level, about half on phones, mostly returning.
- **Spectator**: follows a bracket without playing in it.
- **Organizer**: secondary on these screens.

## Stories
- As a player, I want to see on the list when each tournament starts, its time control and how many seats are left,
  so that I can pick one worth joining without opening each.
- As a player, I want to register from the list or the detail page with one tap, so that joining takes one step.
- As a player in a running tournament, I want my next match (opponent, agreed time, check-in) to be the first thing
  on the page, so that I never miss the start.
- As a player, I want to see where I stand (score, or in Double Elimination: still in, which bracket, losses), so that
  I know what the next win means.
- As a spectator, I want to follow the bracket and open a live match from it.

## Rules and hard constraints
- One primary action per view, per the state table in [diagram/state-primary-action.md](diagram/state-primary-action.md).
- No server change, BoardRenderer and `tournament-match.html` out of scope, Arena tokens, dark and light, WCAG AA.
- No "A · B · C" joined facts, no comma-joined facts in one line, sentence case.
