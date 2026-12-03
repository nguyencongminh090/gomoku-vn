'use strict';
// #531: ops/vps/backup-gomoku.sh must archive server/data/club-images, not only avatars.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const Database = require('better-sqlite3');

const SCRIPT = path.join(__dirname, '../../ops/vps/backup-gomoku.sh');
const hasSqlite = spawnSync('sqlite3', ['-version']).status === 0;

(hasSqlite ? describe : describe.skip)('VPS backup-gomoku.sh (#531)', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gomoku-vpsbak-'));
    fs.mkdirSync(path.join(dir, 'app/server/db'), { recursive: true });
    const db = new Database(path.join(dir, 'app/server/db/gomoku.db'));
    db.exec('CREATE TABLE t(x); INSERT INTO t VALUES (1);');
    db.close();
    for (const d of ['avatars', 'club-images']) {
      fs.mkdirSync(path.join(dir, 'app/server/data', d), { recursive: true });
      fs.writeFileSync(path.join(dir, 'app/server/data', d, '1.webp'), 'x');
    }
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const run = () => execFileSync('bash', [SCRIPT], {
    env: { ...process.env, APP: path.join(dir, 'app'), DEST: path.join(dir, 'out'), KEEP: '2' },
  });
  const tarList = f => execFileSync('tar', ['-tzf', path.join(dir, 'out', f)]).toString();
  const files = re => fs.readdirSync(path.join(dir, 'out')).filter(f => re.test(f));

  test('archives both avatars and club-images', () => {
    run();
    const [av] = files(/^avatars-.*\.tgz$/);
    const [ci] = files(/^club-images-.*\.tgz$/);
    expect(tarList(av)).toMatch(/avatars\/1\.webp/);
    expect(ci).toBeDefined();
    expect(tarList(ci)).toMatch(/club-images\/1\.webp/);
  });

  test('club-images archives follow KEEP retention', () => {
    const out = path.join(dir, 'out');
    fs.mkdirSync(out, { recursive: true });
    for (const ts of ['20200101T000000Z', '20200102T000000Z', '20200103T000000Z']) {
      const f = path.join(out, `club-images-${ts}.tgz`);
      fs.writeFileSync(f, '');
      fs.utimesSync(f, new Date(ts.slice(0, 4) + '-01-0' + ts[7]), new Date(ts.slice(0, 4) + '-01-0' + ts[7]));
    }
    run();
    expect(files(/^club-images-.*\.tgz$/)).toHaveLength(2);
  });
});
