# Expand / migrate / contract for `moves` (see ../../planning.md Tier 2)

```mermaid
sequenceDiagram
  participant App as app (saveGame/readers)
  participant G as games (JSON moves)
  participant M as game_moves (BLOB)
  Note over App,M: Release 1 - expand
  App->>G: write JSON (as today)
  App->>M: also write BLOB (dual-write)
  Note over App,M: Backfill job (idempotent, batched, verifies decode(encode(x))==x)
  Note over App,M: Release 2 - switch reads
  App->>M: read BLOB, decode to the same JSON shape
  Note over App,M: Release 3 - contract
  App-->>G: stop writing moves; later migration NULLs/drops the column
```
