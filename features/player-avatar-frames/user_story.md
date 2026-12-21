# Player avatar frames across the app

Requested 2026-12-21 — “thêm cả avatar frame vào profile (dùng avatar frame cho mọi nơi)”

As a player, I want my avatar to show the approved frame on my profile and wherever other players see me.
As a viewer, I want to recognize the same player in a game, a chat message and the rankings.

- Reuse the [approved artwork](../player-achievements/frames/README.md) and shared photo fallback.
- Show at most one frame. Keep club logos separate from player avatars.
- Preserve avatar versions, privacy and ranking eligibility. A frame must not reveal hidden identities.
- Keep the photo size and row height stable. Check small icons and large profile photos.

[Planning](planning.md) · [States](diagram/states.md) · [Sequence](diagram/uml_diagram/display.md)
