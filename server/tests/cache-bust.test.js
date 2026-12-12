'use strict';

/** #265 — scripts/cache-bust.js: per-file content-hash `?v=`, Merkle order, cycles hashed as a unit. */

const path = require('path');
const fs = require('fs');
const os = require('os');
const { computeAll, resolveRef, run, runAll, filePathOf, bareRefs, MOUNTS, STANDALONE, STANDALONE_MOUNTS } = require('../../scripts/cache-bust');

/** Runs computeAll over an in-memory tree; returns the rewritten tree (unchanged files kept). */
function rewrite(tree) {
  const sources = Object.keys(tree).filter((f) => /\.(html|js|css)$/.test(f) && !f.endsWith('.svg'));
  const { out, hashes, errors } = computeAll(sources, (f) => (f in tree ? tree[f] : null));
  return { tree: { ...tree, ...Object.fromEntries(out) }, hashes, errors };
}
const vOf = (s, ref) => s.match(new RegExp(ref.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '\\?v=([0-9a-f]+)'))[1];

const BASE = {
  'index.html': '<script type="module" src="js/entry.js?v=1"></script><link href="css/a.css?v=1"><use href="assets/s.svg?v=1#x">',
  'js/entry.js': "import './a.js?v=1';\nimport './b.js?v=1';\nconst S = '/assets/s.svg?v=1';",
  'js/a.js': 'export const a = 1;',
  'js/b.js': "import './a.js?v=1';",
  'css/a.css': 'body{}',
  'assets/s.svg': '<svg/>',
};

describe('resolveRef', () => {
  it('resolves ./ and ../ against the module, everything else against the root', () => {
    expect(resolveRef('js/diag/x.js', '../i18n.js')).toBe('js/i18n.js');
    expect(resolveRef('js/x.js', './y.js')).toBe('js/y.js');
    expect(resolveRef('js/x.js', 'assets/s.svg')).toBe('assets/s.svg');
    expect(resolveRef('js/x.js', '/js/p.js')).toBe('js/p.js');
    expect(resolveRef('index.html', 'js/x.js')).toBe('js/x.js');
  });
});

describe('computeAll', () => {
  it('gives every reference to one file the same 8-hex hash, and is idempotent', () => {
    const once = rewrite(BASE);
    expect(once.errors).toEqual([]);
    const ha = once.hashes.get('js/a.js');
    expect(ha).toMatch(/^[0-9a-f]{8}$/);
    expect(vOf(once.tree['js/entry.js'], './a.js')).toBe(ha);
    expect(vOf(once.tree['js/b.js'], './a.js')).toBe(ha);
    expect(vOf(once.tree['index.html'], 'assets/s.svg')).toBe(vOf(once.tree['js/entry.js'], '/assets/s.svg'));
    expect(rewrite(once.tree).tree).toEqual(once.tree);
  });

  it('a leaf change re-versions that file and its importers only', () => {
    const before = rewrite(BASE).hashes;
    const after = rewrite({ ...BASE, 'js/a.js': 'export const a = 2;' }).hashes;
    const changed = [...after.keys()].filter((f) => after.get(f) !== before.get(f)).sort();
    expect(changed).toEqual(['index.html', 'js/a.js', 'js/b.js', 'js/entry.js']);
    expect(after.get('css/a.css')).toBe(before.get('css/a.css'));
  });

  it('hashes an import cycle as one unit and stays idempotent', () => {
    const tree = { ...BASE, 'js/a.js': "import './b.js?v=1';", 'js/b.js': "import './a.js?v=1';" };
    const once = rewrite(tree);
    expect(once.errors).toEqual([]);
    expect(once.hashes.get('js/a.js')).toBe(once.hashes.get('js/b.js'));
    expect(vOf(once.tree['js/a.js'], './b.js')).toBe(once.hashes.get('js/b.js'));
    expect(rewrite(once.tree).tree).toEqual(once.tree);
    const edited = rewrite({ ...once.tree, 'js/a.js': once.tree['js/a.js'] + '\n// edit' });
    expect(edited.hashes.get('js/b.js')).not.toBe(once.hashes.get('js/b.js'));
  });

  it('fails on an unresolvable ref and leaves templates/prose alone', () => {
    expect(rewrite({ 'x.html': '<script src="js/missing.js?v=1">' }).errors).toHaveLength(1);
    const t = { 'x.html': 'a `?v=` b ?v=N c sprite.svg?v=${ASSET_VERSION}' };
    expect(rewrite(t).tree).toEqual(t);
  });
});

describe('#437 mounted refs (/vendor/socket.io → node_modules)', () => {
  it('maps vendor/socket.io/* to socket.io client-dist, everything else to the root', () => {
    const dist = path.join(path.dirname(require.resolve('socket.io/package.json')), 'client-dist');
    expect(filePathOf('/c', 'vendor/socket.io/socket.io.min.js')).toBe(path.join(dist, 'socket.io.min.js'));
    expect(filePathOf('/c', 'vendor/fonts/nunito/style.css')).toBe(path.join('/c', 'vendor/fonts/nunito/style.css'));
    expect(MOUNTS['vendor/socket.io/']).toBe(dist);
  });

  it('a bundle bump (new bytes in the mounted dir) makes verify fail and --write re-hash the ref', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cb437-'));
    const client = path.join(tmp, 'client'), pkg = path.join(tmp, 'dist');
    fs.mkdirSync(client); fs.mkdirSync(pkg);
    const mounts = { 'vendor/socket.io/': pkg };
    const page = path.join(client, 'index.html');
    fs.writeFileSync(path.join(pkg, 'socket.io.min.js'), '/*! Socket.IO v4.8.3 */');
    fs.writeFileSync(page, '<script src="/vendor/socket.io/socket.io.min.js?v=0"></script>');
    try {
      expect(run(client, true, mounts).errors).toEqual([]);
      const v1 = /\?v=([0-9a-f]+)/.exec(fs.readFileSync(page, 'utf8'))[1];
      expect(run(client, false, mounts).ok).toBe(true);
      fs.writeFileSync(path.join(pkg, 'socket.io.min.js'), '/*! Socket.IO v4.8.4 */');
      const stale = run(client, false, mounts);
      expect(stale.ok).toBe(false);
      expect(stale.stale).toEqual(['index.html']);
      run(client, true, mounts);
      const v2 = /\?v=([0-9a-f]+)/.exec(fs.readFileSync(page, 'utf8'))[1];
      expect(v2).toMatch(/^[0-9a-f]{8}$/);
      expect(v2).not.toBe(v1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('the real public/ + standalone/ trees', () => {
  it('are up to date (run `node scripts/cache-bust.js --write` after editing public/, standalone/ or a shared file)', () => {
    const r = runAll(false);
    expect(r.errors).toEqual([]);
    expect(r.stale).toEqual([]);
  });
});

describe('#636 standalone/ root', () => {
  it('maps /shared/ to v2\'s shared copies and assets/ to public/assets', () => {
    expect(STANDALONE_MOUNTS['shared/']).toBe(path.join(__dirname, '..', '..', 'client-v2', 'src', 'shared'));
    expect(STANDALONE_MOUNTS['assets/']).toBe(path.join(__dirname, '..', '..', 'public', 'assets'));
    expect(path.basename(STANDALONE)).toBe('standalone');
  });

  it('a changed shared file (immutable /shared/js URL) makes the standalone page stale until --write', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cb636-'));
    const root = path.join(tmp, 'standalone'), shared = path.join(tmp, 'shared'), assets = path.join(tmp, 'assets');
    for (const d of [root, path.join(shared, 'js'), path.join(assets, 'icons')]) fs.mkdirSync(d, { recursive: true });
    const mounts = { 'shared/': shared, 'assets/': assets };
    const page = path.join(root, 'diagnostic.html');
    fs.writeFileSync(path.join(shared, 'js', 'timer-sync-core.js'), 'a');
    fs.writeFileSync(path.join(assets, 'icons', 's.svg'), '<svg/>');
    fs.writeFileSync(page, '<script src="/shared/js/timer-sync-core.js?v=0"></script><use href="assets/icons/s.svg?v=0#x"/>');
    try {
      expect(run(root, true, mounts).errors).toEqual([]);
      const before = fs.readFileSync(page, 'utf8');
      expect(run(root, false, mounts).ok).toBe(true);
      fs.writeFileSync(path.join(shared, 'js', 'timer-sync-core.js'), 'b');
      expect(run(root, false, mounts).stale).toEqual(['diagnostic.html']);
      run(root, true, mounts);
      expect(fs.readFileSync(page, 'utf8')).not.toBe(before);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('#468 bare local script/stylesheet refs', () => {
  it('flags local script src / stylesheet href without ?v=, nothing else', () => {
    const html = [
      '<script src="js/a.js"></script>',                         // bare → flagged
      '<script type="module" src="/js/b.js"></script>',          // bare (rooted) → flagged
      '<link rel="stylesheet" href="css/p.css" />',              // bare → flagged
      '<link href="css/q.css" rel="stylesheet">',                // rel after href → flagged
      '<script src="js/ok.js?v=1a2b3c4d"></script>',
      '<link rel="stylesheet" href="css/ok.css?v=0">',
      '<link rel="stylesheet" href="vendor/fonts/nunito/style.css">', // exempt (B468 Don't)
      '<link rel="icon" href="assets/logo-mark.svg">',           // icon, bare → flagged (B-icon)
      '<link rel="apple-touch-icon" href="assets/t.png" />',     // bare → flagged
      '<link rel="icon" href="assets/ok.svg?v=0">',
      '<link rel="manifest" href="manifest.json">',
      '<script src="https://cdn.example/x.js"></script>',
      '<script src="//cdn.example/y.js"></script>',
      '<!-- <script src="js/commented.js"></script> -->',
    ].join('\n');
    expect(bareRefs(html)).toEqual(['js/a.js', '/js/b.js', 'css/p.css', 'css/q.css', 'assets/logo-mark.svg', 'assets/t.png']);
  });

  it('makes run() fail on a page with a bare ref (fixture tree)', () => {
    const client = fs.mkdtempSync(path.join(os.tmpdir(), 'cb468-'));
    try {
      fs.mkdirSync(path.join(client, 'js'));
      fs.writeFileSync(path.join(client, 'js', 'a.js'), 'x');
      fs.writeFileSync(path.join(client, 'p.html'), '<script src="js/a.js"></script>');
      const r = run(client, false, {});
      expect(r.ok).toBe(false);
      expect(r.errors).toEqual(['p.html: bare local ref js/a.js (add ?v=0, then --write)']);
      fs.writeFileSync(path.join(client, 'p.html'), '<script src="js/a.js?v=0"></script>');
      expect(run(client, true, {}).errors).toEqual([]);
      expect(run(client, false, {}).ok).toBe(true);
    } finally {
      fs.rmSync(client, { recursive: true, force: true });
    }
  });
});

describe('icons: favicon, apple-touch-icon, manifest icons (/assets is immutable-cached)', () => {
  it('versions manifest.webmanifest icon srcs and hashes binary leaves by their raw bytes', () => {
    const client = fs.mkdtempSync(path.join(os.tmpdir(), 'cbicon-'));
    const png = path.join(client, 'assets', 'i.png');
    const mf = path.join(client, 'manifest.webmanifest');
    try {
      fs.mkdirSync(path.join(client, 'assets'));
      // two PNGs that differ only in invalid-UTF-8 bytes: a utf8 read would decode both to U+FFFD and hash alike
      fs.writeFileSync(png, Buffer.from([0x89, 0x50, 0xff, 0x01]));
      fs.writeFileSync(mf, '{"icons":[{"src":"assets/i.png?v=0"}]}');
      fs.writeFileSync(path.join(client, 'p.html'), '<link rel="icon" href="assets/i.png?v=0">');
      expect(run(client, true, {}).errors).toEqual([]);
      const v1 = /\?v=([0-9a-f]+)/.exec(fs.readFileSync(mf, 'utf8'))[1];
      expect(v1).toMatch(/^[0-9a-f]{8}$/);
      fs.writeFileSync(png, Buffer.from([0x89, 0x50, 0xfe, 0x01]));
      const stale = run(client, false, {});
      expect(stale.ok).toBe(false);
      expect(stale.stale.sort()).toEqual(['manifest.webmanifest', 'p.html']);
    } finally {
      fs.rmSync(client, { recursive: true, force: true });
    }
  });
});
