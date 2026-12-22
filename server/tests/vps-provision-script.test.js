'use strict';
// #647: the provider network drops QUIC, so provision.sh must leave cloudflared an http2 drop-in behind
// before anyone runs `cloudflared service install`. Runs step 7 alone with a sandboxed /etc.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SCRIPT = path.join(__dirname, '../../ops/vps/provision.sh');

describe('VPS provision.sh cloudflared step (#647)', () => {
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gomoku-vpsprov-')); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const step7 = () => {
    const src = fs.readFileSync(SCRIPT, 'utf8');
    const block = src.slice(src.indexOf('\nstep "7 '), src.indexOf('\nstep "8 '));
    return block.replaceAll('/etc/systemd/system', path.join(dir, 'systemd'));
  };
  // cloudflared "already installed" (no apt), systemctl recorded instead of run.
  const run = (container) => execFileSync('bash', ['-c', [
    'set -euo pipefail',
    `CONTAINER=${container}`,
    'step() { :; }',
    'cloudflared() { echo stub; }',
    `systemctl() { echo "$*" >>'${path.join(dir, 'systemctl.log')}'; }`,
    step7(),
  ].join('\n')]);
  const dropIn = () => fs.readFileSync(path.join(dir, 'systemd/cloudflared.service.d/protocol.conf'), 'utf8');
  const systemctlLog = () => {
    const f = path.join(dir, 'systemctl.log');
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  };

  test('writes the http2 drop-in and reloads systemd without starting cloudflared', () => {
    run(0);
    expect(dropIn()).toBe('[Service]\nEnvironment=TUNNEL_TRANSPORT_PROTOCOL=http2\n');
    expect(systemctlLog()).toBe('daemon-reload\n');
  });

  test('a rerun leaves the same file', () => {
    run(0);
    run(0);
    expect(dropIn()).toBe('[Service]\nEnvironment=TUNNEL_TRANSPORT_PROTOCOL=http2\n');
  });

  test('container dry-run writes the file and skips systemctl', () => {
    run(1);
    expect(dropIn()).toContain('TUNNEL_TRANSPORT_PROTOCOL=http2');
    expect(systemctlLog()).toBe('');
  });
});

describe('VPS provision.sh direct route step (#647 item 5)', () => {
  const src = fs.readFileSync(SCRIPT, 'utf8');

  // Copied alone to a fresh box, the step's only source for its ops/vps files is the clone.
  test('runs after the app is cloned', () => {
    const direct = src.indexOf('\nif [ "$ENABLE_DIRECT" = 1 ]; then\n');
    expect(direct).toBeGreaterThan(-1);
    expect(src.indexOf('git clone ')).toBeGreaterThan(-1);
    expect(src.indexOf('git clone ')).toBeLessThan(direct);
  });

  test('the README can still cut the block out on its own', () => {
    const block = execFileSync('sed', ['-n', '/^if \\[ "\\$ENABLE_DIRECT" = 1 \\]; then$/,/^fi$/p', SCRIPT], { encoding: 'utf8' });
    expect(block).toContain('Caddyfile.template');
    expect(block.trimEnd().endsWith('\nfi')).toBe(true);
    execFileSync('bash', ['-n'], { input: block });
  });
});
