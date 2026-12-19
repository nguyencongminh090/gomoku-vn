# C14 · Có thể kiểm định hai giả thuyết nhóm trên bàn 19×19 chưa?

17/12/2026 · [Nhận diện C11](accuracy-c11.md#eligibility-before-scoring) · [Giới hạn WALL](accuracy-c12.md) · [Phép đo C13](accuracy-c13.md) · [Thiết kế C15](accuracy-c15.md)

**Cả hai giả thuyết đều chưa thể kết luận.** Không có tầng đối sánh hợp lệ chứa đủ hai nhóm ở cả hai loại thế. R chung và θ đều **không xác định**. Không có p, khoảng tin cậy cho tương tác hay bằng chứng cá nhân. Dừng ở kiểm tra khả thi trước khi đọc bất kỳ điểm engine theo nhóm nào.

## Khung đã khóa

Chỉ dùng bản cục bộ ngày 12/12 đã được phép, xác minh băm C11, giải nén và kiểm tra SQLite trong bộ nhớ, truy vấn chỉ đọc. Khung này chứa dữ liệu từng dùng để phát triển. Không nối các bản sao lưu, không dùng phần bổ sung của P5, không tính các ván của C10 thành mẫu xác nhận mới. Không có lượt tìm kiếm trên ván lưu trữ.

- Đối chiếu ba tên theo chỉ dẫn riêng với ID ổn định, tên hiển thị hiện tại, đăng nhập, tên các ghế trong ván và bản ghi giải. Chuẩn hóa NFKC, chữ hoa thường, khoảng trắng. Kiểm tra rộng hơn khi bỏ dấu, khoảng cách và dấu câu. Chỉ nhận khi cùng một ID duy nhất xuất hiện ở cả tên hiện tại và lịch sử ván và không có xung đột. Một tên đạt, hai tên để trống. Hợp tất cả khả năng gồm bốn ID. Kiểm tra tên lưu trong các ván khớp với tên hiện có của các ứng viên, chưa loại trừ đổi tên ngoài dữ liệu ghi nhận.
- Kiểm tra khóa ghế bằng chỉ mục người chơi và ván, đọc màu cuối theo [quy tắc lưu](../../server/db/games.js). Không suy ra màu bằng chỉ mục hay phong cách. Trong 3.948 ván có 135 lịch sử không rỗng thuộc tập khớp rộng, thêm một lịch sử rỗng, không có ván hai ghế cùng thuộc tập rộng. Nếu có phải tách riêng. Chỉ phía đủ định danh mới có thể mang nhãn giả định. Đối thủ và những người khác chưa có nhãn. Loại các ID mơ hồ khỏi cả hai nhóm trong phân tích chính.
- Lọc Freestyle ghi rõ, 19×19, không cổng, có nước đi. Dùng [bộ giải mã](../../server/db/moves-codec.js) và [chơi lại](../../server/v2/accuracy-replay.js) để kiểm tra số quân, thứ tự màu, tính hợp lệ và kết thúc. Tường phải thỏa ràng buộc C12. Yêu cầu hai ID khác nhau, bỏ năm lượt đầu. Màu sau khai cuộc chỉ đại diện cho người sở hữu nước đi nếu khai cuộc thường hoặc Swap2 đã hoàn tất. Thiếu bản ghi tác nhân khai cuộc, loại đồng hồ và thời gian còn lại từng quyết định. Mốc thời gian đặt quân không khôi phục được các trường này. Các con số dưới đây là **trần khả thi** theo điều kiện sở hữu đó.
- Python Random(141719), theo thời điểm bắt đầu rồi khóa ván, chọn đều một chỉ số trong mỗi giai đoạn có sẵn trước khi lọc ID. Các khoảng số quân trước nước đi là 5–11, 12–23, 24 trở lên. Giữ ván sớm hơn nếu trùng khai cuộc năm quân hoặc bất kỳ gốc đã chọn qua D₄, xét cả màu, lượt và bố cục. Các khóa được kiểm tra không trùng với các mẫu tự tạo C12–C13. Giữ ván nguyên khối, nối các ván có chung tài khoản. Không dùng số quyết định làm số quan sát độc lập.
- Tách bàn thường NNUE và WALL. C12 chỉ xác nhận kiểm tra luật và đối chứng cổ điển cho WALL. **Không có nhánh WALL dùng chung NNUE.** Kiểm tra miền hỗ trợ WALL để biết liệu giải quyết riêng vấn đề bộ đánh giá có đủ hay không.

| Lọc tuần tự hoặc thống kê trên mẫu giữ lại | Bàn thường | WALL |
|---|---:|---:|
| Lịch sử không rỗng, chơi lại thành công | 118 | 927 |
| Bị loại vì tối đa năm quân | 4 | 13 |
| Bị loại tiếp vì ghế | 79 | 155 |
| Hai ID hợp lệ trước khử trùng | 35 | 759 |
| Ván sau khử trùng | 33 | 759 |
| Thành phần liên thông tài khoản | 3 | 3 |
| Quyết định theo ba giai đoạn | 33 / 32 / 23 | 759 / 742 / 556 |
| Tổng quyết định | 88 | 2.057 |
| Thiếu điểm trình độ trước ván | 32 | 377 |
| F / Q | 13 / 49 | 158 / 1.301 |
| Thắng ngay / T / khác | 8 / 0 / 18 | 119 / 2 / 477 |

Trong khung trước lọc ghế và độ dài, có **0 ván thường và 90 ván WALL** khớp rộng. Sau lọc có tối đa 82 ván WALL và 130 quyết định đúng phía theo tập rộng. Các số gộp cả xung đột định danh, không phải số nhãn được xác nhận. Không suy diễn từ số ván ra tần suất được hỗ trợ.

## Miền hỗ trợ và kiểm tra độ nhạy

F là phải chặn ngay, Q là thế yên theo [tập sống bốn lượt](accuracy-c12.md). Chỉ dùng bàn trước quyết định, không dựa vào nước đã đi. Chưa biết thứ tự khó dễ với người. Trong từng biến thể, ghép chính xác theo quỹ đạo D₄ của bố cục tường, giai đoạn, màu, tính xếp hạng và phần nguyên của điểm trình độ trước ván chia 200. Loại điểm thiếu khỏi ghép chính. So sánh cùng các tầng x ở cả bốn ô G/F, G/Q, U/F, U/Q với G là phía tạm gán và U là phía chưa nhãn.

| Kiểm tra trên WALL | Tầng có ≥1 người ở từng ô | Tầng có ≥2 người ở từng ô |
|---|---:|---:|
| Khớp chặt, giữ mọi biến | 0 | 0 |
| Khớp chặt, chỉ bỏ trình độ | 0 | 0 |
| Khớp chặt, chỉ bỏ bố cục cụ thể | 1 | 0 |
| Khớp chặt, bỏ cả hai biến | 2 | 0 |
| Lớn nhất qua 16 tập con ID có thể, giữ mọi biến | 0 | 0 |
| Lớn nhất qua 16 tập con, bỏ cả hai biến | 4 | 2 |
| Như trên, bỏ đối thủ chung của ít nhất hai ID có thể | 1 | 0 |
| Như trên, bỏ tất cả đối thủ của tập rộng | 0 | 0 |

Các hàng nới điều kiện chỉ kiểm tra cấu trúc. Trong phép quét 16 tập con, ID không được chọn được gộp vào phía chưa nhãn, kể cả trường hợp không rõ, nên không dùng để ước lượng. Sau khử trùng, bỏ đối thủ chung còn 18 và 480 ván, bỏ mọi đối thủ liên quan còn 16 và 147 ván. Bàn thường vẫn có 0 tầng ở mọi cách gán. Bỏ ID duy nhất đã phân giải khiến G rỗng. Không phương án chặt nào đáp ứng điều kiện ít nhất hai người mỗi ô, hai khối độc lập, quyền sở hữu, đồng hồ và cấu hình phù hợp. Không dùng kết quả nới ghép để thay mục tiêu sau khi thấy số liệu.

## Điều gì không xác định?

Với mỗi sự kiện riêng gồm trùng C, trùng B, bằng EVAL, W và Wc của [C13](accuracy-c13.md), lấy trung bình đều lần lượt qua quyết định trong ván của người đi, ván của người đó, người trong ô và tầng chung. Gọi t(g,d) là kết quả trên cùng phân bố đích. Nước trượt hợp lệ có giá trị 0 và vẫn ở mẫu số. So sánh L bằng hiệu trung bình, không lấy log của tổn thất.

    R_chung = [t(G,F)+t(G,Q)] / [t(U,F)+t(U,Q)]
    θ = ln[t(G,Q)t(U,F) / (t(U,Q)t(G,F))].

Xét R_chung > 1 trước rồi mới xét θ > 0. Nếu một mẫu số bằng 0 hoặc có đối số log bằng 0, không được thay bằng hằng số nhỏ. Ở đây ngay cả trọng số tầng 1/|X| cũng chưa tồn tại vì X rỗng. Biên thiếu kết quả chỉ có nghĩa sau khi có dân số đích và trọng số. Cụ thể, nếu mỗi ô có khối lượng trúng đã biết ℓ và khối lượng chưa biết m, t thuộc [ℓ,ℓ+m]. Với các cận dương, dùng cận dưới cho tử, trên cho mẫu để có cận dưới θ, rồi đảo lại. L cho phép thêm tối đa 100m đpt. Không có biên hữu hạn từ thủ tục này khi không có tầng đích.

Ngay nếu biết trước hai tỷ lệ dương của U, một nhóm G hoàn toàn vắng mặt vẫn tương thích với mọi θ = h hữu hạn. Chọn t(G,F) = c và t(G,Q) = c exp(h)t(U,Q)/t(U,F) với c dương đủ nhỏ. Đây là vấn đề nhận diện, không thể chữa bằng tái lấy mẫu các nước của cùng người.

**Nhiễu nhãn và hỗ trợ gián đoạn.** Trong một tầng, nếu tỷ lệ tự chơi là p, có tư vấn là q và tỷ phần sử dụng ở hai nhóm là a, b, thì R = [1 + a(q/p−1)]/[1 + b(q/p−1)]. Giả định này còn đòi hỏi hai nhóm có cùng chính sách nền. Với b = 0, q/p lần lượt bằng 1,2 và 4, nhưng a bằng 0,5 và 0,01 thì R chỉ bằng 1,10 và 1,03. Dấu tương tác đảo ngược. Việc chọn tên vì từng trùng engine có thể sinh chênh lệch ngay khi không ai được hỗ trợ. Chưa biết cách chọn tên. Xem [chứng minh và phản ví dụ C11](accuracy-c11-theory.md). Không thể ước lượng mức nhiễu thực từ ba tên.

| Câu hỏi | Bằng chứng hiện tại |
|---|---|
| Nhóm giả định trùng nhiều hơn sau chuẩn hóa? | Chưa đủ kết luận cho từng sự kiện. Không có dấu ủng hộ hay trái chiều có thể ước lượng |
| Mức trùng tương đối tăng ở thế khó? | Chưa đủ kết luận. Không có miền hỗ trợ và chưa xác nhận F/Q là độ khó của người |
| Có xác minh được hành vi cá nhân? | Thiết kế không nhận diện hành vi, kể cả nếu tương lai có chênh lệch nhóm |

## Tái lập riêng

```bash
cd "$HOME/accuracy-c14"
bash reproduce.sh
```

Cần đúng bản dữ liệu và chỉ dẫn riêng đã khóa ở C11. Script xác minh manifest, dựng lại ánh xạ trong bộ nhớ, chơi lại và so kết quả tổng hợp. Chỉ có phương pháp và số gộp trong tài liệu. Không liên hệ người chơi, không truy vấn hệ thống trực tuyến, không chấm hồ sơ. [C15](accuracy-c15.md) tách kiểm định trên người tự nguyện khỏi nhóm giả định.
