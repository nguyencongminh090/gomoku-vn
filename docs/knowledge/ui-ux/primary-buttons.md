# Primary buttons (#641, 2026-12-13)

Use the kit’s primary variant for the main action. Keep secondary and destructive actions distinct.
The shared `.pbtn--primary` rule also covers links and Settings’ upload label.

[AI Glow Button](https://uberdesigner.ai/t/ai-glow-button) uses a light moving around the edge.
[Ferrofluid Button](https://uberdesigner.ai/t/ferrofluid-button) uses a reflective capsule and pointer-driven ripples.
A persistent loop would compete with game activity. Keep the label stable and use a small static highlight
with feedback on interaction, following [depth and motion](vbase-depth-motion.md).

- Retain `--ctl-r-pill` and the theme’s brand fill and text.
- `--btn-sheen` and `--btn-rim` light the upper edge and shade the bottom 2px.
- `--btn-glow` uses 34% brand color. Keyboard focus and fine-pointer hover expand the shadow to 14px.
  The focus ring stays visible. Pressing replaces the outer shadow with `--btn-pressed`.
- Use the existing 140ms transition and reduced-motion override. Touch needs no hover, canvas or animation loop.
  Disabled and busy buttons skip the treatment.

[Terms](https://uberdesigner.ai/terms) allow public previews. Free accounts can access three free prompts
per 24 hours. The [license](https://uberdesigner.ai/license) limits free template use to personal projects.
Only public descriptions informed the design. All CSS is original. No template files, prompts or assets were taken.
