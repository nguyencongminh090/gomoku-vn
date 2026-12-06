```mermaid
sequenceDiagram
  participant P as Player socket
  participant H as TournamentMatchHandler
  participant T as TimerManager
  participant O as Opponent
  P--xH: disconnecting
  H->>T: stop()
  H-->>O: tmatch:interrupted {secondsLeft, timerSync(paused)}
  alt returns within budget
    P->>H: tmatch:subscribe
    H->>T: start()
    H-->>O: tmatch:resumed {timerSync}
  else budget exhausted
    H->>H: _handleTimeout(entry) -> _endMatch
  end
```
