# C13 · Tổng hợp nhiều hướng có cải thiện tham chiếu?

17/12/2026 · [C12 và kiểm tra bộ đánh giá](accuracy-c12.md) · [C14](accuracy-c14.md) · [C15](accuracy-c15.md)

**Chưa có bằng chứng cải thiện.** Trên 96 thế yên mới, một hướng bất đồng với lượt tìm kiếm đối chiếu ở 14 thế, tổng hợp ở 16 thế. Ước lượng mức giảm là −2,08 điểm phần trăm (đpt), khoảng 95% [−13,25, +9,32] đpt, p một phía = 0,828125. Tổng hợp dùng nhiều node hơn trên thực tế. Không chọn phương pháp này để chấm người chơi.

## Khóa trước khi tìm kiếm

Chỉ Freestyle 19×19 **bàn thường**, tệp thực thi, cấu hình NNUE và mạng Freestyle của [C12](accuracy-c12.md). Yêu cầu dòng tải đúng trọng số và có đánh giá mạng ở từng lượt. Không suy rộng sang WALL. Mỗi phép tìm có tiến trình mới, một luồng, không chia sẻ bộ nhớ tìm kiếm. Chọn vòng hoàn chỉnh như C12, quy tọa độ về gốc.

Python Random(131719). Tạo lịch sử theo bộ sinh C12 với seed mới, bỏ tường rồi kiểm tra điều kiện trên bàn thường. Lấy 96/170 đề xuất Q, trong đó 40 lượt Đen, 56 lượt Trắng. Q yêu cầu không bên nào thắng ngay và mọi ô trống sống qua bốn lượt. Phân bố có thiên hướng khai cuộc do lịch sử xuất phát gần vị trí tường giả lập. Không dùng lại vị trí hoặc khai cuộc năm quân của C12 theo D₄. Tách 16 F và 16 T, không cộng đối chứng vào kiểm định. GameEngine và bộ quét khớp trên 256 gốc kể cả xoay, 4.336 lượt đặt và 176.160 phép thử ô/màu.

| Ký hiệu | Quy tắc trên cùng một gốc |
|---|---|
| C | Single-PV 60k một hướng, mốc so sánh |
| G | Lấy đa số giữa 10k ở 0°, 20k ở 90° và 30k ở 180°. Ba nước khác nhau thì lấy 30k |
| H | Cùng ba ngân sách và cách bỏ phiếu, tất cả ở 0°. Đối chứng việc chia ngân sách |
| R, I | Chạy C, G sau khi xoay gốc thêm 90° |
| J | Single-PV 120k phản chiếu x ↦ 18−x, tách riêng khỏi mọi lá phiếu |
| P | Single-PV 20k ở 0°, nước thăm dò do máy đi, cũng là một phiếu của H |
| A, B, Z | MultiPV 10 ở 20k gốc, 60k gốc, 60k sau xoay 90° |

Mục tiêu là δ = P(C ≠ J) − P(G ≠ J). Chỉ kiểm định H₀ là δ ≤ 0, một phía α = 0,05. Áp dụng [kiểm định cặp và khoảng chiếu C12](accuracy-c12.md) cho hai chỉ báo bất đồng trên cùng thế. Thiết kế 96 thế với δ = 0,18, xác suất cặp bất đồng 0,40 cho công suất 0,8611. Yêu cầu đủ 100% C, G, J, không lỗi chế độ hoặc tọa độ, khớp lượt lặp. Nếu thiếu thì dừng suy luận, dùng biên ±1 cho từng hiệu chưa biết. Điều kiện chuyển sang kiểm tra tiếp là giảm ít nhất 5 đpt, qua kiểm định và G ở cả hai hướng chọn đúng toàn bộ đối chứng có chứng minh. Không chọn lại góc hay xử lý hòa theo kết quả.

| So với J | G trùng | G khác | Tổng |
|---|---:|---:|---:|
| C trùng | 76 | 6 | 82 |
| C khác | 4 | 10 | 14 |
| Tổng | 80 | 16 | 96 |

Đủ cả 96. Chỉ 4 thế được sửa theo J, 6 thế mất trùng và p = P[Bin(10, 1/2) ≥ 4] = 848/1024. G và C chọn khác nhau 12 lần. Hai lần cả hai đều khác J nhưng cũng khác nhau. H khác J 16 lần, G và H mỗi bên sửa được 6 lần cho bên kia. G cần phân xử ba phiếu khác nhau ở 6/96 thế, H ở 0/96. C→R đổi 11/96, G→I đổi 10/96. Chênh lệch một lần đổi theo góc không đủ để chọn G.

### Ngân sách danh nghĩa và chi phí quan sát

| Trên 96 thế Q | Tiến trình | Tổng TOTALNODES tại vòng đủ | Khoảng tổng node cuối theo thông báo |
|---|---:|---:|---:|
| C | 96 | 2.978.028 | 3.872.870–3.940.034 |
| G | 288 | 3.218.080 | 4.204.922–4.415.858 |
| H | 288 | 3.260.794 | 4.202.513–4.416.102 |
| J | 96 | 5.286.875 | 7.247.863–7.312.358 |

Mỗi số cuối dạng kK được đọc trong [1000k, 1000k+999] theo hàm `nodesText` trong mã Rapfi cục bộ, chặn dưới thêm bằng TOTALNODES đã báo. Với số nguyên in đầy đủ dùng đúng số đó. Các khoảng là giới hạn do độ chính xác khi in, không phải khoảng tin cậy. Với quy ước này, ngay cả cận dưới chi phí G cũng vượt cận trên C. Ba phương pháp đều được cấp tổng 60k mỗi thế nhưng có dừng sớm và chi phí khởi động khác nhau. H kiểm soát được số tiến trình và lịch ngân sách. Chưa xác lập kết quả khi cố định chính xác node đã tiêu hoặc thời gian.

**Kiểm tra chi phí hậu nghiệm.** Với hai khoảng node [l₁,h₁], [l₂,h₂] của một thế, chỉ giữ nếu h₁ ≤ (1+τ)l₂ và h₂ ≤ (1+τ)l₁. Khi đó tỷ số giữa chi phí lớn hơn và nhỏ hơn chắc chắn không quá 1+τ dưới quy ước in trên. Ở τ = 5%, 59/96 thế đạt cho C và G. Mỗi cách bất đồng với J ở 13/59, có bốn thế riêng mỗi chiều. Với H và G, cùng ba tiến trình, 87/96 thế đạt, mỗi cách bất đồng 16/87, có sáu thế riêng mỗi chiều. Tại 10%, các mẫu bảo đảm lần lượt là 59 và 95, số bất đồng từng phía vẫn là 13 và 16. Dừng sớm có liên hệ với loại thế nên các tập này có thể bị chọn lệch. Không dùng chúng để kiểm định lại.

Độ sâu trung vị C là 24, J là 26. C có 69/96 lượt báo mate, J có 72/96. Trong phân tích **hậu nghiệm** bỏ thế có mate hoặc winrate đầu mút ở C, ba phiếu G hoặc J, chỉ còn 24 thế. C khác J ở 10, G khác J ở 9. Không dùng tập con phụ thuộc đầu ra để đổi quyết định.

### Vì sao đồng thuận chưa chứng minh đúng

J dùng lượt tìm kiếm khác, vẫn cùng họ mô hình, mã nguồn và cách sinh ứng viên. Với đích thật Y được xác định duy nhất, đặt D(j) = 1{C ≠ j} − 1{G ≠ j}. Khi C = G hoặc J = Y, D(J) = D(Y). Trường hợp khác, hai giá trị trong [−1,1]. Do đó

    |E D(J) − E D(Y)| ≤ 2 P(C ≠ G, J ≠ Y) ≤ 2 min{P(C ≠ G), P(J ≠ Y)}.

Trên đúng mẫu này, nếu Y chưa biết và không ràng buộc, mức giảm thật của lỗi trùng nước thuộc [−12/96, +12/96]. Chọn Y bằng C trên mọi bất đồng hoặc bằng G trên mọi bất đồng đạt hai đầu. Nếu có nhiều nước tối ưu, cần định nghĩa đích là tập nước hoặc dùng tổn thất. Gọi một cách phá hòa là chân lý sẽ thay đổi câu hỏi.

Với ba phiếu nhị phân đúng độc lập, cùng xác suất p, đa số đúng với xác suất 3p²−2p³. Lợi ích bằng p(1−p)(2p−1), chỉ dương khi 1/2 < p < 1. Nếu ba lỗi trùng nhau hoàn toàn, đa số giữ nguyên xác suất p. Rapfi có nhiều lựa chọn, ngân sách khác nhau và lỗi có thể phụ thuộc. Hơn nữa, nếu lấy đủ các đối xứng của một nhóm, xoay đầu vào chỉ hoán vị các phiếu đã quy về gốc. Khi cực đại duy nhất, kết quả buộc phải biến đổi theo góc dù mọi phiếu cùng sai. Tính nhất quán như vậy không phải kiểm định độ đúng.

## Tách sự kiện và kiểm tra độ phủ

Dùng [định nghĩa C11](accuracy-c11.md#reference-audit-on-the-470-archived-decisions). M là P trùng nước đầu của B, E là bằng chuỗi EVAL của nước đầu, W là kém tối đa ε đpt theo WINRATE trong B. Wc dùng hai lượt single-PV 60k trên thế con, lấy giá trị đối thủ sau P trừ giá trị sau nước đầu B, so với ε. Dùng chung thế con nếu trùng. L = max(0, v(C) + v(con sau P) − 100) theo đpt, với v là WINRATE theo phần trăm của bên đến lượt ở từng gốc. C và B là hai tham chiếu khác nhau.

| Kết quả trên Q | Số quan sát |
|---|---:|
| P trùng C, P trùng G | 90/96, 81/96 |
| B đủ, B ngắn | 73/96, 23/96 |
| A→B, B→Z, C→B đổi khi đủ | 43/73, 34/73, 34/73 |
| M, E, P ngoài B đủ | 40/73, 48/73, 0/73 |
| W tại ε = 0, 2, 5 | 49/73, 60/73, 64/73 |
| Wc tại ε = 0, 2, 5 | 72/73, 73/73, 73/73 |
| L dương, trên 2, trên 5 đpt | 19/96, 11/96, 6/96 |
| L trung bình, lớn nhất | 0,83 và 14,58 đpt |

Ở ε = 2, các lớp rời nhau gồm 40 trùng, 20 khác nhưng trong ngưỡng, 13 ngoài ngưỡng, 23 chưa biết. W trên toàn mẫu nằm trong [60,83]/96. Cả 13 trường hợp ngoài ngưỡng đều đạt Wc. Có một trường hợp cùng WINRATE in ra nhưng khác EVAL. B đủ có độ sâu trung vị 9 và 41/73 báo mate. L trung bình là 1,09 đpt khi B đủ và 0 khi B ngắn. Mọi P của B đủ đều trong danh sách nên C13 chưa đo được chất lượng Wc ở ngoài danh sách.

## Chứng nhận hai chiều

Dùng tâm lấy đều trong [6,12]², quân phụ ngẫu nhiên cách tâm hơn 4 theo chuẩn cực đại, đổi bên đi ngẫu nhiên, xáo thứ tự trong mỗi màu và áp một đối xứng D₄ ngẫu nhiên. Mọi khoảng cách dưới đây tính theo tâm. Kiểm tra lại điều kiện chiến thuật trước khi nhận.

- **F.** Đối thủ có bốn quân ngang ở −2, −1, 1, 2. Bên đi có ba quân dọc liên tiếp ở −3, −2, −1. Nước giữa z vừa chặn vừa tạo bốn quân mở hai đầu. Kiểm tra đối thủ không có thắng ngay sau z và có ít nhất hai đích thắng khác nhau cho bên đi. Đối thủ chỉ chiếm được một đích. Do đó giá trị z bằng 1. Mọi nước khác không thắng ngay và thua vì đối thủ đi z. Theo tiện ích thắng 1, hòa 1/2, thua 0, tổn thất minimax của z bằng 0 và mọi nước khác bằng 1.
- **T.** Hai bộ ba ngang và dọc cùng khoảng −2, −1, 1 của đối thủ giao ở z. Không có nước thắng ngay và chỉ z sống qua bốn lượt. Mọi lựa chọn khác có giá trị 0 nên z tối ưu ngay cả khi z cũng thua. Không kết luận z bảo đảm hòa hoặc thắng.

GameEngine kiểm tra độc lập 16 chứng nhận F với 5.562 nước thay thế và 22.264 phép kiểm tra thắng. C, R, G, I, H, J và P đều chọn z ở cả 16 F và 16 T. Không thế nào trong 32 thế hoàn thành B. Với F, chọn đều một nước sai trên từng thế trước khi đo. L của cả 16 nước tốt bằng 0, cả 16 nước sai bằng 100 đpt. T có L bằng 0 ở 16/16, toàn bộ C báo mate. Quy tắc luôn cho Accuracy tối đa sẽ sai cả 16 đối chứng tổn thất dương. Thành công ở hai đầu mút không xóa [phản ví dụ C11](accuracy-c11.md#post-hoc-check-against-proven-zero-regret) và không xác nhận L chính xác giữa hai đầu.

## Tái lập

```bash
cd "$HOME/accuracy-c13"
bash reproduce.sh
bash reproduce.sh fresh
sha256sum --quiet -c costs.sha
python3 -B costs.py trials
```

Cùng phiên bản công cụ với C12. SHA-256 của manifest giao thức `42cd0c57cc38cc87020b351d6d65d35c6aa9506fd9ea067c4f55e3d6a2d7a8c4`. Hai đợt 1.985 lượt tìm mỗi đợt cùng chữ ký `ad61ca1d53e33963fb21e0c8bed5235aef333cce33a580e88817fa3751f950fa` theo quy tắc INFO và tọa độ cuối của C12. Mã, thế và bản ghi giữ cục bộ. Cần thêm tham chiếu độc lập về sai số, đặc biệt các thế chưa bão hòa có tổn thất trung gian, trước khi đánh giá khả năng cải thiện độ đúng.
