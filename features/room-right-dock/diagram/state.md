# Desktop dock visibility

```mermaid
stateDiagram-v2
    [*] --> Waiting
    Waiting --> Expanded: Game starts
    Expanded --> Focus: Collapse
    Focus --> Expanded: Expand or Esc
    Focus --> Waiting: Return to waiting room
    Expanded --> Waiting: Return to waiting room
```

[Stories](../user_story.md) · [Plan](../planning.md) · [Sequence](uml_diagram/focus.md)
