-- Record each user's last seen client IP and Cloudflare-derived geo label (e.g. VN/Hanoi)
-- for staff location/moderation visibility. User-editable profile country/city stay separate.
ALTER TABLE users ADD COLUMN last_ip TEXT;
ALTER TABLE users ADD COLUMN last_ip_geo TEXT;
