# Sequence: graceful drain (F525)
See [planning](../../planning.md), [user story](../../user_story.md).
```mermaid
sequenceDiagram
  participant PM as pm2
  participant S as server (old)
  participant F as room-snapshot.json
  participant C as client (room page)
  participant N as server (new)
  PM->>S: SIGTERM
  S->>S: draining=true, stop every room clock
  S->>F: write snapshot sync (tmp + rename)
  S->>C: server:restarting + server:shutdown
  S->>C: disconnectSockets (no grace/absence while draining)
  C->>C: banner "Máy chủ đang cập nhật…"
  PM->>N: start
  N->>F: read + delete (skip: flag off / >120 s / bad JSON)
  N->>N: rebuild rooms, engines (same gameId), clocks from saved remaining
  C->>N: reconnect (auth.reconnect, roomId) after 1-5 s jitter
  N->>C: room:joined (full state) -> banner cleared
  N->>N: after 30 s: seated player without socket -> normal disconnect path
```
