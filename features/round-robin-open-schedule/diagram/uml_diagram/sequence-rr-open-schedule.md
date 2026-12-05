# RR open schedule — sequence

Related: [user story](../../user_story.md) · [planning](../../planning.md)

```mermaid
sequenceDiagram
  participant O as Organizer
  participant TM as TournamentManager
  participant A as Player A
  participant B as Player B
  participant C as Player C
  O->>TM: start
  TM->>TM: generate all pairs (A-B, A-C, B-C), deadline per planning Q1
  TM-->>A: matches: B, C (one notification batch)
  A->>TM: propose time vs C
  A->>TM: propose time vs B
  C->>TM: confirm (A-C Ready)
  B->>TM: confirm (A-B Ready)
  A->>TM: check-in A-C -> InProgress
  A->>TM: check-in A-B while A-C live
  TM-->>A: refused (already in a live game)
  TM->>TM: A-C ends -> standings update (no round gate)
  TM->>TM: last pairing terminal -> complete tournament
```
