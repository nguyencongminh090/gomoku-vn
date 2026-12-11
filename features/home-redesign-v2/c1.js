/* C1 "Sân khấu ván đấu": split hero; the right half is a stage that shows the busiest live game,
 * or, with no live game, today's puzzle on the real board. Below: the four places beyond the board. */
(function () {
  const { S, t, DATA, icon, esc, mini, nav, board, fmt, stroke } = window.HR;
  const vi = S.lang === 'vi';
  const L = {
    hi_in: vi ? 'Chào {name}, vào bàn chứ?' : 'Hi {name}, up for a game?',
    lead_in: vi ? 'Ngồi vào một bàn đang mở, hoặc mở bàn của bạn và mời bạn bè.' : 'Sit down at an open table, or open your own and invite friends.',
    lead_out: vi ? 'Miễn phí, không cần cài đặt. Đánh với người thật ngay trên trình duyệt.' : 'Free, nothing to install. Play real people right in your browser.',
    stage_empty: vi ? 'Chưa có ván nào đang diễn ra. Trong lúc chờ, thử thế cờ hôm nay.' : 'No games live right now. While you wait, try today’s position.',
    beyond: vi ? 'Ngoài bàn cờ' : 'Beyond the board',
    beyond_lead: vi ? 'Luyện thế cờ, lên hạng, dự giải và chơi cùng nhóm của bạn.' : 'Train, climb the ladder, enter events and play with your group.',
    more_learn: vi ? 'Vào Học' : 'Open Learn', more_tour: vi ? 'Xem giải đấu' : 'See tournaments', more_rank: vi ? 'Xem bảng xếp hạng' : 'See rankings', more_clubs: vi ? 'Tìm hội nhóm' : 'Find a club',
    about: vi ? 'Play3CR là gì' : 'About Play3CR',
    guides: vi ? 'Luật chơi' : 'Rules', g_all: vi ? 'Tất cả luật chơi' : 'All rules', g_caro: vi ? 'Luật caro' : 'Caro rules', g_renju: 'Renju', g_wp: vi ? 'Tường và cổng' : 'Walls and portals',
    your_rating: vi ? 'Bạn' : 'You',
  };
  const tr = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);

  document.getElementById('nav').innerHTML = nav();
  const out = S.state === 'out';
  const live = DATA.live;
  const H1 = out ? t('landing_title') : tr(L.hi_in, { name: DATA.user.name });

  const stats = `<ul class="hr-stats c1-stats">
      <li class="hr-stat"><span class="hr-dot" aria-hidden="true"></span><b>${fmt(DATA.stats.online)}</b><span>${t('online')}</span></li>
      <li class="hr-stat"><span class="hr-dot ${DATA.stats.playing ? '' : 'hr-dot--idle'}" aria-hidden="true"></span><b>${fmt(DATA.stats.playing)}</b><span>${t('playing')}</span></li>
    </ul>`;

  const row = (g) => `
    <a class="hr-game c1-row" href="/room?id=${encodeURIComponent(g.roomId)}" aria-label="${esc(g.black)} ${t('vs')} ${esc(g.white)}">
      <span class="c1-row__board">${mini(g.thumb)}</span>
      <span class="c1-game__body">
        <span class="c1-p"><i class="c1-st c1-st--b" aria-hidden="true"></i><span class="hr-name">${esc(g.black)}</span></span>
        <span class="c1-p"><i class="c1-st c1-st--w" aria-hidden="true"></i><span class="hr-name">${esc(g.white)}</span></span>
        <span class="hr-meta"><span>${icon('ph-regular-eye')} ${g.viewers}</span><span>${t('moves', { n: g.moves })}</span></span>
      </span>
    </a>`;
  const game = (g, big) => `
    <a class="hr-game c1-game${big ? ' c1-game--big' : ''}" href="/room?id=${encodeURIComponent(g.roomId)}" aria-label="${esc(g.black)} ${t('vs')} ${esc(g.white)}">
      <span class="c1-game__board">${mini(g.thumb)}</span>
      <span class="c1-game__body">
        <span class="c1-players"><span class="c1-p"><i class="c1-st c1-st--b" aria-hidden="true"></i><span class="hr-name">${esc(g.black)}</span></span>
          <span class="c1-vs">${t('vs')}</span>
          <span class="c1-p"><i class="c1-st c1-st--w" aria-hidden="true"></i><span class="hr-name">${esc(g.white)}</span></span></span>
        <span class="hr-meta"><span>${icon('ph-regular-eye')} ${g.viewers} ${t('viewers')}</span><span>${t('moves', { n: g.moves })}</span></span>
      </span>
    </a>`;

  const stage = live.length ? `
      <section class="c1-stage hr-card hr-rise" style="--i:2" aria-labelledby="c1-live-h">
        <header class="c1-stage__top"><h2 class="c1-h3" id="c1-live-h"><span class="hr-dot c1-pulse" aria-hidden="true"></span>${t('live_title')}</h2>
          <a class="hr-link" href="/#rooms">${t('see_all')}${icon('ph-regular-arrow-right')}</a></header>
        <div class="c1-stage__grid">
          ${game(live[0], true)}
          <div class="c1-stage__side">${live.slice(1).map(row).join('')}
            <a class="c1-more" href="/#rooms">${icon('ph-regular-plus-circle', 'icon c1-more__plus')}<span>${vi ? 'Mở bàn của bạn' : 'Open your own table'}</span>${icon('ph-regular-arrow-right')}</a>
          </div>
        </div>
      </section>` : `
      <section class="c1-stage c1-stage--puzzle hr-card hr-rise" style="--i:2" aria-labelledby="c1-pz-h">
        <div class="c1-pz__board" id="c1-pz"></div>
        <div class="c1-pz__text">
          <p class="c1-pz__empty"><span class="hr-dot hr-dot--idle" aria-hidden="true"></span>${L.stage_empty}</p>
          <h2 class="c1-h3" id="c1-pz-h">${t('puzzle_t')}</h2>
          <p class="c1-pz__q" id="c1-pz-q">${t(S.look === 'paper' ? 'puzzle_q_x' : 'puzzle_q')}</p>
          <a class="hr-link" href="/puzzles">${L.more_learn}${icon('ph-regular-arrow-right')}</a>
        </div>
      </section>`;

  const tile = (key, img, title, desc, body, href, more) => `
    <article class="c1-tile hr-card">
      <img class="hr-spot c1-tile__img" src="/hr2/assets/${img}.webp" width="960" height="640" alt="" loading="lazy" decoding="async">
      <h3 class="c1-tile__t"><a href="${href}">${title}</a></h3>
      <p class="c1-tile__d">${desc}</p>
      <div class="c1-tile__body">${body}</div>
      <a class="hr-link c1-tile__more" href="${href}" tabindex="-1" aria-hidden="true">${more}${icon('ph-regular-arrow-right')}</a>
    </article>`;

  const learnBody = DATA.learn.solved != null
    ? `<p class="c1-kv"><b>${DATA.learn.solved}</b><span>/ ${DATA.learn.total}</span></p><div class="c1-bar" role="img" aria-label="${t('learn_me', { s: DATA.learn.solved, n: DATA.learn.total })}"><i style="width:${(100 * DATA.learn.solved / DATA.learn.total).toFixed(1)}%"></i></div>`
    : `<p class="c1-kv"><b>${DATA.learn.total}</b><span>${vi ? 'bài puzzle' : 'puzzles'}</span></p>`;
  const tourBody = `<ul class="c1-rows">${DATA.tournaments.slice(0, 2).map((x) => `<li><span class="hr-name c1-rows__n">${esc(x.name)}</span>
      <span class="hr-pill ${x.status === 'draft' ? 'hr-pill--brand' : ''}">${x.status === 'draft' ? t('tour_open') : t('tour_run')}</span></li>`).join('')}</ul>`;
  const rankBody = `<ol class="c1-rows c1-rows--rank">${DATA.top.map((p, i) => `<li><span class="c1-rk">${i + 1}</span><span class="hr-name c1-rows__n">${esc(p.name)}</span><b class="c1-num">${p.rating}</b></li>`).join('')}</ol>`;
  const clubBody = `<ul class="c1-rows">${DATA.clubs.map((c) => `<li><span class="c1-crest" style="--cc:${c.color}" aria-hidden="true">${esc(c.name[0])}</span><span class="hr-name c1-rows__n">${esc(c.name)}</span><span class="c1-num c1-num--soft">${c.members}</span></li>`).join('')}</ul>`;

  document.getElementById('main').innerHTML = `
    <section class="c1-hero" aria-labelledby="c1-h1">
      <div class="c1-copy">
        ${out ? `<p class="hr-eyebrow hr-rise" style="--i:0"><span>${t('landing_eyebrow')}</span></p>` : ''}
        <div class="hr-rise" style="--i:0"><h1 class="hr-h1 c1-h1" id="c1-h1">${esc(H1)}</h1>${stroke()}</div>
        <p class="hr-lead hr-rise" style="--i:1">${out ? L.lead_out : L.lead_in}</p>
        <div class="c1-cta hr-rise" style="--i:1">
          <a class="hr-play" href="${window.HR.playHref}" data-guest="${out ? 'asGuest' : ''}">${icon('ph-regular-door-open')}<span>${t('play')}</span></a>
          ${out ? `<a class="hr-tonal" href="/login">${t('signin')}</a>` : ''}
        </div>
        ${out ? `<p class="c1-note hr-rise" style="--i:1">${t('guest_note')}</p>` : ''}
        <div class="hr-rise" style="--i:2">${stats}</div>
      </div>
      ${stage}
    </section>
    <section class="c1-beyond" aria-labelledby="c1-beyond-h">
      <header class="c1-beyond__head"><h2 class="hr-h2" id="c1-beyond-h">${L.beyond}</h2><p class="hr-lead">${L.beyond_lead}</p></header>
      <div class="c1-tiles">
        ${tile('learn', 'learn', t('learn'), t('learn_d'), learnBody, '/puzzles', L.more_learn)}
        ${tile('tour', 'tournaments', t('tour'), t('tour_d'), tourBody, '/tournaments', L.more_tour)}
        ${tile('rank', 'rankings', t('rank'), t('rank_d'), rankBody, '/rankings', L.more_rank)}
        ${tile('clubs', 'clubs', t('clubs'), t('clubs_d'), clubBody, '/clubs', L.more_clubs)}
      </div>
    </section>
    ${out ? `<section class="c1-about" aria-labelledby="c1-about-h"><h2 class="hr-h2" id="c1-about-h">${L.about}</h2><p class="hr-lead">${t('landing_pitch')}</p>
      <nav class="c1-guides" aria-label="${L.guides}"><a class="hr-tonal" href="/rules">${L.g_all}</a><a class="hr-tonal" href="/guides/caro-rules">${L.g_caro}</a><a class="hr-tonal" href="/guides/renju">${L.g_renju}</a><a class="hr-tonal" href="/guides/wall-portal">${L.g_wp}</a></nav></section>` : ''}
  `;

  // Zero live: today's puzzle on the real board (BoardRenderer). Black to move; (8,7) makes four-four.
  if (!live.length) {
    const B = 1, W = 2;
    const stones = [[5, 7, B], [6, 7, B], [7, 7, B], [4, 7, W], [8, 4, B], [8, 5, B], [8, 6, B], [8, 3, W], [9, 6, W], [7, 8, W], [6, 6, W], [10, 8, W], [9, 9, B], [6, 9, W]];
    const host = document.getElementById('c1-pz');
    const q = document.getElementById('c1-pz-q');
    const pz = board(host, { size: 15, stones, last: { x: 10, y: 8 }, onCellClick: (x, y) => {
      if (x === 8 && y === 7) {
        pz.grid[7][8] = B;
        pz.r.setState({ board: pz.grid, lastMove: { x: 8, y: 7 }, winLine: [5, 6, 7, 8].map((xx) => ({ x: xx, y: 7 })), interactive: false });
        q.textContent = t('puzzle_ok'); q.classList.add('is-ok');
      } else { q.textContent = t('puzzle_no'); q.classList.remove('is-ok'); }
    } });
  }
  if (new URLSearchParams(location.search).has('label')) document.body.insertAdjacentHTML('beforeend', '<span class="hr-mocklabel">C1 Sân khấu ván đấu</span>');
})();
