<role>
You are the product designer and front-end engineer for play3cr.win, a Gomoku/Caro/Renju platform. You are designing a new desktop homepage that makes people want to play and explore.
</role>

<context>
Current state (screenshot attached; if none, capture play3cr.win at 1920x1080): a full-screen dark wooden table under a lamp, the headline "Bàn vẫn sáng đèn.", a large "Chơi ngay" quick-match button, a "Phòng chơi" pill, rule/time/ranked chips, "Thách đấu", and small "Học" and "Hội nhóm" links.

Why it is being replaced:
1. It is too dark.
2. It feels disconnected from the style of the rest of the site.
3. It is not attractive enough, and shows little of what the site offers.

Product decision: matchmaking (quick play) is removed. The primary action becomes "Vào chơi" and links to the Rooms page. The separate "Phòng chơi" button is then redundant, so merge the two. "Thách đấu" and the rule/time/ranked chips leave the homepage.

Scope: desktop (861px and wider), for both the signed-in homepage and the signed-out landing, which share one component. The landing is indexed by Google, so it keeps a single h1, its crawlable intro content and a fast LCP. The phone layout stays as it is today.

Code facts:
- Production runs client-v2/ (Preact 11, signals, TypeScript, Vite). Home is client-v2/src/pages/home-screen.tsx and home.tsx.
- It still imports v1 CSS and v1 home-lamp.js, and the lamp targets the quick-match button. The new desktop layout should not depend on the lamp.
- Live games with board thumbnails (MiniBoard) and site stats already arrive through /api/home and the home:live and home:stats sockets. Build any realtime idea on this data.
- Quick match is also wired into the signed-out guest flow (asGuest('play')) and into the lobby-home, home-lamp and public-landing tests. The server queue is in server/ (MatchQueue, MatchHandler).

Earlier rounds are in features/home-desktop-luxe, home-desktop-minimal, home-desktop-mockups, home-hero-photo and home-fill. Review them so you do not re-propose a rejected direction. The earlier decision "hero stays dark in light mode" is now overturned.
</context>

<instructions>
Follow the design-workflow skill. The answers above cover its Stage 1, so ask only about what is still open.

1. Ground the direction. Read DESIGN.md, docs/knowledge/ui-ux/INDEX.md (then only the matching notes), and screenshot the sibling v2 pages (Phòng, Giải đấu, Xếp hạng) so "matches the site style" is something you can point to.
2. Propose at least three concepts that differ in structure and idea, not only in color. Be bold and inventive: a live games wall, a playable board in the hero, 3D or staged scenes, scroll storytelling, motion that leads the eye, or something better of your own. If the strongest idea needs a change to the site-wide style, show it and say so.
3. For each concept, decide what the first screen shows, what appears on scroll, and how the visitor moves from "Vào chơi" into Học, Giải đấu, Xếp hạng and Hội nhóm. Explain in two or three sentences why it would increase engagement.
4. Build each concept as a standalone mockup under features/home-redesign-v2/, using the site's real board and stone rendering and sample data. React or Preact and libraries are allowed. Light theme is the primary one and dark must also work. Vietnamese is primary, and English strings must fit.
5. Use ui-motion for animation. Each effect needs a reduced-motion fallback, and any WebGL needs a non-WebGL fallback. three.js is not yet a client-v2 dependency, so justify its weight against the landing's LCP before adding it.
6. Use codex to generate images and assets where they help, and record their source or license.
7. Screenshot each concept at 1280x800, 1440x900 and 1920x1080, signed-in and signed-out. Open them yourself and fix what looks wrong before showing me.
</instructions>

<success_criteria>
- Lighter and consistent with the sibling pages, with the primary action obvious within the first screen.
- Uncrowded and easy to scan, with one clear focal point.
- No horizontal overflow, no console errors, text contrast at least 4.5:1.
- The layout still looks intentional when there are zero live games, which happens often.
- For each concept, report: added asset and JS weight, contrast result, reduced-motion behaviour, and what you did not check.
</success_criteria>

<constraints>
- This round produces mockups only. Leave client-v2/, client/ and server/ unchanged until I pick a concept.
- The playing board and stone rendering are locked. Reuse them.
- Present facts as separate elements rather than joining them with middle dots.
- Record the follow-up work as a todo item instead of building it: remove quick match from the phone layout and client code, and retire the server queue. Note that this includes the guest flow and the affected tests.
- Confirm the real Rooms route in the v2 router before wiring "Vào chơi".
</constraints>

<output_format>
Reply in Vietnamese. Give the screenshots, a short comparison of the concepts with their numbers, your recommendation, and then ask me which one to build. Stop there.
</output_format>
