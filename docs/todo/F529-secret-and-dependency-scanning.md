# F529 — Secret scanning (pre-commit) + dependency audit
**Status:** ✅ DONE 2026-12-03 — 1e735ce1, merged to dev 3a3a708f (its own commit passed the hook). `scripts/secret-scan.js` + `scripts/hooks/pre-commit` (core.hooksPath set in this checkout via `--install`); a real `git commit` of a staged `.bak` was rejected; tests `server/tests/secret-scan.test.js` (fake secret + .bak rejected in a temp repo). gitleaks not installed → built-in rules; gitleaks used automatically if it appears on PATH. Audit 2026-12-03: 8 runtime vulns, all fixable by `npm audit fix` → #533.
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
## Result notes
- Rules: blocked paths (.db/.sqlite/-wal, .bak/.orig/.old, .csv/.tsv/.sql/.dump, .pem/.key/id_rsa, `.env*` except .example/.sample/.template, `.aws/`), added-line patterns (private key, JWT, GOCSPX, AIza, AKIA, gh*_, xox*, Bearer, bcrypt hash, long SECRET/TOKEN/PASSWORD assignment). Only file:line + rule printed.
- False positive: `secret-scan:allow` comment on the line, or `--no-verify` with a reason.
- Each new clone must run `node scripts/secret-scan.js --install` (README Contributing); the VPS checkout does not need it (no commits there).
- Audit at deploy preflight: vps-deploy skill §1 step 6.
