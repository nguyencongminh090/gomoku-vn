# Sequences
See [planning](../../planning.md) and [states](../connection-state.md).

## A short drop, before and after #728
```mermaid
sequenceDiagram
  participant C as Client
  participant H as HTTP through Cloudflare
  participant S as Socket (direct or Cloudflare)
  Note over C,S: before
  S--xC: connection lost
  C->>C: wait 1.0-1.5 s
  C->>H: POST /api/socket-ticket
  H-->>C: ticket
  C->>S: handshake with the ticket
  S-->>C: room:joined (full state)
  Note over C,S: after
  S-->>C: session:ticket, right after every connect
  S--xC: connection lost
  C->>C: wait 0.05-0.4 s
  C->>S: handshake with the ticket it already has
  S-->>C: room:joined, session:ticket (the next one)
```

## Page load, before and after #731
```mermaid
sequenceDiagram
  participant B as Browser
  participant H as HTTP through Cloudflare
  participant S as Socket
  B->>H: GET page
  H-->>B: HTML
  par app script
    B->>B: load and run
  and early ticket (was: after the script)
    B->>H: POST /api/socket-ticket
    H-->>B: ticket
  end
  B->>S: handshake with the ticket
```

## Moves and page reads on one thread, #730
```mermaid
sequenceDiagram
  participant V as Visitors A, B
  participant L as Event loop
  participant P as Player
  V->>L: A1 A2 A3 A4 B1 (same moment)
  L->>L: A1
  P->>L: move
  L-->>P: ack (it waited for one read, not for five)
  L->>L: A2, B1
  L->>L: A3, A4
```
