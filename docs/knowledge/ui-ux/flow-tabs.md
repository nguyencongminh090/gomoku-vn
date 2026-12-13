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

## Mobile navigation

The chosen mobile design uses Solar Linear for idle links and Bold Duotone for the current route.
Keep all five labels visible. The shell uses real links and aria-current. Pages outside those links
keep a flat track. The server's initial HTML keeps its Phosphor fallback until Preact takes over.
The bar reserves 94px plus the device safe area at widths up to 860px.

[480 Design’s Solar](https://www.figma.com/community/file/1166831539721848736) is distributed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Vite sprite in
`client-v2/src/assets/solar-nav.svg` contains ten Iconify paths grouped into symbols with coordinates
rounded to two decimals. Keep the attribution in its metadata. No runtime dependency on Iconify.
