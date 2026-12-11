/* C3 "Năm chương": scroll storytelling. One real board stays pinned on the right and plays a labelled sample game
 * as the visitor scrolls; each chapter on the left is one place on the site. Five chapters, five stones in a row at the end. */
(function () {
  const { S, t, DATA, icon, esc, mini, nav, board, fmt, stroke } = window.HR;
  const vi = S.lang === 'vi';
  const L = {
    hi_in: vi ? 'Chào {name}. Ván tiếp theo của bạn ở đây.' : 'Hi {name}. Your next game starts here.',
    lead_in: vi ? 'Vào phòng đấu người thật, hoặc cuộn xuống xem Play3CR còn có gì.' : 'Play real people in a room, or scroll to see what else Play3CR has.',
    lead_out: vi ? 'Miễn phí, không cần cài đặt. Cuộn xuống: một ván cờ, năm chương.' : 'Free, nothing to install. Scroll down: one game, five chapters.',
    sample: vi ? 'Ván mẫu' : 'Sample game',
    move: vi ? 'Nước {n}' : 'Move {n}',
    scroll: vi ? 'Cuộn để xem tiếp' : 'Scroll to continue',
    end_h: vi ? 'Năm quân liền. Đến lượt bạn.' : 'Five in a row. Your turn.',
    end_p: vi ? 'Ván thật đang chờ trong Phòng.' : 'Real games are waiting in Rooms.',
    open: vi ? 'Mở bàn' : 'Open a table',
    none: vi ? 'Chưa có ván nào đang diễn ra. Mở bàn đầu tiên, người online sẽ thấy ngay.' : 'No games live right now. Open the first table and everyone online will see it.',
    toc: vi ? 'Các chương' : 'Chapters',
    about: vi ? 'Play3CR là gì' : 'About Play3CR',
  };
  const tr = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  document.getElementById('nav').innerHTML = nav();
  const out = S.state === 'out';
  const live = DATA.live;
  const H1 = out ? t('landing_title') : tr(L.hi_in, { name: DATA.user.name });

  // A labelled sample game (not live data): black wins on column F with move 25.
  const GAME = [[7, 7], [8, 8], [6, 6], [5, 5], [8, 6], [6, 8], [7, 6], [9, 6], [5, 6], [4, 6], [7, 5], [7, 8], [7, 4], [7, 3], [6, 5], [8, 5], [5, 4], [8, 7], [6, 4], [4, 4], [8, 4], [9, 4], [6, 3], [6, 7], [6, 2]];
  // Paper look draws X/O, so the copy names the sides X and O there (black = X, white = O).
  const side = (str) => S.look === 'paper' ? str.replace(/Đen|Black/g, 'X').replace(/Trắng|White/g, 'O') : str;
  const CH = [
    { id: 'play', n: 5, k: vi ? 'Chương 1' : 'Chapter 1', title: vi ? 'Ngồi vào bàn' : 'Take a seat', note: vi ? 'Đen mở ở trung tâm. Ván nào cũng bắt đầu như vậy.' : 'Black opens in the centre. Every game starts like this.' },
    { id: 'learn', n: 13, k: vi ? 'Chương 2' : 'Chapter 2', title: vi ? 'Đọc thế cờ' : 'Read the board', note: vi ? 'Đen dựng bốn quân, Trắng buộc phải chặn. Đây là thứ puzzle dạy bạn.' : 'Black builds a four and White must block. Puzzles teach exactly this.' },
    { id: 'rank', n: 17, k: vi ? 'Chương 3' : 'Chapter 3', title: vi ? 'Lên hạng' : 'Climb the ladder', note: vi ? 'Mỗi ván xếp hạng thắng hay thua đều đổi điểm Elo.' : 'Every rated game, won or lost, moves your Elo.' },
    { id: 'tour', n: 21, k: vi ? 'Chương 4' : 'Chapter 4', title: vi ? 'Vào giải' : 'Enter an event', note: vi ? 'Đen ép liên tục. Ở giải đấu, từng nước đều có giá.' : 'Black keeps the pressure on. In a tournament every move counts.' },
    { id: 'clubs', n: 24, k: vi ? 'Chương 5' : 'Chapter 5', title: vi ? 'Có hội có bạn' : 'Find your people', note: vi ? 'Một nước nữa là thắng. Hội nhóm là nơi bạn luyện những thế này.' : 'One move from the win. Clubs are where you drill positions like this.' },
  ];

  const liveRows = live.length
    ? `<ul class="c3-rows c3-rows--live">${live.map((g) => `<li><a class="hr-game c3-g" href="/room?id=${encodeURIComponent(g.roomId)}" aria-label="${esc(g.black)} ${t('vs')} ${esc(g.white)}">
        <span class="c3-g__b">${mini(g.thumb)}</span><span class="c3-g__t"><span class="hr-name c3-g__n">${esc(g.black)}</span><span class="c3-vs">${t('vs')}</span><span class="hr-name c3-g__n">${esc(g.white)}</span></span>
        <span class="hr-meta c3-g__m"><span>${icon('ph-regular-eye')} ${g.viewers}</span><span>${t('moves', { n: g.moves })}</span></span></a></li>`).join('')}</ul>`
    : `<p class="c3-none">${L.none}</p>`;
  const bodies = {
    play: `${liveRows}<a class="hr-link" href="/#rooms">${live.length ? t('see_all') : L.open}${icon('ph-regular-arrow-right')}</a>`,
    learn: `<p class="c3-big"><b>${DATA.learn.solved != null ? DATA.learn.solved : DATA.learn.total}</b><span>${DATA.learn.solved != null ? `/ ${DATA.learn.total} ${vi ? 'bài đã giải' : 'solved'}` : (vi ? 'bài puzzle đang chờ bạn' : 'puzzles waiting for you')}</span></p>
      <a class="hr-link" href="/puzzles">${vi ? 'Vào Học' : 'Open Learn'}${icon('ph-regular-arrow-right')}</a>`,
    rank: `<ol class="c3-rows">${DATA.top.map((p, i) => `<li><span class="c3-rk">${i + 1}</span><span class="hr-name c3-rows__n">${esc(p.name)}</span><b class="c3-num">${p.rating}</b></li>`).join('')}
      ${DATA.user ? `<li class="c3-me"><span class="c3-rk">${vi ? 'Bạn' : 'You'}</span><span class="hr-name c3-rows__n">${esc(DATA.user.name)}</span><b class="c3-num">${DATA.user.rating}</b></li>` : ''}</ol>
      <a class="hr-link" href="/rankings">${vi ? 'Xem bảng xếp hạng' : 'See rankings'}${icon('ph-regular-arrow-right')}</a>`,
    tour: `<ul class="c3-rows">${DATA.tournaments.map((x) => `<li><span class="hr-name c3-rows__n">${esc(x.name)}</span><span class="hr-pill ${x.status === 'draft' ? 'hr-pill--brand' : ''}">${x.status === 'draft' ? t('tour_open') : t('tour_run')}</span></li>`).join('')}</ul>
      <a class="hr-link" href="/tournaments">${vi ? 'Xem giải đấu' : 'See tournaments'}${icon('ph-regular-arrow-right')}</a>`,
    clubs: `<ul class="c3-rows">${DATA.clubs.map((c) => `<li><span class="c3-crest" style="--cc:${c.color}" aria-hidden="true">${esc(c.name[0])}</span><span class="hr-name c3-rows__n">${esc(c.name)}</span><span class="c3-soft">${t('members', { n: c.members })}</span></li>`).join('')}</ul>
      <a class="hr-link" href="/clubs">${vi ? 'Tìm hội nhóm' : 'Find a club'}${icon('ph-regular-arrow-right')}</a>`,
  };
  const heads = { play: t('nav_rooms'), learn: t('learn'), rank: t('rank'), tour: t('tour'), clubs: t('clubs') };

  document.getElementById('main').innerHTML = `
    <div class="c3-layout">
      <div class="c3-flow">
        <section class="c3-hero" aria-labelledby="c3-h1">
          ${out ? `<p class="hr-eyebrow hr-rise" style="--i:0"><span>${t('landing_eyebrow')}</span></p>` : ''}
          <div class="hr-rise" style="--i:0"><h1 class="hr-h1 c3-h1" id="c3-h1">${esc(H1)}</h1>${stroke()}</div>
          <p class="hr-lead hr-rise" style="--i:1">${out ? L.lead_out : L.lead_in}</p>
          <div class="c3-cta hr-rise" style="--i:1"><a class="hr-play" href="${window.HR.playHref}">${icon('ph-regular-door-open')}<span>${t('play')}</span></a>
            ${out ? `<a class="hr-tonal" href="/login">${t('signin')}</a>` : ''}</div>
          <ul class="hr-stats hr-rise" style="--i:2">
            <li class="hr-stat"><span class="hr-dot" aria-hidden="true"></span><b>${fmt(DATA.stats.online)}</b><span>${t('online')}</span></li>
            <li class="hr-stat"><span class="hr-dot ${DATA.stats.playing ? '' : 'hr-dot--idle'}" aria-hidden="true"></span><b>${fmt(DATA.stats.playing)}</b><span>${t('playing')}</span></li>
          </ul>
          <nav class="c3-toc hr-rise" style="--i:3" aria-label="${L.toc}">${CH.map((c, i) => `<a href="#c3-${c.id}"><span class="c3-toc__dot c3-toc__dot--${i % 2 ? 'w' : 'b'}" aria-hidden="true"></span>${heads[c.id]}</a>`).join('')}</nav>
        </section>
        ${CH.map((c) => `<section class="c3-ch" id="c3-${c.id}" data-n="${c.n}" aria-labelledby="c3-${c.id}-h">
          <p class="c3-ch__k">${c.k}<span class="c3-ch__place">${heads[c.id]}</span></p>
          <h2 class="hr-h2 c3-ch__t" id="c3-${c.id}-h">${c.title}</h2>
          <p class="c3-ch__note">${side(c.note)}</p>
          <div class="c3-ch__body">${bodies[c.id]}</div>
        </section>`).join('')}
        <section class="c3-end" id="c3-end" data-n="25" aria-labelledby="c3-end-h">
          <h2 class="hr-h2" id="c3-end-h">${L.end_h}</h2>
          <p class="hr-lead">${L.end_p}</p>
          <a class="hr-play c3-end__go" href="${window.HR.playHref}">${icon('ph-regular-door-open')}<span>${t('play')}</span></a>
        </section>
        ${out ? `<section class="c3-about" aria-labelledby="c3-about-h"><h2 class="hr-h2" id="c3-about-h">${L.about}</h2><p class="hr-lead">${t('landing_pitch')}</p></section>` : ''}
      </div>
      <aside class="c3-stage" aria-label="${L.sample}">
        <div class="c3-stage__card">
          <p class="c3-stage__cap"><span class="hr-pill">${L.sample}</span><span id="c3-move" class="c3-stage__move"></span></p>
          <div class="c3-stage__board" id="c3-board"></div>
          <div class="c3-stage__foot">
            <p class="c3-stage__hint" id="c3-hint">${L.scroll}${icon('ph-regular-arrow-down')}</p>
            <a class="hr-play c3-stage__go" id="c3-go" href="${window.HR.playHref}" hidden>${icon('ph-regular-door-open')}<span>${t('play')}</span></a>
          </div>
        </div>
      </aside>
    </div>
  `;

  const n = 15;
  const B = board(document.getElementById('c3-board'), { size: n, stones: [] });
  const moveEl = document.getElementById('c3-move');
  let shown = -1;
  function show(k) {
    if (k === shown) return;
    shown = k;
    const grid = Array.from({ length: n }, () => Array(n).fill(0));
    GAME.slice(0, k).forEach(([x, y], i) => { grid[y][x] = i % 2 ? 2 : 1; });
    const last = k ? { x: GAME[k - 1][0], y: GAME[k - 1][1] } : null;
    const win = k >= 25 ? [2, 3, 4, 5, 6].map((y) => ({ x: 6, y })) : null;
    B.r.setState({ board: grid, lastMove: last, winLine: win });
    moveEl.textContent = tr(L.move, { n: k });
  }
  // Keep the primary action on screen: once the hero's Vào chơi scrolls away, the board card offers it,
  // until the closing Vào chơi comes into view (one filled button per screen).
  const go = document.getElementById('c3-go'), hint = document.getElementById('c3-hint');
  const seen = new Map();
  const vis = new IntersectionObserver((es) => {
    es.forEach((e) => seen.set(e.target, e.isIntersecting));
    const show = ![...seen.values()].some(Boolean);
    go.hidden = !show; hint.hidden = show || shown >= 25;
  });
  document.querySelectorAll('.c3-hero .hr-play, .c3-end .hr-play').forEach((el) => { seen.set(el, true); vis.observe(el); });
  show(3);
  // The chapter whose top crosses 45% of the viewport sets the position. A stepped state change, no tween:
  // nothing to reduce under reduced motion (the stones appear, they never move).
  const marks = [...document.querySelectorAll('.c3-ch, .c3-end')];
  const io = new IntersectionObserver(() => {
    const y = innerHeight * 0.45;
    let k = 3;
    for (const m of marks) if (m.getBoundingClientRect().top < y) k = Number(m.dataset.n);
    show(k);
  }, { rootMargin: '0px 0px -55% 0px', threshold: [0, 1] });
  marks.forEach((m) => io.observe(m));
  addEventListener('scroll', () => { const y = innerHeight * 0.45; let k = 3; for (const m of marks) if (m.getBoundingClientRect().top < y) k = Number(m.dataset.n); show(k); }, { passive: true });
  if (new URLSearchParams(location.search).has('label')) document.body.insertAdjacentHTML('beforeend', '<span class="hr-mocklabel">C3 Năm chương</span>');
})();
