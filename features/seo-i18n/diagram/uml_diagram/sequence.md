# Sequence — English page request (option A, `/en/` prefix)

Links: [user story](../../user_story.md) · [planning](../../planning.md)

```mermaid
sequenceDiagram
  participant G as Googlebot / browser
  participant S as Express (lang middleware)
  participant M as page-meta.js
  participant C as client (i18n.js)
  G->>S: GET /en/u/ana
  S->>S: strip "/en", req.lang = en (public routes only; others → 301 to vi path)
  S->>M: metaFor(profile, {username}, lang en)
  M-->>S: en title/description, canonical /en/u/ana, hreflang vi/en/x-default
  S-->>G: HTML, <html lang="en">, injected head
  G->>C: run JS
  C->>C: URL lang (en) wins over localStorage, page parsers use path without /en
  C-->>G: English body, title kept (keepsServerTitle)
```
