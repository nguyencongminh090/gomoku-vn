# Sequence: one-tap register from the list or the detail page

Back to [../../planning.md](../../planning.md). Uses only events that exist today (`tournament:register`,
`tournament:list_patch`, `tournament:updated`); no server change. Open question 3 in planning: undo toast vs confirm.

```mermaid
sequenceDiagram
  actor P as Player
  participant UI as List row / detail (client)
  participant S as TournamentHandler (server)
  participant TM as TournamentManager
  P->>UI: tap Đăng ký
  UI->>UI: button busy (aria-busy), no layout shift
  UI->>S: tournament:register { tournamentId }
  S->>TM: registerPlayer(user, id)
  alt ok
    TM-->>S: { entryId }
    S-->>UI: tournament:list_patch (upsert, entryUserIds now has me)
    S-->>UI: tournament:updated (detail room, entries patch)
    UI->>UI: "Đã đăng ký" pop (--dur-base), seats meter grows (480ms); reduced motion: text swap only
    UI-->>P: toast "Đã đăng ký. Hoàn tác" (undo = tournament:unregister)
  else full / closed / already registered
    TM-->>S: { error, code }
    S-->>UI: tournament:error { code }
    UI-->>P: inline message under the button (not alert())
  end
```
