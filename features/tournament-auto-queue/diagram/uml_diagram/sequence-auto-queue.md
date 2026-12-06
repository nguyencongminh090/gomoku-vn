# Auto-queue sequence (Round Robin, chained match)

Related: [planning](../../planning.md) · [user story](../../user_story.md) · [state](../state-diagram-auto-queue.md)

```mermaid
sequenceDiagram
  participant A as Player A
  participant B as Player B
  participant H as TournamentHandler
  participant TM as TournamentManager
  participant S as deadline sweep
  Note over TM: A's previous match ends (terminal transition)
  TM->>TM: _assignFree(t): A, B free, pair A-B unplayed
  TM->>TM: autoAssign(pairing): Ready, agreedTime = now
  TM->>S: trackDeadline(agreedTime + grace / check-in TTL)
  TM-->>H: pairing_assigned
  H-->>A: tournament:match_assigned
  H-->>B: tournament:match_assigned
  A->>A: open tournament-match.html
  B->>B: open tournament-match.html
  A->>H: tournament:ready
  B->>H: tournament:ready
  H->>TM: markPairingReady x2 -> InProgress, TimerManager created (unchanged)
  alt B never checks in
    S->>TM: agreedTime + grace reached
    TM->>TM: walkover to A, then _assignFree(t)
  end
```
