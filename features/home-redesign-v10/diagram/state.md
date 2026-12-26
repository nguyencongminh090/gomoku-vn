# Home X, states

[Plan](../planning.md) / [Stories](../user_story.md) / [Sequence](uml_diagram/entry.md)

```mermaid
stateDiagram-v2
  [*] --> SignedOut
  [*] --> Member
  SignedOut: Signed out, note "join as a guest"
  Member: Member, own rank in the rankings list
  Member --> MemberWithGame: unfinished game or due match
  MemberWithGame: resume line above the banner
  state Online <<choice>>
  SignedOut --> Online
  Member --> Online
  Online --> CountLeads: 10 or more online
  Online --> TotalLeads: 1 to 9, completed games lead, the count is secondary and has no green dot
  Online --> TotalOnly: 0, completed games only
```
