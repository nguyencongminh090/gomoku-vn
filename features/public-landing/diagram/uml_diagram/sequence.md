# Sequence — logged-out visit to `/en/`

Related: [user story](../../user_story.md) · [planning](../../planning.md)

## Today
```mermaid
sequenceDiagram
  participant V as Visitor / Googlebot
  participant S as Server
  participant L as lobby.js
  V->>S: GET /en/
  S-->>V: index.html (en title, canonical /en/, hreflang)
  V->>L: run JS
  L->>L: requireAuth(): no session
  L-->>V: location.replace('login.html') → /en/login.html
  Note over V: indexed content = login page (canonical /en/login.html)
```

## Target (option A)
```mermaid
sequenceDiagram
  participant V as Visitor / Googlebot
  participant S as Server
  participant L as lobby.js
  V->>S: GET /en/
  S-->>V: index.html (en meta)
  V->>L: run JS
  alt no session
    L-->>V: render public landing (pitch + CTA), URL stays /en/
  else session
    L-->>V: lobby as today
  end
```
