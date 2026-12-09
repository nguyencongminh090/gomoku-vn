# User Management & Duplicate-Player Tracing — User Story

Links: [planning](planning.md) · [data model](diagram/data-model.md) · [sequence](diagram/uml_diagram/sequence-tracing.md)

## Actors
- **Admin** (`role = admin`, perm `user.manage` + `rating.integrity`): investigates users, guests, duplicate clusters, applies sanctions, manages whitelists/notes.
- **Moderator** (`role = moderator`, perm `cheat.review`): reviews cheat reports; does **not** see raw IPs or `device_id` hashes unless explicitly granted.
- **Member** (registered user): logs in via password or Google OAuth; may switch devices, share Wi-Fi/CGNAT, or use VPN.
- **Guest** (`guestNNNN`): ephemeral session; currently exists only in RAM and PM2 logs.

## Context & Problem
Today (`AdminUserService`, migration 032 `user_ip_history`):
1. `user_ip_history` is written on login/socket connect, but `/admin` does not surface IP history, IP/prefix search, or shared-IP clusters.
2. Guests (`guestNNNN`) are not persisted, so tracing a guest requires SSH + grepping PM2 logs, and there is no link between repeated guest sessions or guest → member upgrades.
3. IP alone produces false positives (VN 4G CGNAT, shared Wi-Fi) and false negatives (IPv6 privacy addresses rotating inside `/64`, VPNs, incognito/guest spam).
4. Sanctions are binary (`locked_at` permanent lock) with no timed suspension, chat/room restriction, or soft device/IP throttle for guest abuse.

## User Stories
1. **Lookup by any identifier:** As an Admin, I can search `/admin` Users by username, display name, user ID, IPv4, IPv6 `/64` prefix, `device_id`, or `guestNNNN` name, and filter by locked/role/recent/flagged.
2. **Inspect user history & links:** As an Admin, opening a user shows their `user_ip_history`, known `device_id`s, linked members/guests with confidence tier (`high` / `medium` / `low`) and linkage reasons, plus `admin_edges` audit history and staff notes.
3. **Trace guests without SSH:** As an Admin, I can search a `guestNNNN` (from the last 30 days) and see its IP, IPv6 `/64`, geo, `device_id`, other guests from the same device/prefix, and any member account linked to that device.
4. **Review duplicate clusters:** As an Admin, I can open a "Duplicate Suspects" queue listing multi-account clusters ranked by multi-signal score, cross-referenced with `rating-integrity` collusion flags.
5. **Whitelist legitimate shared households:** As an Admin, I can whitelist a pair/group of accounts (with a note, e.g. siblings on home Wi-Fi) so they stop re-appearing as suspects.
6. **Graduated moderation:** As an Admin, I can issue a warning note, timed lock (`locked_until`), chat mute, ranked/room restriction, or temporary soft block on a `device_id` (to curb guest spam) without permanently banning a shared IP.
7. **Tiered VPN / Tor handling:** As an Admin, Tor traffic is challenged/blocked at Cloudflare WAF, while VPN/datacenter IPs (`is_vpn_dc`) are tagged in `/admin`, down-weighted for IP-only clustering, and restricted for anonymous `Guest` actions (requiring Member login) without blocking legitimate Members on WARP/iCloud Private Relay.

## Rules & Hard Constraints
- **Human-in-the-loop only:** Tracing signals **never** auto-lock or auto-penalize accounts.
- **Real IP resolution:** Always use `resolveClientIp` (`server/utils/get-client-ip.js`, `CF-Connecting-IP` first; see `docs/knowledge/proxy-client-ip-rate-limit.md`). Never trust raw `req.ip` or first `X-Forwarded-For`.
- **IPv6 normalization:** Group IPv6 by `/64` prefix (`ip_prefix`); keep full `ip` for exact display.
- **Device cookie hygiene:** `HttpOnly; Secure; SameSite=Lax`, HMAC-SHA256 signed with server secret, decoupled from auth JWT so logout/guest rotation preserves it. Never expose raw secret or unsigned client-controlled IDs.
- **No game-loop blocking:** Full-DB cluster scans run in a `worker_threads` worker (same pattern as `RatingIntegrityService.js`, B384). Single-user / single-IP / guest lookups run synchronously via indexed queries.
- **PII & retention (`db-sqlite-security-hardening`):**
  - Raw IP & `device_id` visible only to `user.manage` (`admin`).
  - `guest_sessions` auto-pruned after retention window (default 30 days).
  - `user_ip_history` keeps its existing per-user cap; `user_devices` capped per user (e.g. 20).
  - Every admin action (lock, timed lock, mute, whitelist, note, device block) writes an immutable `admin_edges` audit row.
