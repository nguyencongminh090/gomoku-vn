# Which language a page shows

Links: [user story](../user_story.md) · [planning](../planning.md)

```mermaid
stateDiagram-v2
  [*] --> URL
  URL --> English: path has /en prefix (or ?lang=en)
  URL --> Saved: plain vi URL
  Saved --> English: localStorage = en (humans only; crawlers have none)
  Saved --> Vietnamese: no saved choice / vi
  English --> Vietnamese: switcher on an en URL → navigate to the vi URL
  Vietnamese --> English: switcher → navigate to the en URL (public pages) / switch in place (app pages)
```
