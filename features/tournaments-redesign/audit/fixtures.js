// Sample data for the no-DB audit of the CURRENT tournament screens (shape = TournamentManager
// listTournaments / serializeTournament / serializePairing). Shared with the mockups' data.js in spirit.
const ME = { userId: 'u-me', displayName: 'Minh Anh', isGuest: false };
const H = 3600e3, now = Date.parse('2026-12-03T09:00:00+07:00');
const iso = (dh) => new Date(now + dh * H).toISOString();

const list = [
  { tournamentId: 't1', name: 'Cúp Mùa Đông 2026', format: 'swiss', organizerId: 'u-org', organizerName: 'Hội Caro Hà Nội', playerCount: 23, maxPlayers: 32, registrationOpen: true, status: 'draft', clubSlug: 'caro-hn', clubName: 'Caro Hà Nội', entryUserIds: [] },
  { tournamentId: 't2', name: 'Giải Chủ Nhật — Blitz 3 phút', format: 'double_elim', organizerId: 'u-x', organizerName: 'Trần Quốc Bảo', playerCount: 14, maxPlayers: 16, registrationOpen: true, status: 'draft', entryUserIds: ['u-me'] },
  { tournamentId: 't3', name: 'Vòng tròn CLB Sài Gòn tháng 12', format: 'round_robin', organizerId: 'u-me', organizerName: 'Minh Anh', playerCount: 6, maxPlayers: 8, registrationOpen: true, status: 'draft', entryUserIds: ['u-me'] },
  { tournamentId: 't4', name: 'Swiss Mở Rộng Toàn Quốc', format: 'swiss', organizerId: 'u-org', organizerName: 'Play3CR', playerCount: 48, maxPlayers: 64, registrationOpen: false, status: 'active', entryUserIds: ['u-me'] },
  { tournamentId: 't5', name: 'Đấu đội: Hà Nội vs Đà Nẵng', format: 'team', organizerId: 'u-y', organizerName: 'Lê Hoàng', playerCount: 6, maxPlayers: 6, registrationOpen: false, status: 'active', teamCount: 2, boardCount: 3, clubName: 'Caro Đà Nẵng', entryUserIds: [] },
  { tournamentId: 't6', name: 'Giải Tân Binh Tháng 11', format: 'swiss', organizerId: 'u-z', organizerName: 'Nguyễn Thị Hà', playerCount: 20, maxPlayers: 20, registrationOpen: false, status: 'completed', entryUserIds: [] },
];

const names = ['Minh Anh', 'Trần Quốc Bảo', 'Phạm Đức Huy', 'Lê Thu Trang', 'Võ Thành Nam', 'Đặng Gia Khánh', 'Bùi Ngọc Ánh', 'Hoàng Minh Tuấn'];
const entries = names.map((n, i) => ({ entryId: 'e' + i, userId: i === 0 ? 'u-me' : 'u' + i, displayName: n, isGuest: false, seed: i + 1, finalRank: null, withdrawn: false }));
const P = (id, r, a, b, state, extra = {}) => ({ pairingId: id, tournamentId: 't4', roundId: 'r' + r, roundIndex: r, bracketMatchId: null, player1EntryId: a, player2EntryId: b, state, proposedTime: null, reportedBy: null, disputed: false, overdue: false, noShowCount: 0, agreedTime: null, rescheduleRequest: null, readyPlayers: [], deadline: iso(30), pairedAt: iso(-r), result: null, games: [], seriesScore: null, startedAt: null, endedAt: null, ...extra });
const W = (w) => ({ state: 'Completed', result: { winnerEntryId: w, reason: 'win' }, endedAt: iso(-20) });
const pairings = [
  P('p11', 1, 'e0', 'e4', 'Completed', W('e0')), P('p12', 1, 'e1', 'e5', 'Completed', W('e1')), P('p13', 1, 'e2', 'e6', 'Completed', W('e6')), P('p14', 1, 'e3', 'e7', 'Completed', W('e3')),
  P('p21', 2, 'e0', 'e1', 'Completed', W('e0')), P('p22', 2, 'e3', 'e6', 'Completed', W('e3')), P('p23', 2, 'e4', 'e5', 'Completed', W('e5')), P('p24', 2, 'e2', 'e7', 'Completed', W('e2')),
  P('p31', 3, 'e0', 'e3', 'Ready', { agreedTime: iso(2.5), readyPlayers: [] }),
  P('p32', 3, 'e1', 'e6', 'InProgress', { agreedTime: iso(-0.2), startedAt: iso(-0.2) }),
  P('p33', 3, 'e5', 'e2', 'Reported', { proposedTime: iso(20), reportedBy: 'e5' }),
  P('p34', 3, 'e4', 'e7', 'Negotiating', { deadline: iso(14) }),
];
const ruleSet = { winningRule: 'caro', boardSize: 15, timeControl: { initialMs: 600000, incrementMs: 5000 }, schedulingWindowMs: 48 * H, maxPlayers: 64, matchMode: 'single' };
const detailActive = { tournamentId: 't4', name: 'Swiss Mở Rộng Toàn Quốc', format: 'swiss', organizerId: 'u-org', organizerName: 'Play3CR', ruleSet, status: 'active', entries, createdAt: iso(-200), startedAt: iso(-60), completedAt: null, currentRoundIndex: 3, totalRounds: 5, bracket: null };
const detailDraft = { tournamentId: 't1', name: 'Cúp Mùa Đông 2026', format: 'swiss', organizerId: 'u-org', organizerName: 'Hội Caro Hà Nội', ruleSet: { ...ruleSet, maxPlayers: 32 }, status: 'draft', entries: entries.slice(1, 8), createdAt: iso(-50), startedAt: null, completedAt: null, currentRoundIndex: null, totalRounds: 5, bracket: null };

module.exports = { ME, list, detail: { t4: { tournament: detailActive, pairings }, t1: { tournament: detailDraft, pairings: [] } } };
