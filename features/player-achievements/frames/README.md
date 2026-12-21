# Achievement frames

Open [preview.html](preview.html) locally at 100% zoom. Each row pairs the
[board photo](../../../public/assets/photos/CREDITS.md) with the app's default player.
Replay uses 24/30 px, rankings 28/40/56 px and profiles 76/148 px.

Each [badge ID](../../../server/managers/Achievements.js) maps to `<id>.svg`.
Center the square image at 125% of the circular avatar diameter. The inner
200 units of the 250-unit canvas are transparent. Use separate images so
the gradient IDs stay local. Fine details are decorative at replay sizes.

| Wins | Standings |
| --- | --- |
| [First win](first_win.svg) | [Top 500](top_500.svg) |
| [10 wins](wins_10.svg) | [Top 100](top_100.svg) |
| [50 wins](wins_50.svg) | [Top 10](top_10.svg) |
| [100 wins](wins_100.svg) | [No. 1](top_1.svg) |
| [500 wins](wins_500.svg) | |
| [1,000 wins](wins_1000.svg) | |
