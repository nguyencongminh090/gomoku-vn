#!/usr/bin/env node
'use strict';
/**
 * build-v2.js — the v2 SPA build that production may receive (#599). Runs on the PC only: the 2 GB VPS never runs Vite.
 *
 *   node scripts/build-v2.js [--expect <git-ref>]
 *
 * Refuses unless the WHOLE tree is clean (tracked and untracked: the build reads public/, client-v2/ and
 * server/v2/shell.js), and with --expect unless HEAD is exactly that ref (e.g. origin/dev, what the VPS pulls).
 * Writes client-v2/dist/BUILD_COMMIT = the full commit hash; ops/vps/update-gomoku.sh refuses a build whose stamp is
 * not the commit it deploys, and the server sends it as the X-V2-Build header.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();
const die = (msg) => { console.error(`build-v2: ${msg}`); process.exit(1); };

function dirty() {
  return git('status', '--porcelain', '--untracked-files=all');
}

const args = process.argv.slice(2);
const expectAt = args.indexOf('--expect');
const expectRef = expectAt >= 0 ? args[expectAt + 1] : null;
if (expectAt >= 0 && !expectRef) die('--expect needs a git ref');

const before = dirty();
if (before) die(`the working tree is not clean; commit or stash first:\n${before}`);
const sha = git('rev-parse', 'HEAD');
if (expectRef) {
  const want = git('rev-parse', `${expectRef}^{commit}`);
  if (want !== sha) die(`HEAD ${sha.slice(0, 8)} is not ${expectRef} (${want.slice(0, 8)}): check out that commit first`);
}

console.log(`build-v2: building ${sha}`);
execFileSync('npm', ['--prefix', 'client-v2', 'run', 'build'], { cwd: ROOT, stdio: 'inherit' });

const after = dirty();
if (after) die(`the build changed tracked or untracked files (not stamping):\n${after}`);
const dist = path.join(ROOT, 'client-v2', 'dist');
if (!fs.existsSync(path.join(dist, 'index.html'))) die('client-v2/dist/index.html is missing after the build');
fs.writeFileSync(path.join(dist, 'BUILD_COMMIT'), `${sha}\n`);
console.log(`build-v2: OK, client-v2/dist stamped ${sha}`);
