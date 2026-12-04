# Sequence — page meta + OG image

Links: [user story](../../user_story.md) · [planning](../../planning.md)

```mermaid
sequenceDiagram
  participant B as Bot / browser
  participant S as Express route (/replay/:id …)
  participant M as seo-meta.js
  participant D as SQLite (existing getters)
  participant O as /og/:kind/:id.png
  participant C as disk cache (data/og/)
  B->>S: GET /replay/abc
  S->>M: metaFor('replay', 'abc', viewer=none)
  M->>D: getGameById / getProfileByUsername …
  D-->>M: row or null
  M-->>S: {title, desc, canonical, image, robots, jsonLd} (escaped)
  S-->>B: template with <head> block replaced (200)
  B->>O: GET /og/replay/abc.png?v=<hash>
  O->>C: exists(kind, id, v)?
  alt hit
    C-->>O: png
  else miss
    O->>D: row
    O->>O: SVG string → sharp → PNG
    O->>C: write (atomic rename)
  end
  O-->>B: image/png, Cache-Control public, max-age=31536000, immutable
```

`v` = short hash of the fields drawn on the image (e.g. move count + result for a replay; rating +
display name + avatar_v for a profile), so a change makes a new URL instead of purging caches.
