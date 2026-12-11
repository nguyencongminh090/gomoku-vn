# Home redesign v2: user story

Links: [planning](planning.md) · [prompt](prompt.md)

- **Actors:** signed-in member; signed-out visitor (indexed landing, same component); desktop ≥861px only.
- **Story:** as a player opening Play3CR on a desktop, I see a light page that looks like the rest of the site, one obvious "Vào chơi" that takes me to Phòng, and enough of Học, Giải đấu, Xếp hạng and Hội nhóm to want to explore them.
- **Rules:** quick match is gone; "Vào chơi" → `/#rooms` (signed out: guest login first, `asGuest({ path: '/#rooms' })`); one filled button per screen; no "A · B" joined facts; one h1; zero live games must still look intentional.
- **Hard constraints:** board/stone rendering reused, never changed; phone home unchanged; mockups only this round (no `client/`, `client-v2/`, `server/` edits).
- **Diagram:** n/a for the mockup round (no new flow beyond Vào chơi → Phòng).
