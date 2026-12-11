/* home-redesign-v2 shared mockup kit (not production code).
 * URL switches: ?state=in|out  ?live=3|0  ?mode=light|dark  ?lang=vi|en  ?look=paper|stone (hero board look)
 * Loaded synchronously in <head> after /js/board.js: sets data-mode before first paint. */
(function () {
  const q = new URLSearchParams(location.search);
  const S = {
    state: q.get('state') === 'out' ? 'out' : 'in',
    live: q.get('live') === '0' ? 0 : 3,
    mode: q.get('mode') === 'dark' ? 'dark' : 'light',
    lang: q.get('lang') === 'en' ? 'en' : 'vi',
  };
  // The real default for a first visit is the paper look (board.js defaults()); a signed-in sample user picked stones.
  S.look = q.get('look') || (S.state === 'out' ? 'paper' : 'stone');
  document.documentElement.setAttribute('data-mode', S.mode);
  document.documentElement.lang = S.lang;

  // Strings: real i18n keys where they exist (client/js/i18n.js), marked NEW where the mockup adds copy.
  const T = {
    vi: {
      nav_home: 'Trang chủ', nav_rooms: 'Phòng', nav_tour: 'Giải đấu', nav_rank: 'Xếp hạng', nav_clubs: 'Hội nhóm', nav_learn: 'Học', login: 'Đăng nhập',
      play: 'Vào chơi', // NEW: replaces qm.play
      hello: 'Chào {name}',
      landing_title: 'Chơi cờ caro online với người thật', // landing.title (the landing's one h1)
      landing_eyebrow: 'Cờ caro online miễn phí',
      landing_pitch: 'Play3CR là sân chơi cờ caro (gomoku) trực tuyến miễn phí: vào phòng đánh với bạn bè, đấu xếp hạng Elo, giải puzzle, dự giải đấu và tham gia câu lạc bộ. Không cần cài đặt, chơi ngay trên trình duyệt.',
      signin: 'Đăng nhập', guest_note: 'Không cần tài khoản: bạn vào với tư cách khách.',
      online: 'đang online', playing: 'ván đang chơi', viewers: 'người xem', moves: '{n} nước',
      live_title: 'Đang diễn ra', see_all: 'Xem tất cả', live_empty: 'Chưa có ván nào đang diễn ra.',
      watch: 'Xem ván', vs: 'gặp',
      learn: 'Học', learn_d: 'Luyện thế cờ: tìm nước thắng trong các bài puzzle.', learn_n: '{n} bài puzzle', learn_me: 'Bạn đã giải {s}/{n}',
      tour: 'Giải đấu', tour_d: 'Dự giải Thụy Sĩ, vòng tròn hay loại trực tiếp.', tour_open: 'Đang mở đăng ký', tour_run: 'Đang đấu', players: '{n} kỳ thủ',
      rank: 'Xếp hạng', rank_d: 'Mỗi ván xếp hạng cập nhật điểm Elo của bạn.',
      clubs: 'Hội nhóm', clubs_d: 'Lập hoặc vào câu lạc bộ để chơi cùng nhóm.', members: '{n} thành viên',
      swiss: 'Thụy Sĩ', rr: 'Vòng tròn', de: 'Loại kép',
      puzzle_t: 'Thế cờ hôm nay', puzzle_q: 'Đen đi trước. Tìm nước thắng.', puzzle_q_x: 'X đi trước. Tìm nước thắng.', puzzle_ok: 'Chính xác. Đây là nước tạo hai đường bốn.', puzzle_no: 'Chưa đúng, thử ô khác.',
    },
    en: {
      nav_home: 'Home', nav_rooms: 'Rooms', nav_tour: 'Tournaments', nav_rank: 'Rankings', nav_clubs: 'Clubs', nav_learn: 'Learn', login: 'Sign in',
      play: 'Play now',
      hello: 'Hi {name}',
      landing_title: 'Play gomoku online against real people',
      landing_eyebrow: 'Free online gomoku',
      landing_pitch: 'Play3CR is a free online gomoku (caro) site: play friends in a room, climb the Elo ladder, solve puzzles, enter tournaments and join clubs. Nothing to install, play right in your browser.',
      signin: 'Sign in', guest_note: 'No account needed: you join as a guest.',
      online: 'online', playing: 'games live', viewers: 'watching', moves: '{n} moves',
      live_title: 'Live now', see_all: 'See all', live_empty: 'No games live right now.',
      watch: 'Watch', vs: 'vs',
      learn: 'Learn', learn_d: 'Sharpen your eye: find the winning move in puzzles.', learn_n: '{n} puzzles', learn_me: 'You solved {s}/{n}',
      tour: 'Tournaments', tour_d: 'Swiss, round robin or knockout events.', tour_open: 'Registration open', tour_run: 'In progress', players: '{n} players',
      rank: 'Rankings', rank_d: 'Every rated game moves your Elo.',
      clubs: 'Clubs', clubs_d: 'Start or join a club to play with your group.', members: '{n} members',
      swiss: 'Swiss', rr: 'Round robin', de: 'Double elim.',
      puzzle_t: "Today's position", puzzle_q: 'Black to move. Find the win.', puzzle_q_x: 'X to move. Find the win.', puzzle_ok: 'Correct. That move makes two open fours.', puzzle_no: 'Not quite, try another point.',
    },
  };
  const t = (k, v) => String((T[S.lang][k] ?? k)).replace(/\{(\w+)\}/g, (_, n) => (v && v[n] != null ? v[n] : ''));

  // Thumbs in the exact /api/home shape (server/routes/home.js thumbOf: 9x7 window, row-major, last = index or -1).
  const th = (rows, last) => ({ cols: 9, rows: 7, cells: rows.join(''), last });
  const LIVE = [
    { roomId: '#K7B', black: 'Tuấn Caro', white: 'Linh_99', viewers: 14, moves: 38, winningRule: 'freestyle',
      thumb: th(['.........', '...w.b...', '..bwwb...', '...bbwb..', '..wbwb...', '...wbw...', '....b....'], 41) },
    { roomId: '#M2Q', black: 'Mai Anh', white: 'kaito', viewers: 6, moves: 21, winningRule: 'caro',
      thumb: th(['.........', '.........', '...bw....', '..wbbw...', '...bwb...', '....w....', '.........'], 30) },
    { roomId: '#P9D', black: 'Bảo Ngọc', white: 'HoàngLong', viewers: 3, moves: 9, winningRule: 'freestyle',
      thumb: th(['.........', '.........', '....w....', '...bb....', '...wbw...', '.....b...', '.........'], 50) },
  ];
  const DATA = {
    stats: { online: S.live ? 48 : 9, playing: S.live ? 3 : 0 },
    live: LIVE.slice(0, S.live),
    // /api/home tournaments: name, format, status, playerCount, registered (no date, no capacity today).
    tournaments: [
      { tournamentId: 't1', name: 'Cúp Mùa Đông 2026', format: 'swiss', status: 'draft', playerCount: 23, registered: false },
      { tournamentId: 't2', name: 'Tân Binh Tháng 12', format: 'swiss', status: 'draft', playerCount: 9, registered: S.state === 'in' },
      { tournamentId: 't3', name: 'Vòng tròn CLB Sài Gòn', format: 'round_robin', status: 'active', playerCount: 8, registered: false },
    ],
    learn: { total: 312, solved: S.state === 'in' ? 41 : null },
    // Client fetch of existing public endpoints: GET /api/rankings?limit=3, GET /api/clubs (no server change).
    top: [{ name: 'Sơn Tùng', rating: 2104 }, { name: 'Gomoku_VN', rating: 2087 }, { name: 'Mai Anh', rating: 1811 }],
    clubs: [{ name: 'Sài Gòn Caro', members: 128, color: '#2f7d6d' }, { name: 'Hà Nội Gomoku', members: 77, color: '#8a4b2a' }, { name: 'Cờ Thủ Huế', members: 42, color: '#5a4a9a' }],
    user: S.state === 'in' ? { name: 'Minh', rating: 1532 } : null,
  };

  const SPRITE = '/assets/icons/phosphor-sprite.svg';
  const icon = (name, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="${SPRITE}#${name}"></use></svg>`;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** home-screen.tsx MiniBoard, verbatim geometry and gradients, as a string. */
  let uidN = 0;
  function mini(thumb) {
    const P = 10, W = thumb.cols * P, H = thumb.rows * P, c = (n) => n * P + P / 2, uid = `hm${uidN++}`;
    let d = '';
    for (let x = 0; x < thumb.cols; x++) d += `M${c(x)} 0V${H}`;
    for (let y = 0; y < thumb.rows; y++) d += `M0 ${c(y)}H${W}`;
    let stones = '';
    [...thumb.cells].forEach((v, n) => {
      if (v !== 'b' && v !== 'w') return;
      stones += `<circle class="is-${v}" cx="${c(n % thumb.cols)}" cy="${c(Math.floor(n / thumb.cols))}" r="4.1" fill="url(#${uid}${v})"/>`;
      if (n === thumb.last) stones += `<circle class="is-last" cx="${c(n % thumb.cols)}" cy="${c(Math.floor(n / thumb.cols))}" r="4.7"/>`;
    });
    return `<svg class="hh-mini hh-mini--real" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs>`
      + `<radialGradient id="${uid}b" cx="36%" cy="30%" r="72%"><stop offset="0" stop-color="#6e6e6e"/><stop offset=".35" stop-color="#262626"/><stop offset="1" stop-color="#050505"/></radialGradient>`
      + `<radialGradient id="${uid}w" cx="36%" cy="30%" r="75%"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#ececea"/><stop offset="1" stop-color="#b9b9b4"/></radialGradient>`
      + `</defs><path class="hh-mini__grid" d="${d}"/><g>${stones}</g></svg>`;
  }

  /** The production v2 nav (captured from the running app), Trang chủ active. */
  function nav() {
    const links = [['/', 'nav_home'], ['/#rooms', 'nav_rooms'], ['/tournaments', 'nav_tour'], ['/rankings', 'nav_rank'], ['/clubs', 'nav_clubs'], ['/puzzles', 'nav_learn']]
      .map(([h, k], i) => `<a href="${h}"${i === 0 ? ' class="is-active" aria-current="page"' : ''}>${t(k)}</a>`).join('');
    const sun = '<svg width="18" height="18" viewBox="0 0 256 256" aria-hidden="true" class="icon"><g fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round"><circle cx="128" cy="128" r="56"></circle><line x1="212" y1="128" x2="232" y2="128"></line><line x1="187.4" y1="187.4" x2="201.5" y2="201.5"></line><line x1="128" y1="212" x2="128" y2="232"></line><line x1="68.6" y1="187.4" x2="54.5" y2="201.5"></line><line x1="44" y1="128" x2="24" y2="128"></line><line x1="68.6" y1="68.6" x2="54.5" y2="54.5"></line><line x1="128" y1="44" x2="128" y2="24"></line><line x1="187.4" y1="68.6" x2="201.5" y2="54.5"></line></g></svg>';
    const right = S.state === 'in'
      ? `<button type="button" class="pnav__mode" aria-label="mode">${sun}</button><button type="button" class="pnav__mode pbell__btn pchat__btn" aria-label="chat"><svg width="18" height="18" aria-hidden="true" class="icon"><use href="${SPRITE}#ph-regular-chat-circle"></use></svg></button><div class="pbell"><button type="button" class="pnav__mode pbell__btn" aria-label="bell"><svg width="18" height="18" aria-hidden="true" class="icon"><use href="${SPRITE}#ph-regular-bell"></use></svg></button></div><div class="pnav__acct"><button type="button" class="pnav__me" aria-label="me"><span class="pav">MI</span><span class="pnav__name">Minh</span><svg width="18" height="18" aria-hidden="true" class="icon"><use href="${SPRITE}#ph-regular-caret-down"></use></svg></button></div>`
      : `<button type="button" class="pnav__mode" aria-label="mode">${sun}</button><a href="/login" class="pnav__login">${t('login')}</a>`;
    return `<header class="pnav"><a class="pnav__brand" href="/"><span class="pnav__word">Play<b>3CR</b></span></a><nav class="pnav__links" aria-label="Chính">${links}</nav><div class="pnav__right">${right}</div></header>`;
  }

  /** A real BoardRenderer (client/js/board.js) with a pinned look, so every shot shows the same board. */
  function board(host, opts) {
    const base = window.BoardPrefs.get();
    const prefs = { ...base, theme: opts.look || S.look, coords: 'edge' };
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    host.appendChild(svg);
    const b = new window.BoardRenderer(svg, { boardSize: opts.size || 15, clickMode: 'single', prefs, onCellClick: opts.onCellClick });
    const n = opts.size || 15;
    const grid = Array.from({ length: n }, () => Array(n).fill(0));
    for (const [x, y, v] of opts.stones || []) grid[y][x] = v;
    b.setState({ boardSize: n, board: grid, lastMove: opts.last || null, interactive: !!opts.onCellClick, isMyTurn: !!opts.onCellClick });
    b.resize();
    return { r: b, grid };
  }

  const stroke = (cls = '') => `<svg class="hr-stroke ${cls}" viewBox="0 0 220 14" aria-hidden="true"><path d="M3 9 C 40 3, 70 12, 110 7 S 180 3, 217 8"/></svg>`;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = (n) => new Intl.NumberFormat(S.lang === 'en' ? 'en-US' : 'vi-VN').format(n);

  window.HR = { S, t, DATA, icon, esc, mini, nav, board, reduced, fmt, stroke,
    /** Vào chơi: signed in → /#rooms; signed out → guest login, then /#rooms (asGuest({ path: '/#rooms' })). */
    playHref: '/#rooms' };
})();
