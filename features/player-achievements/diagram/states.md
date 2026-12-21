# Badge visibility on each profile read
```mermaid
stateDiagram-v2
    [*] --> Hidden
    Hidden --> Visible: Eligible and visible to viewer
    Visible --> Visible: Still eligible and visible
    Visible --> Hidden: Rank drops or privacy restricts access
```

[Stories](../user_story.md) · [Planning](../planning.md) · [Sequence](uml_diagram/award.md)
