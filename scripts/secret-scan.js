#!/usr/bin/env node
'use strict';

// #529 — pre-commit secret scan. Blocks staged files that look like DB dumps /
// exports / key material, and added lines that match high-signal credential
// patterns. Never prints the matched value (only file:line + rule name).
//
// Usage:
//   node scripts/secret-scan.js            scan the staged index (pre-commit hook)
//   node scripts/secret-scan.js --install  point this checkout's git hooks at scripts/hooks
// Uses gitleaks instead when it is on PATH (`gitleaks protect --staged`).
// Bypass a false positive once: `git commit --no-verify` (say why in the commit message).

const { execFileSync, spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

// Files that must never be committed (leaked .bak precedent).
const BLOCKED_PATH_RULES = [
  { name: 'database file', re: /\.(db|sqlite3?|db-wal|db-shm|db-journal)$/i },
  { name: 'backup file', re: /\.(bak|backup|orig|old)$|~$/i },
  { name: 'data export', re: /\.(csv|tsv|sql|dump)$/i },
  { name: 'key material', re: /\.(pem|key|p12|pfx|jks|keystore)$|(^|\/)id_(rsa|ed25519|ecdsa)$/i },
  { name: 'env file', re: /(^|\/)\.env(\.(?!example$|sample$|template$)[^/]+)?$/i },
  { name: 'credentials dir', re: /(^|\/)\.aws\//i },
];

// Credential patterns, checked against added lines only.
const CONTENT_RULES = [
  { name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'JWT', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { name: 'Google OAuth client secret', re: /\bGOCSPX-[A-Za-z0-9_-]{20,}/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'AWS access key id', re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', re: /\b(ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{30,}/ },
  { name: 'Slack token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/ },
  { name: 'Cloudflare/Bearer token', re: /\bBearer\s+[A-Za-z0-9_\-.]{30,}/ },
  { name: 'bcrypt hash', re: /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/ },
  {
    name: 'secret assignment',
    // KEY=value / key: "value" where the key names a secret and the value is a long literal.
    re: /\b[A-Z0-9_]*(SECRET|PASSWORD|PASSWD|TOKEN|API_KEY|PRIVATE_KEY|CLIENT_SECRET)[A-Z0-9_]*\s*[:=]\s*['"]?[A-Za-z0-9+/_\-.!@#%^&*]{20,}/,
  },
];

// Infrastructure identifiers. The repo is public: an origin address lets anyone bypass Cloudflare. Real values live in
// .agents/local/ (gitignored). Only the IP rule skips lockfiles
// and SVG paths (version-like numbers); tests use documentation ranges or the allow marker.
const INFRA_RULES = [
  {
    name: 'public IP address',
    // Skips loopback/private/link-local/documentation ranges, 1.1.1.1, 8.8.8.8, 1.2.3.4 and version-like x.y.0.0.
    re: /(?<![\d.])(?!(?:0|10|127|255)\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.|(?:1\.1\.1\.1|8\.8\.8\.8|1\.2\.3\.4)(?!\d)|\d+\.\d+\.0\.0(?!\d))(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d]|\.\d)/,
  },
  { name: 'origin hostname', re: /\b(?:o|cfo)-[0-9a-f]{12}\b/ },
  { name: 'CloudFront distribution id', re: /cloudfront.*\bE[0-9A-Z]{13}\b/i },
];
const IP_EXEMPT = /(^|\/)package-lock\.json$|\.svg$/;

// Lines carrying this marker are skipped (for test fixtures of this scanner).
const ALLOW_MARKER = 'secret-scan:allow';

function checkPath(file) {
  const rule = BLOCKED_PATH_RULES.find((r) => r.re.test(file));
  return rule ? rule.name : null;
}

function checkLine(line, file = '') {
  if (line.includes(ALLOW_MARKER)) return null;
  const infra = IP_EXEMPT.test(file) ? INFRA_RULES.filter((r) => r.name !== 'public IP address') : INFRA_RULES;
  const rules = [...CONTENT_RULES, ...infra];
  const rule = rules.find((r) => r.re.test(line));
  return rule ? rule.name : null;
}

// Parse `git diff --cached -U0` output into findings: [{ file, line, rule }].
function scanDiff(diffText) {
  const findings = [];
  let file = null;
  let lineNo = 0;
  for (const raw of diffText.split('\n')) {
    if (raw.startsWith('+++ ')) {
      file = raw === '+++ /dev/null' ? null : raw.slice(6); // strip "+++ b/"
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) { lineNo = Number(hunk[1]); continue; }
    if (!file) continue;
    if (raw.startsWith('+')) {
      const rule = checkLine(raw.slice(1), file);
      if (rule) findings.push({ file, line: lineNo, rule });
      lineNo++;
    }
  }
  return findings;
}

function scanPaths(files) {
  return files
    .map((file) => ({ file, rule: checkPath(file) }))
    .filter((f) => f.rule);
}

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function runGitleaks() {
  const which = spawnSync('gitleaks', ['version'], { stdio: 'ignore' });
  if (which.error || which.status !== 0) return null;
  const r = spawnSync('gitleaks', ['protect', '--staged', '--redact', '--no-banner'], { cwd: ROOT, stdio: 'inherit' });
  return r.status === 0;
}

function main() {
  if (process.argv.includes('--install')) {
    git(['config', 'core.hooksPath', 'scripts/hooks']);
    console.log('secret-scan: git hooks path set to scripts/hooks');
    return 0;
  }

  // Added/copied/renamed/modified files; deletions are always fine.
  const staged = git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'])
    .split('\0').filter(Boolean);
  const pathHits = scanPaths(staged);
  const diff = git(['diff', '--cached', '-U0', '--no-color', '--no-ext-diff', '--diff-filter=ACMR', '--text']);
  const lineHits = scanDiff(diff);

  const gitleaksOk = runGitleaks(); // null = not installed
  const hits = [...pathHits, ...lineHits];
  if (hits.length === 0 && gitleaksOk !== false) return 0;

  console.error('\nsecret-scan: commit blocked (#529). Values are not shown.');
  for (const h of pathHits) console.error(`  ${h.file}: ${h.rule}`);
  for (const h of lineHits) console.error(`  ${h.file}:${h.line}: ${h.rule}`);
  if (gitleaksOk === false) console.error('  gitleaks reported findings (see above, redacted)');
  console.error('Unstage it (git restore --staged <file>). Real false positive: add the comment');
  console.error(`"${ALLOW_MARKER}" on that line, or commit with --no-verify and say why.\n`);
  return 1;
}

if (require.main === module) process.exit(main());

module.exports = { checkPath, checkLine, scanDiff, scanPaths, ALLOW_MARKER };
