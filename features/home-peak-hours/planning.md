# Home peak hours
[Story](user_story.md) · [States](diagram/states.md) · [Sequence](diagram/uml_diagram/history.md) · [F657](../../docs/todo/F657-home-peak-hours.md)

Approved scope, 2026-12-21 — “Chỉ hiện thị ở trang chủ.”

1. Sample the existing Home count every five minutes into SQLite, including when nobody views Home.
2. Add a 24-column chart on Home with 7/30-day windows, touch and keyboard details, and local time labels.
3. Extend Home with a weekday × hour heatmap and 90-day view once enough history exists.
4. Later ideas include waiting opponents, match starts, growth and records. Keep all displays on Home.

The live counter alone cannot reveal typical hours. Per-user session histories add privacy and
deduplication costs. Periodic totals reuse the public count and can miss brief peaks.
Check for restart gaps, duplicate samples, partial days and timezone changes before ranking hours.
Open for later phases — how to define a waiting opponent and how much history to retain for trends.
