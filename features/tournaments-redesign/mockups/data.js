// Shared sample data for the 5 tournament mockups. Shapes follow TournamentManager
// (listTournaments / serializeTournament / serializePairing). `need` tags say where a fact would come from:
//   'now'    = in the list summary today
//   'detail' = only in tournament:detail (ruleSet etc.) today
//   'server' = needs a new server field (backend locked: record in planning.md, do not build)
window.TD = (() => {
  const ME = { userId: 'u-me', displayName: 'Minh Anh' };
  const FORMAT = { swiss: 'Thụy Sĩ', round_robin: 'Vòng tròn', double_elim: 'Loại kép', team: 'Đấu đội' };
  const RULE = { caro: 'Caro chặn hai đầu', freestyle: 'Tự do', renju: 'Renju' };

  // status: draft (Sắp diễn ra) | active (Đang đấu) | completed (Đã kết thúc)
  const list = [
    { id: 't1', name: 'Cúp Mùa Đông 2026', format: 'swiss', status: 'draft', players: 23, max: 32, org: 'Hội Caro Hà Nội', club: 'Caro Hà Nội', mine: false, open: true,
      startsAt: '14/12', startsDay: 'Chủ nhật 14/12', regCloses: '12/12', time: '10 phút + 5 giây', rule: 'caro', rounds: 5 },
    { id: 't2', name: 'Giải Chủ Nhật Blitz 3 phút', format: 'double_elim', status: 'active', players: 8, max: 8, org: 'Trần Quốc Bảo', mine: true,
      startsAt: '30/11', time: '3 phút + 2 giây', rule: 'freestyle', next: { opp: 'Lê Thu Trang', when: 'Hôm nay 19:30', in: 'còn 25 phút', round: 'Vòng 2 nhánh thắng' } },
    { id: 't3', name: 'Tân Binh Tháng 12', format: 'swiss', status: 'draft', players: 9, max: 16, org: 'Play3CR', mine: false, open: true,
      startsAt: '07/12', startsDay: 'Chủ nhật 07/12', regCloses: '06/12', time: '5 phút + 3 giây', rule: 'freestyle', rounds: 4 },
    { id: 't4', name: 'Vòng tròn CLB Sài Gòn tháng 12', format: 'round_robin', status: 'draft', players: 6, max: 8, org: 'CLB Sài Gòn', club: 'CLB Sài Gòn', mine: true, open: true,
      startsAt: '10/12', startsDay: 'Thứ tư 10/12', regCloses: '09/12', time: '15 phút + 10 giây', rule: 'caro' },
    { id: 't5', name: 'Swiss Mở Rộng Toàn Quốc', format: 'swiss', status: 'active', players: 48, max: 64, org: 'Play3CR', mine: false,
      startsAt: '28/11', time: '10 phút + 5 giây', rule: 'caro', round: 3, rounds: 5, live: 4 },
    { id: 't6', name: 'Đấu đội Hà Nội và Đà Nẵng', format: 'team', status: 'active', players: 6, max: 6, org: 'Lê Hoàng', mine: false,
      startsAt: '01/12', time: '10 phút + 5 giây', rule: 'caro', round: 2, rounds: 3, live: 1 },
    { id: 't7', name: 'Renju Cup 2026', format: 'double_elim', status: 'draft', players: 16, max: 16, org: 'Hội Renju Việt Nam', mine: false, open: false,
      startsAt: '20/12', startsDay: 'Thứ bảy 20/12', regCloses: '18/12', time: '20 phút + 10 giây', rule: 'renju' },
    { id: 't8', name: 'Giải Tân Binh Tháng 11', format: 'swiss', status: 'completed', players: 20, max: 20, org: 'Nguyễn Thị Hà', mine: false,
      startsAt: '15/11', time: '5 phút + 3 giây', rule: 'freestyle', champion: 'Phạm Đức Huy' },
  ];

  // Detail A, registration (t1, Swiss, draft, not registered). Primary = Đăng ký.
  const reg = {
    ...list[0],
    about: 'Giải mở cho mọi kỳ thủ. Năm vòng hệ Thụy Sĩ, mỗi cặp tự hẹn giờ trong 48 giờ. Ba người đứng đầu nhận huy hiệu mùa đông trên hồ sơ.',
    window: '48 giờ mỗi cặp', board: '15 × 15', opening: 'Không', series: '1 ván mỗi cặp', tiebreak: 'Buchholz, rồi Sonneborn-Berger',
    entrants: ['Trần Quốc Bảo', 'Phạm Đức Huy', 'Lê Thu Trang', 'Võ Thành Nam', 'Đặng Gia Khánh', 'Bùi Ngọc Ánh', 'Hoàng Minh Tuấn', 'Ngô Bảo Châu', 'Đỗ Hải Yến', 'Trịnh Công Sơn', 'Phan Thị Mai', 'Lý Gia Bảo'],
  };

  // Detail B, live (t2, Double Elimination, 8 players, I am in). Primary = Sẵn sàng (check-in for my next match).
  const P = ['Minh Anh', 'Trần Quốc Bảo', 'Phạm Đức Huy', 'Lê Thu Trang', 'Võ Thành Nam', 'Đặng Gia Khánh', 'Bùi Ngọc Ánh', 'Hoàng Minh Tuấn'];
  // a/b = player index or null (slot waiting), w = winner index, st = state
  const live = {
    ...list[1],
    window: '24 giờ mỗi cặp', board: '15 × 15', opening: 'Không', series: '1 ván mỗi cặp',
    players: P,
    winners: [
      { title: 'Vòng 1', matches: [
        { id: 'W1-1', a: 0, b: 7, w: 0, st: 'done', score: '1–0' },
        { id: 'W1-2', a: 3, b: 4, w: 3, st: 'done', score: '1–0' },
        { id: 'W1-3', a: 1, b: 6, w: 1, st: 'done', score: '1–0' },
        { id: 'W1-4', a: 2, b: 5, w: 2, st: 'done', score: '1–0' } ] },
      { title: 'Vòng 2', matches: [
        { id: 'W2-1', a: 0, b: 3, st: 'ready', when: 'Hôm nay 19:30', mine: true },
        { id: 'W2-2', a: 1, b: 2, st: 'live', watchers: 12 } ] },
      { title: 'Chung kết nhánh thắng', matches: [ { id: 'W3-1', a: null, b: null, st: 'wait', pa: 'Thắng W2-1', pb: 'Thắng W2-2' } ] },
    ],
    losers: [
      { title: 'Vòng 1', matches: [
        { id: 'L1-1', a: 7, b: 4, w: 4, st: 'done', score: '0–1' },
        { id: 'L1-2', a: 6, b: 5, w: 5, st: 'done', score: '0–1' } ] },
      { title: 'Vòng 2', matches: [
        { id: 'L2-1', a: 4, b: null, st: 'wait', pb: 'Thua W2-2' },
        { id: 'L2-2', a: 5, b: null, st: 'wait', pb: 'Thua W2-1' } ] },
      { title: 'Vòng 3', matches: [ { id: 'L3-1', a: null, b: null, st: 'wait', pa: 'Thắng L2-1', pb: 'Thắng L2-2' } ] },
      { title: 'Chung kết nhánh thua', matches: [ { id: 'L4-1', a: null, b: null, st: 'wait', pa: 'Thua W3-1', pb: 'Thắng L3-1' } ] },
    ],
    final: { id: 'GF', a: null, b: null, st: 'wait', pa: 'Vô địch nhánh thắng', pb: 'Vô địch nhánh thua' },
    // My path so far, used by "me first" views
    myPath: [
      { round: 'Vòng 1 nhánh thắng', opp: 'Hoàng Minh Tuấn', res: 'Thắng', st: 'done' },
      { round: 'Vòng 2 nhánh thắng', opp: 'Lê Thu Trang', res: 'Hôm nay 19:30', st: 'ready' },
      { round: 'Chung kết nhánh thắng', opp: 'Thắng trận Trần Quốc Bảo và Phạm Đức Huy', res: 'Chờ', st: 'wait' },
    ],
    // DE "standing": still alive, where each player is
    alive: [
      { name: 'Minh Anh', where: 'Vòng 2 nhánh thắng', lost: 0, me: true },
      { name: 'Lê Thu Trang', where: 'Vòng 2 nhánh thắng', lost: 0 },
      { name: 'Trần Quốc Bảo', where: 'Vòng 2 nhánh thắng', lost: 0 },
      { name: 'Phạm Đức Huy', where: 'Vòng 2 nhánh thắng', lost: 0 },
      { name: 'Võ Thành Nam', where: 'Vòng 2 nhánh thua', lost: 1 },
      { name: 'Đặng Gia Khánh', where: 'Vòng 2 nhánh thua', lost: 1 },
      { name: 'Bùi Ngọc Ánh', where: 'Bị loại', lost: 2 },
      { name: 'Hoàng Minh Tuấn', where: 'Bị loại', lost: 2 },
    ],
  };

  const statusLabel = (s) => ({ draft: 'Sắp diễn ra', active: 'Đang đấu', completed: 'Đã kết thúc' }[s]);
  const icon = (id, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${id}"></use></svg>`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const initials = (n) => n.split(' ').slice(-2).map((w) => w[0]).join('');
  const params = new URLSearchParams(location.search);
  const screen = params.get('screen') || 'list';   // list | reg | live
  const done = params.get('done') === '1';           // registration success end state
  return { ME, FORMAT, RULE, list, reg, live, statusLabel, icon, esc, initials, screen, done, shot: params.has('shot'), nomatch: params.get('nomatch') === '1' };
})();
