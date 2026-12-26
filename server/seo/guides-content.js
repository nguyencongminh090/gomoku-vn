'use strict';

/**
 * guides-content.js — bilingual copy and board diagrams for static SEO guide pages (#616).
 *
 * Every rule statement matches Play3CR's actual engine:
 *   server/managers/{rules,GameEngine,RenjuOpening,RoomManager}.js & docs/knowledge/renju-rif-rules.md
 * Never promises playing vs AI/bots (docs/knowledge/seo-public-pages.md).
 * Titles ≤ 60 chars, descriptions ≤ 160 chars; vi descriptions contain "cờ caro", en contain "gomoku".
 */

/** Shared CSS-grid board diagrams (same legend as client/js/room-rules-guide.js). */
const DIAGRAMS = {
  intro: { rows: ['.........', '...o.....', '..XXXXX..', '....oo...', '......o..'], tone: 'info' },
  fiveWin: { rows: ['.xxxxx..'], tone: 'ok' },
  sixWin: { rows: ['.xxxxxx.'], tone: 'ok' },
  sixNo: { rows: ['.xxxxxx.'], tone: 'no' },
  caroOne: { rows: ['oxxxxx..'], tone: 'ok' },
  caroTwo: { rows: ['oxxxxxo.'], tone: 'no' },
  caroEdge: { rows: ['xxxxxo..'], tone: 'ok', leftEdge: true },
  renjuFive: { rows: ['.xxxxx..'], tone: 'ok' },
  renjuOver: { rows: ['.xxxxxx.'], tone: 'no' },
  renjuWhiteSix: { rows: ['.oooooo.'], tone: 'ok' },
  renju33: { rows: ['.......', '...x...', '...x...', '.xx*...', '.......', '.......', '.......'], tone: 'no' },
  renju44: { rows: ['...x...', '...x...', '...x...', 'xxx*...', '.......', '.......', '.......'], tone: 'no' },
  wallFirst: { rows: ['.....', '.....', '..#..', '...*.', '.....'], tone: 'info' },
  portalLine: { rows: ['xxx@....@xx'], tone: 'ok' },
  swap2Three: { rows: ['.......', '.......', '..3....', '...12..', '.......', '.......', '.......'], tone: 'info' },
  swap2Five: { rows: ['.......', '....5..', '..3....', '...12..', '...4...', '.......', '.......'], tone: 'info' },
  taraZones: { rows: ['.........', '.........', '.........', '..3......', '....1....', '.....2...', '.........', '....4....', '.........'], tone: 'info', zones: true },
  yamaOffers: { rows: ['.......', '.*.....', '..3....', '...12..', '.....*.', '....4..', '..*....'], tone: 'info' },
};

const UI = {
  vi: {
    siteNav: 'Điều hướng chính',
    mobileNav: 'Thanh điều hướng',
    breadcrumbLabel: 'Đường dẫn trang',
    home: 'Trang chủ',
    rules: 'Luật chơi',
    rooms: 'Phòng',
    tournaments: 'Giải đấu',
    tournamentsShort: 'Giải',
    rankings: 'Xếp hạng',
    clubs: 'Hội nhóm',
    puzzles: 'Puzzle',
    me: 'Tôi',
    login: 'Đăng nhập',
    otherLangLabel: 'English',
    otherLangShort: 'EN',
    eyebrow: 'Hướng dẫn luật chơi Play3CR',
    playCta: 'Vào phòng chơi ngay',
    puzzleCta: 'Luyện puzzle cờ caro',
    ctaHeading: 'Sẵn sàng áp dụng vào ván đấu?',
    ctaBody: 'Chơi trực tuyến miễn phí với người thật, tính điểm Elo theo từng bộ luật hoặc giải thế cờ mỗi ngày.',
    relatedHeading: 'Đọc tiếp các hướng dẫn chi tiết',
    readGuide: 'Xem hướng dẫn →',
    allRulesLink: 'Tổng hợp luật chơi',
    imageAlt: 'Play3CR — Hướng dẫn luật chơi Cờ Caro và Gomoku',
  },
  en: {
    siteNav: 'Main navigation',
    mobileNav: 'Navigation bar',
    breadcrumbLabel: 'Breadcrumb',
    home: 'Home',
    rules: 'Rules',
    rooms: 'Rooms',
    tournaments: 'Tournaments',
    tournamentsShort: 'Events',
    rankings: 'Rankings',
    clubs: 'Clubs',
    puzzles: 'Puzzles',
    me: 'Me',
    login: 'Log in',
    otherLangLabel: 'Tiếng Việt',
    otherLangShort: 'VI',
    eyebrow: 'Play3CR Rules & Guides',
    playCta: 'Play in a live room',
    puzzleCta: 'Train with puzzles',
    ctaHeading: 'Ready to play a real match?',
    ctaBody: 'Play free online matches against real opponents, earn per-rule Elo ratings, or sharpen tactics with puzzles.',
    relatedHeading: 'Explore detailed rule guides',
    readGuide: 'Read guide →',
    allRulesLink: 'All rules overview',
    imageAlt: 'Play3CR — Gomoku and Caro Rules Guide',
  },
};

const GUIDES = [
  {
    key: 'rules',
    path: '/rules',
    related: ['caro-rules', 'renju', 'wall-portal'],
    vi: {
      crumb: 'Luật chơi',
      title: 'Luật Chơi Cờ Caro & Gomoku Đầy Đủ — Play3CR',
      description: 'Hướng dẫn đầy đủ luật chơi cờ caro trên Play3CR: Caro VN chặn 2 đầu, Standard, Freestyle, Renju, khai cuộc Swap2, biến thể Wall và Portal.',
      h1: 'Luật chơi Cờ Caro & Gomoku trên Play3CR',
      lead: 'Mục tiêu của cờ caro (Gomoku) là nối các quân cùng màu thành một hàng ngang, dọc hoặc chéo. Điều kiện thắng cụ thể, nước cấm và cách khai cuộc phụ thuộc vào bộ luật của bàn chơi.',
      cardTitle: 'Tổng hợp luật chơi Cờ Caro',
      cardDesc: 'Cách chơi cơ bản, bảng so sánh 4 luật thắng và liên kết nhanh tới từng hướng dẫn chuyên sâu.',
      sections: [
        {
          id: 'basics',
          heading: 'Cách chơi cơ bản',
          paragraphs: [
            'Hai người chơi cầm quân Đen và quân Trắng, luân phiên đặt mỗi lượt một quân vào giao điểm trống trên bàn cờ. Quân đã đặt xuống sẽ giữ nguyên vị trí đến hết ván.',
          ],
          list: [
            'Với khai cuộc tự do, quân Đen đi nước đầu tiên.',
            'Ván đấu kết thúc ngay khi một bên hoàn thành hàng thắng hợp lệ theo luật của bàn.',
            'Hết giờ là thua; khi bàn đầy chưa có người thắng hoặc hai bên đồng ý Cầu hoà thì ván hoà.',
            'Ở bàn giao hữu có thể xin lùi nước hoặc thêm giờ; ở bàn xếp hạng kết quả được tính vào điểm Elo riêng cho từng bộ luật.',
          ],
          examples: [
            { diagram: 'intro', caption: 'Năm quân Đen nối thành một hàng ngang hợp lệ.' },
          ],
        },
        {
          id: 'compare',
          heading: 'So sánh 4 bộ luật thắng trên Play3CR',
          paragraphs: [
            'Mỗi phòng chơi và bảng xếp hạng Elo trên Play3CR dùng một trong bốn bộ luật thắng sau:',
          ],
          table: {
            headers: ['Bộ luật', 'Điều kiện thắng', 'Hàng 6+ quân', 'Nước cấm / Chặn 2 đầu'],
            rows: [
              ['Caro VN', '5+ quân, tối đa 1 đầu bị chặn', 'Thắng (nếu không bị chặn 2 đầu)', 'Bị quân đối thủ chặn cả 2 đầu không thắng; mép bàn & ô khoá là đầu mở'],
              ['Standard', 'Đúng 5 quân liên tiếp', 'Không thắng, ván tiếp tục', 'Không có nước cấm; bị chặn 2 đầu vẫn thắng'],
              ['Freestyle', 'Từ 5 quân liên tiếp trở lên', 'Thắng', 'Không có nước cấm, không tính chặn 2 đầu'],
              ['Renju', 'Đen đúng 5; Trắng từ 5+', 'Đen thua ngay; Trắng thắng', 'Đen cấm 6+, tam tam (3-3) và tứ tứ (4-4) trừ khi cùng nước tạo đúng 5'],
            ],
          },
          note: 'Khi tạo phòng chọn được Caro VN, Standard, Freestyle và Renju. Renju còn có trong giải đấu và mục Puzzle.',
        },
        {
          id: 'variants-openings',
          heading: 'Biến thể bàn cờ & thủ tục khai cuộc',
          paragraphs: [
            'Để giảm lợi thế đi trước và tạo chiều sâu chiến thuật, Play3CR hỗ trợ các tuỳ chọn khai cuộc và biến thể bàn cờ riêng:',
          ],
          list: [
            'Swap2: người đi trước đặt 3 quân đầu; đối thủ chọn cầm màu hoặc đặt thêm 2 quân rồi trả quyền chọn màu.',
            'Taraguchi-10 & Yamaguchi: hai thủ tục khai cuộc chuẩn quốc tế dành riêng cho Renju 15×15 (tự động tắt Swap2, Wall và Portal).',
            'Wall (Ô khoá): đặt các ô không thể đi trên bàn, chia cắt đường quân và áp dụng vùng đặt nước đầu tiên.',
            'Portal (Hố đen): cặp ô dịch chuyển nối liền hàng quân xuyên bàn cờ theo cùng hướng (không dùng chung với Renju).',
          ],
        },
      ],
    },
    en: {
      crumb: 'Rules',
      title: 'Gomoku & Caro Rules: Complete Guide — Play3CR',
      description: 'Complete gomoku and caro rules guide on Play3CR: Caro VN, Standard, Freestyle, Renju forbidden moves, Swap2 opening, plus Wall and Portal variants.',
      h1: 'Gomoku & Caro Rules on Play3CR',
      lead: 'In Gomoku (also called Caro or Five in a Row), two players alternate placing Black and White stones on empty intersections to build an unbroken horizontal, vertical, or diagonal line. The exact winning rule, restrictions, and opening depend on the room setup.',
      cardTitle: 'Complete Gomoku & Caro Rules',
      cardDesc: 'Core gameplay, a 4-way comparison table of winning rules, and links to every deep-dive guide.',
      sections: [
        {
          id: 'basics',
          heading: 'How to play',
          paragraphs: [
            'Players take turns placing one stone per turn on any empty intersection. Stones never move once placed.',
          ],
          list: [
            'With a free opening, Black plays the first move.',
            'The game ends immediately when either player completes a valid winning line under the room rule.',
            'Running out of clock loses on time. A full board with no winner or a mutual draw agreement ends in a draw.',
            'Casual tables allow undo and extra-time requests; rated tables update separate Elo leaderboards per winning rule.',
          ],
          examples: [
            { diagram: 'intro', caption: 'Five Black stones connected in a horizontal row.' },
          ],
        },
        {
          id: 'compare',
          heading: 'Comparing the 4 winning rules',
          paragraphs: [
            'Every room, tournament, puzzle, and Elo rating category on Play3CR uses one of four winning rules:',
          ],
          table: {
            headers: ['Rule', 'Winning line', 'Overline (6+)', 'Special restrictions'],
            rows: [
              ['Caro VN', '5+ in a row, at most 1 end blocked', 'Wins unless both ends blocked', 'Blocked on both ends by opponent stones does not win; board edge & walls count as open'],
              ['Standard', 'Exactly 5 in a row', 'Does not win; play continues', 'No forbidden moves; blocked ends still win'],
              ['Freestyle', '5 or more in a row', 'Wins', 'No forbidden moves and no two-end block rule'],
              ['Renju', 'Black exact 5; White 5+', 'Black loses; White wins', 'Black forfeits on 6+, double-three (3-3), or double-four (4-4) unless the move makes exact 5'],
            ],
          },
          note: 'Caro VN, Standard, Freestyle and Renju can all be chosen when you create a room. Renju is also in tournaments and tactical puzzles.',
        },
        {
          id: 'variants-openings',
          heading: 'Openings and board variants',
          paragraphs: [
            'Play3CR pairs the winning rules with balanced opening procedures and original board modifiers:',
          ],
          list: [
            'Swap2: Player 1 places three opening stones; Player 2 picks a color or adds two more stones and lets Player 1 choose.',
            'Taraguchi-10 & Yamaguchi: official RIF opening procedures for 15×15 Renju rooms (Swap2, Wall, and Portal are turned off).',
            'Wall: blocked cells split lines and add opening placement rules outside Renju.',
            'Portal: paired black-hole cells connect lines across the board along the same direction (disabled in Renju).',
          ],
        },
      ],
    },
  },
  {
    key: 'caro-rules',
    path: '/guides/caro-rules',
    related: ['renju', 'wall-portal', 'rules'],
    vi: {
      crumb: 'Caro VN, Gomoku & Swap2',
      title: 'Luật Caro Chặn 2 Đầu, Gomoku & Swap2 — Play3CR',
      description: 'Phân biệt luật cờ caro chặn 2 đầu (Caro VN), Gomoku Standard đúng 5 quân, Freestyle từ 5 quân và cách khai cuộc Swap2 công bằng trên Play3CR.',
      h1: 'Luật Caro chặn 2 đầu, Gomoku & Khai cuộc Swap2',
      lead: 'Người mới chơi cờ caro online thường nhầm giữa luật Caro Việt Nam (chặn 2 đầu), Gomoku Standard (đúng 5 quân) và Freestyle (từ 5 quân trở lên). Trang này tóm tắt chính xác cách máy chủ Play3CR chấm thắng cho từng luật.',
      cardTitle: 'Caro chặn 2 đầu, Gomoku & Swap2',
      cardDesc: 'Phân biệt rõ Caro VN, Standard, Freestyle và 3 bước khai cuộc Swap2 bằng minh hoạ bàn cờ.',
      sections: [
        {
          id: 'caro-vn',
          heading: 'Luật Caro VN (chặn 2 đầu)',
          paragraphs: [
            'Đây là luật cờ caro phổ biến nhất tại Việt Nam: cần ít nhất 5 quân liên tiếp theo hàng ngang, dọc hoặc chéo, với điều kiện không bị quân đối thủ chặn cả hai đầu.',
          ],
          list: [
            'Chỉ quân của đối thủ đứng sát ngay hai đầu mới tính là chặn.',
            'Nếu một đầu bị đối thủ chặn và đầu kia trống, hàng 5+ quân vẫn thắng.',
            'Nếu cả hai đầu đều có quân đối thủ chặn sát, hàng đó không thắng (dù dài 5 hay 6 quân).',
            'Mép bàn cờ và ô khoá (Wall) đều được tính là đầu mở — không tính là bị chặn.',
          ],
          examples: [
            { diagram: 'caroOne', caption: 'Chỉ bị chặn một đầu bởi Trắng: Đen thắng.' },
            { diagram: 'caroTwo', caption: 'Bị Trắng chặn cả hai đầu: chưa thắng, ván tiếp tục.' },
            { diagram: 'caroEdge', caption: 'Mép bàn bên trái tính là đầu mở: Đen thắng.' },
          ],
        },
        {
          id: 'standard-vs-freestyle',
          heading: 'Gomoku Standard vs Freestyle',
          paragraphs: [
            'Cả Standard và Freestyle đều không có luật chặn 2 đầu và không có nước cấm cho bên đi trước. Điểm khác biệt duy nhất nằm ở hàng từ 6 quân trở lên (trường liên):',
          ],
          list: [
            'Freestyle (Tự do): từ 5 quân liên tiếp trở lên là thắng ngay, kể cả khi nối hai đoạn thành 6 hoặc 7 quân.',
            'Standard (Tiêu chuẩn): bắt buộc đúng 5 quân liên tiếp mới thắng. Nếu một nước đi chỉ tạo hàng 6+ quân thì không tính thắng và ván cờ tiếp tục.',
            'Trong cả hai luật, đầu hàng bị đối thủ chặn hay để trống đều thắng như nhau.',
          ],
          examples: [
            { diagram: 'fiveWin', caption: '5 quân liên tiếp: thắng ở cả Freestyle và Standard.' },
            { diagram: 'sixWin', caption: 'Freestyle: hàng 6 quân vẫn thắng.' },
            { diagram: 'sixNo', caption: 'Standard: hàng 6 quân không thắng, ván tiếp tục.' },
          ],
        },
        {
          id: 'swap2',
          heading: 'Khai cuộc Swap2 (cân bằng lợi thế đi trước)',
          paragraphs: [
            'Trong cờ caro trên bàn lớn, người đi trước có lợi thế chủ động rất lớn. Khai cuộc Swap2 cân bằng ván đấu bằng cách tách người xếp thế mở màn khỏi người chọn màu quân:',
          ],
          ordered: true,
          list: [
            'Người mở thế đặt lần lượt 3 quân đầu tiên lên bàn: quân 1 (Đen), quân 2 (Trắng), quân 3 (Đen).',
            'Đối thủ có 3 lựa chọn: cầm Đen, cầm Trắng, hoặc đặt thêm 2 quân nữa (quân 4 Trắng và quân 5 Đen).',
            'Nếu đối thủ chọn đặt thêm 2 quân, quyền chọn màu Đen hoặc Trắng quay lại cho người mở thế.',
            'Ngay khi hai bên chốt màu xong, đến lượt Trắng đi nước tiếp theo.',
          ],
          examples: [
            { diagram: 'swap2Three', caption: 'Bước 1: 3 quân mở màn (1 và 3 là Đen, 2 là Trắng).' },
            { diagram: 'swap2Five', caption: 'Tuỳ chọn đặt thêm: quân 4 (Trắng) và 5 (Đen), rồi người mở thế chọn màu.' },
          ],
          note: 'Mẹo thực chiến: khi đặt 3 quân mở màn trong Swap2, hãy tạo thế cân bằng thay vì thế quá có lợi cho Đen — vì đối thủ sẽ chọn ngay màu đang ưu thế.',
        },
      ],
    },
    en: {
      crumb: 'Caro VN, Gomoku & Swap2',
      title: 'Caro vs Gomoku Rules, Standard & Swap2 — Play3CR',
      description: 'Compare Caro VN (two-ended block), Standard Gomoku (exact five), Freestyle (five or more), and the Swap2 opening with board diagrams on Play3CR.',
      h1: 'Caro vs Gomoku Rules, Standard & Swap2',
      lead: 'Players often mix up Vietnamese Caro (two-ended block), Standard Gomoku (exact five), and Freestyle Gomoku (five or more). Here is exactly how Play3CR evaluates winning lines and runs the Swap2 opening.',
      cardTitle: 'Caro vs Gomoku & Swap2',
      cardDesc: 'Clear side-by-side breakdown of Caro VN, Standard, Freestyle, and the Swap2 opening with diagrams.',
      sections: [
        {
          id: 'caro-vn',
          heading: 'Caro VN (two-ended block rule)',
          paragraphs: [
            'Caro VN requires five or more consecutive stones in any direction, with at most one end blocked by an opponent stone.',
          ],
          list: [
            'Only an adjacent opponent stone blocks an end of the line.',
            'If one end is blocked and the other is open, the line wins.',
            'If both ends are blocked by opponent stones, the line does not win regardless of its length.',
            'Board edges and Wall cells count as open ends — they never block a winning line in Caro VN.',
          ],
          examples: [
            { diagram: 'caroOne', caption: 'Only one end blocked by White: Black wins.' },
            { diagram: 'caroTwo', caption: 'Both ends blocked by White: does not win, game continues.' },
            { diagram: 'caroEdge', caption: 'Board edge on the left counts as open: Black wins.' },
          ],
        },
        {
          id: 'standard-vs-freestyle',
          heading: 'Standard vs Freestyle Gomoku',
          paragraphs: [
            'Neither Standard nor Freestyle has blocked-end rules or forbidden moves. The only difference is how overlines (six or more stones in a row) are treated:',
          ],
          list: [
            'Freestyle: five or more stones in a row wins immediately, even when joining segments into six or seven.',
            'Standard: only an exact line of five wins. If a move forms six or more in a row without an exact five elsewhere, the game continues.',
            'Blocked and unblocked ends count equally in both rules.',
          ],
          examples: [
            { diagram: 'fiveWin', caption: 'Exact five in a row wins in both Freestyle and Standard.' },
            { diagram: 'sixWin', caption: 'Freestyle: six in a row still wins.' },
            { diagram: 'sixNo', caption: 'Standard: six in a row does not win; play continues.' },
          ],
        },
        {
          id: 'swap2',
          heading: 'The Swap2 opening',
          paragraphs: [
            'Because the first player enjoys a strong initiative in Gomoku, Swap2 balances the opening by separating stone placement from color selection:',
          ],
          ordered: true,
          list: [
            'The first player places three stones anywhere on the board: move 1 (Black), move 2 (White), move 3 (Black).',
            'The second player chooses one of three options: play Black, play White, or place two more stones — move 4 (White) and move 5 (Black).',
            'If two extra stones are placed, the first player chooses which color to play.',
            'Once colors are settled, White plays the next move.',
          ],
          examples: [
            { diagram: 'swap2Three', caption: 'Step 1: three opening stones (1 & 3 Black, 2 White).' },
            { diagram: 'swap2Five', caption: 'If adding two more: 4 (White) and 5 (Black), then the opener picks a color.' },
          ],
          note: 'Practical tip: aim for an approximately balanced 3-stone opening in Swap2 — any lopsided position hands the advantage straight to your opponent.',
        },
      ],
    },
  },
  {
    key: 'renju',
    path: '/guides/renju',
    related: ['caro-rules', 'wall-portal', 'rules'],
    vi: {
      crumb: 'Luật Renju',
      title: 'Luật Renju: Nước Cấm 3-3, 4-4 & Khai Cuộc — Play3CR',
      description: 'Giải thích luật Renju trong cờ caro: nước cấm của Đen (trường liên 6+, tam tam 3-3, tứ tứ 4-4), ngoại lệ tạo 5, khai cuộc Taraguchi-10 và Yamaguchi.',
      h1: 'Luật Renju: Nước cấm 3-3, 4-4, Trường liên & Khai cuộc',
      lead: 'Renju là bộ luật cờ caro thi đấu quốc tế chuẩn RIF giúp cân bằng ưu thế đi trước của quân Đen bằng cách giới hạn một số nước tấn công kép của Đen, kết hợp với các thủ tục khai cuộc chuyên nghiệp.',
      cardTitle: 'Luật Renju, nước cấm & khai cuộc',
      cardDesc: 'Hiểu rõ tam tam (3-3), tứ tứ (4-4), trường liên, ngoại lệ tạo 5 và khai cuộc Taraguchi-10, Yamaguchi.',
      sections: [
        {
          id: 'asymmetry',
          heading: 'Khác biệt giữa Đen và Trắng trong Renju',
          paragraphs: [
            'Renju là bộ luật bất đối xứng: toàn bộ nước cấm chỉ áp dụng cho Đen (bên đi trước). Trắng không có bất kỳ nước cấm nào.',
          ],
          list: [
            'Trắng thắng khi tạo từ 5 quân liên tiếp trở lên (hàng 6+ quân vẫn thắng), và Trắng được phép đi tam tam (3-3) hoặc tứ tứ (4-4).',
            'Đen bắt buộc phải tạo đúng 5 quân liên tiếp mới thắng.',
            'Trên Play3CR, nếu Đen đi vào một ô nước cấm thì Đen thua ngay lập tức.',
            'Ngoại lệ quan trọng: nếu cùng một nước đi của Đen vừa chạm cấu trúc cấm vừa tạo đúng 5 quân trên một hướng nào đó, nước đó hợp lệ và Đen thắng ngay.',
          ],
          examples: [
            { diagram: 'renjuFive', caption: 'Đen đúng 5 quân: thắng.' },
            { diagram: 'renjuOver', caption: 'Đen 6 quân (trường liên): nước cấm, Đen thua ngay.' },
            { diagram: 'renjuWhiteSix', caption: 'Trắng 6 quân: vẫn thắng hợp lệ.' },
          ],
        },
        {
          id: 'forbidden',
          heading: 'Ba loại nước cấm của Đen',
          paragraphs: [
            'Một nước đi của Đen bị coi là nước cấm nếu không tạo đúng 5 quân và rơi vào một trong ba trường hợp sau:',
          ],
          list: [
            'Trường liên (Overline): tạo hàng từ 6 quân Đen liên tiếp trở lên.',
            'Tam tam (3-3): một nước tạo đồng thời từ hai hàng ba mở mà mỗi hàng đều có thể phát triển hợp lệ thành hàng bốn mở (tứ mở, hai cách lên 5). Nếu một trong hai hàng ba chỉ tạo được tứ mở bằng nước cấm thì không tính là tam tam cấm.',
            'Tứ tứ (4-4): một nước tạo đồng thời từ hai hàng bốn trở lên (mỗi hàng chỉ cần thêm 1 quân để thành đúng 5), kể cả hai hàng bốn nằm trên cùng một đường thẳng.',
          ],
          examples: [
            { diagram: 'renju33', caption: 'Đặt vào ô nét đứt tạo hai hàng ba mở: tam tam (3-3), nước cấm.' },
            { diagram: 'renju44', caption: 'Đặt vào ô nét đứt tạo hai hàng bốn: tứ tứ (4-4), nước cấm.' },
          ],
          note: 'Trong Renju trên Play3CR: ô khoá (Wall) được tính như mép bàn, còn biến thể Portal (hố đen) được tắt tự động vì đường nối xuyên hố làm nước cấm không xác định.',
        },
        {
          id: 'openings',
          heading: 'Khai cuộc Renju: Tự do, Taraguchi-10 và Yamaguchi',
          paragraphs: [
            'Play3CR hỗ trợ ba chế độ khai cuộc cho Renju. Ở khai cuộc tự do, bàn cờ tự động nhận diện và gọi tên 26 thế khai cuộc Renju cổ điển (13 thế trực tiếp và 13 thế gián tiếp). Với bàn Renju 15×15, bạn còn có thể chọn Taraguchi-10 hoặc Yamaguchi (khi bật sẽ tự tắt Swap2, Wall và Portal):',
          ],
          list: [
            'Taraguchi-10: Quân 1 (Đen) đặt ở tâm bàn, quân 2 trong vùng 3×3, quân 3 trong 5×5, quân 4 trong 7×7 — người sắp đi có quyền đổi màu sau mỗi quân trong ba quân đầu. Sau quân 4, bên cầm Đen chọn hoặc đặt 1 quân trong vùng 9×9 (kèm quyền đổi màu), hoặc đề xuất 10 vị trí quân 5 không trùng và không đối xứng để Trắng chọn một.',
            'Yamaguchi: Người mở thế đặt quân 1 ở tâm, quân 2 trong 3×3, quân 3 trong 5×5 rồi công bố số lượng N (từ 1 đến 10) nước 5 sẽ đề xuất. Đối thủ chọn giữ hoặc đổi màu; Trắng đi quân 4 bất kỳ; Đen đề xuất đúng N vị trí không đối xứng và Trắng chọn một làm quân 5.',
          ],
          examples: [
            { diagram: 'taraZones', caption: 'Taraguchi-10: vùng đặt quân mở rộng từ tâm (3×3, 5×5, 7×7, 9×9).' },
            { diagram: 'yamaOffers', caption: 'Yamaguchi: Đen đề xuất các ô nét đứt cho quân 5, Trắng chọn một.' },
          ],
        },
      ],
    },
    en: {
      crumb: 'Renju Rules',
      title: 'Renju Rules: Forbidden Moves & Openings — Play3CR',
      description: 'Learn Renju gomoku rules: Black forbidden moves (overline, 3-3 double-three, 4-4 double-four), the exact-five win override, Taraguchi-10 and Yamaguchi.',
      h1: 'Renju Rules: Forbidden Moves & Official Openings',
      lead: 'Renju is the competitive RIF ruleset for Gomoku that offsets Black’s first-move advantage through forbidden-move restrictions on Black and structured opening procedures.',
      cardTitle: 'Renju Rules & Official Openings',
      cardDesc: 'Master Black forbidden moves (overline, 3-3, 4-4), the five-in-a-row override, Taraguchi-10, and Yamaguchi.',
      sections: [
        {
          id: 'asymmetry',
          heading: 'Black vs White asymmetry',
          paragraphs: [
            'All forbidden-move restrictions in Renju apply strictly to Black (the first player). White plays with no restrictions at all.',
          ],
          list: [
            'White wins with five or more stones in a row (overlines win for White) and is free to play 3-3 or 4-4 shapes.',
            'Black wins only with an exact line of five stones.',
            'On Play3CR, playing a forbidden move as Black results in an immediate loss.',
            'Win override: if a Black move simultaneously completes an exact five on any direction and a forbidden shape on another, Black wins immediately.',
          ],
          examples: [
            { diagram: 'renjuFive', caption: 'Black exact five: wins.' },
            { diagram: 'renjuOver', caption: 'Black six in a row (overline): forbidden, Black loses.' },
            { diagram: 'renjuWhiteSix', caption: 'White six in a row: legal win.' },
          ],
        },
        {
          id: 'forbidden',
          heading: 'Black’s three forbidden moves',
          paragraphs: [
            'Unless the same stone forms an exact five, Black is forbidden from making:',
          ],
          list: [
            'Overline (6+): a continuous line of six or more Black stones.',
            'Double-three (3-3): a move creating two or more open threes that can each legally be extended into an open (straight) four. If an extension itself is forbidden, that three does not count toward a forbidden 3-3.',
            'Double-four (4-4): a move creating two or more fours (each one stone away from an exact five), including two fours along the same line.',
          ],
          examples: [
            { diagram: 'renju33', caption: 'Playing the dashed cell forms two open threes: 3-3 forbidden.' },
            { diagram: 'renju44', caption: 'Playing the dashed cell forms two fours: 4-4 forbidden.' },
          ],
          note: 'In Play3CR Renju rooms, Wall cells act like board edges, and Portal is automatically disabled because teleporting lines conflict with standard forbidden-move evaluation.',
        },
        {
          id: 'openings',
          heading: 'Renju openings: Free, Taraguchi-10 & Yamaguchi',
          paragraphs: [
            'With a free opening, Play3CR automatically recognizes and names all 26 classical RIF opening patterns (13 direct, 13 indirect). On 15×15 Renju tables, you can also select Taraguchi-10 or Yamaguchi (which turn off Swap2, Wall, and Portal):',
          ],
          list: [
            'Taraguchi-10: Move 1 (Black) at center, move 2 in 3×3, move 3 in 5×5, move 4 in 7×7, with a swap option before moves 2, 3, and 4. After move 4, Black chooses either to place one 5th move in 9×9 (with swap rights) or to offer 10 non-symmetric candidate 5th moves for White to pick one.',
            'Yamaguchi: The first player places move 1 at center, move 2 in 3×3, move 3 in 5×5, and declares N (1 to 10) candidate 5th moves. The opponent may swap; White plays move 4 anywhere; Black offers N non-symmetric 5th moves and White picks one.',
          ],
          examples: [
            { diagram: 'taraZones', caption: 'Taraguchi-10: concentric placement zones around the center (3×3, 5×5, 7×7, 9×9).' },
            { diagram: 'yamaOffers', caption: 'Yamaguchi: Black offers dashed candidate 5th moves; White selects one.' },
          ],
        },
      ],
    },
  },
  {
    key: 'wall-portal',
    path: '/guides/wall-portal',
    related: ['caro-rules', 'renju', 'rules'],
    vi: {
      crumb: 'Biến thể Wall & Portal',
      title: 'Luật Wall (Ô Khoá) & Portal Cờ Caro — Play3CR',
      description: 'Hướng dẫn hai biến thể bàn cờ caro độc đáo trên Play3CR: luật Wall (ô khoá, vùng nước đầu) và luật Portal (hố đen nối hàng xuyên bàn).',
      h1: 'Biến thể bàn cờ Wall (Ô khoá) & Portal (Hố đen)',
      lead: 'Bên cạnh cờ caro truyền thống, Play3CR có hai biến thể bàn cờ giúp phá vỡ các bài thuộc lòng quen thuộc và buộc người chơi đọc thế cờ trực tiếp trên địa hình mới: Wall (Ô khoá) và Portal (Hố đen).',
      cardTitle: 'Biến thể Wall (Ô khoá) & Portal',
      cardDesc: 'Quy tắc đặt quân quanh ô khoá, tương tác với Caro VN/Renju và cách nối hàng thắng xuyên hố đen.',
      sections: [
        {
          id: 'wall',
          heading: 'Luật Wall (Ô khoá)',
          paragraphs: [
            'Bàn cờ xuất hiện các ô khoá (tường) cố định ngay từ đầu ván. Ô khoá cắt đứt các đường nối quân đi qua nó và thay đổi nhịp khai cuộc.',
          ],
          list: [
            'Không thể đặt quân lên ô khoá; hàng quân chạm vào ô khoá sẽ bị ngắt tại đó.',
            'Ngoài Renju và các thủ tục khai cuộc, nước đầu tiên của ván phải đặt ở một trong 8 ô bao quanh một ô khoá (tính cả 4 ô chéo).',
            'Với cùng điều kiện đó, nước thứ hai của người đi trước phải cách nước đầu ít nhất 4 ô theo hàng hoặc cột (khoảng cách Chebyshev ≥ 4), tránh dồn quân quá sớm ngay sát tường.',
            'Tương tác với luật thắng: trong Caro VN, ô khoá được tính là đầu mở (không chặn đầu hàng); trong Renju, ô khoá được tính như mép bàn cờ.',
          ],
          examples: [
            { diagram: 'wallFirst', caption: 'Ô vuông xám là tường (ô khoá). Ô nét đứt là một nước đi đầu tiên hợp lệ cạnh tường.' },
          ],
        },
        {
          id: 'portal',
          heading: 'Luật Portal (Hố đen)',
          paragraphs: [
            'Các hố đen xuất hiện theo từng cặp liên kết trên bàn cờ, tạo ra những đường tấn công xuyên bàn đầy bất ngờ theo cả hàng ngang, dọc và chéo.',
          ],
          list: [
            'Không thể đặt quân trực tiếp lên ô hố đen.',
            'Một hàng quân đi vào một ô hố đen sẽ nối tiếp ngay từ ô hố đen còn lại trong cặp theo đúng hướng cũ và vẫn tính là liên tiếp. Bản thân ô hố đen không tính là một quân.',
            'Mỗi quân cờ chỉ được đếm tối đa một lần, kể cả khi đường đi qua hố đen vòng lại chính quân đã đi qua.',
            'Hàng nối qua hố đen vẫn phải thoả mãn luật thắng của phòng (Freestyle, Standard hoặc Caro VN). Ví dụ: ở Caro VN, hai đầu ngoài cùng của đường nối qua hố không được cùng bị đối thủ chặn.',
          ],
          examples: [
            { diagram: 'portalLine', caption: '3 quân Đen đi vào hố trái + 2 quân Đen tiếp ra từ hố phải = 5 quân liên tiếp: thắng.' },
          ],
          note: 'Biến thể Portal có thể kết hợp với Freestyle, Standard, Caro VN, Wall và Swap2. Portal tự động tắt khi chọn luật Renju.',
        },
      ],
    },
    en: {
      crumb: 'Wall & Portal Variants',
      title: 'Gomoku Wall & Portal Variant Rules — Play3CR',
      description: 'Learn Play3CR\'s unique gomoku board variants: Wall (blocked cells and opening placement rules) and Portal (paired portals that connect lines across the board).',
      h1: 'Wall & Portal Gomoku Board Variants',
      lead: 'Beyond classical Gomoku and Caro, Play3CR offers two board variants that break memorized opening books and reward fresh tactical reading: Wall (blocked cells) and Portal (paired black holes).',
      cardTitle: 'Wall & Portal Board Variants',
      cardDesc: 'Opening placement rules around walls, Caro/Renju interactions, and winning lines through paired portals.',
      sections: [
        {
          id: 'wall',
          heading: 'Wall rules (blocked cells)',
          paragraphs: [
            'Fixed wall cells are placed on the board before move one. Walls split lines that run into them and reshape the opening.',
          ],
          list: [
            'No stone can be placed on a wall cell, and lines cannot pass through a wall.',
            'Outside Renju and formal opening procedures, the very first move must be placed on one of the eight cells surrounding a wall (including diagonals).',
            'Under the same condition, the first player’s second move must be at least 4 intersections away in row or column (Chebyshev distance ≥ 4) from their first move.',
            'Winning-rule interaction: in Caro VN, a wall counts as an open end (not an opponent block); in Renju, a wall acts like a board edge.',
          ],
          examples: [
            { diagram: 'wallFirst', caption: 'The square cell is a wall. The dashed circle marks a legal first move beside it.' },
          ],
        },
        {
          id: 'portal',
          heading: 'Portal rules (paired black holes)',
          paragraphs: [
            'Portals appear in linked pairs across the board, letting horizontal, vertical, and diagonal threats wrap between distant regions.',
          ],
          list: [
            'No stone can be placed on a portal cell.',
            'A line entering one portal exits from its paired portal continuing in the exact same direction. Portal cells themselves do not count as stones.',
            'Each stone is counted at most once even if a portal path loops back onto the same stones.',
            'Lines formed through portals must still satisfy the room’s winning rule (Freestyle, Standard, or Caro VN) — for instance, in Caro VN both outer ends cannot be blocked by opponent stones.',
          ],
          examples: [
            { diagram: 'portalLine', caption: '3 Black stones into the left portal + 2 out of the right portal = 5 in a row: win.' },
          ],
          note: 'Portal combines with Freestyle, Standard, Caro VN, Wall, and Swap2. Portal is automatically disabled in Renju rooms.',
        },
      ],
    },
  },
];

// #725: the legal pages share the renderer but are not guides (no diagrams, CTAs or related cards).
const { LEGAL } = require('./legal-content');
const GUIDE_BY_PATH = new Map([...GUIDES, ...LEGAL].map((g) => [g.path, g]));
const GUIDE_PATHS = Object.freeze(GUIDES.map((g) => g.path));

const LEGAL_PATHS = Object.freeze(LEGAL.map((g) => g.path));

module.exports = { DIAGRAMS, UI, LEGAL_PATHS, GUIDES, GUIDE_BY_PATH, GUIDE_PATHS };
