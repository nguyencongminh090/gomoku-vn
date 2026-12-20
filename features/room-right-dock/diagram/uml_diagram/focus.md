# Focus Mode during a game

```mermaid
sequenceDiagram
    actor User
    participant Room
    participant Dock
    participant Board
    User->>Room: Collapse
    Room->>Dock: Keep clocks and expand button visible
    Room->>Board: Recenter in available width
    Note over Room,Dock: Clock bindings and room updates stay live
    User->>Room: Expand or press Esc
    Room->>Dock: Reveal current data and previous tab
    Room->>Board: Recenter in available width
```

[Stories](../../user_story.md) · [Plan](../../planning.md) · [States](../state.md)
