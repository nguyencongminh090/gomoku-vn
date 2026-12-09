# Planning — User Management & Duplicate-Player Tracing

Links: [user_story](user_story.md) · [data model](diagram/data-model.md) · [sequence](diagram/uml_diagram/sequence-tracing.md)

## Open Questions (resolve with user before formalizing into `docs/todo/`)
1. **Device cookie (`gid`) secret & privacy:** Derive HMAC key from `JWT_SECRET` (with domain separator `hmac('gid:' + JWT_SECRET)`) so no new `.env` secret is required, or use a dedicated `DEVICE_COOKIE_SECRET`? *(Recommended: derive from `JWT_SECRET` with optional `DEVICE_COOKIE_SECRET` override.)*
2. **Guest retention window:** Keep `guest_sessions` for **30 days** (recommended) or **14 days**?
3. **Noisy-IP (CGNAT/VPN) threshold:** Down-rank a shared `ip_prefix` to `low` confidence once it has **> 5 distinct member accounts** in 30 days — acceptable default?
4. **Moderator visibility:** Keep IP / `device_id` / Duplicate Suspects strictly **`admin`-only** (`user.manage`), or allow `moderator` to see only the anonymized confidence badge (`High/Medium`) without raw IP? *(Recommended: `admin`-only for Phase 1–2.)*
5. **Phase 3 sanctions scope:** Which graduated sanctions are actually needed first — timed lock (`locked_until`), chat mute (`muted_until`), and/or temporary `device_id` guest block?
6. **VPN / Tor policy:**
   - Enable Cloudflare WAF rule for Tor (`ip.geoip.country eq "T1"` → Block or Managed Challenge)? *(Recommended: Managed Challenge or Block.)*
   - For `Guest` on VPN/datacenter IP (`is_vpn_dc`): block `POST /api/auth/guest` outright, or allow spectating only and require Member login to create rooms/play/chat? *(Recommended: allow browsing/spectating, require Member login to create rooms/play/chat so real players on WARP/iCloud Relay aren't locked out.)*

## Sequencing (3 Phases → separate `docs/todo/` items once approved)

### Phase 1 — Surface existing data & Admin User UX (Size M, `[Model: Sonnet]`)
*No auth/cookie changes; builds directly on `user_ip_history` (migration 032) and `AdminUserService`.*
1. Migration: add `ip_prefix` column + index `idx_user_ip_history_prefix` on `user_ip_history`; backfill existing rows (`ip` for IPv4, `/64` prefix for IPv6); add `user_link_whitelist` table.
2. Update `server/db/users.js` (`addUserIpHistory`) to write `ip_prefix` via a shared helper (`server/utils/ip-prefix.js`).
3. Extend `AdminUserService` + `server/routes/admin.js`:
   - `GET /api/admin/users`: add search by IP / `ip_prefix` and filters (`locked`, `role`, `sort`).
   - `GET /api/admin/users/:id`: include `ipHistory`, `linkedByIp` (same `ip_prefix`, excluding whitelisted), and staff notes (`admin_edges` action `note`).
   - `POST /api/admin/users/:id/note`, `POST /api/admin/whitelist`, `DELETE /api/admin/whitelist`.
4. Update `/admin` Users tab UI + `?v=` cache-bust.
5. Tests: unit tests for `ip-prefix.js`, `AdminUserService` IP search/links/whitelist/notes, jsdom UI test.

### Phase 2 — Device Cookie, Guest Tracing & Duplicate Suspects Queue (Size L, `[Model: Opus]` for cookie/worker design → `Sonnet` for UI)
1. Migration: create `user_devices` and `guest_sessions` tables + indexes.
2. Middleware `server/middleware/device-id.js`: read/verify or mint HMAC-signed `gid` cookie (`HttpOnly; Secure; SameSite=Lax`, 180d); attach `req.deviceId`; also read from socket handshake cookie header.
3. Wire recording:
   - `POST /api/auth/guest` + guest socket connect → upsert `guest_sessions` (throttled like `user_ip_history`).
   - Member login / OAuth / socket connect → upsert `user_devices` + backfill `guest_sessions.upgraded_user_id` for same `device_id`.
   - Daily retention prune (or startup + interval) deleting `guest_sessions` older than 30 days.
4. Worker-thread report `GET /api/admin/duplicate-suspects` (same pattern as `RatingIntegrityService.js`, B384): cluster by `device_id` + recent `ip_prefix` + rapid session switch + `rating-integrity` overlap; exclude `user_link_whitelist`.
5. Extend `/admin`: search `guestNNNN` and `device_id`; add "Duplicate Suspects" tab.
6. Tests: cookie signing/tamper rejection, guest→member linkage, retention prune, worker report accuracy + whitelist suppression, real-browser pass.

### Phase 3 — Graduated Sanctions, VPN/Tor Policy & Soft Guest-Spam Throttle (Size M, `[Model: Sonnet]`)
1. **Cloudflare WAF (ops, no app code):** rule for Tor (`ip.geoip.country eq "T1"`) → Block / Managed Challenge; optional Managed Challenge on `/api/auth/guest` & `/api/auth/register` for abusive datacenter ASNs.
2. **VPN/Datacenter tagging (`is_vpn_dc`):** local offline ASN/CIDR lookup (e.g. periodic JSON/MMDB file in `server/data/`, zero external HTTP calls on request path); expose `VPN/DC` badge in `/admin` and down-weight IP-only linkage for `is_vpn_dc` prefixes (rely on `device_id` instead).
3. **Guest-on-VPN restriction:** when `isGuest && is_vpn_dc`, restrict room creation / chat / seating (prompt login as Member); verified Members on VPN/WARP continue playing normally.
4. Migration: add `locked_until`, `muted_until` on `users`; create `device_sanctions` table.
5. Enforce `locked_until` (auto-expires without manual unlock) in auth/socket guard; enforce `muted_until` in chat/DM handlers; enforce `device_sanctions` (`guest_block`) on `POST /api/auth/guest` and room creation.
6. Cross-link `device_id` / `ip_prefix` match badges into `GET /api/admin/rating-integrity`.
7. Admin UI controls + audit edges + tests.

## Risks & Traps
- **Cloudflare Tunnel IP trap:** Must only use `resolveClientIp` (`docs/knowledge/proxy-client-ip-rate-limit.md`), never `req.ip` or first XFF.
- **SQLite migration rollback:** Forward-only migrations (`docs/knowledge/data-schema-evolution.md`) — additive columns/tables only so old code still boots if rolled back.
- **Main-thread latency:** Never run full-table `user_ip_history` / `user_devices` self-joins on the Express/socket thread; always use a worker thread for the global suspects scan.
- **Cache busting:** Any `client/` edit in `/admin` requires `node scripts/cache-bust.js --write`.
