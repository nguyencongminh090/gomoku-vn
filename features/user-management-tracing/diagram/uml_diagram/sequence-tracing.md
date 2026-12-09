# Sequence Diagrams — Device Cookie, Guest Tracing & Admin Lookup

Links: [user_story](../../user_story.md) · [planning](../../planning.md) · [data model](../data-model.md)

## 1. Device Cookie & Session Recording (Guest + Member)

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant CF as Cloudflare Tunnel
  participant E as Express / Socket.io
  participant DB as SQLite

  B->>CF: POST /api/auth/guest (no gid cookie)
  CF->>E: Forward with CF-Connecting-IP + CF-IPCountry
  E->>E: resolveClientIp() -> ip + ip_prefix (/64 if IPv6)
  E->>E: Mint random device_id, sign HMAC(gid)
  E->>DB: INSERT guest_sessions (guest_uid, display_name, ip, ip_prefix, geo, device_id)
  E-->>B: Set-Cookie: gid=<signed> (HttpOnly, 180d) + session cookie

  Note over B,E: Later: same browser logs in as Member A (even after VPN change)
  B->>CF: POST /api/auth/login (sends gid cookie)
  CF->>E: Forward with new CF-Connecting-IP
  E->>E: Verify HMAC(gid) -> device_id
  E->>DB: UPSERT user_devices (device_id, userA)
  E->>DB: UPSERT user_ip_history (userA, ip, ip_prefix, geo)
  E->>DB: UPDATE guest_sessions SET upgraded_user_id = userA WHERE device_id = ? AND upgraded_user_id IS NULL
  E-->>B: 200 OK (member session)
```

## 2. Admin Lookup & Duplicate-Cluster Scan

```mermaid
sequenceDiagram
  autonumber
  participant A as Admin UI (/admin)
  participant R as /api/admin
  participant S as AdminUserService
  participant W as Worker Thread
  participant DB as SQLite (WAL)

  Note over A,DB: Fast indexed lookup (single user, IP/prefix, or guestNNNN)
  A->>R: GET /api/admin/users?q=guest9753 (or IP / username)
  R->>S: requireManager(adminId)
  S->>DB: Query users + user_ip_history(ip_prefix) + guest_sessions(display_name/ip_prefix/device_id)
  DB-->>S: Matched users, guests, linked accounts + confidence tier
  S-->>A: 200 JSON (no-store)

  Note over A,DB: Full-DB duplicate-suspects scan (off the game loop)
  A->>R: GET /api/admin/duplicate-suspects
  R->>S: requireManager(adminId)
  S->>W: Spawn/share in-flight worker (dbPath)
  W->>DB: Read user_devices + user_ip_history(14d) + user_link_whitelist + rating-integrity pairs
  W->>W: Group clusters, score (High/Medium/Low), filter whitelisted pairs
  W-->>S: JSON string
  S-->>A: 200 JSON (no-store)
```
