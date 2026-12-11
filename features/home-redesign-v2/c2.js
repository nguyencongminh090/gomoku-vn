/* C2 round 2 "Thử một nước → slides": four viewport-tall slides.
 *   1. Copy + Vào chơi left; a CSS-3D wooden slab (the real BoardRenderer SVG on its face) replaying a sample game.
 *   2. Đang diễn ra: on scroll the slab flattens, shrinks and flies into the first live card (FLIP), then crossfades
 *      into that card's real thumbnail. Zero live games: it lands in an empty "Mở bàn" slot instead.
 *   3. Năm quân liền: Học, Xếp hạng, Giải đấu, Hội nhóm are stones 1-4 on one line; stone 5 is Vào chơi.
 *   4. About (signed out only, crawlable intro).
 * URL extras: ?frame=k freezes the replay at move k (deterministic shots), ?morph=0 turns the fly-in off.
 * No WebGL: 3D is CSS transforms on the real SVG board. Reduced motion: no replay, no tilt, no morph, no drops. */
(function () {
  const { S, t, DATA, icon, esc, mini, nav, board, fmt, stroke, reduced } = window.HR;
  const vi = S.lang === 'vi';
  const Q = new URLSearchParams(location.search);
  const L = {
    hi_in: vi ? '{name} ơi, làm một ván nhé?' : 'Up for a game, {name}?', // Codex B1
    lead_in: vi ? 'Ghé Phòng xem hôm nay có ai muốn đánh cùng bạn.' : "Drop by Rooms and see who's up for a game today.", // Codex C1, 'phòng chờ' → Phòng
    lead_out: vi ? 'Có vài phút rảnh? Ghé vào làm một ván, miễn phí và chẳng cần cài gì.' : "Got a few minutes? Drop in for a game. It's free, nothing to install.", // Codex A2 + A1
    sample: vi ? 'Ván mẫu' : 'Sample game',
    move: vi ? 'Nước {n}' : 'Move {n}',
    board_alt: vi ? 'Bàn cờ gỗ phát lại một ván mẫu' : 'A wooden board replaying a sample game',
    scroll: vi ? 'Cuộn xuống' : 'Scroll',
    live_lead: vi ? 'Những bàn đang đánh lúc này. Vào xem, hoặc ngồi bàn bên cạnh.' : 'Tables in play right now. Watch one, or sit at the next table.',
    slot_t: vi ? 'Bàn đang trống' : 'An empty table',
    slot_d: vi ? 'Chưa có ván nào đang diễn ra. Mở bàn đầu tiên, người online sẽ thấy ngay.' : 'No games live right now. Open the first table and everyone online will see it.',
    open: vi ? 'Mở bàn' : 'Open a table',
    five_h: vi ? 'Còn một nước nữa' : 'One move to go',
    five_lead: vi ? 'Bốn quân đã có sẵn trên Play3CR. Quân thứ năm là của bạn.' : 'Four stones are already on Play3CR. The fifth one is yours.',
    five_t: vi ? 'Nước của bạn' : 'Your move',
    five_d: vi ? 'Ván thật đầu tiên, ngay trong Phòng.' : 'Your first real game, right in Rooms.',
    go_learn: vi ? 'Vào Học' : 'Open Learn', go_rank: vi ? 'Xem bảng xếp hạng' : 'See rankings', go_tour: vi ? 'Xem giải đấu' : 'See tournaments', go_clubs: vi ? 'Tìm hội nhóm' : 'Find a club',
    about: vi ? 'Play3CR là gì' : 'About Play3CR',
    g_all: vi ? 'Tất cả luật chơi' : 'All rules', g_caro: vi ? 'Luật caro' : 'Caro rules', g_wp: vi ? 'Tường và cổng' : 'Walls and portals',
  };
  const tr = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  document.getElementById('nav').innerHTML = nav();
  const out = S.state === 'out';
  const live = DATA.live;
  const H1 = out ? t('landing_title') : tr(L.hi_in, { name: DATA.user.name });
  const RM = reduced();

  const card = (g) => `<li><a class="hr-game c2-g" href="/room?id=${encodeURIComponent(g.roomId)}" aria-label="${esc(g.black)} ${t('vs')} ${esc(g.white)}">
      <span class="c2-g__b">${mini(g.thumb)}</span>
      <span class="c2-g__t"><span class="c2-g__p"><i class="c2-st c2-st--b" aria-hidden="true"></i><span class="hr-name c2-g__n">${esc(g.black)}</span></span><span class="c2-g__p"><i class="c2-st c2-st--w" aria-hidden="true"></i><span class="hr-name c2-g__n">${esc(g.white)}</span></span>
      <span class="hr-meta"><span>${icon('ph-regular-eye')} ${g.viewers}</span><span>${t('moves', { n: g.moves })}</span></span></span></a></li>`;
  const EMPTY = { x: 0, y: 0, cols: 9, rows: 7, cells: '.'.repeat(63), last: -1 };
  const liveBody = live.length
    ? `<ul class="c2-live__list">${live.map(card).join('')}</ul>`
    : `<div class="c2-slot"><span class="c2-g__b">${mini(EMPTY)}</span><div class="c2-slot__t"><h3 class="c2-slot__h">${L.slot_t}</h3><p>${L.slot_d}</p><a class="hr-link" href="/#rooms">${L.open}${icon('ph-regular-arrow-right')}</a></div></div>`;

  const teaser = {
    learn: DATA.learn.solved != null ? `<b>${DATA.learn.solved}</b><span>/ ${DATA.learn.total} ${vi ? 'bài đã giải' : 'solved'}</span>` : `<b>${DATA.learn.total}</b><span>${vi ? 'bài puzzle' : 'puzzles'}</span>`,
    rank: DATA.user ? `<b>${DATA.user.rating}</b><span>${vi ? 'điểm Elo của bạn' : 'your Elo'}</span>` : `<b>${DATA.top[0].rating}</b><span>${vi ? 'Elo cao nhất' : 'top Elo'}</span>`,
    tour: `<b>${DATA.tournaments.filter((x) => x.status === 'draft').length}</b><span>${vi ? 'giải đang mở đăng ký' : 'open for entry'}</span>`,
    clubs: `<b>${DATA.clubs.length}</b><span>${vi ? 'hội đang hoạt động' : 'active clubs'}</span>`,
  };
  const stone = (n, img, title, desc, key, href, more) => `
    <li class="c2-five__col" style="--k:${n - 1}">
      <span class="c2-five__stone" aria-hidden="true">${n}</span>
      <img class="hr-spot c2-five__img" src="/hr2/assets/${img}.webp" width="960" height="640" alt="" loading="lazy" decoding="async">
      <h3 class="c2-five__t">${title}</h3>
      <p class="c2-five__d">${desc}</p>
      <p class="c2-five__n">${teaser[key]}</p>
      <a class="hr-link" href="${href}">${more}${icon('ph-regular-arrow-right')}</a>
    </li>`;

  document.getElementById('main').innerHTML = `
    <section class="c2-s c2-s1" data-slide="1" aria-labelledby="c2-h1">
      <div class="c2-copy">
        ${out ? `<p class="hr-eyebrow hr-rise" style="--i:0"><span>${t('landing_eyebrow')}</span></p>` : ''}
        <div class="hr-rise" style="--i:0"><h1 class="hr-h1 c2-h1" id="c2-h1">${esc(H1)}</h1>${stroke()}</div>
        <p class="hr-lead hr-rise" style="--i:1">${out ? L.lead_out : L.lead_in}</p>
        <div class="c2-cta hr-rise" style="--i:1"><a class="hr-play" id="c2-play" href="${window.HR.playHref}">${icon('ph-regular-door-open')}<span>${t('play')}</span></a></div>
        <ul class="hr-stats hr-rise" style="--i:2">
          <li class="hr-stat"><span class="hr-dot" aria-hidden="true"></span><b>${fmt(DATA.stats.online)}</b><span>${t('online')}</span></li>
          ${DATA.stats.playing ? `<li class="hr-stat"><span class="hr-dot" aria-hidden="true"></span><b>${fmt(DATA.stats.playing)}</b><span>${t('playing')}</span></li>` : ''}
        </ul>
      </div>
      <figure class="c2-stage hr-rise" style="--i:1" id="c2-stage" role="img" aria-label="${L.board_alt}">
        <div class="c2-fly" id="c2-fly">
          <div class="c2-tilt" id="c2-tilt">
            <span class="c2-slab c2-slab--front" aria-hidden="true"></span><span class="c2-slab c2-slab--right" aria-hidden="true"></span>
            <div class="c2-face" id="c2-face"></div>
          </div>
        </div>
        <figcaption class="c2-cap" aria-hidden="true"><span class="hr-pill">${L.sample}</span><span id="c2-mv"></span></figcaption>
      </figure>
      <a class="c2-cue" href="#c2-s2">${L.scroll}${icon('ph-regular-arrow-down')}</a>
    </section>

    <section class="c2-s c2-s2" id="c2-s2" data-slide="2" aria-labelledby="c2-live-h">
      <header class="c2-s__head">
        <div><h2 class="hr-h2 c2-live__h" id="c2-live-h"><span class="hr-dot ${live.length ? '' : 'hr-dot--idle'}" aria-hidden="true"></span>${t('live_title')}</h2>
        <p class="hr-lead">${live.length ? L.live_lead : ''}</p></div>
        ${live.length ? `<a class="hr-link" href="/#rooms">${t('see_all')}${icon('ph-regular-arrow-right')}</a>` : ''}
      </header>
      ${liveBody}
    </section>

    <section class="c2-s c2-s3" id="c2-s3" data-slide="3" aria-labelledby="c2-five-h">
      <header class="c2-s__head c2-s__head--c"><h2 class="hr-h2" id="c2-five-h">${L.five_h}</h2><p class="hr-lead">${L.five_lead}</p></header>
      <ol class="c2-five" id="c2-five">
        ${stone(1, 'learn', t('learn'), t('learn_d'), 'learn', '/puzzles', L.go_learn)}
        ${stone(2, 'rankings', t('rank'), t('rank_d'), 'rank', '/rankings', L.go_rank)}
        ${stone(3, 'tournaments', t('tour'), t('tour_d'), 'tour', '/tournaments', L.go_tour)}
        ${stone(4, 'clubs', t('clubs'), t('clubs_d'), 'clubs', '/clubs', L.go_clubs)}
        <li class="c2-five__col c2-five__col--me" style="--k:4">
          <span class="c2-five__stone c2-five__stone--me" aria-hidden="true">5</span>
          <div class="c2-five__slot">
            <h3 class="c2-five__t">${L.five_t}</h3>
            <p class="c2-five__d">${L.five_d}</p>
            <a class="hr-play" id="c2-play2" href="${window.HR.playHref}">${icon('ph-regular-door-open')}<span>${t('play')}</span></a>
          </div>
        </li>
      </ol>
    </section>

    ${out ? `<section class="c2-s4" aria-labelledby="c2-about-h"><h2 class="hr-h2" id="c2-about-h">${L.about}</h2><p class="hr-lead">${t('landing_pitch')}</p>
      <nav class="c2-guides" aria-label="${vi ? 'Luật chơi' : 'Rules'}"><a class="hr-tonal" href="/rules">${L.g_all}</a><a class="hr-tonal" href="/guides/caro-rules">${L.g_caro}</a><a class="hr-tonal" href="/guides/renju">Renju</a><a class="hr-tonal" href="/guides/wall-portal">${L.g_wp}</a></nav></section>` : ''}
  `;

  // ── Slide 1: the replay. Same sample game as C3; black wins on move 25. Wood look pinned for everyone. ──
  const GAME = [[7, 7], [8, 8], [6, 6], [5, 5], [8, 6], [6, 8], [7, 6], [9, 6], [5, 6], [4, 6], [7, 5], [7, 8], [7, 4], [7, 3], [6, 5], [8, 5], [5, 4], [8, 7], [6, 4], [4, 4], [8, 4], [9, 4], [6, 3], [6, 7], [6, 2]];
  const N = 15;
  const g = board(document.getElementById('c2-face'), { size: N, stones: [], look: 'stone' });
  const mv = document.getElementById('c2-mv');
  const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
  function show(k) {
    const grid = Array.from({ length: N }, () => Array(N).fill(0));
    GAME.slice(0, k).forEach(([x, y], i) => { grid[y][x] = i % 2 ? 2 : 1; });
    let win = null;
    if (k === GAME.length) {
      const [x, y] = GAME[k - 1], c = grid[y][x];
      for (const [dx, dy] of DIRS) {
        const cells = [{ x, y }];
        for (let i = 1; grid[y + dy * i]?.[x + dx * i] === c; i++) cells.push({ x: x + dx * i, y: y + dy * i });
        for (let i = 1; grid[y - dy * i]?.[x - dx * i] === c; i++) cells.push({ x: x - dx * i, y: y - dy * i });
        if (cells.length >= 5) { win = cells; break; }
      }
    }
    const [lx, ly] = GAME[k - 1];
    g.r.setState({ board: grid, lastMove: { x: lx, y: ly }, winLine: win });
    mv.textContent = tr(L.move, { n: k });
  }
  const frame = Number(Q.get('frame') || 0);
  if (frame || RM) show(frame || 17);
  else {
    let k = 3; show(k);
    const step = () => { k = k >= GAME.length ? 3 : k + 1; show(k); setTimeout(step, k === GAME.length ? 3200 : 1100); };
    setTimeout(step, 1100);
  }

  // Pointer tilt: the slab leans a few degrees toward the pointer (hero only, fine pointers only).
  const stage = document.getElementById('c2-stage');
  const s1 = document.querySelector('.c2-s1');
  if (!RM && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    s1.addEventListener('pointermove', (e) => {
      const r = s1.getBoundingClientRect();
      stage.style.setProperty('--px', ((e.clientX - r.left) / r.width * 2 - 1).toFixed(3));
      stage.style.setProperty('--py', ((e.clientY - r.top) / r.height * 2 - 1).toFixed(3));
    });
    s1.addEventListener('pointerleave', () => { stage.style.setProperty('--px', 0); stage.style.setProperty('--py', 0); });
  }

  // ── Slide 1 → 2 morph: FLIP from the stage box to the first live thumbnail, driven by scroll progress. ──
  const fly = document.getElementById('c2-fly');
  const target = document.querySelector('.c2-s2 .c2-g__b');
  let M = null;
  function measure() {
    // Measure the slab's own untransformed box (not the figure, which also holds the caption).
    const keep = fly.style.transform; fly.style.transform = '';
    const a = fly.getBoundingClientRect(), b = target.getBoundingClientRect(), y = scrollY;
    fly.style.transform = keep;
    const tTop = b.top + y;
    // Start once the hero starts leaving; land exactly when slide 2 sits under the sticky nav.
    const s2 = document.getElementById('c2-s2').getBoundingClientRect().top + y - 56;
    const s0 = innerHeight * 0.06, s1e = Math.max(s0 + 200, s2);
    M = { dx: (b.left + b.width / 2) - (a.left + a.width / 2), dy: (tTop + b.height / 2) - (a.top + y + a.height / 2), sc: b.width / a.width, s0, s1: s1e };
    window.C2_MORPH_MID = Math.round((s0 + s1e) / 2);
  }
  const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
  function apply() {
    const p = Math.min(1, Math.max(0, (scrollY - M.s0) / (M.s1 - M.s0)));
    const e = ease(p);
    fly.style.transform = p ? `translate(${(M.dx * e).toFixed(1)}px, ${(M.dy * e).toFixed(1)}px) scale(${(1 + (M.sc - 1) * e).toFixed(4)})` : '';
    stage.style.setProperty('--flat', e.toFixed(3));
    // Crossfade over the last 25%: the sample board hands over to the real thumbnail.
    const f = Math.min(1, Math.max(0, (p - 0.75) / 0.25));
    fly.style.opacity = (1 - f).toFixed(3);
    target.style.opacity = (0.2 + 0.8 * f).toFixed(3); // a faint ghost, so the waiting card never reads as a broken image
    stage.classList.toggle('is-flying', p > 0 && p < 1);
    s1.style.setProperty('--cue', Math.max(0, 1 - scrollY / 60).toFixed(2));
  }
  if (target && !RM && Q.get('morph') !== '0') {
    document.body.classList.add('c2-morph');
    let raf = 0;
    const tick = () => { raf = 0; apply(); };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(tick); };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', () => { measure(); apply(); });
    document.fonts.ready.then(() => { measure(); apply(); });
    measure(); apply();
  }

  // ── Slide 3: the stones drop one by one when the line comes into view, then the five-line draws. ──
  const five = document.getElementById('c2-five');
  if (RM) five.classList.add('is-in');
  else new IntersectionObserver((es, io) => { if (es.some((x) => x.isIntersecting)) { five.classList.add('is-in'); io.disconnect(); } }, { threshold: 0.35 }).observe(five);

  if (Q.has('label')) document.body.insertAdjacentHTML('beforeend', '<span class="hr-mocklabel">C2 Thử một nước</span>');
})();
