# V2 Architecture — Component & Layer Structure

Related: [user_story.md](../user_story.md) · [planning.md](../planning.md) · [request-realtime-flow.md](uml_diagram/request-realtime-flow.md)

```mermaid
flowchart TB
    subgraph Client["Client SPA (Vite + TypeScript, every page COOP + COEP)"]
        Shell["App Shell (Auth, i18n, Presence, Notifications, DM)"]
        Pages["Views (Lobby, Rankings, Clubs, Tournaments, Puzzles, Profile, Admin)"]
        Store["Client Store"]
        Board["Board and Clock Module (outside render loop)"]
        EM["EngineManager (one engine per browser)"]
        Wasm["Rapfi WASM Worker (multi-thread, single as fallback)"]
        Sock["Socket Client (one per tab)"]
    end

    subgraph Edge["Edge and Proxy"]
        CF["Cloudflare Tunnel (HTTP + WS)"]
        Direct["CloudFront + Caddy (direct WS :3001)"]
    end

    subgraph Server["Node.js server (JS + checkJs, Express)"]
        Express["Express + Zod validation"]
        SEO["SEO head and OG images"]
        SIO["Socket.io + Zod validation"]
        Tabs["Session tabs and room attachment (F572, F573)"]
        Domain["Domain Managers (Rooms, Timers, Tournaments)"]
        Lease["Engine leases"]
    end

    DB[("SQLite (WAL)")]

    Shell --> Store
    Pages --> Store
    Store <--> Sock
    Board <--> Sock
    EM <--> Sock
    EM --> Wasm
    Client -->|HTTP| CF
    Sock --> CF
    Sock --> Direct
    CF --> Express
    CF --> SIO
    Direct --> SIO
    Express --> SEO
    Express --> Domain
    SIO --> Tabs
    Tabs --> Domain
    SIO --> Lease
    Domain --> DB
```
