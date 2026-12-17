'use strict';

// #529 — pre-commit secret scan. Fake secrets are assembled at runtime so this
// file itself never trips the scanner.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkPath, checkLine, scanDiff } = require('../../scripts/secret-scan');

const SCRIPT = path.resolve(__dirname, '../../scripts/secret-scan.js');
const j = (...p) => p.join('');
const FAKE = {
  jwt: j('ey', 'JhbGciOiJIUzI1NiJ9', '.', 'ey', 'JzdWIiOiIxMjM0NTY3ODkwIn0', '.', 'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U'),
  gocspx: j('GOC', 'SPX-', 'abcdefghijklmnopqrstuvwx12'),
  aws: j('AK', 'IA', 'ABCDEFGHIJKLMNOP'),
  pem: j('-----BEGIN ', 'RSA PRIVATE KEY', '-----'),
  ghp: j('gh', 'p_', 'a'.repeat(36)),
  bcrypt: j('$2', 'b$10$', 'a'.repeat(53)),
};

describe('checkPath', () => {
  test.each([
    'server/data/gomoku.db', 'gomoku.db-wal', 'backup/gomoku.sqlite', 'gomoku.db.bak',
    'exports/password-reset.csv', 'dump.sql', 'certs/server.pem', '.ssh/id_rsa',
    '.env', 'server/.env.production', '.aws/credentials',
  ])('blocks %s', (f) => expect(checkPath(f)).not.toBeNull());

  test.each([
    '.env.example', 'server/db.js', 'docs/backup-notes.md', 'client/js/keyboard.js',
    'scripts/verify-backup.js', 'server/tests/db.test.js',
  ])('allows %s', (f) => expect(checkPath(f)).toBeNull());
});

describe('checkLine', () => {
  test.each(Object.entries(FAKE))('flags %s', (_k, v) => {
    expect(checkLine(`const x = "${v}";`)).not.toBeNull();
  });
  test('flags a long secret assignment', () => {
    expect(checkLine(j('JWT_', 'SECRET=', 'q8f3Kd92mZx7LpQw4RtY0vBn'))).toBe('secret assignment');
  });
  test.each([
    "const token = socket.handshake.auth.token;",
    "JWT_SECRET=change-me",
    "password: 'short'",
    "if (process.env.JWT_SECRET) {",
  ])('ignores ordinary code: %s', (l) => expect(checkLine(l)).toBeNull());
  test('allow marker skips a line', () => {
    expect(checkLine(`"${FAKE.jwt}" // secret-scan:allow`)).toBeNull();
  });
});

describe('scanDiff', () => {
  test('reports file and new-side line number, only for added lines', () => {
    const diff = [
      'diff --git a/a.js b/a.js', '--- a/a.js', '+++ b/a.js',
      '@@ -10,0 +11,2 @@', '+const ok = 1;', `+const k = "${FAKE.aws}";`,
      '@@ -20 +22 @@', `-const old = "${FAKE.ghp}";`, '+const fine = 2;',
    ].join('\n');
    expect(scanDiff(diff)).toEqual([{ file: 'a.js', line: 12, rule: 'AWS access key id' }]);
  });
});

describe('pre-commit run against a real staged index', () => {
  let dir;
  const run = () => {
    try {
      execFileSync(process.execPath, [path.join(dir, 'scripts', 'secret-scan.js')], { cwd: dir, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, PATH: '/usr/bin:/bin' } });
      return { code: 0, err: '' };
    } catch (e) { return { code: e.status, err: e.stderr }; }
  };
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-scan-'));
    execFileSync('git', ['init', '-q'], { cwd: dir });
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.copyFileSync(SCRIPT, path.join(dir, 'scripts', 'secret-scan.js'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const stage = (name, body) => {
    fs.writeFileSync(path.join(dir, name), body);
    execFileSync('git', ['add', name], { cwd: dir });
  };

  test('clean staged file passes', () => {
    stage('ok.js', 'module.exports = 1;\n');
    expect(run().code).toBe(0);
  });
  test('staged .bak is rejected', () => {
    stage('gomoku.db.bak', 'x');
    const r = run();
    expect(r.code).toBe(1);
    expect(r.err).toContain('gomoku.db.bak: backup file');
  });
  test('staged fake secret is rejected without printing it', () => {
    stage('config.js', `module.exports = { secret: "${FAKE.gocspx}" };\n`);
    const r = run();
    expect(r.code).toBe(1);
    expect(r.err).toContain('config.js:1: Google OAuth client secret');
    expect(r.err).not.toContain(FAKE.gocspx);
  });
});

// Infrastructure identifiers: the repo is public, an origin IP or origin hostname bypasses Cloudflare.
describe('infrastructure identifiers', () => {
  const ip = j('9.', '9.9.', '9'); // any public address, never our own infrastructure
  test.each([
    ['public IP address', `VPS=${ip}`],
    ['origin hostname', j('origin o-', '0123456789ab', '.example.com')],
    ['origin hostname', j('cfo-', '0123456789ab')],
    ['CloudFront distribution id', j('CloudFront E', '1ABCDEFGHIJKL', ' origin')],
  ])('flags %s', (rule, line) => expect(checkLine(line, 'docs/x.md')).toBe(rule));

  test.each([
    'listen 127.0.0.1:3000', 'bind 0.0.0.0', 'lan 192.168.1.20 and 10.1.2.3 and 172.16.0.4', 'dns 1.1.1.1',
    'example 203.0.113.5', "ip: '1.2.3.4'", 'Chrome/120.0.0.0 Safari', 'version 1.2.3', 'E1ABCDEFGHIJKL alone',
  ])('ignores %s', (l) => expect(checkLine(l, 'docs/x.md')).toBeNull());

  test('only lockfiles and SVG paths may hold addresses', () => {
    for (const f of ['package-lock.json', 'client-v2/package-lock.json', 'public/i.svg']) {
      expect(checkLine(`ip ${ip}`, f)).toBeNull();
    }
    for (const f of ['server/tests/a.test.js', 'e2e/a.spec.js']) expect(checkLine(`ip ${ip}`, f)).toBe('public IP address');
  });
  test('origin identifiers are blocked in every file', () => {
    for (const f of ['server/tests/a.test.js', 'package-lock.json', 'public/i.svg']) {
      expect(checkLine(j('cfo-', '0123456789ab'), f)).toBe('origin hostname');
      expect(checkLine(j('CloudFront E', '1ABCDEFGHIJKL'), f)).toBe('CloudFront distribution id');
    }
  });
  test('scanDiff passes the file name through', () => {
    const diff = ['+++ b/docs/a.md', '@@ -0,0 +1 @@', `+host ${ip}`].join('\n');
    expect(scanDiff(diff)).toEqual([{ file: 'docs/a.md', line: 1, rule: 'public IP address' }]);
  });
});
