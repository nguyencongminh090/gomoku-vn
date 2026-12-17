'use strict';
// #647: migrate.sh started pm2 on NEW over SSH, which left it in the login session: a reboot then killed the server
// before its graceful drain. Runs the whole script (--no-switch) against a fake ssh that records each remote command.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '../../ops/vps/migrate.sh');

const FAKE_SSH = `#!/bin/bash
target=\${@: -2:1}; cmd=\${@: -1}
printf '%s\\t%s\\n' "$target" "$(printf '%s' "$cmd" | tr '\\n' ' ')" >>"$LOG"
case "$cmd" in
  *'/run/systemd/system'*) case "$SYSTEMD" in 1) echo yes ;; 0) echo no ;; *) exit 255 ;; esac ;;
  'id -un') echo deploy ;;
  'systemctl cat '*) [ "$UNIT_OK" = 1 ] ;;
  *'node -v'*) echo v22 ;;
  *'rev-parse HEAD'*) echo 0123456789abcdef ;;
  *'| sha256sum |'*) echo same ;;
  *"grep -q 'status.*online'"*) exit 1 ;;
  */cgroup*) [ "$IN_UNIT" = 1 ] ;;
  *http://localhost:3000/*) echo 200 ;;
esac
`;

describe('VPS migrate.sh leaves pm2 under its systemd unit (#647)', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gomoku-vpsmigrate-'));
    fs.writeFileSync(path.join(dir, 'ssh'), FAKE_SSH, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'scp'), '#!/bin/sh\n', { mode: 0o755 });
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  function migrate(env = {}) {
    const r = spawnSync('bash', [SCRIPT, '--yes', '--no-switch', 'deploy@old', 'deploy@new'], {
      env: { PATH: `${dir}:${process.env.PATH}`, LOG: path.join(dir, 'ssh.log'), SYSTEMD: '1', UNIT_OK: '1', IN_UNIT: '1', ...env },
      encoding: 'utf8',
    });
    const calls = fs.readFileSync(path.join(dir, 'ssh.log'), 'utf8').trim().split('\n').map((l) => l.split('\t'));
    const at = (target, re) => calls.findIndex(([t, c]) => t === target && re.test(c));
    return { status: r.status, out: r.stdout + r.stderr, calls, at };
  }

  test('restarts the unit right after pm2 kill, checks the app is inside it, then GET /', () => {
    const { status, calls, at } = migrate();
    expect(status).toBe(0);
    const kill = at('deploy@new', /^pm2 kill/);
    expect(kill).toBeGreaterThan(at('deploy@new', /pm2 save --force/));
    // Nothing in between: any pm2 command would start a daemon in the ssh session again.
    expect(calls[kill + 1]).toEqual(['root@new', 'systemctl restart pm2-deploy.service']);
    expect(calls[kill + 2][1]).toContain('/proc/$(pm2 pid gomoku)/cgroup');
    expect(calls[kill + 2][1]).toContain('pm2-deploy.service');
    expect(calls[kill + 3][1]).toContain('http://localhost:3000/');
  });

  test('no root ssh or no unit on NEW aborts before OLD is stopped', () => {
    const { status, out, at } = migrate({ UNIT_OK: '0' });
    expect(status).not.toBe(0);
    expect(out).toContain('nothing was stopped');
    expect(at('deploy@old', /pm2 stop/)).toBe(-1);
  });

  test('an app that ends up outside the unit aborts with the rollback command', () => {
    const { status, out } = migrate({ IN_UNIT: '0' });
    expect(status).not.toBe(0);
    expect(out).toContain("Rollback: ssh deploy@old 'pm2 start gomoku'");
  });

  test('a systemd probe lost to an ssh failure aborts instead of skipping the step', () => {
    const { status, out, at } = migrate({ SYSTEMD: 'unreachable' });
    expect(status).not.toBe(0);
    expect(out).toContain('nothing was stopped');
    expect(at('deploy@old', /pm2 stop/)).toBe(-1);
  });

  test('without systemd (container dry run) needs no root and reports the step as unverified', () => {
    const { status, out, calls, at } = migrate({ SYSTEMD: '0' });
    expect(status).toBe(0);
    expect(calls.some(([t]) => t === 'root@new')).toBe(false);
    expect(at('deploy@new', /^pm2 kill/)).toBe(-1);
    expect(out).toContain('UNVERIFIED');
  });
});
