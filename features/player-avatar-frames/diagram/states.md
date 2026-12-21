# Avatar states

[Story](../user_story.md) · [Planning](../planning.md) · [Sequence](uml_diagram/display.md)

```mermaid
stateDiagram-v2
    [*] --> Plain
    Plain --> Framed: eligible frame available
    Framed --> Plain: frame no longer applies
    Framed --> Framed: eligible tier changes
```

Photo fallback preserves the current frame.
