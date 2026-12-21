# Player avatar frames

[Story](user_story.md) · [States](diagram/states.md) · [Sequence](diagram/uml_diagram/display.md)

## Decision (2026-12-21)
Use the best current settled global rank across categories everywhere, including scoped Rankings.
Use the four standing frames from #662. See [#663](../../docs/todo/F663-player-avatar-frames.md).

## Sequence
1. Inventory player avatar renderers and available rank data in HTTP and socket payloads.
   Include the shell, Home, profile, settings, Rankings, replays, rooms, challenges, social lists,
   chat, clubs, tournaments, puzzles and admin. Check both HTML and component renderers.
2. Define one frame rule and how live changes reach each view. Check list queries for per-player work.
3. Start with profile and replay, replacing their old rings. Cover the remaining surfaces and check
   [placement](../../docs/knowledge/ladder-placement.md), missing data, broken photos and live rank changes.
4. Verify server contracts, jsdom and desktop/mobile rendering including clipping and alignment.
