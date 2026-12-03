# B531 — Daily VPS backup omits server/data/club-images
**Status:** ✅ FIXED 2026-12-03 — VPS ~/backup-gomoku.sh installed (old kept as .bak-pre531), run once: avatars 28/28 + club-images 6/6 files archived; PC pull script reinstalled, club-images-*.tgz pulled. Commit 60c4f454.
**Area:** `ops/vps/backup-gomoku.sh`, VPS `~/backup-gomoku.sh`, `scripts/verify-backup.js`, PC pull retention
**From:** F530 inventory 2026-12-03 (live script tars only `server/data/avatars`)   **Depends:** F530

## Problem
`backup-gomoku.sh` archives `avatars` only; `club-images` (248 KB on prod) has never been backed up. A disk loss = club images gone
while DB rows still point at them (consistency rule 9).
## Scope
1. Archive `avatars` + `club-images` (name the archive so the PC pull retention glob still matches, or extend the glob).
2. Install on the VPS (user's go), check archive contents once.
## Don't
- Don't change the DB part of the script; don't restart the app (not needed).
## Traps
- A backup that "succeeds" can still omit data (avatars path trap, topology note): list the archive after the change.
- `server/data/*.db` is a stray 0-byte file literally named `*.db` (2026-11-24); leave it unless the user says.
## Done when
- Newest VPS archive lists both dirs; PC pull keeps them.
