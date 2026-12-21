# Display a player avatar

[Story](../../user_story.md) · [Planning](../../planning.md) · [States](../states.md)

```mermaid
sequenceDiagram
    participant View
    participant Avatar
    participant Viewer
    View->>Avatar: Player photo and permitted frame information
    Avatar->>Viewer: Photo or default avatar
    opt Eligible frame
        Avatar->>Viewer: One centered SVG
    end
```
