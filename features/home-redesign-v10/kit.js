/* Shared by both directions of round X: sample data, words, nav. Classic script, no network, opens from file://.
   URL: ?mode=light|dark &lang=vi|en &s=out|in|mine &feed=busy|quiet
   ALL NAMES, GAMES, RATINGS, CLUBS AND TOURNAMENTS ARE SAMPLE DATA. Only the two totals (5,392 games, 83 ranked players) were read from production on 2026-12-26. */
(() => {
const q = new URLSearchParams(location.search), root = document.documentElement
const P = { mode: q.get('mode') === 'dark' ? 'dark' : 'light', lang: q.get('lang') === 'en' ? 'en' : 'vi', s: ['in', 'mine'].includes(q.get('s')) ? q.get('s') : 'out', feed: q.get('feed') === 'quiet' ? 'quiet' : 'busy' }
root.dataset.mode = P.mode; root.lang = P.lang
const vi = P.lang === 'vi', L = (a, b) => vi ? a : b, busy = P.feed === 'busy', member = P.s !== 'out', mine = P.s === 'mine'
const fmt = n => new Intl.NumberFormat(vi ? 'vi-VN' : 'en-US').format(n)
const ICONS = {"arrow-right": "<path d=\"M221.66,133.66l-72,72a8,8,0,0,1-11.32-11.32L196.69,136H40a8,8,0,0,1,0-16H196.69L138.34,61.66a8,8,0,0,1,11.32-11.32l72,72A8,8,0,0,1,221.66,133.66Z\"/>", "sun": "<path d=\"M120,40V16a8,8,0,0,1,16,0V40a8,8,0,0,1-16,0Zm72,88a64,64,0,1,1-64-64A64.07,64.07,0,0,1,192,128Zm-16,0a48,48,0,1,0-48,48A48.05,48.05,0,0,0,176,128ZM58.34,69.66A8,8,0,0,0,69.66,58.34l-16-16A8,8,0,0,0,42.34,53.66Zm0,116.68-16,16a8,8,0,0,0,11.32,11.32l16-16a8,8,0,0,0-11.32-11.32ZM192,72a8,8,0,0,0,5.66-2.34l16-16a8,8,0,0,0-11.32-11.32l-16,16A8,8,0,0,0,192,72Zm5.66,114.34a8,8,0,0,0-11.32,11.32l16,16a8,8,0,0,0,11.32-11.32ZM48,128a8,8,0,0,0-8-8H16a8,8,0,0,0,0,16H40A8,8,0,0,0,48,128Zm80,80a8,8,0,0,0-8,8v24a8,8,0,0,0,16,0V216A8,8,0,0,0,128,208Zm112-88H216a8,8,0,0,0,0,16h24a8,8,0,0,0,0-16Z\"/>", "moon": "<path d=\"M233.54,142.23a8,8,0,0,0-8-2,88.08,88.08,0,0,1-109.8-109.8,8,8,0,0,0-10-10,104.84,104.84,0,0,0-52.91,37A104,104,0,0,0,136,224a103.09,103.09,0,0,0,62.52-20.88,104.84,104.84,0,0,0,37-52.91A8,8,0,0,0,233.54,142.23ZM188.9,190.34A88,88,0,0,1,65.66,67.11a89,89,0,0,1,31.4-26A106,106,0,0,0,96,56,104.11,104.11,0,0,0,200,160a106,106,0,0,0,14.92-1.06A89,89,0,0,1,188.9,190.34Z\"/>", "chat-circle": "<path d=\"M128,24A104,104,0,0,0,36.18,176.88L24.83,210.93a16,16,0,0,0,20.24,20.24l34.05-11.35A104,104,0,1,0,128,24Zm0,192a87.87,87.87,0,0,1-44.06-11.81,8,8,0,0,0-6.54-.67L40,216,52.47,178.6a8,8,0,0,0-.66-6.54A88,88,0,1,1,128,216Z\"/>", "caret-down": "<path d=\"M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z\"/>"}
const ic = n => `<svg class="ic" viewBox="0 0 256 256" aria-hidden="true">${ICONS[n]}</svg>`

/* games made by self-play for round IX: legal, finished, columns and rows from 0 on a 15 x 15 board */
const G = {
  a: [[7,7],[8,8],[8,7],[9,7],[7,9],[7,8],[6,8],[8,6],[5,7],[8,10],[6,7],[4,7],[6,6],[6,5],[7,5],[4,8],[6,9],[6,10],[5,9],[8,9],[4,6],[3,5],[4,9],[3,9],[5,6],[3,6],[5,8],[5,5],[5,10]],
  b: [[7,7],[8,7],[8,6],[6,8],[7,6],[9,6],[7,8],[7,9],[5,7],[7,5],[8,5],[6,7],[6,6],[5,5],[5,6],[4,6],[6,4],[6,5],[4,5],[8,8],[6,10],[8,9],[8,10],[9,9],[10,9],[7,10],[6,9],[9,8],[6,11],[9,7],[9,5],[9,10]],
  c: [[7,7],[6,7],[6,8],[5,9],[5,7],[4,6],[7,8],[7,6],[5,8],[4,8],[8,8],[9,8],[6,6],[9,9],[8,7],[8,9],[9,6],[10,5],[6,9],[5,10],[7,10],[4,7],[4,5],[9,10],[9,11],[8,11],[7,9],[7,11],[8,10]],
  d: [[7,7],[8,7],[7,6],[7,5],[6,6],[5,5],[6,5],[6,4],[8,6],[5,6],[4,6],[5,4],[5,7],[6,8],[5,3],[9,6],[7,8],[7,4],[8,4],[7,9],[4,4],[3,5],[4,5],[4,3]],
  e: [[7,7],[8,6],[7,6],[7,5],[9,7],[8,7],[8,8],[10,6],[6,6],[9,9],[5,5],[4,4],[7,8],[7,9],[8,9],[9,8],[6,7],[5,6]],
  f: [[7,7],[8,7],[8,8],[6,6],[9,8],[7,8],[6,9],[6,8],[5,8],[7,10],[7,9],[8,9],[9,7],[10,6],[6,7],[9,9],[4,9],[7,6],[5,9],[3,9],[5,6],[5,7],[4,8],[6,10],[5,10],[3,10],[3,8]],
}
const SOLVE = [[8,7],[9,6],[7,6],[8,6],[7,7],[6,7],[9,7],[7,8],[6,5],[9,8],[5,6],[8,8],[10,8],[7,4],[6,8],[10,7],[8,5],[5,4],[7,5],[6,6],[9,5],[10,5]]
const line = (m, k = m.length) => { const at = new Map(m.slice(0, k).map(([x, y], i) => [x + ',' + y, i % 2])), [lx, ly] = m[k - 1], c = (k - 1) % 2
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) { const l = [[lx, ly]]; for (const s of [1, -1]) for (let i = 1; at.get((lx + dx * i * s) + ',' + (ly + dy * i * s)) === c; i++) l.push([lx + dx * i * s, ly + dy * i * s]); if (l.length >= 5) return l } return [] }

const D = {
  online: busy ? 37 : member ? 1 : 0,                                                        // GET /api/home stats.online
  crowd: 10,                                                                                 // from this many people online the count leads, below it the completed games do
  total: 5392, ranked: 83,                                                                   // GET /api/games and /api/rankings, pagination.total
  last: { black: 'Thu Vân', white: 'Bảo Long', win: 'Thu Vân', m: G.a },                     // GET /api/games?limit=1, moves from /api/games/:id
  top: [['Hải An', 1452], ['Thu Vân', 1398], ['Quốc Huy', 1377], ['Ngọc Linh', 1362], ['Bảo Long', 1345]],   // GET /api/rankings
  me: member ? { n: 'Minh', r: 1262, rank: 21 } : null,
  tours: busy ? [{ n: L('Cúp mùa đông', 'Winter Cup'), f: 'swiss', c: 16, open: false }, { n: L('Giải Caro tháng Một', 'January Gomoku Open'), f: 'rr', c: 6, open: true }, { n: L('Giải đồng đội đầu xuân', 'Spring Team Cup'), f: 'team', c: 4, open: true }]
    : [{ n: L('Giải Caro tháng Một', 'January Gomoku Open'), f: 'rr', c: 4, open: true }, { n: L('Cúp mùa đông', 'Winter Cup'), f: 'swiss', c: 2, open: true }],  // GET /api/home tournaments
  clubs: busy ? [['Caro Sài Gòn', 'SG', 12], ['Kỳ xã Thăng Long', 'TL', 8], ['Renju Hà Nội', 'RH', 5]] : [['Kỳ xã Thăng Long', 'TL', 5], ['Renju Hà Nội', 'RH', 1]],   // GET /api/clubs
  puzzle: { n: L('Hoàn thành hàng năm', 'Complete the five'), level: L('Dễ', 'Easy') },    // GET /api/puzzles
  myGame: mine ? 'Hải An' : null, myMatch: mine ? { t: L('Cúp mùa đông', 'Winter Cup'), opp: 'Ngọc Linh' } : null,
}
const FORMAT = { swiss: L('Hệ Thụy Sĩ', 'Swiss system'), rr: L('Vòng tròn', 'Round robin'), team: L('Đấu đồng đội', 'Team event') }
const players = n => vi ? `${fmt(n)} kỳ thủ` : n === 1 ? '1 player' : `${fmt(n)} players`, members = n => vi ? `${fmt(n)} thành viên` : n === 1 ? '1 member' : `${fmt(n)} members`
const status = t => t.open ? L('Đang nhận đăng ký', 'Open for entry') : L('Đang thi đấu', 'In progress')
const W = {
  play: L('Vào chơi', 'Play now'), guest: L('Tham gia với tư cách khách, không cần đăng ký.', 'Join as a guest. No registration required.'),
  online: L('người đang trực tuyến', D.online === 1 ? 'player online' : 'players online'), games: L('ván đã hoàn thành', 'games completed'), rankedP: L('kỳ thủ xếp hạng', 'ranked players'),
  learn: [L('Học', 'Learn'), L('Rèn luyện thế cờ', 'Train with positions'), L('Tìm nước thắng trong các thế cờ được phân theo bốn mức độ, từ cơ bản đến nâng cao.', 'Find the winning move in positions sorted into four levels, from basic to advanced.'), '/puzzles', L('Mở bài tập', 'Open the exercises')],
  rank: [L('Xếp hạng', 'Rankings'), L('Khẳng định trình độ', 'Measure your strength'), L('Điểm Elo được cập nhật sau mỗi ván xếp hạng, riêng cho từng luật chơi.', 'Your Elo rating is updated after every rated game, separately for each rule set.'), '/rankings', L('Xem bảng xếp hạng', 'View the rankings')],
  tour: [L('Giải đấu', 'Tournaments'), L('Tranh tài tại giải đấu', 'Compete in tournaments'), L('Đăng ký, theo dõi lịch đấu và kết quả từng vòng trên cùng một trang.', 'Enter, then follow the schedule and the results of every round on one page.'), '/tournaments', L('Xem các giải đấu', 'View tournaments')],
  club: [L('Hội nhóm', 'Clubs'), L('Kết nối kỳ thủ', 'Meet other players'), L('Thành lập hoặc gia nhập hội nhóm để giao lưu và thi đấu cùng nhau.', 'Found or join a club to meet, talk and play together.'), '/clubs', L('Khám phá hội nhóm', 'Explore clubs')],
  about: L('Về Play3CR', 'About Play3CR'),
  pitch: L('Play3CR là nền tảng cờ Caro (Gomoku) trực tuyến miễn phí. Kỳ thủ có thể thi đấu với bạn bè, tham gia ván xếp hạng Elo, rèn luyện thế cờ, dự giải đấu và sinh hoạt trong hội nhóm. Mọi chức năng hoạt động ngay trên trình duyệt, không cần cài đặt.', 'Play3CR is a free online platform for Gomoku (Caro). Players can meet friends at the board, play rated games on an Elo ladder, train with positions, enter tournaments and take part in clubs. Everything runs in the browser, with nothing to install.'),
  rules: L('Luật chơi', 'Rules'),
  guides: [['/rules', L('Luật chơi cờ Caro', 'Gomoku and Caro rules')], ['/guides/caro-rules', L('Caro chặn hai đầu và Swap2', 'Caro and Swap2')], ['/guides/renju', L('Luật Renju', 'Renju rules')], ['/guides/wall-portal', L('Biến thể Wall và Portal', 'Wall and Portal variants')]],
}
const link = (to, html, cls = '', extra = '') => `<a href="#${to}" data-to="${to}" class="${cls}" ${extra}>${html}</a>`
const play = () => link('/#rooms', `<span>${W.play}</span>${ic('arrow-right')}`, 'play')
const go = w => `<span class="go"><span>${w[4]}</span>${ic('arrow-right')}</span>`
const nav = () => `<a class="skip" href="#main">${L('Đến nội dung', 'Skip to content')}</a><header class="nav">${link('/', 'Play<b>3CR</b>', 'brand', 'aria-label="Play3CR"')}
  <nav aria-label="${L('Chính', 'Main')}"><ul>${[['/', L('Trang chủ', 'Home')], ['/#rooms', L('Phòng', 'Rooms')], ['/tournaments', L('Giải đấu', 'Tournaments')], ['/rankings', L('Xếp hạng', 'Rankings')], ['/clubs', L('Hội nhóm', 'Clubs')], ['/puzzles', L('Học', 'Learn')]].map(([u, t], i) => `<li>${link(u, t, '', i ? '' : 'aria-current="page"')}</li>`).join('')}</ul></nav>
  <div class="right"><button class="round" id="mode" aria-label="${L('Đổi giao diện sáng hoặc tối', 'Switch light or dark')}"></button>${member ? `${link('/social', ic('chat-circle'), 'round', `aria-label="${L('Tin nhắn', 'Messages')}"`)}<button class="me" data-to="/profile"><i>M</i><span>${D.me.n}</span>${ic('caret-down')}</button>` : link('/login', L('Đăng nhập', 'Sign in'), 'login')}</div></header>`
/* an unfinished game or a match that is due: one quiet line each, above everything else, only when it applies */
const resume = () => !mine ? '' : `<aside class="resume" aria-label="${L('Ván đấu của bạn', 'Your games')}">
  ${link('/room', `<span>${L('Ván đấu chưa kết thúc với', 'Unfinished game with')} <b>${D.myGame}</b></span><span class="go">${L('Tiếp tục ván đấu', 'Resume')}${ic('arrow-right')}</span>`)}
  ${link('/match', `<span>${D.myMatch.t}: ${L('trận gặp', 'match against')} <b>${D.myMatch.opp}</b></span><span class="go">${L('Vào trận', 'Go to match')}${ic('arrow-right')}</span>`)}</aside>`
/* a crop of the position to solve, drawn flat in the palette of the page */
const pos = () => { const x0 = 3, y0 = 3, w = 9, h = 7, c = v => v * 10 + 5; let d = ''; for (let i = 0; i < w; i++) d += `M${c(i)} 0V${h * 10}`; for (let i = 0; i < h; i++) d += `M0 ${c(i)}H${w * 10}`
  return `<svg class="pos" viewBox="0 0 ${w * 10} ${h * 10}" role="img" aria-label="${L('Thế cờ mẫu: Đen đi và thắng', 'Sample position: Black to play and win')}"><path d="${d}"/>${SOLVE.map(([x, y], i) => `<circle class="${i % 2 ? 'w' : 'b'}" cx="${c(x - x0)}" cy="${c(y - y0)}" r="4.3"/>`).join('')}</svg>` }
const langLink = () => link(vi ? '/en/' : '/', vi ? 'English' : 'Tiếng Việt', 'lang', `lang="${vi ? 'en' : 'vi'}" hreflang="${vi ? 'en' : 'vi'}"`)
let tt
function start(html) { document.body.insertAdjacentHTML('afterbegin', nav() + `<main id="main">${html}</main><div class="toast" role="status"></div>`)
  const toast = document.querySelector('.toast'), btn = document.querySelector('#mode')
  document.addEventListener('click', e => { const a = e.target.closest('[data-to]'); if (!a) return; e.preventDefault(); toast.textContent = L('Bản mẫu. Trang thật sẽ mở ', 'Mockup. The real page opens ') + a.dataset.to; toast.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('on'), 2200) })
  const set = m => { root.dataset.mode = m; btn.innerHTML = ic(m === 'dark' ? 'sun' : 'moon') }
  btn.onclick = () => set(root.dataset.mode === 'dark' ? 'light' : 'dark'); set(P.mode) }
window.K = { pos, P, L, vi, busy, member, mine, fmt, ic, G, SOLVE, line, D, FORMAT, players, members, status, W, link, play, go, resume, langLink, start }
})()
