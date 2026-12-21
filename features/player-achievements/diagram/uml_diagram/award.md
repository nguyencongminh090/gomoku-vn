# Profile award flow
```mermaid
sequenceDiagram
    Profile->>Database: Read ratings and permitted rated win count
    Profile->>Achievements: Evaluate wins, best settled rank and visibility
    Achievements-->>Profile: All visible earned IDs
    Profile->>Profile: Show first win and highest tier per family
```

[Stories](../../user_story.md) · [Planning](../../planning.md) · [States](../states.md)
