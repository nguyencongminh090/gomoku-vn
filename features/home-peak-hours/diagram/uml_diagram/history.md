[Story](../../user_story.md) · [Plan](../../planning.md) · [States](../states.md)

```mermaid
sequenceDiagram
    loop Every five minutes
        Server->>Presence: getOnlineUsersCount()
        Presence-->>Server: Visible count
        Server->>SQLite: Save UTC slot and count
    end
    Player->>Home: Open online chart
    Home->>Server: Request history for period and timezone
    Server->>SQLite: Read aggregate samples
    SQLite-->>Server: Observed slots
    Server-->>Home: Hourly averages and coverage
    Home-->>Player: Show chart or collection status
```
