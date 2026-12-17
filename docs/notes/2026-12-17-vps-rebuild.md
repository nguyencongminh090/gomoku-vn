# 2026-12-17 — Old VPS expired, prod rebuilt from the PC backup
**Related:** #647, #415, `ops/vps/`, `docs/knowledge/vps-production-topology.md`
- The provider deleted the box at expiry; restored from the 03:30 backup. Writes from 03:30 to the outage (~07:50) are lost; down until ~10:50.
- The kit assumed the old box was reachable and QUIC worked; neither held (#647 items 1, 2).
- OS reboot did not run graceful drain (no `[Drain]` line); cause unverified (#647 item 4).
- Never reuse an origin hostname that was ever committed, and keep the new one only in `.agents/local/vps.md`.
- Test fixtures need documentation-range or assembled addresses, never a real one.
- A worktree based on `main` lacks `scripts/secret-scan.js`, so pre-commit fails: copy it in untracked, no `--no-verify`.
