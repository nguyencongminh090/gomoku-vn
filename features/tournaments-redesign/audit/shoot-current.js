// No-DB screenshots of the CURRENT tournament list + detail (audit, step 2).
// Static server over client/, socket.io replaced by a fake that answers tournament:* from fixtures.js,
// /api/** answered with {} (no real server, no DB). Usage: node features/tournaments-redesign/audit/shoot-current.js
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../../../client'), OUT = path.join(__dirname, 'shots');
const FX = require('./fixtures');
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };

const FAKE_IO = `window.io=function(){const h={};const fire=(e,p)=>(h[e]||[]).slice().forEach(f=>f(p));
const s={connected:true,id:'fake',auth:{},io:{on(){},off(){},opts:{},engine:{on(){},transport:{name:'websocket'}}},
on(e,f){(h[e]||(h[e]=[])).push(f);return s},off(){return s},once(e,f){return s.on(e,f)},onAny(){},offAny(){},listeners(e){return h[e]||[]},
emit(e,d,ack){const FX=window.__FX;setTimeout(()=>{
 if(e==='tournament:subscribe')fire('tournament:list',{tournaments:FX.list});
 if(e==='tournament:get'&&FX.detail[d.tournamentId])fire('tournament:detail',FX.detail[d.tournamentId]);
 if(e==='live_matches:subscribe')fire('live_matches:list',{matches:[]});
},40);if(typeof ack==='function')ack({});return s},timeout(){return s},connect(){return s},disconnect(){},removeAllListeners(){}};
setTimeout(()=>{fire('connect');fire('session:me',window.__ME)},5);return s};`;

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u.startsWith('/vendor/socket.io/')) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(FAKE_IO); }
  if (u.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(u==='/api/notifications'?{items:[],unread:0,dmUnread:0}:u==='/api/shell'?{notifications:{items:[],unread:0,dmUnread:0}}:{})); }
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  fs.readFile(f, (err, buf) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(buf); });
});

const SIZES = { 375: [375, 812], 1440: [1440, 900] };
const PAGES = [
  ['list', '/index.html#tournaments'],
  ['detail-active', '/tournament.html?id=t4'],
  ['detail-active-standings', '/tournament.html?id=t4', async (p) => { await p.click('#sub-tab-standings'); await p.waitForTimeout(200); }],
  ['detail-draft', '/tournament.html?id=t1'],
];

server.listen(0, async () => {
  const B = 'http://127.0.0.1:' + server.address().port;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
  const report = [];
  for (const mode of ['dark', 'light']) for (const [w, [vw, vh]] of Object.entries(SIZES)) for (const [id, url, act] of PAGES) {
    const ctx = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'vi-VN', reducedMotion: 'reduce' });
    await ctx.addCookies([{ name: 'gvn_mode', value: mode, url: B }]);
    await ctx.addInitScript(([fx, me, mode]) => {
      window.__FX = fx; window.__ME = me;
      localStorage.setItem('gvn_user', JSON.stringify(me)); localStorage.setItem('gvn_color_mode', mode); localStorage.setItem('gvn_lang', 'vi');
    }, [{ list: FX.list, detail: FX.detail }, FX.ME, mode]);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(B + url); await p.waitForTimeout(700);
    if (act) await act(p);
    // First-screen facts: is the primary action inside the 1st viewport? smallest button height?
    const m = await p.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
      const btns = [...document.querySelectorAll('main button, main a.btn, main [role=tab]')].filter(vis);
      const prim = [...document.querySelectorAll('.btn-confirm')].filter(vis).map((el) => ({ t: el.textContent.trim(), y: Math.round(el.getBoundingClientRect().top), h: Math.round(el.getBoundingClientRect().height) }));
      return { hscroll: document.documentElement.scrollWidth - innerWidth, minBtnH: Math.min(...btns.map((el) => Math.round(el.getBoundingClientRect().height))), primary: prim.slice(0, 3), docH: document.documentElement.scrollHeight };
    });
    const name = `${id}-${mode}-${w}`;
    await p.screenshot({ path: path.join(OUT, name + '.png'), fullPage: false });
    if (mode === 'dark') await p.screenshot({ path: path.join(OUT, name + '-full.png'), fullPage: true });
    report.push({ name, ...m, errs: errs.slice(0, 2) });
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify(report, null, 1));
  console.log(report.map((r) => `${r.name} hs=${r.hscroll} minBtn=${r.minBtnH} docH=${r.docH} prim=${JSON.stringify(r.primary)} ${r.errs.join('|')}`).join('\n'));
  await b.close(); server.close();
});
