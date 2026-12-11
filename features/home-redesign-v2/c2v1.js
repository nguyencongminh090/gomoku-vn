/* C2 "Thử một nước": the hero is a real, playable board (BoardRenderer) against a tiny local bot.
 * The board is a demo next to normal UI, not the navigation (unlike m7). After a few moves the page
 * leads the eye to Vào chơi. Below: live games, then a path of stones through Học, Xếp hạng, Giải đấu, Hội nhóm. */
(function () {
  const { S, t, DATA, icon, esc, mini, nav, board, fmt, stroke, reduced } = window.HR;
  const vi = S.lang === 'vi';
  const L = {
    hi_in: vi ? 'Chào {name}, thử một nước?' : 'Hi {name}, try a move?',
    lead_in: vi ? 'Khởi động với máy ngay tại đây, rồi vào phòng đấu người thật.' : 'Warm up against the computer right here, then play real people in a room.',
    lead_out: vi ? 'Miễn phí, không cần cài đặt. Thử một nước ngay trên bàn này.' : 'Free, nothing to install. Try a move on this board.',
    demo: vi ? 'Ván thử với máy' : 'Practice game',
    you: vi ? 'Bạn cầm quân đi trước. Chạm vào một giao điểm.' : 'You move first. Tap any point.',
    you_x: vi ? 'Bạn cầm X, đi trước. Chạm vào một ô.' : 'You play X and move first. Tap any cell.',
    think: vi ? 'Máy đang nghĩ…' : 'Thinking…',
    your: vi ? 'Đến lượt bạn.' : 'Your move.',
    nudge: vi ? 'Khá lắm. Người thật khó hơn nhiều: thử ở Phòng.' : 'Nice. Real people are tougher: try a room.',
    win: vi ? 'Bạn thắng! Giờ thử với người thật.' : 'You win! Now try real people.',
    lose: vi ? 'Máy thắng ván này. Người thật thì sao?' : 'The computer won this one. How about real people?',
    again: vi ? 'Ván mới' : 'New game',
    live_none: vi ? 'Chưa có ván nào đang diễn ra. Mở bàn đầu tiên, người online sẽ thấy ngay.' : 'No games live right now. Open the first table and everyone online will see it.',
    open: vi ? 'Mở bàn' : 'Open a table',
    path_h: vi ? 'Sau ván đầu tiên' : 'After your first game',
    path_lead: vi ? 'Mỗi bước là một nơi trên Play3CR.' : 'Every step is a place on Play3CR.',
    go_learn: vi ? 'Vào Học' : 'Open Learn', go_rank: vi ? 'Xem bảng xếp hạng' : 'See rankings', go_tour: vi ? 'Xem giải đấu' : 'See tournaments', go_clubs: vi ? 'Tìm hội nhóm' : 'Find a club',
    s_learn: vi ? 'Luyện mắt' : 'Train your eye', s_rank: vi ? 'Có hạng' : 'Get a rating', s_tour: vi ? 'Vào giải' : 'Enter an event', s_clubs: vi ? 'Có hội' : 'Find your people',
    about: vi ? 'Play3CR là gì' : 'About Play3CR',
    g_all: vi ? 'Tất cả luật chơi' : 'All rules', g_caro: vi ? 'Luật caro' : 'Caro rules', g_wp: vi ? 'Tường và cổng' : 'Walls and portals',
  };
  const tr = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  document.getElementById('nav').innerHTML = nav();
  const out = S.state === 'out';
  const live = DATA.live;
  const H1 = out ? t('landing_title') : tr(L.hi_in, { name: DATA.user.name });

  const liveStrip = live.length
    ? `<ul class="c2-live__list">${live.map((g) => `<li><a class="hr-game c2-g" href="/room?id=${encodeURIComponent(g.roomId)}" aria-label="${esc(g.black)} ${t('vs')} ${esc(g.white)}">
        <span class="c2-g__b">${mini(g.thumb)}</span>
        <span class="c2-g__t"><span class="c2-g__p"><i class="c2-st c2-st--b" aria-hidden="true"></i><span class="hr-name c2-g__n">${esc(g.black)}</span></span><span class="c2-g__p"><i class="c2-st c2-st--w" aria-hidden="true"></i><span class="hr-name c2-g__n">${esc(g.white)}</span></span>
        <span class="hr-meta"><span>${icon('ph-regular-eye')} ${g.viewers}</span><span>${t('moves', { n: g.moves })}</span></span></span></a></li>`).join('')}</ul>`
    : `<p class="c2-live__none"><span>${L.live_none}</span><a class="hr-link" href="/#rooms">${L.open}${icon('ph-regular-arrow-right')}</a></p>`;

  const step = (n, img, kicker, title, desc, body, href, more) => `
    <li class="c2-step c2-step--${n % 2 ? 'l' : 'r'}">
      <span class="c2-step__stone c2-step__stone--${n % 2 ? 'b' : 'w'}" aria-hidden="true">${n}</span>
      <img class="hr-spot c2-step__img" src="/hr2/assets/${img}.webp" width="960" height="640" alt="" loading="lazy" decoding="async">
      <div class="c2-step__text">
        <p class="c2-step__k">${kicker}</p>
        <h3 class="c2-step__t">${title}</h3>
        <p class="c2-step__d">${desc}</p>
        <div class="c2-step__body">${body}</div>
        <a class="hr-link" href="${href}">${more}${icon('ph-regular-arrow-right')}</a>
      </div>
    </li>`;
  const learnBody = DATA.learn.solved != null
    ? `<p class="c2-big"><b>${DATA.learn.solved}</b><span>/ ${DATA.learn.total} ${vi ? 'bài đã giải' : 'solved'}</span></p>`
    : `<p class="c2-big"><b>${DATA.learn.total}</b><span>${vi ? 'bài puzzle' : 'puzzles'}</span></p>`;
  const rankBody = `<ol class="c2-rows">${DATA.top.map((p, i) => `<li><span class="c2-rk">${i + 1}</span><span class="hr-name">${esc(p.name)}</span><b>${p.rating}</b></li>`).join('')}
      ${DATA.user ? `<li class="c2-rows__me"><span class="c2-rk">${vi ? 'Bạn' : 'You'}</span><span class="hr-name">${esc(DATA.user.name)}</span><b>${DATA.user.rating}</b></li>` : ''}</ol>`;
  const tourBody = `<ul class="c2-rows">${DATA.tournaments.map((x) => `<li><span class="hr-name">${esc(x.name)}</span><span class="hr-pill ${x.status === 'draft' ? 'hr-pill--brand' : ''}">${x.status === 'draft' ? t('tour_open') : t('tour_run')}</span></li>`).join('')}</ul>`;
  const clubBody = `<ul class="c2-rows">${DATA.clubs.map((c) => `<li><span class="c2-crest" style="--cc:${c.color}" aria-hidden="true">${esc(c.name[0])}</span><span class="hr-name">${esc(c.name)}</span><span class="c2-soft">${t('members', { n: c.members })}</span></li>`).join('')}</ul>`;

  document.getElementById('main').innerHTML = `
    <section class="c2-hero" aria-labelledby="c2-h1">
      <div class="c2-copy">
        ${out ? `<p class="hr-eyebrow hr-rise" style="--i:0"><span>${t('landing_eyebrow')}</span></p>` : ''}
        <div class="hr-rise" style="--i:0"><h1 class="hr-h1 c2-h1" id="c2-h1">${esc(H1)}</h1>${stroke()}</div>
        <p class="hr-lead hr-rise" style="--i:1">${out ? L.lead_out : L.lead_in}</p>
        <div class="c2-cta hr-rise" style="--i:1">
          <a class="hr-play" id="c2-play" href="${window.HR.playHref}">${icon('ph-regular-door-open')}<span>${t('play')}</span></a>
          ${out ? `<a class="hr-tonal" href="/login">${t('signin')}</a>` : ''}
        </div>
        <ul class="hr-stats hr-rise" style="--i:2">
          <li class="hr-stat"><span class="hr-dot" aria-hidden="true"></span><b>${fmt(DATA.stats.online)}</b><span>${t('online')}</span></li>
          <li class="hr-stat"><span class="hr-dot ${DATA.stats.playing ? '' : 'hr-dot--idle'}" aria-hidden="true"></span><b>${fmt(DATA.stats.playing)}</b><span>${t('playing')}</span></li>
        </ul>
      </div>
      <div class="c2-demo hr-rise" style="--i:1" aria-labelledby="c2-demo-h">
        <div class="c2-demo__bar">
          <h2 class="c2-demo__h" id="c2-demo-h">${L.demo}</h2>
          <p class="c2-demo__msg" id="c2-msg" aria-live="polite">${S.look === 'paper' ? L.you_x : L.you}</p>
          <button type="button" class="hr-tonal c2-again" id="c2-again">${icon('ph-regular-arrow-counter-clockwise')}<span>${L.again}</span></button>
        </div>
        <div class="c2-demo__board" id="c2-board"><span class="c2-hint" id="c2-hint" aria-hidden="true"></span></div>
      </div>
    </section>
    <section class="c2-live" aria-labelledby="c2-live-h">
      <header class="c2-live__head"><h2 class="c2-h3" id="c2-live-h"><span class="hr-dot ${live.length ? '' : 'hr-dot--idle'}" aria-hidden="true"></span>${t('live_title')}</h2>
        ${live.length ? `<a class="hr-link" href="/#rooms">${t('see_all')}${icon('ph-regular-arrow-right')}</a>` : ''}</header>
      ${liveStrip}
    </section>
    <section class="c2-path" aria-labelledby="c2-path-h">
      <header class="c2-path__head"><h2 class="hr-h2" id="c2-path-h">${L.path_h}</h2><p class="hr-lead">${L.path_lead}</p></header>
      <div class="c2-steps__wrap">
      <svg class="c2-steps__line" viewBox="0 0 20 1000" preserveAspectRatio="none" aria-hidden="true"><path d="M10 0 C 2 120, 18 240, 10 360 S 2 600, 10 720 S 18 900, 10 1000"/></svg>
      <ol class="c2-steps">
        ${step(1, 'learn', L.s_learn, t('learn'), t('learn_d'), learnBody, '/puzzles', L.go_learn)}
        ${step(2, 'rankings', L.s_rank, t('rank'), t('rank_d'), rankBody, '/rankings', L.go_rank)}
        ${step(3, 'tournaments', L.s_tour, t('tour'), t('tour_d'), tourBody, '/tournaments', L.go_tour)}
        ${step(4, 'clubs', L.s_clubs, t('clubs'), t('clubs_d'), clubBody, '/clubs', L.go_clubs)}
      </ol></div>
    </section>
    ${out ? `<section class="c2-about" aria-labelledby="c2-about-h"><h2 class="hr-h2" id="c2-about-h">${L.about}</h2><p class="hr-lead">${t('landing_pitch')}</p>
      <nav class="c2-guides" aria-label="${vi ? 'Luật chơi' : 'Rules'}"><a class="hr-tonal" href="/rules">${L.g_all}</a><a class="hr-tonal" href="/guides/caro-rules">${L.g_caro}</a><a class="hr-tonal" href="/guides/renju">Renju</a><a class="hr-tonal" href="/guides/wall-portal">${L.g_wp}</a></nav></section>` : ''}
  `;

  // ── The practice game: you = 1 (black / X), bot = 2. Freestyle, five or more wins. ──
  const N = 15, YOU = 1, BOT = 2;
  const msg = document.getElementById('c2-msg');
  const play = document.getElementById('c2-play');
  let g, over, moves;
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
  const at = (x, y) => (x >= 0 && y >= 0 && x < N && y < N ? g.grid[y][x] : -1);
  function line(x, y, c, dx, dy) {
    let n = 1, open = 0;
    let i = 1; while (at(x + dx * i, y + dy * i) === c) { n++; i++; } if (at(x + dx * i, y + dy * i) === 0) open++;
    i = 1; while (at(x - dx * i, y - dy * i) === c) { n++; i++; } if (at(x - dx * i, y - dy * i) === 0) open++;
    return { n, open };
  }
  const W = (n, open) => (n >= 5 ? 1e6 : open === 0 ? 0 : n === 4 ? (open === 2 ? 5e4 : 4e3) : n === 3 ? (open === 2 ? 3e3 : 300) : n === 2 ? (open === 2 ? 120 : 20) : 4);
  const score = (x, y, c) => DIRS.reduce((s, [dx, dy]) => { const l = line(x, y, c, dx, dy); return s + W(l.n, l.open); }, 0);
  const wins = (x, y, c) => DIRS.some(([dx, dy]) => line(x, y, c, dx, dy).n >= 5);
  function winLine(x, y, c) {
    for (const [dx, dy] of DIRS) {
      if (line(x, y, c, dx, dy).n < 5) continue;
      const cells = [{ x, y }];
      for (let i = 1; at(x + dx * i, y + dy * i) === c; i++) cells.push({ x: x + dx * i, y: y + dy * i });
      for (let i = 1; at(x - dx * i, y - dy * i) === c; i++) cells.push({ x: x - dx * i, y: y - dy * i });
      return cells;
    }
    return null;
  }
  function botMove(still) {
    let best = null, bs = -1;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (g.grid[y][x]) continue;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) if (at(x + dx, y + dy) > 0) { near = true; break; }
      if (!near) continue;
      const s = score(x, y, BOT) * 1.1 + score(x, y, YOU) + (still ? 0 : Math.random() * 6);
      if (s > bs) { bs = s; best = { x, y }; }
    }
    return best || { x: 7, y: 7 };
  }
  function place(x, y, c) {
    g.grid[y][x] = c; moves++;
    const wl = wins(x, y, c) ? winLine(x, y, c) : null;
    g.r.setState({ board: g.grid, lastMove: { x, y }, winLine: wl, isMyTurn: !wl && c === BOT, interactive: !wl });
    return wl;
  }
  function nudge(text) {
    msg.textContent = text;
    if (!reduced()) { play.classList.remove('is-nudge'); void play.offsetWidth; play.classList.add('is-nudge'); }
  }
  function onCell(x, y) {
    if (over || g.grid[y][x]) return;
    document.getElementById('c2-hint')?.remove();
    if (place(x, y, YOU)) { over = true; nudge(L.win); return; }
    g.r.setState({ isMyTurn: false });
    msg.textContent = L.think;
    setTimeout(() => {
      const m = botMove();
      if (place(m.x, m.y, BOT)) { over = true; nudge(L.lose); return; }
      if (moves === 8) nudge(L.nudge); else if (moves < 8) msg.textContent = L.your;
    }, reduced() ? 0 : 380);
  }
  function reset() {
    const host = document.getElementById('c2-board');
    host.textContent = '';
    host.insertAdjacentHTML('beforeend', '<span class="c2-hint" id="c2-hint" aria-hidden="true"></span>');
    over = false; moves = 0;
    g = board(host, { size: N, stones: [], onCellClick: onCell });
    msg.textContent = S.look === 'paper' ? L.you_x : L.you;
  }
  document.getElementById('c2-again').addEventListener('click', reset);
  reset();
  // Shots: ?moves=k plays k scripted moves so the screenshot shows a game in progress.
  const k = Number(new URLSearchParams(location.search).get('moves') || 0);
  const script = [[7, 7], [6, 8], [8, 6], [9, 5]];
  if (k) document.getElementById('c2-hint')?.remove();
  for (let i = 0; i < k && i < script.length; i++) { const [x, y] = script[i]; place(x, y, YOU); const m = botMove(true); place(m.x, m.y, BOT); }
  if (k) { msg.textContent = L.your; g.r.setState({ isMyTurn: true }); }
  if (new URLSearchParams(location.search).has('label')) document.body.insertAdjacentHTML('beforeend', '<span class="hr-mocklabel">C2 Thử một nước</span>');
})();
