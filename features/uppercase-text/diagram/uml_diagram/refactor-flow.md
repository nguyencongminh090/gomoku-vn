# Refactor flow — sequence

Related: [user_story](../../user_story.md) · [planning](../../planning.md) · [policy](../case-policy.md)

```mermaid
sequenceDiagram
  participant U as User
  participant A as Agent
  participant C as client/css + js
  participant T as Tests (jsdom CSS scan)
  participant B as Browser (6 themes)
  U->>A: resolve open questions in planning.md
  A->>T: add guard test: uppercase only on allowlisted selectors (fails now)
  A->>C: per batch (H, P, T): remove text-transform + wide letter-spacing
  A->>C: node scripts/cache-bust.js --write
  A->>T: npx jest guard test → green
  A->>B: before/after screenshots per page × theme
  B-->>U: review screenshots → approve / adjust
```
