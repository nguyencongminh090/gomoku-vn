#!/usr/bin/env node
'use strict';
// Per-file content-hash cache-busting (#265): every `path?v=X` in client/*.html, client/manifest.webmanifest, client/js/**, client/css/**
// gets X = first 8 hex of sha256 of the referenced file's bytes, so a changed file gets a new URL and an
// unchanged one keeps its cached copy.
//   cache-bust.js            verify: rewriting would change nothing (exit 1 + list of stale files if not)
//   cache-bust.js --write    rewrite every ?v= to its target's hash (alias: --bump)
// A file that references others is hashed AFTER its own refs are rewritten (Merkle order), so a module whose
// import changes gets a new URL too. Import cycles are hashed as one unit (every member shares the hash).
// Resolution: HTML refs and non-relative JS strings (`/js/x.js`, `assets/…svg`) resolve against client/ (the
// page URL); `./x.js` / `../x.js` resolve against the referencing module's own directory.
// Mounted refs (#437): URLs served from outside client/ (e.g. /vendor/socket.io/* → node_modules/socket.io/client-dist)
// are mapped explicitly via MOUNTS, so a package bump changes the hash and verify fails until --write.
// Mockups are frozen and skipped. Only hex `?v=` is touched, so `?v=${ASSET_VERSION}` and prose are left alone.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', 'client');
// #638 4b: icons, brand, fonts, manifest, skin-preload and the engine worker moved out of client/ to public/ (same URLs).
const PUBLIC = path.resolve(__dirname, '..', 'public');
const RE = /([A-Za-z0-9_./-]+)\?v=([0-9a-f]+)(?![0-9A-Za-z_$])/g;
const PLACEHOLDER = '?v=@';

// URL prefix (relative to client/, as resolveRef returns it) → absolute directory it is served from (server/index.js).
const MOUNTS = {
  'vendor/socket.io/': path.join(path.dirname(require.resolve('socket.io/package.json')), 'client-dist'),
};
// URLs client/ pages (and v2's shell) reference that public/ serves now. Longest-first so a file entry never shadows a dir.
const PUBLIC_MOUNTS = {
  'assets/': path.join(PUBLIC, 'assets'),
  'vendor/fonts/': path.join(PUBLIC, 'vendor', 'fonts'),
  'vendor/phosphor/': path.join(PUBLIC, 'vendor', 'phosphor'),
  'js/skin-preload.js': path.join(PUBLIC, 'js', 'skin-preload.js'),
  'js/engine/engine.worker.js': path.join(PUBLIC, 'js', 'engine', 'engine.worker.js'),
  'manifest.webmanifest': path.join(PUBLIC, 'manifest.webmanifest'),
};

// #636: standalone/ (oauth-complete, offline, sw, diagnostic) is a second root served at `/` next to client/. Its pages
// load v2's shared copies at /shared/ and, until stage 4, the shared icons/brand under /assets from client/.
const STANDALONE = path.resolve(__dirname, '..', 'standalone');
const STANDALONE_MOUNTS = {
  ...MOUNTS,
  ...PUBLIC_MOUNTS,
  'shared/': path.resolve(__dirname, '..', 'client-v2', 'src', 'shared'),
};

const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 8);

function sourceFiles(root) {
  const out = [];
  for (const f of fs.readdirSync(root)) if ((f.endsWith('.html') && !f.includes('mockup')) || f === 'manifest.webmanifest') out.push(f);
  for (const [dir, ext] of [['js', '.js'], ['css', '.css']]) {
    (function walk(rel) {
      const abs = path.join(root, rel);
      if (!fs.existsSync(abs)) return;
      for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
        const p = path.posix.join(rel, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(ext)) out.push(p);
      }
    })(dir);
  }
  // The v2 shell and hydrated login use the same immutable icons as v1.
  if (root === ROOT) out.push("../client-v2/index.html", "../client-v2/src/pages/login.tsx", "../server/v2/shell.js");
  // v2's copies of v1 modules (F635) that carry ?v= refs: keep their hashes in step with client/ until stage 4.
  if (root === ROOT) out.push("../client-v2/src/shared/css/home-hero.css", "../client-v2/src/shared/js/audio-manager.js",
    "../client-v2/src/shared/js/engine/engine-host.js", "../client-v2/src/shared/js/settings-panel.js");
  return out.sort();
}

function resolveRef(from, ref) {
  if (ref.startsWith('./') || ref.startsWith('../')) return path.posix.normalize(path.posix.join(path.posix.dirname(from), ref));
  return path.posix.normalize(ref.replace(/^\/+/, ''));
}

/**
 * Pure core. `read(rel)` returns a file's content (string) or null if missing; `readRaw(rel)` its bytes (leaf hash;
 * defaults to `read`); `sources` are the files whose refs are rewritten. Returns { out: Map<rel, newContent> (sources only), hashes: Map<rel, hash>, errors: string[] }.
 */
function computeAll(sources, read, readRaw = read) {
  const content = new Map();
  const errors = [];
  const refsOf = new Map(); // source -> Set of resolved targets
  for (const f of sources) {
    const s = read(f);
    content.set(f, s);
    const deps = new Set();
    for (const m of s.matchAll(RE)) {
      const t = resolveRef(f, m[1]);
      if (read(t) == null) errors.push(`${f}: unresolvable ${m[1]}?v=${m[2]} (→ client/${t})`);
      else deps.add(t);
    }
    refsOf.set(f, deps);
  }
  if (errors.length) return { out: new Map(), hashes: new Map(), errors };

  // Tarjan SCC over sources; leaves (svg, vendor css, …) are hashed raw. SCCs come out dependencies-first.
  const hashes = new Map();
  const out = new Map();
  const leafHash = (t) => {
    if (!hashes.has(t)) hashes.set(t, hash(readRaw(t))); // raw bytes: a utf8 read folds binary (png) differences
    return hashes.get(t);
  };
  const rewrite = (f, inScc, sccHash) => content.get(f).replace(RE, (all, ref) => {
    const t = resolveRef(f, ref);
    if (inScc.has(t)) return ref + (sccHash == null ? PLACEHOLDER : `?v=${sccHash}`);
    return `${ref}?v=${refsOf.has(t) ? hashes.get(t) : leafHash(t)}`;
  });
  const finish = (scc) => {
    const members = new Set(scc);
    const cyclic = scc.length > 1 || refsOf.get(scc[0]).has(scc[0]);
    if (!cyclic) {
      const s = rewrite(scc[0], members, null);
      out.set(scc[0], s);
      hashes.set(scc[0], hash(s));
      return;
    }
    const sorted = [...scc].sort();
    const h = hash(sorted.map((f) => `${f}\0${rewrite(f, members, null)}`).join('\0'));
    for (const f of sorted) { hashes.set(f, h); out.set(f, rewrite(f, members, h)); }
  };
  let idx = 0;
  const index = new Map(), low = new Map(), stack = [], onStack = new Set();
  function strong(v) {
    index.set(v, idx); low.set(v, idx); idx++;
    stack.push(v); onStack.add(v);
    for (const w of refsOf.get(v)) {
      if (!refsOf.has(w)) continue;
      if (!index.has(w)) { strong(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (onStack.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) === index.get(v)) {
      const scc = [];
      let w;
      do { w = stack.pop(); onStack.delete(w); scc.push(w); } while (w !== v);
      finish(scc);
    }
  }
  for (const f of sources) if (!index.has(f)) strong(f);
  return { out, hashes, errors };
}

// #468: a local <script src> / <link rel=stylesheet href> in a page with NO ?v= is never rewritten, so an edit to
// it is served stale from cache (#429 renju.js, #463 club-policy.js). Verify fails on any such bare ref.
// Icons (favicon, apple-touch-icon) too: /assets is immutable-cached, a bare icon never refreshes.
// Exempt: absolute/external URLs and the self-hosted font CSS (vendor/fonts/*, versioned separately — B468 Don't).
const BARE_EXEMPT = /^(?:[a-z]+:|\/\/|vendor\/fonts\/)/i;
const TAG_RE = /<script\b[^>]*?\bsrc\s*=\s*["']([^"']+)["'][^>]*>|<link\b(?=[^>]*\brel\s*=\s*["']?(?:stylesheet|icon|apple-touch-icon)\b)[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi;

/** Pure: `html` page text → list of local script/stylesheet/icon refs that carry no `?v=` (comments ignored). */
function bareRefs(html) {
  const out = [];
  for (const m of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(TAG_RE)) {
    const ref = m[1] || m[2];
    if (!BARE_EXEMPT.test(ref) && !BARE_EXEMPT.test(ref.replace(/^\/(?!\/)/, '')) && !/\?v=[0-9a-f]+/.test(ref)) out.push(ref);
  }
  return out;
}

/** Absolute path a resolved ref is read from: a MOUNTS entry wins over client/. */
function filePathOf(root, rel, mounts = MOUNTS) {
  for (const [prefix, dir] of Object.entries(mounts)) if (rel.startsWith(prefix)) return path.join(dir, rel.slice(prefix.length));
  return path.join(root, rel);
}

function run(root, write, mounts = MOUNTS) {
  const sources = sourceFiles(root);
  const read = (rel) => {
    const p = filePathOf(root, rel, mounts);
    return fs.existsSync(p) && fs.statSync(p).isFile() ? fs.readFileSync(p, 'utf8') : null;
  };
  const readRaw = (rel) => fs.readFileSync(filePathOf(root, rel, mounts));
  const { out, errors } = computeAll(sources, read, readRaw);
  for (const f of sources) if (f.endsWith('.html') && !f.startsWith('../')) for (const ref of bareRefs(read(f))) errors.push(`${f}: bare local ref ${ref} (add ?v=0, then --write)`);
  if (errors.length) return { ok: false, errors, stale: [] };
  const stale = sources.filter((f) => out.get(f) !== read(f));
  if (write) for (const f of stale) fs.writeFileSync(path.join(root, f), out.get(f));
  return { ok: write || stale.length === 0, errors, stale };
}

/** Both roots (client/ and standalone/), merged into one result; stale/error paths are prefixed with their root. */
function runAll(write) {
  const parts = [[ROOT, { ...MOUNTS, ...PUBLIC_MOUNTS }, ''], [STANDALONE, STANDALONE_MOUNTS, 'standalone/'], [PUBLIC, MOUNTS, 'public/']]
    .map(([root, mounts, tag]) => ({ tag, r: run(root, write, mounts) }));
  return {
    ok: parts.every((p) => p.r.ok),
    errors: parts.flatMap((p) => p.r.errors.map((e) => p.tag + e)),
    stale: parts.flatMap((p) => p.r.stale.map((f) => p.tag + f)),
  };
}

module.exports = { computeAll, resolveRef, run, runAll, filePathOf, bareRefs, MOUNTS, PUBLIC_MOUNTS, PUBLIC, STANDALONE, STANDALONE_MOUNTS, RE };

if (require.main === module) {
  const arg = process.argv[2];
  if (arg === '--set') {
    console.error('--set is gone (#265): versions are content hashes now. After a merge just run: node scripts/cache-bust.js --write');
    process.exit(2);
  }
  const write = arg === '--write' || arg === '--bump';
  const r = runAll(write);
  if (r.errors.length) { console.log(`FAIL: ${r.errors.length} unresolvable/bare ref(s):\n  ${r.errors.join('\n  ')}`); process.exit(1); }
  if (write) console.log(`rewrote ${r.stale.length} file(s)${r.stale.length ? ': ' + r.stale.join(', ') : ''}`);
  const v = write ? runAll(false) : r;
  if (v.ok) console.log('OK: every ?v= matches its file\'s content hash');
  else { console.log(`FAIL: ${v.stale.length} file(s) with stale ?v= (run --write): ${v.stale.join(', ')}`); process.exit(1); }
}
