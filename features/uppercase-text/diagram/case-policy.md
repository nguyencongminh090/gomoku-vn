# Case policy — decision state

Related: [user_story](../user_story.md) · [inventory](../inventory.md) · [planning](../planning.md)

```mermaid
stateDiagram-v2
  [*] --> UserData: text from a user (name, bio, chat)?
  UserData --> AsTyped: yes
  UserData --> Code: no
  Code --> Caps: room code / coord / acronym ≤4 chars / initials
  Code --> Tag: no
  Tag --> Caps: deliberate emphasis tag (LÊN, XUỐNG)
  Tag --> Sentence: anything else (headings, labels, buttons, th, eyebrows)
  AsTyped --> [*]
  Caps --> [*]
  Sentence --> [*]
```
