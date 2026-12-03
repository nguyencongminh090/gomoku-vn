# F529 — Secret scanning (pre-commit) + dependency audit
**Status:** OPEN
**Area:** .git hooks / CI-less script, package.json
**From:** BigTech summary 2026-12-03; leaked .bak precedent (memory project-leaked-bak-password-reset)   **Depends:** —

## Problem
Credentials once leaked through a committed .bak/.db. Nothing blocks a repeat; dependencies are not audited routinely.
## Scope
1. Pre-commit check (gitleaks if installed, else a small script): block .db/.bak/.csv exports, JWT/OAuth/token patterns.
2. `npm audit --omit=dev` run weekly or at deploy preflight; record only actionable items.
## Don't
- Don't rewrite git history; don't install tools without the owner's OK; never print a found secret.
## Done when
- A staged fake secret and a staged .bak are both rejected; audit result noted.
