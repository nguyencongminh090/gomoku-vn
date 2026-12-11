// Seeds N playing rooms on the throwaway server (two registered users per room, a few moves), keeps sockets open.
const ROOT = '/run/media/ngmint/Data/Programming/Programming/HTML/gomoku-vn';
const { io } = require(ROOT + '/node_modules/socket.io-client');
const B = process.env.B || 'http://localhost:3123';
const N = Number(process.argv[2] || 3);
const tag = Date.now().toString(36).slice(-5);
const NAMES = [['Tuấn Caro', 'Linh_99'], ['Mai Anh', 'kaito'], ['Bảo Ngọc', 'HoàngLong']];
async function reg(u, name) {
  const r = await fetch(B + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json', origin: B }, body: JSON.stringify({ username: u, password: 'Passw0rd!x', displayName: name }) });
  const ck = (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  if (!r.ok) throw new Error('register ' + r.status + ' ' + (await r.text()));
  return ck;
}
const conn = (cookie) => new Promise((res, rej) => { const s = io(B, { transports: ['websocket'], extraHeaders: { cookie, origin: B } }); s.on('connect', () => res(s)); s.on('connect_error', rej); });
const once = (s, ev) => new Promise((r) => s.once(ev, r));
(async () => {
  for (let i = 0; i < N; i++) {
    const [na, nb] = NAMES[i];
    const a = await conn(await reg(`sa${tag}${i}`, na));
    const b = await conn(await reg(`sb${tag}${i}`, nb));
    for (const s of [a, b]) s.on('room:error', (e) => console.error('room:error', e));
    const joined = once(a, 'room:joined');
    a.emit('room:create', { roomName: 'Seed ' + i, boardSize: 15, winningRule: 'freestyle', ranked: false, playerScope: 'all', ruleWall: false, rulePortal: false, ruleSwap2: false, openingRule: null, timerMode: 'per_game', timerSeconds: 3600, timerIncrementSeconds: 0 });
    const room = await joined;
    const bj = once(b, 'room:joined');
    b.emit('room:join', { roomId: room.roomId });
    await bj;
    a.emit('room:sit', { slot: 1 }); await new Promise((r) => setTimeout(r, 200));
    b.emit('room:sit', { slot: 2 }); await new Promise((r) => setTimeout(r, 200));
    const init = once(a, 'game:init');
    a.emit('room:ready'); b.emit('room:ready');
    await Promise.race([init, new Promise((r) => setTimeout(r, 3000))]);
    const moves = [[7, 7], [8, 8], [6, 6], [5, 5], [8, 6], [6, 8], [7, 6], [9, 6], [5, 6], [4, 6], [7, 5], [7, 8]].slice(0, 12 - i * 3);
    for (let k = 0; k < moves.length; k++) {
      const [x, y] = moves[k];
      const ack = await new Promise((r) => { (k % 2 ? b : a).emit('game:move', { x, y }, (e) => r(e)); setTimeout(() => r('timeout'), 2000); });
      if (ack && ack.error) { // maybe white moves first: swap
        console.error('move rejected', k, JSON.stringify(ack));
      }
    }
    console.log('room', room.roomId, 'moves', moves.length);
  }
  const home = await (await fetch(B + '/api/home')).json();
  console.log('live', JSON.stringify(home.live?.map((g) => [g.roomId, g.black, g.white, g.moves])), 'stats', JSON.stringify(home.stats));
})().catch((e) => { console.error(e); process.exit(1); });
