# Bàn giao nghiên cứu Accuracy · Sau C20

**18/12/2026 · [Phiên sau · Tìm database cho C20](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/todo/C20A-recorded-play.md).** Người dùng đã cho phép sử dụng database play3cr.win và sẽ chia sẻ nguồn thứ hai ở phiên mới. Đã đối chiếu 169 ván Freestyle 19×19 với bản sao VPS ngày 17/12, có 3.537 lượt từ nước thứ sáu. Chưa chạy engine trên mẫu mới. Bắt đầu bằng kiểm tra nguồn thứ hai, đặc biệt là đồng hồ, rating, mã người chơi và bằng chứng tự chơi. Đối chiếu độ phủ và trùng lặp trước khi chọn mẫu.

**18/12/2026 · [C20 đã hoàn tất phần mô phỏng](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/audit/2026-12-18-C20.md).** Với 640 người giả lập và 640 họ thế, công suất phát hiện lợi ích dự báo giữ giá trị đạt 93,15% trong kịch bản mục tiêu, 19,95% khi giảm một nửa hiệu ứng. Thiếu có chọn lọc tạo lợi ích giả trong 64,20% lần thử ở cùng cỡ mẫu. Chưa kiểm chứng trên người hoặc khóa được hệ số cho C21. [Giao thức và điều kiện chuyển bước](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/audit/c20/protocol.md).

**18/12/2026 · [C19 đã hoàn tất](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/audit/2026-12-18-C19.md).** Trên 800 họ tự tạo mới, Rapfi chọn tối ưu ở 795 bàn. Trong cả 65/797 lần chấm sai, nước Rapfi chọn vẫn tối ưu. Đã có cặp cùng khoảng cách Top 1–2 mà một trong ba đại lượng tăng khi hai đại lượng còn lại giảm. [Đặc trưng và kết quả](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/audit/c19/report.json) · [Cách tái lập](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/audit/2026-12-18-C19.md#tái-lập). C20 chưa kiểm chứng độ khó với người tự chơi.

**17/12/2026 · [C18A–C đã hoàn tất](accuracy-c18.md).** Trên 800 họ tự tạo mới, C chấm được 799 nước lấy đều. Có 42/506 báo mất sai (8,30%, khoảng 95% từ 6,05% đến 11,05%) và 6/470 bỏ sót. Ở cả 48 lần chấm sai, nước C chọn vẫn tối ưu. Ưu tiên +M sửa một lỗi chọn và một lỗi chấm trên cùng một bàn. Chưa thấy lợi ích rõ theo Brier khi thêm tương tác hai vùng. Mã và chứng chỉ ở `~/accuracy-c18`, chạy lại bằng `bash reproduce.sh` từ đó.

**Các bước hỗ trợ đã hoàn tất.** [C18D](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/audit/2026-12-17-ACC-01.md) so sánh ngân sách, [C18E](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/audit/2026-12-17-ACC-02.md) chấm nước chỉ định và [C18F](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/audit/2026-12-17-ACC-03.md) kiểm tra độ tin cậy. [ACC-04](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/audit/2026-12-17-ACC-04.md) và [ACC-05](../../../../C++/Project/Lab/Rapfi_V3_PTR/dev/rapfi/Rapfi/docs/audit/2026-12-17-ACC-05.md) cung cấp cách đo MultiPV và đặc trưng bàn cho C19.

**Kết quả trước đó.** [C17](accuracy-c17.md) đã kiểm chứng đủ 78 thế vượt hạn của [C16](accuracy-c16.md) và 320 thế hai vùng mới. Khi đọc vòng hoàn chỉnh ở đúng 3.000 node, C sai 1 lần và G sai 8 lần. Nếu đọc tọa độ cuối, G sai 5 lần. Ở đúng 60.000 node, cả hai tối ưu trên 315/315 cặp đủ ngân sách. Đã có phản ví dụ ba hướng đồng thuận nhưng cùng sai. Chưa có kết luận về người chơi. Các đề bài trước đây được giữ bên dưới.

## C18 · Đề bài đã thực hiện

> Đọc mục C18 trong `features/rapfi-engine/accuracy-research-handoff.md` của `gomoku-vn` và [C17](accuracy-c17.md). Làm C18A–C trên bàn tự tạo, ưu tiên kiểm tra sai số khi chấm một nước đã cho. Khóa giao thức trước khi đo mẫu xác nhận. Dùng thư mục riêng `~/accuracy-c18`, giữ nguyên C10–C17, dữ liệu riêng và sản phẩm. Báo cáo bằng tiếng Việt, kèm lệnh tái lập, giới hạn và phản ví dụ. Chưa thu thập trên người.

**Câu hỏi chính.** Khi engine chấm một nước đã cho là làm mất kết quả tốt nhất, bao nhiêu lần nước đó thực sự đồng tối ưu? C17 đo nước engine chọn. C18 cần kiểm tra thêm những nước engine bỏ qua.

### C18A · Kiểm tra phép chấm

- Dùng minimax độc lập chứng nhận từng nước. Lấy giá trị tốt nhất trừ giá trị nước được xét theo góc nhìn người đi, với thắng = 1, hòa = ½, thua = 0. Tách trùng ô, giữ giá trị và mức mất. Một thế có thể có nhiều nước đúng.
- Chọn nước kiểm tra độc lập với kết quả engine, ví dụ lấy đều một ô hợp lệ mỗi gốc trước khi search. Khóa cách đánh giá ô ngoài Top K, quy đổi điểm, ngưỡng báo mất và quy tắc bỏ qua. Tính cả chi phí tìm riêng cho ô đó. Thiếu điểm thì ghi thiếu.
- Chỉ tiêu chính là số báo mất sai chia cho tổng số báo mất. Nếu mẫu số bằng 0 thì chưa xác định. Báo thêm tỷ lệ bỏ sót trong các nước thực sự mất, độ phủ và khoảng bất định theo họ bàn. Khi thử bỏ qua các ca ít tin cậy, so sánh ở cùng độ phủ. Chỉ dùng tín hiệu có sẵn lúc chấm để dự đoán sai số.

### C18B · Tách chi phí chia lượt và tác động của bỏ phiếu

Phân tích thăm dò từ `~/accuracy-c17/B.out`, nhóm `low`, vòng hoàn chỉnh. Trong tám lỗi G, bốn lần cả ba phiếu sai và bốn lần có phiếu đúng. Ba lần G bỏ qua phiếu thắng `+M`. Lượt 1.500 node riêng sai sáu lần. Các quan sát này chỉ dùng để lập giả thuyết.

- So sánh C một hướng 3.000 node với G chia 500/1.000/1.500 và G ưu tiên phiếu báo thắng. Khóa cách xử lý nhiều phiếu thắng và xung đột. Đếm số lần cứu đúng lẫn làm sai. Kiểm chứng từng báo thắng bằng minimax. Tách lượt 1.500 làm đối chứng phụ vì chi phí thấp hơn.
- Đo riêng lỗi chọn nước và lỗi chấm ở A. Nếu thử phân bổ thích ứng, tính cả lượt thăm dò vào ngân sách. Dùng vòng hoàn chỉnh làm đầu ra chính để nối với C17, đối chiếu tọa độ cuối riêng khi đo chọn nước.

### C18C · Tương tác giữa vùng có giúp dự báo sai số?

So sánh mô hình dùng EVAL, độ sâu, cờ mate và chênh lệch Top K với cùng mô hình thêm đặc trưng tranh lượt tính được từ bàn. Đánh giá trên họ bàn mới bằng thước đo dự báo khóa trước. Chỉ dùng thay đổi minimax khi ghép vùng để kiểm tra cơ chế sau đo. Đưa kết quả bộ giải vào đầu vào dự báo sẽ làm lộ đáp án.

**Trước khi chạy.** Tách mẫu thử và mẫu xác nhận theo họ, giữ các biến thể đối xứng cùng nhóm. Dùng mẫu thử ước lượng số lần báo mất và số lỗi cần thiết, rồi khóa bộ sinh, seed, cỡ mẫu, ngân sách, cách xử lý vượt hạn và phân tích chính. Báo riêng các thế được chọn vì khó. Nếu ít lỗi, báo giới hạn suy luận. Mẫu nước lấy đều chỉ mô tả phép thử này, chưa đại diện cho nước người chơi chọn.

## C19–C22 · Lộ trình nghiên cứu Anti-cheating dự kiến

**Đã chạy C19 trên bàn tự tạo và mô phỏng cỡ mẫu C20.** C20–C22 chưa được kiểm chứng trên các nhóm có tình trạng hỗ trợ xác minh độc lập. Lộ trình này chưa cho phép thu thập dữ liệu người chơi, triển khai hay xử lý tài khoản.

### C19 · Đo đặc điểm của quyết định trên bàn tự tạo

Liệu có thể tách chi phí tìm nước đúng, chi phí chứng minh giá trị và nguy cơ chấm sai? Dùng các họ bàn mới có giá trị được chứng nhận. Đo riêng ngân sách tìm kiếm, chi phí bộ giải và lỗi chấm theo C18. So sánh các cặp có khoảng cách Top 1–2 gần nhau nhưng khác số nước giữ giá trị, đòn ép buộc hoặc mức tương tác giữa vùng.

Bàn giao một bộ đặc trưng tính được trước khi quan sát nước người chơi, kèm độ ổn định theo góc và ngân sách. Ghi cả phản ví dụ khi một chỉ số tăng còn hai chỉ số kia giảm. Chỉ gọi đây là các biến đại diện cho đến khi C20 kiểm chứng trên người.

### C20 · Kiểm tra độ khó đối với người chơi không dùng hỗ trợ

Khi có dữ liệu được phép sử dụng và điều kiện chơi không hỗ trợ được xác minh độc lập, dự báo xác suất giữ giá trị. So sánh mô hình nền gồm trình độ trước ván, thời gian còn lại, luật, giai đoạn và khoảng cách Top 1–2 với mô hình thêm đặc trưng C19. Đánh giá trùng Top 1 riêng. Tách người và họ thế cờ giữa tập học và tập kiểm tra.

Báo sai số dự báo, độ hiệu chỉnh và độ phủ theo trình độ và thời gian. Khóa mô hình độ khó trước C21. Nếu thiếu dữ liệu phù hợp, dùng mô phỏng để ước lượng cỡ mẫu và ghi rõ phần chưa kiểm chứng trên người.

### C21 · Kiểm định giá trị của một lần trùng engine ở thế khó

Theo [thiết kế C15](accuracy-c15.md), so sánh hai nhóm có tình trạng hỗ trợ được xác minh độc lập với chỉ số đang kiểm định. Với mỗi mức khó d, tính R(d) bằng tỷ lệ trùng đã chuẩn hóa của nhóm có hỗ trợ chia cho tỷ lệ tương ứng của nhóm không hỗ trợ. Kiểm định giả thuyết R(khó) > R(dễ). Tính cả lần trượt và phân tích riêng việc giữ giá trị.

Khóa trước cách chia mức khó, tiêu chí chính và cách xử lý ô đếm bằng 0. Kiểm tra miền so sánh chung, sự phụ thuộc theo người và họ thế cờ, hỗ trợ gián đoạn và nhãn sai. Báo kết quả ở cấp nhóm. Nếu thiếu nhãn hoặc miền so sánh, ghi rõ đại lượng chưa ước lượng được như trong [C14](accuracy-c14.md).

### C22 · Đánh giá nguy cơ cảnh báo nhầm

Nếu C21 cho thấy tín hiệu có thể tái lập, khóa quy tắc tổng hợp theo người, cửa sổ quan sát và ngưỡng cảnh báo trên tập phát triển. Kiểm tra trên người chơi mới ở giai đoạn khác. Tính đến các nước phụ thuộc trong cùng ván và việc kiểm tra lặp lại một tài khoản.

Báo số cảnh báo nhầm trên 1.000 người không dùng hỗ trợ trong mỗi cửa sổ, tỷ lệ bỏ sót, khoảng bất định và khối lượng cần rà soát. Đánh giá tỷ lệ cảnh báo đúng theo nhiều giả định về mức phổ biến của hỗ trợ. Nếu xuất xác suất, kiểm tra độ hiệu chỉnh trên mẫu đại diện. Ghi rõ nhóm nào chưa đủ dữ liệu để đánh giá. Kết quả chỉ phục vụ nghiên cứu quy trình rà soát thủ công.

## Hồ sơ sau C12–C15

**Cập nhật 17/12/2026.** Đã chạy và tái lập các phần nghiên cứu cục bộ. Giữ nguyên C10–C11, sản phẩm, cách tính điểm và quy trình kiểm duyệt.

- [C12 · WALL 19×19](accuracy-c12.md) xác nhận Rapfi tắt NNUE trên WALL. Khi cả hai bàn dùng đánh giá cổ điển, mỗi phía đổi Top 1 ở 32/160 cặp. Chưa xác lập tương đương.
- [C13 · Độ tin cậy](accuracy-c13.md) chưa thấy tổng hợp ba góc giảm bất đồng với lượt tìm riêng trên 96 thế yên bàn thường. Có thêm đối chứng tổn thất dương đã chứng minh.
- [C14 · Kiểm tra miền hỗ trợ](accuracy-c14.md) không có tầng ghép đủ điều kiện. R chung và θ chưa xác định. Không chấm điểm theo nhóm.
- [C15 · Thiết kế và công suất](accuracy-c15.md) có mô phỏng hai loại cụm, hỗ trợ gián đoạn, sai lệch khi thiếu dữ liệu và bảng trả lời bốn câu hỏi. Chưa thu thập trên người.

**Kết luận hiện tại.** Chưa xác nhận hoặc bác bỏ giả thuyết rằng một lần trùng engine ở thế khó cung cấp nhiều bằng chứng về hỗ trợ hơn ở thế dễ. Các lần chạy lại chỉ kiểm tra khả năng tái lập. Không cộng chúng vào cỡ mẫu.

## C16 · Đề xuất cho phiên mới

**Lời nhắn có thể dùng để mở phiên**

> Đọc `features/rapfi-engine/accuracy-research-handoff.md` trong `gomoku-vn`. Tiếp tục cả hai nhánh C16 trên bàn tự tạo. C16A kiểm chứng độc lập sai số tham chiếu bằng minimax. C16B so sánh khả năng phân biệt có và không có tư vấn engine của hai tín hiệu trùng Top 1 và bảo toàn giá trị. Ưu tiên chứng minh, phản ví dụ, giao thức khóa trước khi đo, kiểm định giả thuyết và tái lập. Giữ nguyên C10–C15 và dữ liệu riêng. Chỉ nghiên cứu cục bộ, chưa triển khai sản phẩm hay thu thập trên người. Trả lời bằng tiếng Việt.

Nếu bắt đầu từ workspace Rapfi, có thể mở tài liệu trên qua liên kết trong `notes/accuracy-fair-play.md`. Đọc quy tắc của kho `gomoku-vn` trước khi sửa tài liệu. Các báo cáo và tệp bàn giao hiện nằm trong cây làm việc cục bộ, chưa được commit. Không giả định bản clone khác có đủ tệp.

### C16A · Độ đúng của tham chiếu

**Câu hỏi đề xuất.** Trên thế Freestyle 19×19 bàn thường mới, khi biết tập nước tối ưu bằng chứng minh độc lập, cách tổng hợp G có giảm xác suất chọn nước có tổn thất minimax dương so với một hướng C ở cùng hạn mức và độ phủ không? Chưa có dữ liệu hay giao thức C16 được khóa.

1. Đọc [bốn câu hỏi gốc](accuracy-complexity.md), [chứng nhận C11](accuracy-c11-theory.md#a-certificate-independent-of-the-reported-winrates), [luật và tài sản C12](accuracy-c12.md) cùng [định nghĩa C, G, J và chi phí C13](accuracy-c13.md). J là Rapfi cùng họ mô hình. Tăng ngân sách, xoay hay phản chiếu chỉ cung cấp phép đo ổn định. Cần lời giải độc lập để đánh giá độ đúng.
2. **Chạy thử tách riêng.** Tạo lịch sử hợp lệ, kiểm tra bằng GameEngine và bộ quét riêng. Thử bộ giải vét cạn phần cuối ván hoặc cây chứng minh thắng, hòa, thua có trình kiểm tra độc lập. Kiểm tra cả nước đối phương, nước phản thắng, nhiều nước đồng tối ưu và trạng thái kết thúc. Không dùng Top K của Rapfi để giới hạn các đáp án hợp lệ trong chứng minh.
3. **Phân biệt hai loại giá trị.** Với lợi ích thắng 1, hòa ½, thua 0, gọi U là tập nước hợp lệ, V(a) là giá trị tối ưu sau nước a theo góc nhìn của bên vừa đi và đặt `r(a) = max_{b ∈ U} V(b) − V(a)`. Trong trò chơi hữu hạn, tất định, thông tin hoàn hảo, hai bên đi luân phiên, quy nạp ngược bằng min và max giữ giá trị trong {0, ½, 1}. Bởi vậy tổn thất dương trung gian duy nhất là ½. Muốn chứng minh mức này phải chứng nhận kết quả hòa liên quan. Không suy ra hòa từ việc sống bốn lượt, không đồng nhất winrate trong khoảng (0,100) với giá trị minimax. Nếu chỉ có cận V(a) ∈ [lₐ,uₐ], chứng minh cận r(a) và để trạng thái chưa xác định khi chưa đủ căn cứ.
4. **Khóa trước mẫu chính.** Ghi băm bộ sinh, seed, tài sản, quy tắc nhận và loại, giới hạn tính toán, mức hiệu ứng, công suất, hướng kiểm định, xử lý thiếu và tiêu chí dừng. Tách khai cuộc, họ thế và đối xứng D₄ giữa mẫu thử, mẫu cũ và mẫu mới. Ưu tiên thế chưa bão hòa, báo cả mẫu đầy đủ và định nghĩa trước cách phân tầng để tránh chọn theo kết quả C hoặc G. Đo cả node thực, số tiến trình và thời gian. Nếu chỉ bằng hạn mức, nói rõ giới hạn như C13.
5. **Kiểm định đề xuất.** Đặt X = 1{r(C)>0} − 1{r(G)>0}. So H₀ là E[X] ≤ 0 với H₁ là E[X] > 0. Chỉ dùng kiểm định cặp chính xác C12 khi đơn vị là các cặp độc lập cùng phân bố. Nếu nhiều gốc cùng họ, giữ chung cụm. Báo bảng 2×2, khoảng bất định, độ phủ chứng minh, biên khi thiếu và từng phản ví dụ. Khi C = G, X = 0 dù chưa giải được gốc, nhưng chưa biết cả hai đúng hay cùng sai. Tách trường hợp này khỏi các ô đã chứng nhận.
6. **Nếu chưa đủ chứng nhận**, báo mức khả thi, các cận và nguyên nhân, tiếp tục kiểm tra đối chứng đã chứng minh. Không kết luận độ đúng từ đồng thuận. Hướng tiếp theo có thể khảo sát độ nhạy khi thiếu ngoài Top K bằng [phản ví dụ C15](accuracy-c15.md). Chưa có lý do mở lại dữ liệu định danh C14 hoặc liên hệ người chơi.

### C16B · Trùng lựa chọn hay bảo toàn giá trị phân biệt tốt hơn?

**Câu hỏi.** Trên cùng thế và cùng nước được chọn, tín hiệu nào phân biệt tốt hơn hai chính sách giả lập có và không có tư vấn engine? Kiểm tra thêm liệu trùng Top 1 còn cung cấp thông tin khi đã biết nước đi có tối ưu hay không. Chạy song song với C16A. Nếu chưa giải được đủ thế, vẫn hoàn thành phần chứng minh, phản ví dụ và mô phỏng tham số riêng.

1. **Định nghĩa hai tín hiệu.** Với nước a và tham chiếu C đã khóa trước, đặt M = 1{a = C} và O = 1{r(a) = 0} theo chứng nhận C16A. Lặp riêng với G trên cùng nước a. Báo đủ bốn ô (M,O), kể cả trùng nước máy nhưng nước đó kém tối ưu. Chỉ khi C tối ưu mới suy ra M ≤ O cho mọi a. Tách O khỏi bằng EVAL, W, Wc và L của [C13](accuracy-c13.md). Ghi chưa biết khi thiếu chứng nhận hay giá trị ngoài Top K.
2. **Mô hình đối chứng.** Khóa trước phân bố chọn nước nền, tỷ lệ nhận và làm theo tư vấn, cách phá hòa, góc và ngân sách của máy tư vấn độc lập với máy chấm. So trường hợp không dùng, dùng gián đoạn và dùng mọi lượt. Thử cả chọn đều và thiên về một nước trong tập đồng tối ưu. Trường hợp sao chép đúng máy chấm chỉ là đối chứng cực hạn. Tách thế bắt buộc, một nước tối ưu và nhiều nước đồng tối ưu. Không suy ra độ khó của người từ số nước tối ưu.
3. **Phân biệt một lần trúng và toàn bộ tín hiệu.** Với Y là M hoặc O, đặt p và q là xác suất Y = 1 ở hai chính sách không tư vấn và có tư vấn, trên cùng phân bố thế. Báo tỷ số khả dĩ khi trúng q/p và khi trượt (1−q)/(1−p). Với hai chính sách có trọng số bằng nhau, chứng minh xác suất phân loại đúng tối đa chỉ từ Y là (1 + |q−p|)/2 bằng cách chọn chính sách có xác suất lớn hơn ở từng kết quả. Với bảng chung (M,O), thay |q−p| bằng nửa tổng chênh lệch tuyệt đối của bốn xác suất ô. Đo phần tăng so với chỉ biết O. Tách giới hạn lý thuyết này khỏi hiệu năng ước lượng trên họ thế mới. Xử lý rõ mẫu số 0, không tự cộng hằng số.
4. **Hai phản ví dụ bắt buộc.** Nếu có năm nước đồng tối ưu, C là một trong năm, chính sách nền chọn đều trong năm và chính sách tư vấn luôn chọn C, tỷ số khi trúng M là 5 và khi trúng O là 1. Theo chiều ngược lại, cho C và một nước khác cùng tối ưu, còn một nước thứ ba thua. Hai chính sách cùng chọn C với xác suất 0,2. Phần 0,8 còn lại lần lượt chọn nước thua và nước tối ưu khác. Khi ấy M không phân biệt được hai chính sách, còn O phân biệt được. Đây là ví dụ toán học, chưa phải tỷ lệ hành vi quan sát được.
5. **Kiểm định đề xuất.** So sánh ghép cặp trên cùng họ thế với Δ = |q_M−p_M| − |q_O−p_O|. Kiểm tra hai phía H₀ là Δ = 0, báo dấu, khoảng bất định và độ phủ chung. Khóa kịch bản chính, cỡ mẫu, mức sai chung cho C16A–B và cách xử lý nhiều kịch bản trước khi đo. Có thể chiếu các khoảng đồng thời cho bốn tỷ lệ qua công thức Δ để xử lý cả điểm gấp tại 0. Giữ chung cụm các lần lặp, hướng và biến thể cùng họ. Với tham số biết chính xác, tính trực tiếp và dùng mô phỏng kiểm tra số học. Không coi số lần mô phỏng là cỡ mẫu người chơi.
6. **Liên hệ giả thuyết gốc.** Với từng tín hiệu, xét riêng θ = ln R(khó) − ln R(dễ), R = q/p, khi các tỷ lệ dương. Kiểm tra cả R(khó) > 1, thiếu có chọn lọc và hỗ trợ gián đoạn theo [C15](accuracy-c15.md). Khi chưa có nhóm tự chơi độc lập để xác định độ khó, chỉ kết luận theo tầng giả lập. Không chuyển kết quả thành xác suất gian lận, ngưỡng xử lý tài khoản hay kết luận về cá nhân.

### Đầu ra chung C16

Viết `accuracy-c16.md` trong thư mục này, nêu riêng kết luận C16A và C16B, chứng minh, phản ví dụ, giả định và phần chưa xác định. Kèm bảng so sánh M, O và cặp (M,O) theo từng kịch bản, chỉ rõ khi nào thay đổi tham chiếu cải thiện độ đúng nhưng làm giảm khả năng phân biệt. Chỉ đưa phương pháp và số liệu tổng hợp vào kho. Khi bắt đầu C16, dùng `umask 077`, tạo `~/accuracy-c16` chế độ 0700 nếu chưa có. Giữ mã nghiên cứu, thế, chứng chỉ từng thế và log ở đó. Không sửa dữ liệu hay manifest C10–C15. Chạy lại bằng tiến trình mới, so chữ ký INFO tất định, tọa độ cuối và báo cáo.

### Kiểm tra trước khi chạy

Các lệnh sau chỉ kiểm tra băm. Nếu có sai khác, ghi nhận và cô lập đầu vào bị ảnh hưởng. Giữ nguyên manifest cũ và tiếp tục các phần độc lập.

```bash
set -e
(cd "$HOME/accuracy-c12" && sha256sum --quiet -c protocol.sha study.sha source.sha assets.sha traces.sha)
(cd "$HOME/accuracy-c13" && sha256sum --quiet -c protocol.sha study.sha costs.sha traces.sha)
(cd "$HOME/accuracy-c15" && sha256sum --quiet -c protocol.sha study.sha supplement.sha)
```

Khi cần tái lập, chạy `bash reproduce.sh` từ thư mục riêng tương ứng. C12 và C13 có thêm `bash reproduce.sh fresh` để tìm lại từ đầu. Đối chiếu chữ ký trong báo cáo của từng giai đoạn, 1.920 lượt ở C12 và 1.985 lượt ở C13. C14 dùng dữ liệu riêng và không cần cho thí nghiệm trên bàn tự tạo.

---

## Hồ sơ C12–C15 · Đề bài ban đầu

### Điểm xuất phát

- Đọc [bốn câu hỏi nghiên cứu](accuracy-complexity.md), [C11 và cách tái lập](accuracy-c11.md), [chứng minh C11](accuracy-c11-theory.md) và [định nghĩa C10](accuracy-c10-theory.md). Giữ nguyên C10 và C11. Trả lời chủ dự án bằng tiếng Việt.
- Trong 186 ván và 470 quyết định C10, số phía đủ điều kiện mang nhãn là **0**, kể cả khi xét rộng mọi ID ứng viên. Hai giả thuyết về nhóm vẫn chưa thể kết luận. [Dữ liệu P5 trên bàn 19×19](p5-verification.md#freestyle-19x19) đã dùng để phát triển. Không gộp các bản sao lưu trùng nhau hoặc dùng lại làm mẫu xác nhận độc lập.
- Trên bàn tự tạo Freestyle **15×15** của C11, xoay 90° đổi Top 1 ở 41/64 thế yên và 0/64 thế phải chặn ngay. Cả 45 thế phải chặn ngay trong mẫu lưu trữ đều thiếu Top 10 đầy đủ. Trên hai luật, 42/128 nước chặn tối ưu đã chứng minh vẫn mất winrate. Những số này chưa đo tác động của WALL.
- Dữ liệu riêng của từng giai đoạn đặt tại `~/accuracy-c12` đến `~/accuracy-c15`, tạo khi bắt đầu, với `umask 077` và thư mục chế độ 0700. Chỉ đưa phương pháp và số liệu tổng hợp vào Git. Tên, ID, ánh xạ, hồ sơ cá nhân, lịch sử ván, mã thí nghiệm và log ở ngoài Git. C12–C13 có thể thực hiện hoàn toàn trên bàn tự tạo.

Kiểm tra đầu vào trong các thư mục hiện có. Đối chiếu chữ ký của 2.783 lượt tìm kiếm với [báo cáo C11](accuracy-c11.md#reproduction-and-next-experiment). Nếu mã hay tài sản thay đổi, ghi rõ sai khác và giữ nguyên manifest cũ.

```bash
set -e
(cd "$HOME/accuracy-c10" && sha256sum --quiet -c code.sha protocol.sha nnue.sha inputs.sha frozen.sha)
(cd "$HOME/accuracy-c11" && sha256sum --quiet -c study.sha protocol.sha amendment.sha traces.sha && cat signature.txt)
```

## C12 · WALL 19×19

**Câu hỏi chính.** Với cùng lịch sử hợp lệ và cùng ngân sách, tường có làm tăng xác suất đổi nước đầu khi xoay bàn không?

1. **Xác minh luật trước khi đo.** Đọc [GameEngine](../../server/managers/GameEngine.js), [hằng số](../../server/engine/constants.js), [đối chứng P5](../../tools/accuracy-19.js) và `Rapfi/docs/protocol-wall.md` trong workspace Rapfi. Với Freestyle thông thường, kiểm tra nước đầu kề tường kể cả đường chéo, nước Đen thứ hai cách nước đầu ít nhất 4 theo khoảng cách Chebyshev. Tường chặn đường, không tính lượt. Khối `YXBOARD` phải chứa đủ tường dưới dạng `x,y,3`. Bộ gửi lệnh C10 chưa truyền tường. Dùng bản riêng trong thư mục C12.
2. **Tạo cặp trước khi xem kết quả.** Mỗi đơn vị độc lập gồm một lịch sử quân màu và một bố cục tường. Chơi lại cùng lịch sử trên bản có tường và bản bỏ tường. Cả hai phải hợp lệ, chưa kết thúc, cùng bên đi. Loại cả cặp nếu sai, ghi lý do. Xoay đồng thời quân và tường bằng `(x,y) → (18−y,x)`. Kiểm tra trùng lặp qua tám đối xứng của hình vuông, gồm màu, lượt, luật và bố cục. Nếu dùng nhiều bố cục cho cùng lịch sử, giữ chung một cụm.
3. **Đối chứng luật độc lập.** Kiểm tra cả hai màu, ô biên, chuỗi dài hơn năm, tường cắt đường thắng, nước thắng ngay, chặn duy nhất, phòng thủ tiềm ẩn và thế yên. Đối chiếu bộ quét đường độc lập với GameEngine. Tính lại tập nước sống qua bốn lượt trên từng bản. Ghi riêng các cặp đổi loại chiến thuật khi thêm tường. Không loại chúng sau khi thấy kết quả.
4. **Khóa giao thức.** Trước khi chạy mẫu chính, ghi và băm bộ sinh, phân bố tường, seed, cỡ mẫu theo hiệu ứng tối thiểu và tỷ lệ cặp bất đồng giả định, mức ý nghĩa, quy tắc thiếu dữ liệu và tiêu chí dừng. Tách mẫu chạy thử. Ghi SHA-256 của tệp thực thi, cấu hình và trọng số. Xác nhận engine tải NNUE và kiểm tra tọa độ trả về. Nếu engine chuyển sang đánh giá cổ điển hoặc trả nước bất hợp lệ, cô lập lỗi và tiếp tục phần kiểm chứng luật có thể thực hiện.
5. **Đo chính.** Đề xuất single-PV 60k node, một luồng, tiến trình mới cho mỗi tìm kiếm như C11. Mỗi cặp cần bốn tìm kiếm gồm hai bố cục ở hai hướng. Dùng vòng sâu nhất hoàn chỉnh, đưa nước về hệ tọa độ gốc, giữ cả trường hợp trùng và khác. Tách kiểm tra ngân sách 20k, MultiPV 10, danh sách ngắn, nước ngoài danh sách, mate, bão hòa, độ sâu và số node thực.

Gọi S bằng 1 khi nước đầu đổi sau phép xoay, bằng 0 khi giữ nguyên. Đặt Δ = E[S_WALL − S_plain]. Kiểm định **H₀ (Δ ≤ 0) so với H₁ (Δ > 0)**. Với các cặp độc lập cùng phân bố, gọi b là số cặp chỉ WALL đổi, c là số cặp chỉ bàn thường đổi. Ước lượng Δ bằng (b−c)/n trên n cặp đầy đủ. Dùng [đuôi nhị thức một phía](accuracy-c11-theory.md#paired-engine-test) với b+c lần thử, xác suất ½ và ngưỡng b. Nếu b+c = 0 thì p = 1. Báo cáo bảng 2×2, khoảng bất định cho Δ và tỷ lệ thiếu. Với m cặp thiếu hoàn toàn hoặc một phần, biên bảo thủ trên toàn mẫu là [(b−c−m)/(n+m), (b−c+m)/(n+m)]. Nếu n = 0 thì không ước lượng hiệu ứng từ cặp đầy đủ. Khi có dữ liệu thiếu, kiểm định trên các cặp đầy đủ chỉ mô tả phần quan sát được nếu chưa chứng minh cơ chế thiếu phù hợp. Không coi bốn tìm kiếm là bốn mẫu độc lập. Không bác bỏ H₀ chưa chứng minh tương đương.

**Bàn giao C12.** Viết `accuracy-c12.md` kèm giao thức, chứng minh, phản ví dụ, kết quả, lệnh tái lập và các giới hạn. Chạy lại bằng tiến trình mới, đối chiếu các trường INFO tất định và tọa độ cuối. Nêu rõ phạm vi luật, cấu hình và bố cục đủ tin cậy để dùng tiếp. Nếu kiểm tra luật hoặc bộ đánh giá thất bại, giữ kết luận ở mức khả thi.

## C13 · Độ tin cậy của phép đo

Trên các thế mới chưa dùng để chọn phương pháp, so sánh tham chiếu một hướng với phương pháp tổng hợp qua đối xứng và ngân sách. Cố định cách xử lý hòa, ngân sách tổng, sai số cho phép và độ phủ trước khi thử. Tách trùng Top 1, bằng EVAL, nằm trong ngưỡng chênh lệch winrate W, so hai thế con Wc và mất điểm liên tiếp L theo [C11](accuracy-c11.md#reference-audit-on-the-470-archived-decisions).

Kiểm tra liệu phương pháp mới có giảm bất đồng với tham chiếu độc lập ở cùng độ phủ và chi phí. Đối xứng do công thức bảo đảm chỉ kiểm tra được tính nhất quán. Dùng thêm nước tối ưu có chứng minh và nước có tổn thất dương đã chứng minh để loại phản ví dụ luôn cho điểm tối đa. Nếu chưa có tham chiếu độc lập, chỉ kết luận về độ ổn định. Chốt phương pháp trước khi mở kết quả theo nhóm.

## C14 · Đối chiếu nhóm giả định

Đọc riêng `~/accuracy-c11/cohort.md` và [kiểm tra danh tính C11](accuracy-c11.md#eligibility-before-scoring). Xác minh bằng ID ổn định, lịch sử tên và quyền sở hữu nước đi trước khi xem điểm. Để trống trường hợp mơ hồ. Chỉ gán nhãn tạm cho phía đã xác minh, tách ván có hai phía được chỉ định. Đối thủ vẫn chưa có nhãn. Chỉ sử dụng dữ liệu cục bộ đã được phép và cấu hình đã kiểm chứng cho đúng biến thể.

Khóa khung mẫu và cách đối sánh theo trình độ, thời gian, màu, giai đoạn và bố cục. Ghi rõ bối cảnh còn thiếu. Định nghĩa độ khó độc lập với nước đang xét. Kiểm tra miền hỗ trợ chung, ván trùng, khai cuộc, đối xứng, tài khoản và đối thủ chung. Với từng sự kiện, kiểm tra tỷ số trúng chuẩn hóa chung R > 1 rồi θ = ln R(khó) − ln R(dễ) > 0 theo [công thức C11](accuracy-c11-theory.md#two-questions-with-a-common-target). Tính cả lần trượt, biên dữ liệu thiếu, bỏ từng tài khoản, nhiễu nhãn, hỗ trợ gián đoạn và khả năng chọn nhóm dựa trên chính mức trùng engine. Nếu thiếu miền hỗ trợ, mẫu số bằng 0 hoặc log không hữu hạn, báo rõ đại lượng không xác định. Phân biệt bằng chứng ủng hộ, trái chiều và chưa đủ kết luận. Ba tên được chọn chưa đủ cho suy luận quần thể. Kết quả phân biệt nhóm không xác minh hành vi cá nhân.

## C15 · Kiểm định độc lập trên người chơi

Thiết kế nghiên cứu có sự đồng thuận, nhóm tự chơi và nhóm được hỗ trợ có bằng chứng độc lập, gồm cả hỗ trợ gián đoạn. Dùng người chơi khác để ước lượng độ khó. Phân bổ ngẫu nhiên các thế tương ứng, kiểm soát trình độ trước ván, đồng hồ từng quyết định, độ quen khai cuộc và hướng engine của bên hỗ trợ lẫn bên chấm. Giữ người chơi và họ thế cờ độc lập giữa các tập. Mô phỏng công suất theo cả hai loại cụm, mức hiệu ứng có ý nghĩa, tỷ lệ thiếu và số phép thử trước khi thu thập.

Kiểm tra riêng từng sự kiện với θ dựa trên tỷ số xác suất khi được hỗ trợ so với tự chơi. Báo độ bất định, hiệu chuẩn, báo nhầm và khả năng lặp lại trên nhóm tuyển độc lập. Khi chưa có dữ liệu hay ủy quyền thu thập, hoàn thành thiết kế và mô phỏng, ghi rõ giả định. Không liên hệ người chơi hoặc áp dụng ngưỡng xử lý tài khoản.

---

## Hồ sơ C10–C11 và yêu cầu ban đầu

**2026-12-17 · Owner request.** Carry out theoretical and empirical research. Continue from the pilot below. Produce derivations, reproducible local experiments and an aggregate report answering all four [research questions](accuracy-complexity.md). The purpose is [detection of anomalous engine similarity](accuracy-fair-play.md). No scoring change, moderation action or deployment is requested.

**Development follow-up · 2026-12-17.** [C10 aggregate results, limitations and reproduction](accuracy-c10.md) and [derivations and counterexamples](accuracy-c10-theory.md). The original instructions below are retained for provenance. The [independent validation plan](accuracy-c10.md#reproduction-and-next-test) remains open.

**C11 follow-up · 2026-12-17.** [Eligibility, paired controls and reproduction](accuracy-c11.md) · [Identification, exact test and certificates](accuracy-c11-theory.md). No possible candidate side entered the frozen C10 frame. Both group hypotheses remain inconclusive. The new engine-only controls found orientation-dependent choices and positive consecutive losses on provably optimal defenses. Continue from the [next experiment](accuracy-c11.md#reproduction-and-next-experiment). The original C11 brief follows.

## C11 · Original brief — provisional play3cr cohort

**Owner update · 2026-12-17.** Read the private file `~/accuracy-c11/cohort.md` for the three supplied names and label provenance. Use their games as provisional positive examples of possible engine assistance for exploratory research. No adjudication has occurred. Keep C10 frozen. Store new scripts, logs and identity mappings privately under `~/accuracy-c11`. Publish aggregate findings only. No product or moderation changes.

1. Start with the authorized local snapshot and C10 manifests. Audit identity resolution independently of scores. Flag games involving a resolved account and attach the provisional label only to its own side after ownership is established. Separate games involving two designated sides. Other seats are unlabeled, including opponents. Report eligibility, ambiguous identities, rules, layouts, phases and usable games before fitting. Never silently extend C10 to unsupported variants.
2. Before viewing outcomes by group, freeze the sampling frame, context matching, difficulty definition, primary endpoint, expected direction, uncertainty procedure and failure criteria. Document whether selection of the accounts may itself have used engine agreement. Check overlap with earlier development data. Keep whole games and accounts together, control repeated openings and symmetric boards, and report missing skill or clock context.
3. Test whether the provisional group shows greater engine agreement than comparable unlabeled observations, then whether that relative excess increases in harder positions. For each event separately, define R(d) as the standardized group hit rate divided by the comparison rate at difficulty d. The directional interaction is log R(hard) − log R(easy) > 0. Include misses. Report sparse or zero cells and lack of common support. Define difficulty independently of the tested moves. With board proxies alone, describe strata as proxies for difficulty.
4. Separate exact first choice, equivalent value and consecutive loss. Repeat the C10 orientation, budget, short-list and off-list checks. Assess sensitivity to removing each designated account, noisy labels, intermittent use and shared opponents. Three selected accounts cannot support reliable population inference from move counts. If coverage fails, report feasibility and continue engine-only controls.
5. Distinguish support, contradiction and inconclusive results for the **group contrast**. A positive result cannot validate the assumed labels or identify the [assisted versus unaided interaction](accuracy-c10-theory.md#3-what-would-a-predictive-improvement-prove). Confirmation requires independent evidence of assistance and unaided play plus replication on separately selected participants.

## Historical pilot and original instructions

## Starting result · Why Top 2 is insufficient

For comparable mover winrates in pp and fixed T > 0 let g = v₁ − v₂ ≥ 0, x = g/T and q = 1/(1+exp(x)). For two options the entropy in bits is

    H = log₂(1+exp(−x)) + xq/ln(2)
    dH/dg = −g q(1−q)/(T² ln(2)).

Substitute q in binary entropy, then differentiate using dq/dx = −q(1−q). H falls strictly from 1 toward 0 as g increases. At fixed T, H and g encode the same information. A gain over a linear predictor could reflect a nonlinear transformation. Compare to a flexible gap baseline. At K ≥ 3, profiles (90,80,80) and (90,80,10) have the same second gap but different entropy at T = 5 pp. Whether this extra variation predicts human difficulty remains open.

**Read-only pilot.** From the Rapfi workspace run `python3 notes/accuracy_top2.py "$HOME/accuracy-p9"`. The private [Phase 9](accuracy-experiments.md) archive contains 20 unrestricted *two.trace files including deliberately selected tactical cases. The script uses the deepest completed rank pair at the same depth, distinct first moves, engine WINRATE and mate flags. It excludes restricted target traces. Recheck counts if the archive changes.

- 15 files supplied a pair, 5 did not. Three of the 15 had a deeper incomplete iteration.
- 14 pairs included a mate evaluation. Ten of those had equal reported winrates and four had a positive gap. Only one pair had two non-mate evaluations. Equal rounded or saturated winrates do not prove equivalent moves.
- Both entropy expressions agreed within numerical tolerance at T = 2, 5, 10 pp for all 15 pairs. This checks arithmetic and trace coverage only. No human effect or detection performance has been measured.

## Original C10 work plan

1. Read [study definitions](accuracy-complexity.md), [sampling limits](accuracy-dataset.md), [prior experiments](accuracy-experiments.md) and local ~/accuracy-p9/{jobs,bench,stats}.py. Verify manifests and snapshot availability. Keep new scripts and logs in a separate private workspace. Preserve the old pilot. No account identifiers or raw records in git.
2. Predeclare sampling, seed, budget, K, T, tolerance, tactical horizon and missing-data rules. Sample ordinary positions across games separately by rule and phase. Keep tactical controls separate. Start with a timed smoke test for unrestricted K = 10. Compare K = 2, 5, 10 from the same complete iteration. Record actual nodes, depth, stability, saturation and coverage. If archive access fails, run controlled legal positions and clearly label the sample.
3. Prove bounds, invariances and counterexamples for each proposed metric. Compare gaps, near-best counts, entropy, tactical pattern interactions and strategic plan diversity. Test paired cases with the same gap but different tails, shared versus independent defenses and obvious versus hidden saves. Report when a descriptor adds no information.
4. Use separate evaluation evidence for outcomes. Measure v2 loss, exact first choice and equivalent value separately. Include moves beyond Top K via matched evaluation when available. Report missingness and sensitivity bounds. Compare feature groups against context plus a flexible gap model on held-out games and players. Report uncertainty by game and player, leakage checks and failures.
5. Verify labels before interpreting results. Phase 9.4 found no verified human-risk sample with clock context. Unverified archive associations are descriptive. Estimate human difficulty only with appropriate controls. Testing whether hard hits carry larger assisted/unaided likelihood ratios needs independently labeled cohorts. If unavailable, document minimum data needs and continue engine-only tests. Never infer guilt from this pilot.

Finish with a per-question evidence table, commands, versions, sample counts, uncertainty, counterexamples and next unresolved experiment. Distinguish proofs, observations and hypotheses.
