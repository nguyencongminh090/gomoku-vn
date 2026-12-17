# F648 — CI/CD on GitHub Actions
**Status:** ✅ DONE 2026-12-17 — CI green on `dev`; first deploy from Actions (run 49991727232) put 5223fe24 on play3cr.win, verify job passed. Not done: CI as a required check on `main` (needs `ci.yml` there first).
**Area:** `.github/workflows/`, `ops/vps/README.md`
**From:** user 2026-12-17 ("Setup CI/CD for repo", billing lock lifted); earlier CI #22 removed in 085195a8   **Depends:** —

## Problem
No check runs outside the PC; the first CI was removed because Actions was locked by a billing flag.
## Scope
1. `ci.yml`: push/PR on `main` + `dev`. Cache-bust, typecheck, client-v2 build + vitest, jest; then chromium e2e.
2. `audit.yml`: weekly `npm audit` of `dev`, high and above.
3. `deploy.yml`: manual deploy of the `dev` tip with the existing VPS scripts, only after a green CI run.
4. Owner: secrets + `production` environment (`ops/vps/README.md`), then optionally require "Test and build" on `main`.
## Don't
- No deploy on push: a restart closes waiting rooms and needs the owner's go.
- Don't print raw deploy output: logs of a public repo are public (VPS address, player IPs in the pm2 log tail).
## Traps
- Manual and scheduled workflows only run once their file is on `main`.
- Keep `npm ci`/build out of the `deploy` job: install scripts could read the SSH key. Hence `push-v2-dist.sh --prebuilt`.
- Root `npm run build` is dead since v1 was retired; the shipped build is `client-v2`.
- The client-v2 build type-checks `server/contracts`: root `npm ci` is needed too (first deploy run failed without it, PR #41).
- A run that dies in seconds with no steps = account/billing, not YAML.
## Why this way
Reuses `push-v2-dist.sh` + `update-gomoku.sh`, so PC and Actions deploy identically. Knowledge notes: none.
## Done when
- CI green on GitHub for `dev`; one deploy from Actions verified on play3cr.win.
