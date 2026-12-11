/** texts.ts — v2-only texts (v1's come from client/js/i18n.js). Data only: vite.config.ts reads it for the static shell (#589). */
export type Lang = 'vi' | 'en';

export const OWN: Record<Lang, Record<string, string>> = {
  vi: {
    'v2.create': 'Tạo phòng', 'v2.create_rated': 'Tạo phòng xếp hạng', 'v2.join': 'Vào phòng', 'v2.room_code': 'Mã phòng', 'v2.lab': 'Đo máy', 'v2.sit': 'Ngồi vào',
    'v2.stand': 'Đứng dậy', 'v2.back_to_game': 'Ván của bạn đang chạy', 'v2.back': 'Quay lại ván', 'v2.analyze': 'Phân tích bằng engine',
    'v2.engine_stop': 'Tắt engine', 'v2.engine_elsewhere': 'Engine đang chạy ở tab khác', 'v2.engine_take': 'Chạy ở đây',
    'v2.engine_error': 'Engine không chạy được ({code})', 'v2.engine_loading': 'Đang tải engine…', 'v2.engine_searching': 'Đang tính…',
    'v2.engine_paused': 'Engine đã tắt khi tab bị ẩn', 'v2.not_ported': 'Bản v2 chưa có phần khai cuộc này.', 'v2.open_v1': 'Mở bằng bản hiện tại',
    'v2.not_found': 'Không có trang này', 'v2.presence_active': 'Đang ở bàn', 'v2.presence_away': 'Rời tab', 'v2.presence_disconnected': 'Mất kết nối',
    'v2.back_locked': 'Để thoát, hãy bấm nút Rời phòng ở góc trên.', 'v2.back_locked_tmatch': 'Để thoát, hãy bấm nút mũi tên ở góc trên.', 'v2.back_locked_match': 'Trận đấu đang diễn ra, chưa thể quay lại.', 'v2.win': '{name} thắng', 'v2.copy': 'Chép kết quả', 'v2.copied': 'Đã chép', 'v2.draw': 'Hoà', 'v2.best': 'Nước tốt nhất', 'v2.depth': 'Độ sâu', 'v2.threads': 'Luồng', 'v2.speed': 'Tốc độ',
    'v2.dm_title': 'Tin nhắn', 'v2.dm_empty': 'Chưa có cuộc trò chuyện nào.', 'v2.dm_back': 'Danh sách', 'v2.dm_open': 'Mở tin nhắn',
    'v2.filter_all': 'Tất cả', 'v2.filter_open': 'Đang mở', 'v2.filter_live': 'Đang chơi', 'v2.search_rooms': 'Tìm phòng hoặc người chơi…',
    'v2.challenge_accept': 'Chấp nhận', 'v2.challenge_decline': 'Từ chối', 'v2.challenge_gone': 'Lời thách đấu đã hết hạn.',
    'v2.engine_ply': 'Nước phân tích', 'v2.engine_eval': 'Đánh giá',
    'v2.engine_line': 'Biến chính', 'v2.diagnostics': 'Chẩn đoán mạng',
    'v2.puzzle_unsaved_leave': 'Bạn có thay đổi chưa lưu. Rời trang này và bỏ các thay đổi?',
    'v2.page_load_failed': 'Không tải được trang này', 'v2.reload': 'Tải lại trang',
  },
  en: {
    'v2.create': 'Create room', 'v2.create_rated': 'Create rated room', 'v2.join': 'Join room', 'v2.room_code': 'Room code', 'v2.lab': 'Device check', 'v2.sit': 'Sit here',
    'v2.stand': 'Stand up', 'v2.back_to_game': 'Your game is still running', 'v2.back': 'Back to the game', 'v2.analyze': 'Analyse with the engine',
    'v2.engine_stop': 'Turn the engine off', 'v2.engine_elsewhere': 'The engine runs in another tab', 'v2.engine_take': 'Run it here',
    'v2.engine_error': 'The engine could not run ({code})', 'v2.engine_loading': 'Loading the engine…', 'v2.engine_searching': 'Searching…',
    'v2.engine_paused': 'The engine was turned off while the tab was hidden', 'v2.not_ported': 'v2 does not have this opening yet.', 'v2.open_v1': 'Open the current version',
    'v2.not_found': 'No such page', 'v2.presence_active': 'At the board', 'v2.presence_away': 'Tab in background', 'v2.presence_disconnected': 'Disconnected',
    'v2.back_locked': 'To leave, use the Leave button at the top.', 'v2.back_locked_tmatch': 'To leave, use the arrow button at the top.', 'v2.back_locked_match': 'The match is still on, so Back is off.', 'v2.win': '{name} wins', 'v2.copy': 'Copy results', 'v2.copied': 'Copied', 'v2.draw': 'Draw', 'v2.best': 'Best move', 'v2.depth': 'Depth', 'v2.threads': 'Threads', 'v2.speed': 'Speed',
    'v2.dm_title': 'Messages', 'v2.dm_empty': 'No conversations yet.', 'v2.dm_back': 'Threads', 'v2.dm_open': 'Open messages',
    'v2.filter_all': 'All', 'v2.filter_open': 'Open', 'v2.filter_live': 'Live', 'v2.search_rooms': 'Search rooms or players…',
    'v2.challenge_accept': 'Accept', 'v2.challenge_decline': 'Decline', 'v2.challenge_gone': 'Challenge expired.',
    'v2.engine_ply': 'Analysed ply', 'v2.engine_eval': 'Eval',
    'v2.engine_line': 'Line', 'v2.diagnostics': 'Diagnostics',
    'v2.puzzle_unsaved_leave': 'You have unsaved changes. Leave this page and discard them?',
    'v2.page_load_failed': 'This page could not be loaded', 'v2.reload': 'Reload the page',
  },
};
