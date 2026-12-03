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
