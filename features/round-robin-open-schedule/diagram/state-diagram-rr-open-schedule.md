# RR open schedule — tournament state

Related: [user story](../user_story.md) · [planning](../planning.md)

```mermaid
stateDiagram-v2
  [*] --> Registration
  Registration --> Running: start (create all N(N-1)/2 pairings, 1 synthetic round row)
  state Running {
    [*] --> PairsOpen
    PairsOpen --> PairsOpen: any pairing negotiates / plays / ends (no round gate)
  }
  Running --> Completed: every pairing terminal
  Running --> Running: entry withdraws -> all its non-terminal pairings decided at once
```
Each pairing still follows PairingLifecycle (Paired -> Negotiating -> Reported -> Ready -> InProgress -> terminal); a player may hold many pairings in Negotiating/Reported/Ready, at most one InProgress.
