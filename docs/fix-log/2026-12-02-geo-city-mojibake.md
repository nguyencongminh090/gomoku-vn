# 2026-12-02 — untracked: geo city/region mojibake ("VN/BiÃªn HÃ²a")
## Prompt
"Lỗi mới: geo bị mojibake" (found in prod log after enabling Cloudflare "Add visitor location headers").
## Root cause
Cloudflare sends `CF-IPCity`/`CF-Region` as raw UTF-8 bytes; Node exposes header values as latin1 strings, so
non-ASCII names were stored/logged garbled (also into `users.last_ip_geo`).
## Fix
`server/utils/geo.js` `fixHeaderUtf8`: re-decode latin1→UTF-8 only when all chars are bytes and result is valid UTF-8
(ASCII / already-correct / invalid input unchanged). Applied to city and cf-region. Tests in `server/tests/geo.test.js`.
## Verification
geo.test.js red without fix, green with. Full npm test green. NOT verified on prod yet (deploy + a real login from VN).
