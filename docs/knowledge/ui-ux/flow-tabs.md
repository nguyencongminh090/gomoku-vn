# Flow Tabs (#641, 2026-12-13)

Use `<Tabs glass>` for short, familiar icon choices. Supply a label and a sprite icon for each tab.
Mixed or text-only sets keep the pill strip. Use the plain strip when people need to compare all labels.

The [Flow Tab Bar](https://uberdesigner.ai/t/flow-tab-bar) reference joins a raised icon to its track.
Our Preact version draws a single SVG outline with a bright upper rim, a shaded label area and five accent
colors. Tab centers come from layout so the crest follows resizing and horizontal scrolling.
The kit keeps selection immediate, including arrow keys. A new selection redirects the light in flight.
Only the gallery cycles through the five examples. Focus or activation ends the cycle.

Following [depth and motion](vbase-depth-motion.md), keep the animation local to the control.
Skip blur and drop shadows on narrow screens. Reduced motion skips the demo and draws the settled state.
The [template license](https://uberdesigner.ai/license) restricts free use to personal projects.
No template files, fonts or code are bundled.
