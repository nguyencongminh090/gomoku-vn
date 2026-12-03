// pm2 definition matching live prod (fork mode, one process: rooms live in RAM, so never cluster).
// Start from the app dir: pm2 start ops/vps/ecosystem.config.cjs && pm2 save
module.exports = {
  apps: [{
    name: 'gomoku',
    script: 'server/index.js',
    cwd: require('path').resolve(__dirname, '../..'),
    exec_mode: 'fork',
    instances: 1,
    max_memory_restart: '700M',
  }],
};
