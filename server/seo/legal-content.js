'use strict';

/**
 * legal-content.js — /terms, /privacy, /fair-play (#725), rendered by guides.js with kind 'legal'.
 * DRAFT until the owner approves the wording. Every statement about data must match the code:
 * DM retention (DmService DM_TTL_MS), club chat (ClubService CHAT_KEEP), fair-play presence (FairPlayPresence KEEP_MS),
 * diagnostics (DIAG_RETENTION_DAYS), sessions (7 days, guests 24 hours). Change one, change the text here.
 */

const MAIL = 'nguyenminhfptu@gmail.com';
const FB = 'https://www.facebook.com/nigimh';
const s = (id, heading, paragraphs = [], list) => ({ id, heading, paragraphs, list });
const contact = {
  vi: s('contact', 'Liên hệ', [`Play3CR do Nguyễn Minh vận hành. Email: ${MAIL}. Facebook: ${FB}`]),
  en: s('contact', 'Contact', [`Play3CR is operated by Nguyễn Minh. Email: ${MAIL}. Facebook: ${FB}`]),
};

function page(key, related, vi, en) {
  const copy = (l, c, updated) => ({ ...c, lead: `${c.lead} ${updated}`, title: `${c.h1} — Play3CR`, crumb: c.h1, sections: [...c.sections, contact[l]] });
  return { key, kind: 'legal', path: `/${key}`, related, vi: copy('vi', vi, 'Cập nhật ngày 26/12/2026.'), en: copy('en', en, 'Last updated 26 December 2026.') };
}

const LEGAL = [
  page('terms', [], {
    h1: 'Điều khoản sử dụng',
    description: 'Điều khoản sử dụng nền tảng cờ Caro trực tuyến Play3CR: tài khoản, hành vi bị cấm, nội dung người dùng và xử lý vi phạm.',
    lead: 'Khi sử dụng Play3CR, bạn đồng ý với các điều khoản dưới đây.',
    sections: [
      s('accounts', 'Tài khoản', ['Play3CR miễn phí cho mọi lứa tuổi. Người dưới 16 tuổi cần được cha mẹ hoặc người giám hộ đồng ý trước khi sử dụng.', 'Bạn có thể chơi với tư cách khách hoặc đăng ký tài khoản. Bạn chịu trách nhiệm giữ kín mật khẩu và về mọi hoạt động diễn ra trên tài khoản của mình.']),
      s('conduct', 'Hành vi bị cấm', [], [
        'Xúc phạm, quấy rối, đe doạ người khác hoặc gửi tin nhắn rác.',
        'Đặt tên, ảnh đại diện hoặc đăng nội dung tục tĩu, trái pháp luật hay mạo danh người khác.',
        'Gian lận trong thi đấu, theo Quy định thi đấu công bằng.',
        'Dùng công cụ tự động, khai thác lỗi, tấn công hoặc làm gián đoạn dịch vụ.',
      ]),
      s('content', 'Nội dung của người dùng', ['Bạn chịu trách nhiệm về nội dung mình đăng. Chúng tôi có thể ẩn hoặc xoá nội dung vi phạm.']),
      s('enforcement', 'Xử lý vi phạm', ['Tuỳ mức độ, chúng tôi có thể cảnh cáo, huỷ điểm Elo, khoá tài khoản tạm thời hoặc vĩnh viễn. Bạn có thể khiếu nại qua email; chúng tôi phản hồi trong 7 ngày.']),
      s('service', 'Phạm vi dịch vụ', ['Dịch vụ được cung cấp theo hiện trạng và có thể gián đoạn, thay đổi hoặc ngừng một phần. Chúng tôi không bảo đảm dịch vụ luôn liên tục và không có lỗi.', 'Khi điều khoản thay đổi, ngày cập nhật ở đầu trang sẽ được sửa. Việc tiếp tục sử dụng đồng nghĩa với việc bạn chấp nhận bản mới.']),
    ],
  }, {
    h1: 'Terms of Use',
    description: 'Terms of use of the Play3CR online Gomoku platform: accounts, prohibited conduct, user content and enforcement.',
    lead: 'By using Play3CR you agree to the terms below.',
    sections: [
      s('accounts', 'Accounts', ['Play3CR is free for all ages. Anyone under 16 needs the consent of a parent or guardian before using it.', 'You may play as a guest or register an account. You are responsible for keeping your password secret and for everything done with your account.']),
      s('conduct', 'Prohibited conduct', [], [
        'Insulting, harassing or threatening others, or sending spam.',
        'Names, avatars or posts that are obscene, unlawful or impersonate someone else.',
        'Cheating, as described in the Fair Play Policy.',
        'Using automated tools, exploiting bugs, attacking or disrupting the service.',
      ]),
      s('content', 'User content', ['You are responsible for what you post. We may hide or remove content that breaks these terms.']),
      s('enforcement', 'Enforcement', ['Depending on severity we may warn you, annul Elo points, or suspend your account temporarily or permanently. You may appeal by email; we reply within 7 days.']),
      s('service', 'The service', ['The service is provided as is and may be interrupted, changed or partly discontinued. We do not promise it will always be available or free of errors.', 'When these terms change, the date at the top is updated. Continued use means you accept the new version.']),
    ],
  }),
  page('privacy', [], {
    h1: 'Chính sách quyền riêng tư',
    description: 'Nền tảng cờ Caro Play3CR thu thập dữ liệu gì, dùng làm gì, lưu bao lâu và cách yêu cầu xoá tài khoản.',
    lead: 'Trang này cho biết Play3CR thu thập dữ liệu gì, dùng để làm gì và lưu trong bao lâu.',
    sections: [
      s('collect', 'Dữ liệu chúng tôi thu thập', [], [
        'Tài khoản: tên đăng nhập, tên hiển thị và mật khẩu đã được băm. Chúng tôi không lưu mật khẩu dạng đọc được.',
        'Đăng nhập bằng Google: mã định danh tài khoản Google và tên của bạn. Địa chỉ email không được lưu, nhưng phần đầu của địa chỉ được dùng để tạo tên đăng nhập.',
        'Hồ sơ do bạn tự điền: ảnh đại diện, giới thiệu, quốc gia, thành phố.',
        'Hoạt động: ván đấu và nước đi, điểm Elo, bài thế cờ, giải đấu, hội nhóm, bạn bè và tin nhắn.',
        'Dữ liệu kỹ thuật: địa chỉ IP, vị trí ước tính theo IP và thông tin trình duyệt, ghi trong nhật ký máy chủ. Tài khoản đăng ký còn được lưu lịch sử các địa chỉ IP gần đây kèm vị trí ước tính.',
        'Thi đấu công bằng: số lần mất kết nối và thời gian rời tab trong ván xếp hạng.',
      ]),
      s('use', 'Mục đích sử dụng', ['Dữ liệu được dùng để vận hành trò chơi, hiển thị hồ sơ và bảng xếp hạng, bảo vệ hệ thống, phát hiện gian lận và xử lý lỗi. Chúng tôi không bán dữ liệu của bạn.']),
      s('retention', 'Thời gian lưu', [], [
        'Tin nhắn riêng: 3 ngày.',
        'Trò chuyện hội nhóm: giữ 200 tin gần nhất của mỗi hội.',
        'Dữ liệu thi đấu công bằng và kết quả chẩn đoán kết nối: 90 ngày.',
        'Phiên đăng nhập: 7 ngày; phiên khách: 24 giờ.',
        'Lịch sử địa chỉ IP: tối đa 50 địa chỉ gần nhất của mỗi tài khoản.',
        'Tài khoản và lịch sử ván đấu: đến khi bạn yêu cầu xoá.',
      ]),
      s('cookies', 'Cookie và bộ nhớ trình duyệt', ['Play3CR dùng cookie để duy trì đăng nhập, ghi nhớ ngôn ngữ, giao diện và ổn định kết nối. Bộ nhớ trình duyệt lưu các tuỳ chọn như âm thanh và bàn cờ.']),
      s('third', 'Dịch vụ bên thứ ba', ['Lưu lượng truy cập đi qua Cloudflare để tăng tốc và chống tấn công. Cloudflare Web Analytics đo lượt truy cập và tốc độ tải trang; Cloudflare cũng có thể được dùng để kiểm tra chống bot. Google tham gia khi bạn chọn đăng nhập bằng Google. Máy chủ được thuê từ nhà cung cấp hạ tầng.']),
      s('rights', 'Quyền của bạn', [`Để xem, sửa hoặc xoá dữ liệu, hãy gửi email đến ${MAIL} kèm tên đăng nhập. Chúng tôi xác minh bạn là chủ tài khoản rồi xử lý trong 30 ngày.`, 'Ván đấu đã chơi có thể được giữ lại, không còn liên kết với tài khoản, vì đó cũng là lịch sử của đối thủ; tên hiển thị tại thời điểm chơi vẫn có thể xuất hiện. Bản sao lưu có thể còn chứa dữ liệu đã xoá trong một thời gian.']),
    ],
  }, {
    h1: 'Privacy Policy',
    description: 'What data the Play3CR Gomoku platform collects, why, how long it is kept and how to delete your account.',
    lead: 'This page explains what data Play3CR collects, what it is used for and how long it is kept.',
    sections: [
      s('collect', 'Data we collect', [], [
        'Account: username, display name and a hashed password. We never store a readable password.',
        'Google sign-in: your Google account identifier and name. The email address is not stored, but its first part is used to build your username.',
        'Profile details you fill in: avatar, bio, country, city.',
        'Activity: games and moves, Elo ratings, puzzles, tournaments, clubs, friends and messages.',
        'Technical data: IP address, approximate location derived from it and browser details, written to server logs. For registered accounts we also keep a history of recent IP addresses and their approximate location.',
        'Fair play: disconnect count and time away from the tab in rated games.',
      ]),
      s('use', 'How it is used', ['Data is used to run the game, show profiles and rankings, protect the system, detect cheating and fix faults. We do not sell your data.']),
      s('retention', 'How long it is kept', [], [
        'Private messages: 3 days.',
        'Club chat: the latest 200 messages of each club.',
        'Fair-play data and connection diagnostic results: 90 days.',
        'Sign-in sessions: 7 days; guest sessions: 24 hours.',
        'IP history: at most the 50 most recent addresses per account.',
        'Account and game history: until you ask for deletion.',
      ]),
      s('cookies', 'Cookies and browser storage', ['Play3CR uses cookies to keep you signed in, remember language and theme, and keep the connection stable. Browser storage keeps preferences such as sound and board.']),
      s('third', 'Third parties', ['Traffic passes through Cloudflare for speed and protection against attacks. Cloudflare Web Analytics measures visits and page speed, and Cloudflare may also be used for anti-bot checks. Google is involved when you choose Google sign-in. The server is rented from a hosting provider.']),
      s('rights', 'Your rights', [`To see, correct or delete your data, email ${MAIL} with your username. We verify that the account is yours and act within 30 days.`, 'Games you played may be kept, no longer linked to your account, because they are also your opponent’s history; the display name used at the time may still appear. Backups may hold deleted data for a while.']),
    ],
  }),
  page('fair-play', [], {
    h1: 'Quy định thi đấu công bằng',
    description: 'Quy định chống gian lận cờ Caro trên Play3CR: hành vi bị cấm, cách phát hiện, hình thức xử lý và khiếu nại.',
    lead: 'Mọi kỳ thủ phải thi đấu bằng chính khả năng của mình.',
    sections: [
      s('banned', 'Hành vi bị cấm trong ván xếp hạng và giải đấu', [], [
        'Dùng engine, phần mềm gợi ý nước đi hoặc nhờ người khác trợ giúp.',
        'Thông đồng, dàn xếp kết quả hoặc cố ý thua.',
        'Dùng nhiều tài khoản để đẩy điểm Elo, thi hộ hoặc dùng chung tài khoản.',
        'Cố ý ngắt kết nối hoặc lợi dụng lỗi để tránh thua.',
      ]),
      s('detect', 'Phát hiện', ['Trong ván xếp hạng, hệ thống ghi số lần mất kết nối và thời gian rời tab để đội ngũ xem xét; dữ liệu này được xoá sau 90 ngày và không tự động đổi kết quả. Đội ngũ cũng có thể phân tích ván đấu và xem xét báo cáo của người chơi.']),
      s('penalty', 'Hình thức xử lý', ['Tuỳ mức độ: cảnh cáo, huỷ điểm Elo, khoá tài khoản tạm thời; tái phạm thì khoá vĩnh viễn.']),
      s('appeal', 'Khiếu nại', [`Gửi email đến ${MAIL} kèm tên đăng nhập và nội dung khiếu nại. Chúng tôi phản hồi trong 7 ngày.`]),
    ],
  }, {
    h1: 'Fair Play Policy',
    description: 'Gomoku anti-cheating rules on Play3CR: prohibited behaviour, detection, sanctions and appeals.',
    lead: 'Every player must compete with their own skill.',
    sections: [
      s('banned', 'Prohibited in rated and tournament games', [], [
        'Using an engine, move-suggestion software or help from another person.',
        'Collusion, fixing results or losing on purpose.',
        'Using several accounts to raise Elo, playing for someone else or sharing an account.',
        'Disconnecting on purpose or exploiting bugs to avoid a loss.',
      ]),
      s('detect', 'Detection', ['In rated games the system records disconnect count and time away from the tab for staff review; this data is deleted after 90 days and never changes a result by itself. Staff may also analyse games and review player reports.']),
      s('penalty', 'Sanctions', ['Depending on severity: a warning, annulled Elo points, a temporary suspension; repeat offences lead to a permanent ban.']),
      s('appeal', 'Appeals', [`Email ${MAIL} with your username and your case. We reply within 7 days.`]),
    ],
  }),
];

module.exports = { LEGAL };
