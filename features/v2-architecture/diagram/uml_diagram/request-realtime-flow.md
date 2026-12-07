# V2 Architecture — HTTP & Realtime Request Flow

Related: [user_story.md](../../user_story.md) · [planning.md](../../planning.md) · [architecture-layers.md](../architecture-layers.md)

`enter` / `detach` are working names; F572 fixes the event names.

```mermaid
sequenceDiagram
    participant A as Game tab
    participant B as Second tab (same session)
    participant E as EngineManager
    participant X as Express
    participant IO as Socket.io
    participant M as Room and Timer Managers (RAM)
    participant DB as SQLite

    Note over A,DB: First load
    A->>X: GET page
    X->>DB: Read public metadata (entity pages)
    X-->>A: HTML with SEO head, COOP + COEP, hashed assets

    Note over A,DB: Game
    A->>IO: connect, enter(room)
    IO->>M: attach this socket to the room
    A->>IO: game:move2 (with ack)
    IO->>M: Validate and apply
    IO-->>A: ack, game:moved2 to the room
    M->>DB: Save once, at game end

    Note over A,DB: Second tab
    B->>IO: connect (same sessionId)
    IO-->>B: accepted, game tab is not kicked

    Note over A,DB: Player leaves the game page
    A->>IO: detach(room) or disconnect
    IO->>M: No socket attached to this room, start grace
    alt Back in time
        A->>IO: enter(room)
        IO->>M: Resume
    else Grace over
        M->>DB: Save result by the existing absence rules
    end

    Note over A,DB: Engine (bot game or analysis)
    E->>IO: engine:request (multi)
    IO-->>E: Lease, refused during a live game against a human
    E->>X: GET engine files with the lease token
    E->>IO: engine:ready
    Note over E: Route left: worker disposed, lease ended
```
