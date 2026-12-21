# Player achievements — approved 2026-12-21

1. Count all completed rated wins, including past results. Award the first win separately and tiers at 10, 50, 100, 500 and 1,000.
2. Use the best current non-provisional rank across categories for Top 30, Top 10, Top 3 and No. 1 (#664, was 500/100/10/1). A change in standings can remove a tier.
3. Compute all eligible IDs on profile reads. Hidden history suppresses win awards for visitors. The owner retains access and ranks remain public.
4. On profiles only, show the first win and highest tier per family with inline criteria in the selected language (Vietnamese or English). Omit the section when empty.
5. Verify thresholds and privacy on the server, then check tier selection and copy in jsdom and desktop/mobile browsers. Track in [#660](../../docs/todo/F660-player-achievements.md).

[Stories](user_story.md) · [States](diagram/states.md) · [Sequence](diagram/uml_diagram/award.md)
