# C18 · Khi Rapfi báo một nước làm mất kết quả tốt nhất

17/12/2026 · [Bàn giao](accuracy-research-handoff.md) · [C17](accuracy-c17.md) · [Câu hỏi gốc](accuracy-complexity.md)

**42 trong 506 lần báo mất là báo sai, tức 8,30%** (khoảng tin cậy 95% từ 6,05% đến 11,05%). Trong 42 lần này, 28 nước vẫn thắng, 2 nước vẫn hòa và 12 nước nằm trên bàn mà đi đâu cũng thua. Phương pháp một hướng C còn bỏ sót 6/470 nước thực sự mất giá trị.

**Chọn đúng và chấm đúng là hai phép đo khác nhau.** C chọn tối ưu trên 792/800 gốc. Ở cả 48 gốc chấm sai, chính nước C chọn vẫn tối ưu. Ưu tiên phiếu +M chỉ sửa được một lỗi của đa số. Thêm bốn đặc trưng tranh lượt giữa hai vùng chưa cho thấy cải thiện điểm Brier trên họ mới.

Kết quả áp dụng cho cách chấm thử nghiệm dưới đây trên tàn cuộc tự tạo. Không dùng con số 8,30% làm tỷ lệ báo nhầm người chơi hoặc ngưỡng xử lý tài khoản.

## C18A · Chấm một nước đã cho

Trên 800 gốc có 496 thế thắng, 276 thế tối đa hòa và 28 thế chắc thua. Minimax xác định được cả 23.247 nước, gồm 4.357 thắng, 8.504 hòa và 10.386 thua. Mỗi gốc lấy đều một nước z trước khi chạy engine. Trong 799 nước có điểm C, 32 trùng ô C chọn, 329 giữ giá trị và 470 làm mất giá trị. Nước thiếu điểm có giá trị tối ưu. Chỉ 1/800 lượt tìm sau z thiếu vòng hoàn chỉnh.

| Mức mất thật của z | C báo mất | C không báo | Tổng đã chấm |
|---|---:|---:|---:|
| 0 | 42 | 287 | 329 |
| ½ | 278 | 6 | 284 |
| 1 | 186 | 0 | 186 |
| Tổng | 506 | 293 | 799 |

Báo sai trong các cảnh báo là 42/506. Nếu hỏi ngược lại, trong các nước giữ giá trị có điểm, 42/329 bị báo sai (12,77%). Sáu lần bỏ sót đều mất ½, gồm hai lần từ thắng xuống hòa và bốn lần từ hòa xuống thua.

| Phương pháp | Độ phủ | Báo sai / báo mất và khoảng 95% | Bỏ sót / thực mất và khoảng 95% | Sai số tuyệt đối trung bình của mức mất |
|---|---:|---:|---:|---:|
| C một hướng | 799/800 | 42/506 · 8,30% [6,05%, 11,05%] | 6/470 · 1,28% [0,47%, 2,76%] | 0,03756 |
| G đa số | 794/800 | 47/505 · 9,31% [6,92%, 12,18%] | 11/469 · 2,35% [1,18%, 4,16%] | 0,04659 |
| H ưu tiên +M | 794/800 | 47/506 · 9,29% [6,90%, 12,16%] | 10/469 · 2,13% [1,03%, 3,89%] | 0,04596 |
| S lượt 1.500 | 799/800 | 49/508 · 9,65% [7,22%, 12,55%] | 11/470 · 2,34% [1,17%, 4,15%] | 0,04817 |

Ngoài Top 3 của lượt MultiPV riêng, C chấm 709 nước, báo sai 39/502 và bỏ sót 5/468. Trong Top 3, C chấm 90 nước, báo sai 3/4 và bỏ sót 1/2. Bốn cảnh báo trong Top 3 cho khoảng rất rộng [19,41%, 99,37%]. Không suy ra thứ hạng nào đáng tin hơn từ tỷ lệ này.

### Vì sao nước chọn đúng mà phép chấm sai?

Trong phân tích bổ sung, lần lượt thay đúng một điểm bằng nghiệm minimax và giữ nguyên ngưỡng. Thay điểm sau z sửa được 29 báo sai và 5 bỏ sót. Thay điểm tốt nhất ở gốc sửa được 12 báo sai và 1 bỏ sót khác. Còn một báo sai cần sửa cả hai phía. Đây là kiểm tra cơ chế trên 48 lỗi đã biết, không phải ước lượng hiệu quả của việc tăng ngân sách.

- **Nước thắng nằm ngoài Top 3.** Đề xuất 215 có 10 nước thắng và 18 nước hòa. C báo +M5 ở nước đã chọn. Sau z, engine báo 0, nên phép chấm cho mất ½. Chứng chỉ cho thấy z cũng thắng.
- **Đối thủ báo thắng đúng nhưng quy mất điểm sai.** Đề xuất 1.002 có 28 nước đều thua. Sau z, đối thủ báo +M5 đúng. C ở gốc cho 0, tương ứng ½. Không có nước nào tránh thua.
- **Cả hai điểm đều lệch.** Đề xuất 12.824 có 30 nước đều hòa. Điểm gốc 0,8736 và điểm của z 0,2026 tạo chênh 0,6710. Đổi riêng một phía về ½ vẫn còn chênh 0,2974 hoặc 0,3736.
- **Bỏ sót sát ngưỡng.** Đề xuất 1.517 có nước thắng, z chỉ hòa. Điểm 1 và 0,7649 cho chênh 0,2351, dưới ngưỡng 0,25.

## C18B · Chi phí chia lượt và bỏ phiếu

Đã tính lại nhóm `low` của C17. Trong tám lỗi G có bốn lần cả ba phiếu sai, ba lần bỏ qua +M và một lần khác có phiếu đúng. S sai sáu lần. Chỉ dùng các số này để đặt câu hỏi.

| Phép đo trên cùng các họ | C | G | H | S |
|---|---:|---:|---:|---:|
| Chọn sai ở vòng hoàn chỉnh, 795 họ | 8 | 23 | 22 | 19 |
| Chọn sai theo tọa độ cuối, cùng 795 họ | 6 | 22 | 21 | 17 |
| Chọn sai theo tọa độ cuối, đủ 800 họ | 6 | 22 | 21 | 17 |
| Chấm sai, 794 họ đủ điểm | 48 | 58 | 57 | 58 |

Ở 795 họ có đủ vòng, a, b, c lần lượt sai 39, 25 và 19 lần. Trong 23 lỗi G, cả ba phiếu sai 9 lần và có ít nhất một phiếu đúng 14 lần. Ba phiếu cùng ô 540 lần, trong đó 5 lần cùng sai. Có một lần cả C và ba phiếu cùng chọn một ô sai. Khi đọc tọa độ cuối, H chỉ giữ ưu tiên +M nếu phiếu đó trả về chính ô đã báo thắng.

| Chuyển phương pháp | Sửa được lỗi chọn | Làm sai thêm | Sửa được lỗi chấm | Làm sai thêm |
|---|---:|---:|---:|---:|
| C → G | 2 | 17 | 2 | 12 |
| S → G | 3 | 7 | 1 | 1 |
| G → H | 1 | 0 | 1 | 0 |

G và H khác ô 18 lần. Ở đề xuất 14.171 có 27 nước hòa và hai nước thắng. Ba phiếu chọn ba ô khác nhau với đánh giá 0, +M7, 0. G phá hòa bằng c, H dùng b. Đây là trường hợp duy nhất H sửa được cả chọn và chấm. Chưa đủ sự kiện để khẳng định ưu thế ổn định. Trong 795 họ có 42 lần nhiều phiếu +M chọn các ô khác nhau.

**Đối chiếu báo thắng.** Trên mọi vòng sâu nhất đủ PV của từng lượt, số +M của C, a, b, c lần lượt là 494, 476, 482 và 483. Cả 1.935 đều trỏ tới nước thắng. K có 1.386 báo thắng trên các dòng Top 3 và D có 327 báo thắng cho bên trả lời, cũng đều đúng khi kiểm từng ô. Chỉ kiểm giá trị thắng, chưa kiểm số lượt tới thắng. Các báo trên cùng bàn có phụ thuộc.

**Tách thêm ảnh hưởng của góc, thăm dò sau khóa.** Trên 794 họ chung, đọc thêm P là vòng hoàn chỉnh cuối trong 1.500 node đầu của C. Số lỗi chọn đi từ 8 (C) lên 15 (P, giảm ngân sách cùng góc), 19 (S, đổi góc), 23 (G, thêm hai phiếu) rồi 22 (H). Lỗi chấm tương ứng 48, 55, 58, 58, 57. Ở mốc 500, phần đầu nhật ký C khớp a trên 800/800 họ kể cả trường hợp thiếu vòng. P là số đọc lại, chưa chạy riêng một lượt 1.500 cùng góc. Không quy toàn bộ chênh lệch C–G cho bỏ phiếu.

## C18C · Có dự báo được lỗi từ tương tác hai vùng?

Nhãn bằng 1 khi C báo sai hoặc bỏ sót. Hai mô hình logistic đều chuẩn hóa theo mẫu thử và tối thiểu hóa tổng mất mát log cộng 5 lần tổng bình phương hệ số, không phạt hệ số chặn. Khóa trọng số trước khi sinh mẫu xác nhận.

- Mô hình nền dùng EVAL chia 500 và chặn trong [−1, 1], đặt 0 khi mate, hai cờ +M và −M, độ sâu chặn trên 40 và W cho cả C và D. Thêm chênh lệch W giữa hạng 1–2 và 1–3 của K cùng cờ C trùng z.
- Mô hình mở rộng thêm bốn tích giữa vùng chứa z và vùng kia. Hai tích đầu dùng số ô tranh chấp và số cặp tập cần chiếm khác màu có giao ở mỗi vùng. Hai tích còn lại nhân số tập hai ô của bên đi trong vùng chứa z với số tập hai ô của đối phương bên kia và ngược lại. Chỉ dùng tập tối tiểu trên bàn gốc.
- Điểm Brier là trung bình bình phương sai lệch giữa dự báo và nhãn. Số âm của hiệu mở rộng trừ nền có lợi cho mô hình mở rộng. Lấy lại có hoàn lại các họ theo cặp 20.000 lần, NumPy default_rng seed 181218, lấy phân vị 2,5% và 97,5%. Khoảng mô tả này giữ hai mô hình cố định, chưa tính bất định khi học lại từ một mẫu thử khác.

| Dự báo trên 799 họ có điểm | Brier, thấp hơn tốt hơn | Xác suất lỗi trung bình |
|---|---:|---:|
| Hằng số 10/240 từ mẫu thử | 0,056805 | 4,17% |
| Nền | 0,055270 | 3,72% |
| Thêm tương tác | 0,055473 | 3,73% |

Hiệu Brier **+0,000203**, khoảng bootstrap 95% **[−0,000320, +0,000767]**. Chưa thấy lợi ích dự báo tăng thêm rõ ràng. Cả hai mô hình đều dự báo thấp hơn tỷ lệ lỗi quan sát 48/799 = 6,01%.

Khi chỉ giữ 639/799 họ có nguy cơ dự báo thấp nhất (lấy phần nguyên của 80%, phá hòa bằng thứ tự đề xuất), mô hình nền còn 33 lỗi, gồm 32 báo sai trong 444 cảnh báo và 1 bỏ sót trong 413 nước mất. Mô hình mở rộng còn 30 lỗi, gồm 28/435 báo sai và 2/409 bỏ sót. Hai tập có cùng kích thước, có thể khác thành phần. Brier đo chất lượng xác suất trên toàn bộ mẫu, còn kết quả giữ 639 họ phụ thuộc thứ tự xếp hạng ở một ngưỡng. Chênh ba lỗi chưa xác nhận lợi ích của bỏ qua.

**Kiểm tra cơ chế sau đo.** Khi ghép hai vùng, 7.141/23.247 nước đổi giá trị so với chỉ chơi trong vùng của chính nước đó. Có 189 nước từ thắng thành thua. Trong 799 nước z đã chấm, nhóm đổi giá trị có 22 lỗi trên 229 nước (9,61%), nhóm giữ giá trị có 26 lỗi trên 570 nước (4,56%). Trạng thái tối ưu cục bộ và toàn bàn khác nhau ở 192 nước, trong đó có 14 lỗi. Sự khác biệt này chỉ biết sau khi giải. Dùng nó để chọn nước cần bỏ qua sẽ làm lộ đáp án.

### Giới hạn cho bước kế tiếp

Mẫu lấy đều một nước mỗi gốc làm các nước ngoài Top 3 chiếm đa số. Chưa biết phân bố lỗi khi người chơi chọn nước, khi số ô trống lớn hơn hoặc khi thay luật, mô hình và ngân sách. Chỉ có sáu lần bỏ sót của C và một lần ưu tiên +M sửa được lựa chọn của G. Không dùng kết quả để kết luận về người. Khi chuẩn bị C19, cần phân biệt chi phí tìm nước, chi phí chứng nhận và sai số khi chấm, đồng thời theo dõi riêng độ phủ của lượt ở gốc và sau z.

## Thiết kế đã khóa trước khi sinh mẫu xác nhận

C18 chỉ dùng tàn cuộc Freestyle 19×19 tự tạo. Mỗi họ đóng góp đúng một gốc và một nước z. Không có ván người chơi, không thay đổi cách chấm của sản phẩm. Tỷ lệ dưới đây phụ thuộc cả bộ sinh lẫn cách chọn z.

1. Dùng lại [bộ sinh hai vùng của C17B](accuracy-c17.md). Còn 28–30 ô trống trong hai hộp 5×5 tách rời, không có thắng sẵn, thắng ngay hoặc đòn tạo hai đích. Trong mỗi hộp, mỗi màu có ít nhất một tập hai ô cần chiếm và hai bên tranh ít nhất năm ô thuộc các tập tối tiểu. Đây là mẫu chọn theo cấu trúc. Không lấy thêm thế vì khó giải hoặc vì engine sai.
2. Mẫu thử dùng seed 180001. Sau 100 họ đầu, tăng lên 240 họ trước khi khóa, tính 100 họ đầu đúng một lần. Có 148 báo mất, 7 báo sai, 3 bỏ sót. Với 800 họ mới, dự kiến khoảng 493 báo mất, 23 báo sai và 33 lỗi chấm, sai số chuẩn dự kiến khoảng 1 điểm phần trăm cho tỷ lệ chính. Chỉ có 10 lỗi để học mô hình.
3. Mẫu xác nhận dùng 800 lần nhận đầu của seed 181217, tối đa 60.000 đề xuất. Với i từ 0, dùng Python Random khởi tạo bằng số nguyên big-endian từ SHA-256 của chuỗi ASCII `181217/i`, thay i bằng chỉ số thập phân. Trước khi tìm kiếm, lấy đều z từ danh sách ô trống theo hàng bằng luồng riêng `181217-move/i`. Đến đề xuất 31.066 đã loại 70 lần sửa thất bại, 29.645 thế có đòn hai đích, 551 thế thiếu tương tác. Không trùng năm nước đầu, gốc theo D₄ hoặc hình lỗ kèm tập cần chiếm theo màu sau tịnh tiến và D₄ trong mẫu xác nhận hay với mẫu thử và C17 A, B, pilot.
4. Bộ giải độc lập C17 chứng nhận V cho từng ô theo bên đi, thắng 1, hòa ½, thua 0. Tổn thất thật là L = max V − V(z). Giữ nguyên các thế mọi nước cùng giá trị. Hạn 1,2 triệu truy vấn mỗi gốc, chạy lại với 5 triệu nếu thiếu. Nếu còn thiếu thì giữ thế, chặn số báo sai bằng hai cực trị của các báo chưa rõ và dừng suy luận. Không gốc nào phải tăng hạn. Tổng 12.819.883 truy vấn ở gốc, tối đa 660.391.
5. Kiểm chứng JavaScript phát lại lịch sử bằng GameEngine và kiểm cây chứng minh. Giải thêm sau z và đối chiếu V(z) = 1 − max V của bên trả lời. Đo cơ chế bằng hai trò chơi phụ giữ nguyên người đi, mỗi lần vô hiệu hóa ô trống ở một vùng cho cả hai bên, không bỏ lượt. Không đưa nghiệm vào đặc trưng dự báo.

### Phép chấm và ngân sách

Dùng bản Rapfi đếm node của C17B, NNUE Freestyle, một luồng, tiến trình riêng, lấy vòng sâu nhất có đủ PV. Mỗi lượt có hạn an toàn 60 giây. W là WINRATE in ra trên thang 0–1, dùng như điểm quy đổi, chưa giả định đã hiệu chỉnh xác suất.

| Ký hiệu | Ngân sách tối đa | Quy tắc |
|---|---:|---|
| C | 3.000 | Một hướng gốc |
| G | 500 + 1.000 + 1.500 | a, b, c lần lượt 0°, 90°, 180°. Quy về bàn gốc, chọn đa số, ba ô khác nhau lấy c. Lấy điểm từ phiếu nhiều node nhất trong số phiếu chọn ô đó |
| H | Như G | Nếu có +M, lấy phiếu +M nhiều node nhất dù có phiếu trái ngược. Nếu không có thì dùng G |
| S | 1.500 | Riêng c, đối chứng phụ |
| D | 500 | Tìm mới từ phía đối thủ sau z ở hướng gốc |
| K | 3.000 | MultiPV 3 riêng tại gốc để đo khoảng cách và phân tầng |

Với M thuộc C, G, H, S, nếu M trùng ô z thì đặt mức mất ước tính bằng 0. Nếu khác ô thì dùng max(0, W_M + W_D − 1), vì điểm của z theo bên đi ban đầu là 1 − W_D. Báo mất khi mức ước tính ≥ 0,25. Ngưỡng nằm giữa 0 và tổn thất dương nhỏ nhất ½. Điểm sau z luôn được tìm riêng, kể cả khi trùng ô hoặc nằm trong Top 3. Thiếu vòng cần thiết thì để thiếu, kể cả khi trùng ô. Dùng chung D cho mọi phương pháp trên một gốc. Như vậy chấm C, G hoặc H tốn tối đa 3.500 node mỗi phương pháp, S tốn 2.000. Dự báo lỗi C cần thêm K, tổng tối đa 6.500. K không quyết định có chấm hay không.

Chỉ tiêu chính là P(L = 0 | C báo mất), ước lượng bằng số báo sai chia số báo mất. Bỏ sót dùng số không báo khi L > 0 chia số thực sự mất đã chấm. Mẫu số 0 cho kết quả chưa xác định. Khoảng Clopper–Pearson 95% riêng từng tỷ lệ, có điều kiện theo mẫu số, giả sử các họ độc lập cùng phân bố. Một họ có nhiều lượt tìm vẫn chỉ đóng góp một quan sát cho mỗi phương pháp. Các so sánh ngoài chỉ tiêu chính mang tính mô tả.

### Kiểm tra thực thi

- Đã kiểm 265.553 lượt đặt trước gốc, 46.494 lần thử đòn hai đích, 23.247 giá trị gốc, 22.447 giá trị trả lời sau z và 23.247 giá trị cục bộ. Cả 800 phép đối chiếu qua lượt trả lời đều khớp. Bộ kiểm tra phụ bao phủ 216 cấu hình bỏ phiếu, xung đột với tọa độ cuối, đổi góc nhìn và dấu bằng tại ngưỡng.
- Tổng 4.800 tiến trình xác nhận dùng 7.595.308 node. C và G đều dùng đúng 2.400.000 node toàn mẫu. Năm lượt a thiếu vòng hoàn chỉnh. D dùng 395.308 node, gồm 46 lượt dừng ở 398 node và 754 lượt đủ 500, trong đó một lượt thiếu vòng. K dùng 2.400.000 node. Chỉ tính 753 lượt D đủ node và có điểm vẫn được 42/506 báo sai và 6/470 bỏ sót của C.
- Số node cộng đến vòng hoàn chỉnh cuối trên các lượt có vòng là 2.124.725 cho C, 347.850 cho a, 695.336 cho b, 1.041.669 cho c, 341.008 cho D và 2.030.654 cho K. Các lượt dừng giữa vòng vẫn tính đủ chi phí thực. Không suy ra thời gian bằng nhau từ số node bằng nhau.

## Tái lập tại máy nghiên cứu

Mã, cấu hình, lịch sử, chứng chỉ, mô hình, nhật ký và ví dụ theo từng họ chỉ nằm ở thư mục cục bộ quyền 0700, umask 077. Dùng Python 3.14.4, NumPy 2.5.3, SciPy 1.18.1 và Node.js. Cần các tệp C17 và mã GameEngine đã ghi băm.

```bash
cd "$HOME/accuracy-c18"
sha256sum --quiet -c protocol.sha frame.sha meter.sha source.sha study.sha traces.sha
bash reproduce.sh
bash reproduce.sh proofs
bash reproduce.sh fresh
```

Lệnh mặc định đọc lại nhật ký, học lại từ mẫu thử và so kết quả. Chế độ `proofs` còn sinh lại bàn, giải và kiểm chứng. Chế độ `fresh` mở lại tiến trình engine cho mọi lượt. Các lần tái lập nằm trong thư mục mới. Băm cục bộ không có xác nhận thời gian của bên thứ ba.

Đã chạy lại lệnh mặc định và đối chiếu 6.240 nhật ký thử và xác nhận. Ngoài ra `python3 repeat20.py` đã chạy mới 120 lượt trên 20 họ xác nhận đầu tiên, khớp mọi dòng INFO trừ SPEED và TOTALTIME cùng tọa độ cuối. Chưa chạy lại toàn bộ hai chế độ `proofs` và `fresh`.

| Dấu vết | SHA-256 |
|---|---|
| Giao thức và mô hình trước khi sinh mẫu, protocol.sha | `7cc796553ff14b4832d8547404ca9b49284b72082195c720ed086f037aa3750c` |
| Mẫu trước khi tìm kiếm, frame.sha | `1732e63f1012697e91ab4d96781c58dc1a64b222e46c17df3cbccb2c6a97fa25` |
| Hồ sơ phân tích, study.sha | `36d764b10f5013cf70d984d18b402f9305973d02f1a125802361c570e3f20c89` |
| Rapfi đếm node | `daba30f7bd00aec7e626e54ba72eac463737e3343a585cd5d62f94aa68746f04` |
| Chữ ký INFO và tọa độ cuối của 4.800 lượt xác nhận | `e3f10f5414a76bfe4577802dacc0f6a3ad9cfa12ddf683f96703071ac4b8bfb7` |

