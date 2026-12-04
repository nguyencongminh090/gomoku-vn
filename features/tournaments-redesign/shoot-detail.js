// #539 slice 2: no-DB screenshots of the REAL tournament detail page (tournament.html) in the M4 states.
// Static server over client/, socket.io replaced by a fake that answers tournament:get from the fixtures
// below (shapes = serializeTournament / serializePairing, DE skeleton from the real generateBracket).
// No server/index.js, no DB. Usage: node features/tournaments-redesign/shoot-detail.js [--only <id>]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { generateBracket } = require('../../server/managers/tournament/pairing/doubleElim');
const AUDIT = require('./audit/fixtures');
const ROOT = path.resolve(__dirname, '../../client'), OUT = path.join(__dirname, 'shots-detail');
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };

const ME = { userId: 'u-me', displayName: 'Minh Anh', isGuest: false };
const H = 3600e3, now = Date.now(), iso = (dh) => new Date(now + dh * H).toISOString();
const day = (dd) => new Date(now + dd * 24 * H).toISOString().slice(0, 10);
const NAMES = ['Minh Anh', 'Trần Quốc Bảo', 'Phạm Đức Huy', 'Lê Thu Trang', 'Võ Thành Nam', 'Đặng Gia Khánh', 'Bùi Ngọc Ánh', 'Hoàng Minh Tuấn',
  'Ngô Bảo Châu', 'Đỗ Hải Yến', 'Trịnh Công Sơn', 'Phan Thị Mai', 'Lý Gia Bảo', 'Nguyễn Văn Hùng', 'Tạ Minh Khoa', 'Vũ Thị Lan',
  'Hồ Quang Hiếu', 'Mai Phương Thảo', 'Cao Văn Lâm', 'Kiều Anh Tú', 'Đinh Tiến Đạt', 'Lương Bích Ngọc', 'Châu Gia Kiệt'];
const entry = (i, o = {}) => ({ entryId: 'e' + i, userId: i === 0 ? 'u-me' : 'u' + i, displayName: NAMES[i], isGuest: false, seed: i + 1, finalRank: null, withdrawn: false, ...o });
const ruleSet = { winningRule: 'caro', boardSize: 15, timerMode: 'blitz', timerSeconds: 600, timerIncrementSeconds: 5, schedulingWindowMs: 48 * H,
  seriesMode: 'single', tiebreakRule: 'buchholz_sb', maxPlayers: 32, startsAt: day(10), registrationClosesAt: day(8), endsAt: null };
const base = { organizerId: 'u-org', organizerName: 'Hội Caro Hà Nội', createdAt: iso(-50), startedAt: null, completedAt: null, cancelledAt: null, cancelReason: null, bracket: null };

// Registration (Swiss, draft): 22 others entered, me not / me in.
const regOthers = NAMES.slice(1).map((_, i) => entry(i + 1));
const reg = { ...base, tournamentId: 't1', name: 'Cúp Mùa Đông 2026', format: 'swiss', ruleSet, status: 'draft', entries: regOthers, currentRoundIndex: null, totalRounds: 5 };
const regDone = { ...reg, tournamentId: 't1b', entries: [...regOthers, entry(0)] };

// Live Double Elimination, 8 players, my winners round 2 is Ready in 25 minutes (mockup "live").
const de8 = NAMES.slice(0, 8).map((_, i) => entry(i));
const bracket = generateBracket(de8.map((e) => e.entryId));
let pc = 0;
const PP = (m, a, b, state, extra = {}) => ({ pairingId: 'p' + (++pc), tournamentId: 't2', roundId: null, roundIndex: null, bracketMatchId: m, player1EntryId: a, player2EntryId: b,
  state, proposedTime: null, reportedBy: null, disputed: false, overdue: false, noShowCount: 0, agreedTime: null, rescheduleRequest: null, readyPlayers: [],
  deadline: iso(20), pairedAt: iso(-30 + pc), result: null, games: [], seriesScore: null, startedAt: null, endedAt: null, ...extra });
const won = (w, l) => ({ state: 'Completed', result: { winnerEntryId: w, reason: 'win' }, seriesScore: { [w]: 1, [l]: 0 }, games: [{}] });
const dePairings = [
  PP('W1M1', 'e0', 'e7', 'Completed', won('e0', 'e7')), PP('W1M2', 'e3', 'e4', 'Completed', won('e3', 'e4')),
  PP('W1M3', 'e1', 'e6', 'Completed', won('e1', 'e6')), PP('W1M4', 'e2', 'e5', 'Completed', won('e2', 'e5')),
  PP('L1M1', 'e7', 'e4', 'Completed', won('e4', 'e7')), PP('L1M2', 'e6', 'e5', 'Completed', won('e5', 'e6')),
  PP('W2M1', 'e0', 'e3', 'Ready', { agreedTime: iso(25 / 60) }),
  PP('W2M2', 'e1', 'e2', 'InProgress', { agreedTime: iso(-0.2), startedAt: iso(-0.2) }),
];
const live = { ...base, tournamentId: 't2', name: 'Giải Chủ Nhật Blitz 3 phút', format: 'double_elim', organizerName: 'Trần Quốc Bảo',
  ruleSet: { ...ruleSet, timerSeconds: 180, timerIncrementSeconds: 2, winningRule: 'freestyle', schedulingWindowMs: 24 * H, maxPlayers: 8, startsAt: day(-4), registrationClosesAt: null },
  status: 'active', entries: de8, currentRoundIndex: null, totalRounds: null, bracket, startedAt: iso(-90) };
// The same tournament for someone who is not in it.
const spect = { ...live, tournamentId: 't3' };

// Completed Swiss, me 2nd.
const doneEntries = AUDIT.detail.t4.tournament.entries.map((e, i) => ({ ...e, finalRank: [2, 1, 4, 3, 5, 6, 7, 8][i] }));
// #541: Trần Quốc Bảo beats me in round 2 (p21) so the computed standings agree with finalRank (Bảo 1st, me 2nd).
const doneP = AUDIT.detail.t4.pairings.map((p) => (p.pairingId === 'p21' ? { ...p, ...won('e1', 'e0') } : p.state === 'Completed' ? p : { ...p, ...won(p.player1EntryId, p.player2EntryId) }));
const done = { ...AUDIT.detail.t4.tournament, tournamentId: 't6', name: 'Giải Tân Binh Tháng 11', status: 'completed', entries: doneEntries, currentRoundIndex: 3, totalRounds: 3, ruleSet: { ...ruleSet, maxPlayers: 8, startsAt: day(-20), endsAt: day(-14) } };

// #539 slice 3: Round Robin, me 4th of 6 after 3 rounds; Double Elimination with 16 players (wide tree, zoom).
const rr6 = NAMES.slice(0, 6).map((_, i) => entry(i));
const RRW = [['e1', 'e0'], ['e2', 'e3'], ['e4', 'e5'], ['e1', 'e2'], ['e0', 'e3'], ['e5', 'e4'], ['e0', 'e5'], ['e1', 'e3'], ['e2', 'e4']];
const rrP = RRW.map(([w, l], i) => PP(null, w, l, 'Completed', { ...won(w, l), roundIndex: Math.floor(i / 3) + 1, tournamentId: 't7' }))
  .concat([PP(null, 'e0', 'e2', 'Ready', { roundIndex: 4, agreedTime: iso(3), tournamentId: 't7' }), PP(null, 'e1', 'e4', 'Pending', { roundIndex: 4, tournamentId: 't7' }), PP(null, 'e3', 'e5', 'InProgress', { roundIndex: 4, tournamentId: 't7' })]);
const rr = { ...base, tournamentId: 't7', name: 'Giải Vòng Tròn Cuối Tuần', format: 'round_robin', ruleSet: { ...ruleSet, maxPlayers: 6 }, status: 'active', entries: rr6, currentRoundIndex: 4, totalRounds: 5, startedAt: iso(-72) };
const de16 = NAMES.slice(0, 16).map((_, i) => entry(i));
const b16 = generateBracket(de16.map((e) => e.entryId));
const seat16 = (s) => b16.playersBySeed[s.seed - 1];
const de16P = b16.winners[0].map((d) => PP(d.id, seat16(d.slotA), seat16(d.slotB), 'Completed', { ...won(seat16(d.slotA), seat16(d.slotB)), tournamentId: 't8' }))
  .concat([PP(b16.winners[1][0].id, 'e0', seat16(b16.winners[0][1].slotA), 'Ready', { agreedTime: iso(1), tournamentId: 't8' })]);
const big = { ...live, tournamentId: 't8', name: 'Cúp Mùa Đông Loại Kép', entries: de16, bracket: b16, ruleSet: { ...live.ruleSet, maxPlayers: 16 } };

// #541: completed Round Robin (me 1st = champion), a 2-club team match, and 20 games per page × 3 pages.
const rrDoneP = rrP.map((p) => (p.state === 'Completed' ? p : { ...p, ...won(p.player1EntryId, p.player2EntryId) }));
const rrDone = { ...rr, tournamentId: 't9', status: 'completed' };
const teamEntries = [0, 1, 2, 3, 4, 5].map((i) => ({ ...entry(i), teamId: i < 3 ? 'tmA' : 'tmB', boardNumber: (i % 3) + 1 }));
const roster = (ids) => ids.map((i) => ({ entryId: 'e' + i, userId: i === 0 ? 'u-me' : 'u' + i, displayName: NAMES[i], boardNumber: (i % 3) + 1 }));
const team = { ...base, tournamentId: 't10', name: 'Đấu đội: Hà Nội vs Đà Nẵng', format: 'team', ruleSet: { ...ruleSet, maxPlayers: 6 }, status: 'active', entries: teamEntries, currentRoundIndex: 1, totalRounds: 1, startedAt: iso(-24),
  teams: [{ teamId: 'tmA', teamOrder: 1, clubSlug: 'hn', clubName: 'Caro Hà Nội', clubTag: 'HN', clubColor: 'blue', roster: roster([0, 1, 2]) },
    { teamId: 'tmB', teamOrder: 2, clubSlug: 'dn', clubName: 'Caro Đà Nẵng', clubTag: 'DN', clubColor: 'orange', roster: roster([3, 4, 5]) }] };
const teamP = [PP(null, 'e0', 'e3', 'Completed', { ...won('e0', 'e3'), roundIndex: 1, boardNumber: 1 }), PP(null, 'e4', 'e1', 'Completed', { ...won('e4', 'e1'), roundIndex: 1, boardNumber: 2 }),
  PP(null, 'e2', 'e5', 'InProgress', { roundIndex: 1, boardNumber: 3 })];
const GAMES = Array.from({ length: 20 }, (_, i) => {
  const pr = doneP[i % doneP.length];
  const name = (id) => (doneEntries.find((e) => e.entryId === id) || {}).displayName || 'Khách';
  return { id: 'g' + (i + 1), pairing_id: pr.pairingId, black_player_name: name(pr.player1EntryId), white_player_name: name(pr.player2EntryId),
    winner: i % 7 === 6 ? 'draw' : (i % 2 ? 'WHITE' : 'BLACK'), reason: ['win', 'resign', 'timeout', 'win', 'win', 'resign', 'agreement'][i % 7], ended_at: iso(-200 + i * 3) };
});

const DETAIL = {
  t9: { tournament: rrDone, pairings: rrDoneP.map((p) => ({ ...p, tournamentId: 't9' })) }, t10: { tournament: team, pairings: teamP.map((p) => ({ ...p, tournamentId: 't10' })) },
  t7: { tournament: rr, pairings: rrP }, t8: { tournament: big, pairings: de16P },
  t1: { tournament: reg, pairings: [] }, t1b: { tournament: regDone, pairings: [] },
  t2: { tournament: live, pairings: dePairings }, t3: { tournament: { ...spect, entries: de8.map((e) => (e.userId === 'u-me' ? { ...e, userId: 'u-x' } : e)) }, pairings: dePairings.map((p) => ({ ...p, tournamentId: 't3' })) },
  t4: { tournament: { ...AUDIT.detail.t4.tournament, ruleSet: { ...ruleSet, maxPlayers: 64 } }, pairings: AUDIT.detail.t4.pairings.map((p) => (p.agreedTime ? { ...p, agreedTime: p.state === 'Ready' ? iso(2.5) : p.agreedTime } : p)) },
  t6: { tournament: done, pairings: doneP.map((p) => ({ ...p, tournamentId: 't6' })) },
};

const FAKE_IO = `window.io=function(){const h={};const fire=(e,p)=>(h[e]||[]).slice().forEach(f=>f(p));
const s={connected:true,id:'fake',auth:{},io:{on(){},off(){},opts:{},engine:{on(){},transport:{name:'websocket'}}},
on(e,f){(h[e]||(h[e]=[])).push(f);return s},off(){return s},once(e,f){return s.on(e,f)},onAny(){},offAny(){},listeners(e){return h[e]||[]},
emit(e,d,ack){const FX=window.__FX;window.__emits=(window.__emits||[]).concat([[e,d]]);setTimeout(()=>{
 if(e==='tournament:subscribe')fire('tournament:list',{tournaments:FX.list});
 if(e==='tournament:get'&&FX.detail[d.tournamentId])fire('tournament:detail',FX.detail[d.tournamentId]);
 if(e==='live_matches:subscribe')fire('live_matches:list',{matches:[]});
},40);if(typeof ack==='function')ack({});return s},timeout(){return s},connect(){return s},disconnect(){},removeAllListeners(){}};
setTimeout(()=>{fire('connect');fire('session:me',window.__ME)},5);return s};`;

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u.startsWith('/vendor/socket.io/')) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(FAKE_IO); }
  if (u.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(u === '/api/notifications' ? { items: [], unread: 0, dmUnread: 0 } : u === '/api/shell' ? { notifications: { items: [], unread: 0, dmUnread: 0 } } : /^\/api\/tournaments\/t6\/games/.test(u) ? { games: GAMES, pagination: { page: Number((req.url.match(/page=(\d+)/) || [])[1] || 1), totalPages: 3 } } : u.startsWith('/api/tournaments/') ? { games: [], pagination: { page: 1, totalPages: 1 } } : {})); }
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  fs.readFile(f, (err, buf) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(buf); });
});

const SIZES = { 375: [375, 812], 390: [390, 844], 1024: [1024, 768], 1440: [1440, 900] };
const PAGES = [
  ['reg', '/tournament.html?id=t1'],
  ['reg-done', '/tournament.html?id=t1b'],
  ['live', '/tournament.html?id=t2'],
  ['live-swiss', '/tournament.html?id=t4'],
  ['spectator', '/tournament.html?id=t3'],
  ['done', '/tournament.html?id=t6'],
  // Interaction pass: open earlier matches, jump to the standings via its anchor, open games history.
  ['swiss-interact', '/tournament.html?id=t4', async (p) => {
    await p.click('[data-path-more]');
    await p.click('#detail-anchors a[href="#bracket-more"]');
    await p.click('#games-more > summary');
    await p.waitForTimeout(400);
    return p.evaluate(() => ({ expanded: document.getElementById('path-list').classList.contains('is-expanded'),
      olderShown: [...document.querySelectorAll('#path-list li.is-older')].every((li) => li.getBoundingClientRect().height > 0),
      standingsOpen: document.getElementById('bracket-more').open, standingsTop: Math.round(document.getElementById('bracket-more').getBoundingClientRect().top),
      gamesLoaded: !!document.querySelector('#games-container .empty-tournaments, #games-container table') }));
  }],
  // #539 slice 3: open the full bracket (closed for a playing participant) and measure the canvas / pager.
  ...[['bracket-de8', 't2'], ['bracket-de16', 't8'], ['bracket-de16-losers', 't8', ['[data-br-tab="l"]']], ['bracket-de16-zoom', 't8', ['[data-br-tab="l"]', '[data-br-pane="l"] [data-zoom="-1"]', '[data-br-pane="l"] [data-zoom="-1"]']],
    ['bracket-swiss', 't4'], ['around-rr', 't7']].map(([id, t, clicks = []]) => [id, '/tournament.html?id=' + t, async (p) => {
    await p.evaluate(() => { const d = document.getElementById('bracket-more'); if (d) d.open = true; });
    await p.waitForTimeout(300);
    for (const sel of clicks) { const el = await p.$(sel); if (el && await el.isVisible()) { await el.click(); await p.waitForTimeout(150); } }
    await p.evaluate(() => { const a = document.getElementById('around'); if (a) document.getElementById(a.hidden ? 'bracket' : 'around').scrollIntoView(); });
    await p.waitForTimeout(200);
    return p.evaluate(() => {
      const sc = document.getElementById('standings-container');
      if (!sc) return { url: location.href, body: document.body.textContent.slice(0, 200) };
      const vis = (el) => el && el.getBoundingClientRect().width > 0;
      const widest = [...document.querySelectorAll('main *')].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map((el) => el.tagName + '.' + el.className.baseVal + el.className + ':' + Math.round(el.getBoundingClientRect().right));
      const pg = [...document.querySelectorAll('.tm4-pager__btn')].filter(vis);
      const cv = [...document.querySelectorAll('[data-canvas]')].find(vis);
      return { scOverflow: sc.scrollWidth - sc.clientWidth, pagerBtnMin: pg.length ? Math.min(...pg.map((b) => Math.round(b.getBoundingClientRect().height))) : null,
        colsShown: cv ? [...cv.querySelectorAll('.bracket__col')].filter(vis).length : 0, wires: document.querySelectorAll('.tm4-wires path').length,
        zoomTools: vis(document.querySelector('[data-zoom-tools]:not([hidden])')), br: (() => { const b = [...document.querySelectorAll('.tm4-br')].find(vis); if (!b) return null; const c = getComputedStyle(b); const r = b.getBoundingClientRect(); return [c.position, c.width, c.left, c.transform, b.style.width, Math.round(r.left), Math.round(r.right)]; })(), canvasRight: cv ? Math.round(cv.getBoundingClientRect().right) : null,
        widest, around: [...document.querySelectorAll('#around-list li')].map((li) => li.textContent.trim().replace(/\s+/g, ' ')) };
    });
  }]),
  // #541: the three tables in the M4 style (scrolled to the section) + pagination measurements.
  ...[['tables-swiss-done', 't6', 'bracket-more'], ['tables-rr', 't7', 'bracket-more'], ['tables-rr-done', 't9', 'bracket-more'], ['tables-team', 't10', 'bracket-more'], ['tables-games', 't6', 'games-more']]
    .map(([id, t, sec]) => [id, '/tournament.html?id=' + t, async (p) => {
      await p.evaluate((sec) => { const d = document.getElementById(sec); d.hidden = false; d.open = true; d.dispatchEvent(new Event('toggle')); }, sec);
      await p.waitForTimeout(500);
      await p.evaluate((sec) => document.getElementById(sec).scrollIntoView(), sec);
      await p.waitForTimeout(150);
      return p.evaluate(() => {
        const vis = (el) => el.getBoundingClientRect().width > 0;
        const pg = [...document.querySelectorAll('#games-pagination button')].filter(vis);
        const rows = [...document.querySelectorAll('.tm4-games tbody tr')];
        const fills = [...document.querySelectorAll('#standings-container tr')].map((tr) => getComputedStyle(tr).backgroundColor).filter((c) => c !== 'rgba(0, 0, 0, 0)');
        return { pageBtnMin: pg.length ? Math.min(...pg.map((b) => Math.round(b.getBoundingClientRect().height))) : null,
          current: (document.querySelector('#games-pagination [aria-current]') || {}).textContent || null,
          rowDisplay: rows.length ? getComputedStyle(rows[0]).display : null, rowH: rows.length ? Math.round(rows[0].getBoundingClientRect().height) : null,
          replayH: rows.length ? Math.round(rows[0].querySelector('.tm4-games__replay').getBoundingClientRect().height) : null,
          colW: [...document.querySelectorAll('#standings-container thead th')].map((th) => Math.round(th.getBoundingClientRect().width)), rowFills: fills.length, wrapOver: (() => { const w = document.querySelector('#standings-container .cross-table-wrap, #standings-container .team-table-wrap'); return w ? w.scrollWidth - w.clientWidth : null; })(), places: [...document.querySelectorAll('.tm4-place')].map((el) => el.textContent),
          meColor: (() => { const m = document.querySelector('#standings-container tr.is-me .name-cell, #standings-container tr.is-me .cross-table__name-col'); return m ? getComputedStyle(m).color : null; })() };
      });
    }]),
  ['list', '/index.html?tab=tournaments'],
];
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;

server.listen(0, async () => {
  const B = 'http://127.0.0.1:' + server.address().port;
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
  const report = [];
  for (const mode of ['dark', 'light']) for (const [w, [vw, vh]] of Object.entries(SIZES)) for (const [id, url, act] of PAGES) {
    if (only && id !== only) continue;
    const ctx = await b.newContext({ viewport: { width: vw, height: vh }, locale: 'vi-VN', reducedMotion: 'reduce' });
    await ctx.addCookies([{ name: 'gvn_mode', value: mode, url: B }]);
    await ctx.addInitScript(([fx, me, mode]) => {
      window.__FX = fx; window.__ME = me;
      localStorage.setItem('gvn_user', JSON.stringify(me)); localStorage.setItem('gvn_color_mode', mode); localStorage.setItem('gvn_lang', 'vi');
    }, [{ list: AUDIT.list, detail: DETAIL }, ME, mode]);
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()); });
    await p.goto(B + url); await p.waitForTimeout(800);
    const acted = act ? await act(p) : null;
    const m = await p.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden], details:not([open]) > :not(summary)'); };
      const btns = [...document.querySelectorAll('main button, main a.tm4-btn, main summary, main .tm4-chip')].filter(vis);
      const prim = [...document.querySelectorAll('.tm4-btn--primary')].filter(vis).map((el) => ({ t: el.textContent.trim(), y: Math.round(el.getBoundingClientRect().bottom), h: Math.round(el.getBoundingClientRect().height) }));
      const tabbar = document.querySelector('.pl-tabbar, .tabbar, nav[class*="tab"]');
      const wide = [...document.querySelectorAll('main *')].filter((el) => el.getBoundingClientRect().right > innerWidth + 1 && !el.closest('#standings-container, .tm4-anchors, .cross-table-wrap')).length;
      const sc = document.getElementById('standings-container');
      return { hscroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth, wide, standingsFits: !sc || sc.getBoundingClientRect().right <= innerWidth + 1, minBtnH: Math.min(...btns.map((el) => Math.round(el.getBoundingClientRect().height))), primary: prim, firstScreen: innerHeight, docH: document.documentElement.scrollHeight };
    });
    const name = `${id}-${mode}-${w}`;
    await p.screenshot({ path: path.join(OUT, name + '.png'), fullPage: false });
    if (mode === 'dark') await p.screenshot({ path: path.join(OUT, name + '-full.png'), fullPage: true });
    report.push({ name, ...m, acted, errs: errs.slice(0, 3) });
    await ctx.close();
  }
  fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify(report, null, 1));
  console.log(report.map((r) => `${r.name} hs=${r.hscroll} wide=${r.wide} fits=${r.standingsFits} minBtn=${r.minBtnH} docH=${r.docH} prim=${JSON.stringify(r.primary)}${r.acted ? ' acted=' + JSON.stringify(r.acted) : ''} ${r.errs.join(' | ')}`).join('\n'));
  await b.close(); server.close();
});
