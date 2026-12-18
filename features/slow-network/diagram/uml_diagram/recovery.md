# Recovery
```mermaid
sequenceDiagram
  Client->>Server: Ticketed handshake with snapshot capability
  Client->>Server: Move with id
  Server-->>Client: Ordered move broadcast
  Server-->>Client: Ack with move count
  opt Ack ahead of local board
    Client->>Server: Resync or subscribe
    Server-->>Client: Authoritative snapshot
  end
```

[Story](../../user_story.md) · [Plan](../../planning.md) · [States](../state.md)
