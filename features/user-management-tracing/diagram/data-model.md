# Data Model & Signal Scoring

Links: [user_story](../user_story.md) · [planning](../planning.md) · [sequence](uml_diagram/sequence-tracing.md)

## Entity-Relationship Diagram

```mermaid
erDiagram
  users ||--o{ user_ip_history : "has IPs"
  users ||--o{ user_devices : "uses devices"
  users ||--o{ admin_edges : "actor or target"
  users ||--o{ user_link_whitelist : "whitelisted pair"
  guest_sessions }o--o| users : "upgraded_user_id"
  device_sanctions }o--o{ user_devices : "targets device_id"

  users {
    TEXT id PK
    TEXT username
    TEXT display_name
    TEXT role
    TEXT last_ip
    TEXT last_ip_geo
    TEXT locked_at
    TEXT locked_until "Phase 3"
    TEXT muted_until "Phase 3"
    TEXT last_login_at
  }

  user_ip_history {
    TEXT user_id PK
    TEXT ip PK
    TEXT ip_prefix "NEW: IPv4 or IPv6 /64"
    TEXT geo
    TEXT first_seen
    TEXT last_seen
    INTEGER seen_count
  }

  user_devices {
    TEXT device_id PK
    TEXT user_id PK
    TEXT ua_family
    TEXT first_seen
    TEXT last_seen
    INTEGER seen_count
  }

  guest_sessions {
    TEXT guest_uid PK
    TEXT display_name
    TEXT ip
    TEXT ip_prefix
    TEXT geo
    TEXT device_id
    TEXT created_at
    TEXT last_seen
    TEXT upgraded_user_id
  }

  user_link_whitelist {
    TEXT user_a PK
    TEXT user_b PK
    TEXT reason
    TEXT created_by
    TEXT created_at
  }

  device_sanctions {
    TEXT id PK
    TEXT device_id
    TEXT kind "guest_block | room_block"
    TEXT reason
    TEXT expires_at
    TEXT created_by
    TEXT created_at
  }

  admin_edges {
    TEXT id PK
    TEXT actor_id
    TEXT target_id
    TEXT action "role_set | lock | unlock | note | whitelist | sanction"
    TEXT detail "JSON"
    TEXT created_at
  }
```

## Confidence Tier State Machine (Cluster / Pair Review)

```mermaid
stateDiagram-v2
  [*] --> Unlinked
  Unlinked --> Low : "Old shared IP (>30d) or noisy prefix (>5 users)"
  Unlinked --> Medium : "Shared IPv4 or IPv6 /64 within 14d"
  Medium --> High : "Shared device_id OR rapid switch (<5m) OR rating-integrity pair"
  Unlinked --> High : "Shared device_id (member-member or guest-member)"

  High --> Whitelisted : "Admin adds user_link_whitelist + reason"
  Medium --> Whitelisted : "Admin adds user_link_whitelist + reason"
  Low --> Whitelisted : "Admin adds user_link_whitelist + reason"

  High --> Sanctioned : "Admin applies timed lock / mute / lock"
  Whitelisted --> High : "Admin revokes whitelist"
```

## Key Indexes (Query-Driven)
- `user_ip_history(ip_prefix, last_seen DESC)` — fast reverse lookup by IPv4 or IPv6 `/64`.
- `user_devices(device_id, last_seen DESC)` and `user_devices(user_id, last_seen DESC)`.
- `guest_sessions(display_name, created_at DESC)`, `guest_sessions(device_id, created_at DESC)`, `guest_sessions(ip_prefix, created_at DESC)`, `guest_sessions(created_at)` (for 30-day retention prune).
- `device_sanctions(device_id, expires_at)` — O(1) check on guest/room creation.
