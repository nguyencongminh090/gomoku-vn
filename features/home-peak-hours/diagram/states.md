[Story](../user_story.md) · [Plan](../planning.md) · [Sequence](uml_diagram/history.md)

```mermaid
stateDiagram-v2
    [*] --> HomeCount
    HomeCount --> Loading : Open chart
    Loading --> Collecting : Insufficient history
    Loading --> Chart : Usable history
    Loading --> Unavailable : Request failed
    Unavailable --> Loading : Retry
    Chart --> Loading : Change period
    Chart --> HomeCount : Close
    Collecting --> HomeCount : Close
    Unavailable --> HomeCount : Close
```
