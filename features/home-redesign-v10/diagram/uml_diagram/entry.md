# Home X, entering

[Plan](../../planning.md) / [Stories](../../user_story.md) / [State](../state.md)

```mermaid
sequenceDiagram
  actor V as Visitor
  participant H as Home
  participant S as Server
  V->>H: open /
  H->>S: GET /api/home, /api/rankings, /api/clubs, /api/games?limit=1
  S-->>H: online, tournaments, top players, clubs, totals
  V->>H: Vào chơi
  alt signed out
    H->>S: POST /api/auth/guest
    S-->>H: guest session
  end
  H-->>V: /#rooms
```
