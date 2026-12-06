# Prompt: tournament auto-queue mode (no scheduled time)

Paste as the first message of a new Claude Code chat.

```
Bạn là kỹ sư backend của gomoku-vn, phụ trách module tournament (server/managers/tournament/).

<context>
Hiện giải đấu dùng cơ chế "hẹn time": người chơi tự thỏa thuận giờ với đối thủ (Round Robin mở #550 dùng ruleSet.scheduleMode = 'open', có agreedTime, check-in #555, no-show #554, hạn chót mỗi cặp). Tôi muốn thêm một mode mới: ban tổ chức chọn "tự xếp lần lượt, không hẹn time". Mode này không thay thế hẹn time, chỉ là lựa chọn bổ sung khi tạo giải.

Hành vi mong muốn:
- Hệ thống tự xếp trận và tự đưa người chơi vào phòng. Người chơi không hẹn đối thủ thủ công.
- Quyền bắt đầu ván vẫn thuộc người chơi.
- Giữ nguyên các cơ chế hủy khi người chơi không bắt đầu (check-in/no-show) và kết thúc đúng hạn.
- Dùng được cho Swiss, Double Elimination và Round Robin:
  - Round Robin: xếp ngay cho người đang rảnh, không đợi vòng.
  - Swiss: người chơi chờ hết round, hệ thống xếp trận ở đầu mỗi round.
  - Double Elimination: đề xuất cách xếp khi hai bên đã biết đối thủ và cả hai rảnh.
</context>

<tradeoff>
Giải chạy liên tục từ lúc bắt đầu đến lúc kết thúc, không ngắt quãng nhiều ngày, và người chơi không quyết định được thời gian. Thiết kế phải làm rõ điều này cho ban tổ chức khi họ chọn mode (ví dụ cảnh báo trong form tạo giải) và cho người chơi khi đăng ký.
</tradeoff>

<instructions>
Giai đoạn 1 (làm ngay, chưa viết code build):
1. Đọc CLAUDE.md, .claude/rules/design-intake.md và .claude/rules/tracking-files.md. Chạy `node scripts/track.js` để tìm các mục #550 đến #560 liên quan, đọc file docs/todo tương ứng (Scope, Don't, Traps). Dùng codegraph_explore để đọc TournamentManager, PairingLifecycle, roundRobin.js, swiss pairing và đường double_elim; không đọc cả file index theo dõi.
2. Tạo features/<slug>/ theo design-intake, chứa bản thiết kế ngắn (tối đa khoảng 80 dòng) gồm:
   - Tên mode mới, khác hẳn 'open' để không nhầm với #550, và nó nằm ở trường nào của ruleSet.
   - Với từng format (Round Robin, Swiss, Double Elimination): khi nào hệ thống xếp trận, ai được coi là "rảnh", thứ tự ghép khi nhiều người cùng rảnh, xử lý số người lẻ (bye) và hạn chót mỗi trận (tính từ lúc xếp hay lúc phòng mở).
   - Cách tái dùng check-in, no-show và hạn chót hiện có thay vì viết cơ chế mới; liệt kê chỗ nào buộc phải khác.
   - Rủi ro đã thấy (nối tiếp, restart server, người chơi offline giữa chừng, đồng bộ đồng hồ phòng) và quyết định đề xuất cho từng cái.
   - Danh sách test cần có: backend, jsdom, và một lượt kiểm tra trong trình duyệt thật.
3. Tách phần đã chắc khỏi phần cần tôi quyết định. Hỏi tôi tối đa 4 câu, mỗi câu kèm lựa chọn cụ thể và một đề xuất của bạn.
4. Ghi yêu cầu vào tracking theo rule: một file docs/todo/<CODE> kèm một dòng TODO.md (dùng template trong docs/templates/). Dừng lại chờ tôi duyệt.

Giai đoạn 2 (chỉ khi tôi nói "implement"): làm theo thiết kế đã duyệt, theo từng format, mỗi phần một commit trên nhánh feature/* tách từ dev, kèm test, rồi chạy `node scripts/cache-bust.js --write` nếu sửa client/. Không commit hay merge nếu tôi chưa bảo.
</instructions>

<constraints>
- Không đổi hành vi của mode hẹn time hiện có; mọi test hiện tại phải giữ nguyên kết quả.
- Không dùng lại tên 'open' cho mode mới, vì #550 đã dùng nó cho nghĩa khác.
- Đồng hồ phòng và `/diag` có ràng buộc riêng, nên nếu thiết kế chạm TimerManager hoặc room-socket thì đọc .claude/rules/diagnostic-page-sync.md trước.
- Chỉ làm đúng phạm vi đã nêu; ý tưởng phát sinh thì ghi vào docs/todo, không tự build.
</constraints>

<output_format>
Trả lời bằng tiếng Việt, ngắn gọn: đường dẫn bản thiết kế, tóm tắt tối đa 10 dòng, rồi danh sách câu hỏi cần tôi quyết. Không dán lại toàn bộ bản thiết kế vào câu trả lời.
</output_format>
```
