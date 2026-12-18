# Board state
```mermaid
stateDiagram-v2
  Current --> Pending: move
  Pending --> Current: broadcast
  Pending --> Recovering: ack ahead
  Current --> Recovering: reconnect or gap
  Recovering --> Current: full snapshot
```

[Story](../user_story.md) · [Plan](../planning.md) · [Flow](uml_diagram/recovery.md)
