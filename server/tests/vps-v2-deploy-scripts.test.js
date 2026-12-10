'use strict';
// #599 review 2026-12-10: the v2 deploy scripts (ops/vps/v2-switch.sh, push-v2-dist.sh, update-gomoku.sh) run
// against throwaway git repos with pm2/curl/ssh stubbed. Nothing leaves this machine: HOME is a temp dir (so
// push-v2-dist.sh never sources the real ~/.config/gomoku-vps.env) and SSH is a local fake.
// One file on purpose: the scripts share the /tmp/update-gomoku.lock flock, parallel Jest files would collide.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const OPS = path.join(__dirname, '../../ops/vps');
const has = (cmd) => spawnSync('bash', ['-c', `command -v ${cmd}`]).status === 0;
const ok = ['git', 'rsync', 'flock'].every(has);

const DAY = 86400;
let dir;
let env;
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const write = (f, s, mode) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); if (mode) fs.chmodSync(f, mode); };
const run = (script, args, extra = {}) => spawnSync('bash', [script, ...args], { env: { ...env, ...extra }, encoding: 'utf8' });

/** origin.git (bare) + `vps` clone tracking origin/dev, one commit. Stubs pm2 + curl (curl reports `sha` as the live v2 build). */
function fixture() {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gomoku-v2deploy-'));
  const bin = path.join(dir, 'bin');
  env = {
    PATH: `${bin}:${process.env.PATH}`, HOME: path.join(dir, 'home'),
    GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_NOSYSTEM: '1',
  };
  fs.mkdirSync(env.HOME);
  write(path.join(bin, 'pm2'), '#!/bin/sh\nexit 0\n', 0o755);
  // -w '%{http_code}' -> 200; -D - -> a header block carrying X-V2-Build from $FAKE_BUILD.
  write(path.join(bin, 'curl'), '#!/bin/bash\nfor a in "$@"; do [ "$a" = -w ] && { printf 200; exit 0; }; done\n'
    + 'printf "HTTP/1.1 200 OK\\r\\nX-V2-Build: %s\\r\\n\\r\\n" "${FAKE_BUILD:-}"\n', 0o755);
  const seed = path.join(dir, 'seed');
  fs.mkdirSync(seed);
  git(seed, 'init', '-q', '-b', 'dev');
  write(path.join(seed, 'README'), 'x\n');
  git(seed, 'add', '.');
  git(seed, 'commit', '-qm', 'base (predates client-v2/)');
  git(dir, 'clone', '-q', '--bare', seed, 'origin.git');
  git(dir, 'clone', '-q', '-b', 'dev', path.join(dir, 'origin.git'), 'vps');
  return path.join(dir, 'vps');
}
afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

(ok ? describe : describe.skip)('v2-switch.sh (#599 review 1)', () => {
  test('.env without a final newline: V2_ROOT gets its own line, a rerun keeps a clean backup', () => {
    const app = fixture();
    const head = git(app, 'rev-parse', 'HEAD');
    write(path.join(app, 'client-v2/dist/BUILD_COMMIT'), `${head}\n`);
    write(path.join(app, '.env'), 'PORT=3000\nGRACEFUL_DRAIN=1'); // no trailing newline
    const opts = { APP: app, FAKE_BUILD: head };
    for (let i = 0; i < 2; i++) {
      const r = run(path.join(OPS, 'v2-switch.sh'), ['on', '-y'], opts);
      expect([r.status, r.stderr]).toEqual([0, '']);
    }
    expect(fs.readFileSync(path.join(app, '.env'), 'utf8').split('\n').filter(Boolean)).toEqual(['PORT=3000', 'GRACEFUL_DRAIN=1', 'V2_ROOT=true']);
    expect(fs.readFileSync(path.join(app, '.env.bak-v2-switch'), 'utf8')).not.toMatch(/GRACEFUL_DRAIN=1V2_ROOT/);
  });

  test('off after on rewrites the line in place and backs up the "on" .env', () => {
    const app = fixture();
    const head = git(app, 'rev-parse', 'HEAD');
    write(path.join(app, 'client-v2/dist/BUILD_COMMIT'), `${head}\n`);
    write(path.join(app, '.env'), 'PORT=3000\n');
    expect(run(path.join(OPS, 'v2-switch.sh'), ['on', '-y'], { APP: app, FAKE_BUILD: head }).status).toBe(0);
    const r = run(path.join(OPS, 'v2-switch.sh'), ['off', '-y'], { APP: app, FAKE_BUILD: '' });
    expect([r.status, r.stderr]).toEqual([0, '']);
    expect(fs.readFileSync(path.join(app, '.env'), 'utf8')).toBe('PORT=3000\nV2_ROOT=false\n');
    expect(fs.readFileSync(path.join(app, '.env.bak-v2-switch'), 'utf8')).toBe('PORT=3000\nV2_ROOT=true\n');
  });
});

(ok ? describe : describe.skip)('push-v2-dist.sh (#599 review 2)', () => {
  test('uploads into a VPS checkout that has no client-v2/ yet', () => {
    const vps = fixture();
    // The PC repo: a clone of origin with a commit that adds client-v2/, pushed, plus the scripts under test.
    const pc = path.join(dir, 'pc');
    git(dir, 'clone', '-q', '-b', 'dev', path.join(dir, 'origin.git'), 'pc');
    write(path.join(pc, 'client-v2/package.json'), '{}\n');
    git(pc, 'add', '.');
    git(pc, 'commit', '-qm', 'add client-v2');
    git(pc, 'push', '-q', 'origin', 'dev');
    fs.mkdirSync(path.join(pc, 'ops/vps'), { recursive: true });
    fs.copyFileSync(path.join(OPS, 'push-v2-dist.sh'), path.join(pc, 'ops/vps/push-v2-dist.sh'));
    // Stand-in for the Vite build: writes dist and stamps HEAD, as scripts/build-v2.js does.
    write(path.join(pc, 'scripts/build-v2.js'), `const fs=require('fs'),{execSync}=require('child_process');
fs.mkdirSync('client-v2/dist/assets',{recursive:true});fs.writeFileSync('client-v2/dist/index.html','<!doctype html>');
fs.writeFileSync('client-v2/dist/assets/a-1.js','1');fs.writeFileSync('client-v2/dist/BUILD_COMMIT',execSync('git rev-parse HEAD')+'');`);
    // Fake ssh: drop options (rsync may pass `-l user`) and the host, run the command locally (also serves rsync -e).
    write(path.join(dir, 'bin/fake-ssh'), '#!/bin/bash\nwhile [[ $1 == -* ]]; do [ "$1" = -l ] && shift; shift; done\nshift\n'
      + 'exec bash -c "$*"\n', 0o755);
    expect(fs.existsSync(path.join(vps, 'client-v2'))).toBe(false);

    const r = run(path.join(pc, 'ops/vps/push-v2-dist.sh'), ['deploy@vps'], { APP: vps, SSH: 'fake-ssh' });
    expect([r.status, r.stderr]).toEqual([0, '']);
    const sha = git(pc, 'rev-parse', 'HEAD');
    expect(fs.readFileSync(path.join(vps, 'client-v2/dist.incoming/BUILD_COMMIT'), 'utf8').trim()).toBe(sha);
    expect(fs.existsSync(path.join(vps, 'client-v2/dist.incoming/assets/a-1.js'))).toBe(true);
  });
});

(ok ? describe : describe.skip)('update-gomoku.sh with many new commits (#599 prod dry run)', () => {
  // `git log | head -20` under pipefail: git got SIGPIPE (141) once head quit, and set -e ended the deploy silently
  // right after the fast-forward (code pulled, no npm ci, no restart). Seen on prod with 150 new commits.
  test('deploys 3000 new commits to the end', () => {
    const app = fixture();
    const up = path.join(dir, 'up');
    git(dir, 'clone', '-q', '-b', 'dev', path.join(dir, 'origin.git'), 'up');
    // 3000 commits (fast-import): ~270 KB of git log, past the 64 KB pipe buffer, so git is still writing when head quits.
    const base = git(up, 'rev-parse', 'HEAD');
    let stream = '';
    for (let i = 1; i <= 3000; i++) {
      const msg = `c${i} ${'x'.repeat(80)}\n`;
      stream += `commit refs/heads/dev\ncommitter t <t@t> ${1700000000 + i} +0000\ndata ${Buffer.byteLength(msg)}\n${msg}${i === 1 ? `from ${base}\n` : ''}\n`;
    }
    execFileSync('git', ['fast-import', '--quiet', '--force'], { cwd: up, env, input: stream });
    git(up, 'reset', '-q', '--hard', 'dev');
    git(up, 'push', '-q', 'origin', 'dev');
    const target = git(up, 'rev-parse', 'HEAD');
    write(path.join(app, 'client-v2/dist.incoming/assets/a.js'), 'a');
    write(path.join(app, 'client-v2/dist.incoming/index.html'), '<!doctype html>');
    write(path.join(app, 'client-v2/dist.incoming/BUILD_COMMIT'), `${target}\n`);

    const r = run(path.join(OPS, 'update-gomoku.sh'), ['-y'], { APP: app, BACKUP: '/bin/true' });
    expect([r.status, r.stderr]).toEqual([0, '']);
    expect(r.stdout).toMatch(/^OK: /m);
    expect(git(app, 'rev-parse', 'HEAD')).toBe(target);
    expect(fs.readFileSync(path.join(app, 'client-v2/dist/BUILD_COMMIT'), 'utf8').trim()).toBe(target);
  });
});

(ok ? describe : describe.skip)('update-gomoku.sh v2 swap carry-over (#599 review 3)', () => {
  const now = () => Math.floor(Date.now() / 1000);
  const age = (f, days) => { const t = now() - days * DAY; fs.utimesSync(f, t, t); };
  const assets = (app, d) => fs.readdirSync(path.join(app, 'client-v2', d, 'assets')).sort();

  /** A live dist whose build is `liveDays` old, plus a stamped dist.incoming at HEAD (code already up to date: swap only). */
  function stage({ liveDays }) {
    const app = fixture();
    const head = git(app, 'rev-parse', 'HEAD');
    for (const f of ['live-a.js', 'live-b.css', 'shared-x.js']) { write(path.join(app, 'client-v2/dist/assets', f), f); age(path.join(app, 'client-v2/dist/assets', f), liveDays); }
    write(path.join(app, 'client-v2/dist/BUILD_COMMIT'), 'oldsha\n');
    for (const f of ['new-a.js', 'shared-x.js']) write(path.join(app, 'client-v2/dist.incoming/assets', f), f);
    write(path.join(app, 'client-v2/dist.incoming/index.html'), '<!doctype html>');
    write(path.join(app, 'client-v2/dist.incoming/BUILD_COMMIT'), `${head}\n`);
    return app;
  }
  const deploy = (app) => run(path.join(OPS, 'update-gomoku.sh'), ['-y'], { APP: app, BACKUP: '/bin/true' });

  test('a live build older than 7 days keeps all its chunks when it is replaced', () => {
    const app = stage({ liveDays: 30 });
    const r = deploy(app);
    expect([r.status, r.stderr]).toEqual([0, '']);
    expect(assets(app, 'dist')).toEqual(['live-a.js', 'live-b.css', 'new-a.js', 'shared-x.js']);
  });

  test('carried chunks drop out 7 days after their build was replaced, not 7 days after it was built', () => {
    const app = stage({ liveDays: 30 });
    expect(deploy(app).status).toBe(0);
    const head = git(app, 'rev-parse', 'HEAD');
    // Next build: only next-a.js. new-a.js/shared-x.js are now the outgoing build's own; live-* were carried earlier.
    write(path.join(app, 'client-v2/dist.incoming/assets/next-a.js'), 'n');
    write(path.join(app, 'client-v2/dist.incoming/index.html'), '<!doctype html>');
    write(path.join(app, 'client-v2/dist.incoming/BUILD_COMMIT'), `${head}\n`);

    // 2 days after the first swap: everything is still within the window. The live build's own chunks were built
    // 30 days ago: only the retirement stamp (mtime = swap time) keeps them through the third swap.
    for (const f of ['live-a.js', 'live-b.css']) age(path.join(app, 'client-v2/dist/assets', f), 2);
    for (const f of ['new-a.js', 'shared-x.js']) age(path.join(app, 'client-v2/dist/assets', f), 30);
    expect(deploy(app).status).toBe(0);
    expect(assets(app, 'dist')).toEqual(['live-a.js', 'live-b.css', 'new-a.js', 'next-a.js', 'shared-x.js']);

    // A third build 8 days after live-* were retired: they go; new-a.js/shared-x.js (retired by the 2nd swap) stay.
    for (const f of ['live-a.js', 'live-b.css']) age(path.join(app, 'client-v2/dist/assets', f), 8);
    write(path.join(app, 'client-v2/dist.incoming/assets/third.js'), 't');
    write(path.join(app, 'client-v2/dist.incoming/index.html'), '<!doctype html>');
    write(path.join(app, 'client-v2/dist.incoming/BUILD_COMMIT'), `${head}\n`);
    expect(deploy(app).status).toBe(0);
    expect(assets(app, 'dist')).toEqual(['new-a.js', 'next-a.js', 'shared-x.js', 'third.js']);
  });
});
