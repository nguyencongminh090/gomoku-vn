# C17 · Sai số tham chiếu khi tăng giới hạn bộ giải và tách hai vùng trống

17/12/2026 · [Bốn câu hỏi gốc](accuracy-complexity.md) · [C16](accuracy-c16.md) · [Bàn giao](accuracy-research-handoff.md)

**C17A.** Đã giải hết 78 thế vượt hạn C16. Có 29 thế đáp ứng điều kiện giá trị của C16. Khi đưa chúng vào cùng khung đề xuất, tỷ lệ sai của C vẫn là 0, còn G tăng từ 1/320 lên 2/349, tức tăng **0,261 điểm phần trăm**. Việc loại thế vượt hạn đã làm kết quả G trong khung này có vẻ tốt hơn một chút. Không có căn cứ suy rộng mức chênh này sang phân bố khác.

**C17B.** Trên 320 thế mới có hai vùng trống, ở đúng 3.000 node mỗi phương pháp, một hướng C sai **1 lần**, ba hướng G sai **8 lần**. Cả bảy cặp chỉ một bên sai đều có lợi cho C. Kiểm định chính hai phía cho p = 0,015625 khi đọc vòng hoàn chỉnh sâu nhất. Nếu lấy tọa độ cuối engine trả về thì C sai 1, G sai 5. Bốn cặp lệch khi đó chưa đủ để bác bỏ giả thuyết hai tỷ lệ sai bằng nhau. Ở mức 60.000 node, cả hai đều tối ưu trên **315/315 cặp dùng đủ node**. Hiệu ứng trần vẫn còn.

**Phản ví dụ.** Cả ba hướng cùng in EVAL 0, cùng chọn đúng một ô và cùng thua trên thế có bốn nước hòa. C cũng in EVAL 0 nhưng chọn được một nước hòa. Đối xứng, EVAL và phiếu đồng thuận tự chúng chưa chứng nhận giá trị.

Mọi thế đều tự tạo. Đây là sai số khi dùng engine làm mốc chấm. Không đo hành vi, độ khó đối với người, độ chính xác phát hiện hỗ trợ hay xác suất gian lận. Không thay đổi sản phẩm, dữ liệu hoặc kết quả C10–C16.

## C17A · Ảnh hưởng của giới hạn cũ

Giữ nguyên bộ sinh, thứ tự và điểm dừng ở đề xuất thứ 8.154 của C16. Đã kiểm băm dữ liệu và dựng lại từ chỉ số trong nhật ký loại. Chạy lại bộ giải cũ với 180.000 truy vấn cho từng thế tái tạo, đủ 78/78 lần vượt hạn. Bộ giải mới chứng nhận tất cả 2.180 nước, gồm 810 thắng, 847 hòa và 523 thua. Chín thế cần tăng hạn lần hai. Trên lượt giải cuối của mỗi thế, số truy vấn trung vị là 276.878 và lớn nhất 4.272.212. Số truy vấn hai phiên bản dùng các quy tắc cắt khác nhau nên không phải thước đo tốc độ tương đương.

| Khung | Thế | C sai | G sai | C và G chọn khác ô |
|---|---:|---:|---:|---:|
| Đã nhận ở C16 | 320 | 0 | 1 | 38 |
| Tất cả trường hợp vượt hạn | 78 | 0 | 1 | 12 |
| Trong đó có cả nước hòa và nước thua | 29 | 0 | 1 | 8 |
| Trong đó thiếu ít nhất một trong hai loại | 49 | 0 | 0 | 4 |
| Toàn bộ thế đạt điều kiện trong 8.154 đề xuất | 349 | 0 | 2 | 46 |
| Nếu vẫn dừng đúng khi có 320 thế đạt điều kiện | 320 | 0 | 2 | 40 |

Chỉ cộng 29 trường hợp vào 320 khi giữ nguyên tiêu chí giá trị. Trong số 712 đề xuất qua lọc hình học, 314 đã giải trước đây thiếu tương phản và 49 trường hợp mới cũng vậy. Dòng cuối là phân tích bổ sung theo thứ tự đề xuất. Mốc dừng sẽ là 7.604, với 26 thế được thay thế. Tỷ lệ sai của G lần lượt là 0,3125% ban đầu, 0,5731% khi giữ khung và 0,6250% khi giữ cỡ mẫu. Hai cách tái dựng trả lời hai câu hỏi khác nhau. Đây là kiểm kê hữu hạn, không phải mẫu xác nhận độc lập thứ hai.

Trong 29 thế được bổ sung, 18 thế tối đa hòa, so với 110/320 ban đầu. Số nước tối ưu trung bình lần lượt là 9,55 và 5,83. Không đồng nhất việc khó tìm chứng chỉ với việc có ít nước tốt. Trong cả 78 thế, 55 có thể thắng, 21 tối đa hòa và 2 chắc chắn thua. Có 13 thế mọi nước cùng giá trị. Chỉ 4 thế có đúng một nước tối ưu.

**Lỗi duy nhất của G trên 78 thế.** Có hai nước thắng trong 29 ô trống. Hai phiếu 10k và 20k chọn cùng nước hòa với EVAL 0. Phiếu 30k và C chọn cùng một nước thắng với +M17. Tổn thất đa số là ½. Trong 12 lần C và G chọn khác nhau, 11 lần cả hai tối ưu. Cả 60 lần ba phiếu trùng ô đều tối ưu. Điều này không được bảo toàn ở ngân sách thấp trên mẫu B.

## C17B · Hai vùng cùng tranh lượt đi

### Mẫu và phép so sánh đã khóa

Mỗi gốc là một họ độc lập theo mô hình lấy mẫu. Tách 1.500 đề xuất thử seed 170001, trong đó 57 qua lọc không có đòn hai đích. Sau khi chốt quy tắc, dùng 320 lần nhận đầu tiên trong tối đa 40.000 đề xuất mới. Với chỉ số i từ 0, khởi tạo Python Random bằng số nguyên big-endian từ SHA-256 của chuỗi ASCII `171219/i` với i ở dạng thập phân.

- Chọn đều 28–30 ô trống trong hai hộp 5×5, hộp đầu 13–15 ô, hộp còn lại lấy phần dư. Chọn đều một cặp hoành độ góc trái cách nhau ít nhất 9 ô và tung độ mỗi hộp trong 0–14. Lấy mẫu không hoàn lại trong từng hộp. Khoảng cách ngang giữa hai lỗ gần nhất ở hai hộp ít nhất là 5 trước phép biến đổi D₄. Không đoạn năm nào dùng lỗ ở cả hai vùng.
- Xáo và tô xen kẽ các ô còn lại. Kiểm 1.020 đoạn năm, sửa tối đa 1.500 lần bằng đổi chỗ hai quân trái màu như C16. Không nhận nếu còn đường thắng, đích thắng ngay hoặc một nước có thể tạo hai đích thắng phân biệt ở bất kỳ màu nào. Xáo từng màu riêng, xen kẽ từ Đen và áp một phép đối xứng ngẫu nhiên trong tám phép của hình vuông.
- Với mỗi màu, giữ các tập ô còn phải chiếm để hoàn thành đoạn năm chưa bị chặn, bỏ tập trùng và tập chứa nghiêm ngặt một tập nhỏ hơn cùng màu **khi tính đặc trưng lấy mẫu**. Mỗi vùng phải có một tập hai ô cho mỗi màu và ít nhất năm ô thuộc các tập của cả hai màu. Không chọn theo đầu ra engine, giá trị hay thời gian giải.
- Đến điểm dừng có 11.671 đề xuất, gồm 28 lần sửa thất bại, 11.102 thế có đòn hai đích, 221 thế thiếu tương tác yêu cầu và 320 thế được nhận. Đã kiểm trùng năm nước đầu và gốc theo màu, lượt và D₄ với mẫu tự tạo C12–C13, các mẫu thử, đối chứng và C16 qua lọc hình học. Với các tàn cuộc còn kiểm cả hình lỗ và tập cần chiếm theo màu sau tịnh tiến và D₄. Không phát hiện trùng ở A hay B. Không tra kho ván người chơi.

C dùng một hướng. G dùng ba lượt a, b, c lần lượt ở 0°, 90°, 180°, ngân sách tỷ lệ 1:2:3. Đưa ô về hướng gốc, lấy đa số, khi cả ba khác nhau lấy c. Mỗi lượt độc lập về tiến trình, một luồng, single-PV trên toàn bàn, cùng mô hình NNUE Freestyle. Đọc vòng hoàn chỉnh sâu nhất. Tách số node khi kết thúc vòng này khỏi số đã dùng lúc dừng. Khóa **3.000 so với 500 + 1.000 + 1.500** làm phép thử chính để giảm hiệu ứng trần. Kiểm tra thêm 60.000 so với 10.000 + 20.000 + 30.000 theo mô tả.

### Kết quả ở đúng 3.000 node

| Trên 320 thế | G tối ưu | G sai | Tổng |
|---|---:|---:|---:|
| C tối ưu | 312 | 7 | 319 |
| C sai | 0 | 1 | 1 |
| Tổng | 312 | 8 | 320 |

C sai 0,3125%, G sai 2,5000%. C mất ½ một lần. G mất ½ bảy lần và mất 1 một lần. Tổn thất trung bình lần lượt là 0,0015625 và 0,0140625. Ba phiếu riêng sai 14, 9 và 6 lần. Có 19 lần phá hòa bằng c, trong đó một lần sai. C và G trùng ô 274 lần, đều tối ưu. Trong 46 lần khác ô, 38 lần cả hai tối ưu, bảy lần chỉ G sai, một lần cả hai chọn hai nước thua khác nhau khi có thể hòa.

| Tầng mô tả | Số thế | C sai | G sai | Khác ô ở 3k | Khác ô ở 60k |
|---|---:|---:|---:|---:|---:|
| Đen đi | 103 | 0 | 3 | 14 | 8 |
| Trắng đi | 217 | 1 | 5 | 32 | 23 |
| Một nước tối ưu | 2 | 0 | 0 | 0 | 0 |
| Nhiều nước tối ưu | 318 | 1 | 8 | 46 | 31 |
| Ít nhất 8 ô tranh chấp ở mỗi vùng | 172 | 0 | 2 | 19 | 12 |
| Vùng ít tranh chấp hơn có 5–7 ô | 148 | 1 | 6 | 27 | 19 |
| Có thể thắng | 218 | 0 | 3 | 8 | 2 |
| Tối đa hòa | 90 | 1 | 5 | 35 | 25 |
| Mọi nước đều thua | 12 | 0 | 0 | 3 | 4 |

Các tầng giao nhau. Có 55 thế mọi nước đồng giá trị. Tầng không bão hòa yêu cầu cả bốn lượt không báo mate và 0 < WINRATE < 1. Ở 3k, tầng này có 99 thế, C sai 1 và G sai 5, khác ô 37 lần. Trong 221 thế còn lại, C sai 0 và G sai 3, khác ô 9 lần. Ở 60k, hai tầng có 90 và 230 thế, khác ô 25 và 6 lần. Đây là phân tầng sau khi có kết quả engine, không dùng nó để chọn mẫu hoặc suy ra độ khó đối với người.

### Kiểm định chính và độ nhạy

Gọi X = 1{C sai} − 1{G sai} và δ = E[X]. Giá trị âm có lợi cho C. Với các họ độc lập cùng phân bố, đặt π₊ = P(X = 1), π₋ = P(X = −1), ρ = π₊ + π₋. Khi ρ > 0, điều kiện theo d cặp lệch, số dấu dương có phân bố Bin(d, (1 + δ/ρ)/2). Điều này theo việc chuẩn hóa hai xác suất dấu trong nhóm X ≠ 0. Dưới H₀ là δ = 0, xác suất mỗi dấu là ½. Nếu d = 0 đặt p = 1. Chỉ thực hiện một kiểm định xác nhận hai phía ở mức 0,05.

- Có 0 dấu dương và 7 dấu âm. Xác suất hai phía là 2/2⁷ = **0,015625**. Chênh lệch ước lượng **−2,1875 điểm phần trăm** (đpt) nghiêng về C. Mức này nhỏ hơn 5 đpt dùng khi lập kế hoạch.
- Đảo hai đuôi nhị thức cho từng π ở mức tin cậy 97,5%. Bất đẳng thức hợp bảo đảm cả hai khoảng đúng đồng thời với xác suất ít nhất 95%. Chiếu qua phép trừ cho [L₊ − U₋, U₊ − L₋] = **[−4,8173, +0,5943] đpt**. Khoảng bảo thủ này chứa 0 vì dùng hai khoảng biên riêng, không phải phép đảo kiểm định có điều kiện trên d. Mức chênh còn bất định dù kiểm định dấu bác bỏ H₀.
- Công suất tính bằng tổng theo d của P[Bin(320,ρ) = d] nhân xác suất bác bỏ hai phía dưới tỷ lệ dấu tương ứng. Với ρ = 8%, công suất đạt 87,74% ở |δ| = 5 đpt, 39,77% ở 3 đpt. Khi ρ = |δ| = 1% chỉ đạt 10,44%. Đây là tính toán trước khi đo, không dùng tỷ lệ lệch quan sát để chọn cỡ mẫu.
- **Phân tích bổ sung theo tọa độ trả về.** Ở 3k, một lượt C và 21 lượt thành phần của G trả về ô khác vòng hoàn chỉnh cuối. Sau bỏ phiếu, một lựa chọn C và bốn lựa chọn G thay đổi. Bảng theo hàng như trên thành (315, 4, 0, 1). Khi đó chênh lệch là −1,25 đpt, đuôi hai phía tương ứng 2/2⁴ = 0,125. Phép tính độ nhạy này không thay thế kiểm định đã khóa. Kết luận thống kê về vòng hoàn chỉnh không tự áp dụng cho nước đi cuối của ứng dụng.

## Những gì đa số có thể bỏ lỡ

Trong 235 thế cả ba phiếu cùng chọn một nước ở mức 3k, có đúng một lần cả ba cùng sai. Cũng trên thế đó, cả bốn đánh giá đều bằng 0. Hai mươi lăm trong 29 nước thua, bốn nước hòa. Ba phiếu ở độ sâu 7, 9, 10 chọn cùng nước thua. C ở độ sâu 13 giữ hòa. Có 233 thế cả bốn lượt chọn cùng ô, không thấy lỗi chung trong số đó. Hai sự kiện “ba phiếu đồng ý” và “cả bốn lượt đồng ý” khác nhau.

- Bốn lần cả ba phiếu đều sai ở 3k, kể cả khi không cùng ô. Trong 280 thế có bốn EVAL bằng nhau, G sai hai lần. Một ví dụ khác cho thấy cái giá cao nhất của đa số. Có năm nước thắng trong 29 ô. Hai phiếu báo 0 chọn cùng một nước thua, trong khi phiếu 1.500 node và C tìm được nước thắng với +M9. G mất trọn 1.
- Thử mô tả đã định trước ở mức 600 so với 100 + 200 + 300 node bằng cách chỉ đọc các vòng hoàn chỉnh có TOTALNODES không vượt ngưỡng. Chỉ **109/320** thế có đủ cả bốn kết quả. C sai 3, G sai 4, cùng sai ở 2 thế nhưng chọn khác ô. Trong 83 lần ba phiếu trùng ô có một lần sai. Không gán nhãn cho 211 thế thiếu một hoặc nhiều vòng. Nếu chỉ dùng 109 cặp này, cận bảo thủ cho hiệu toàn bộ mẫu là [(−1−211)/320, (−1+211)/320] = [−66,25%, +65,625%].
- **Kiểm tra bổ sung sau phép đo.** Để tách tác động của chênh lệch ngân sách giữa ba góc, đọc lại mỗi góc ở cùng một ngưỡng TOTALNODES. Ở 500 node mỗi góc, 241/320 thế trùng ô và hai lần cùng sai. Ở 1.000 node, 240/320 trùng ô và hai lần cùng sai. Mỗi mức có một lần cả ba cùng chọn sai và đều báo 0. Ở 1.500, 3.000 và 10.000 node mỗi góc, số lần trùng ô là 244, 242 và 249, không có lỗi chung trong các lần trùng. Các ngưỡng này dùng lại nhật ký, không phải lượt tìm độc lập hay phép thử xác nhận mới.

## Tương tác chiến thuật giữa hai vùng

Không có đoạn năm nối hai hộp. Dù vậy, đi trong một vùng phải trả bằng một lượt mà đối phương có thể dùng ở vùng kia. Để định lượng, giữ nguyên quân và người đi ở gốc, lần lượt vô hiệu hóa các lỗ của một hộp cho cả hai màu. Trong trò chơi phụ này, mỗi bên chỉ được đi ở hộp còn lại. Hết ô tại đó là hòa nếu chưa có ai thắng. Không thêm lượt bỏ qua. So sánh V của cùng ô giữa trò chơi phụ và bàn đầy đủ. Đây là thay đổi luật chơi có chủ đích để đo tương tác, không phải giả định rằng hai hộp là hai ván độc lập trong trận thật.

| Giá trị khi chỉ chơi một vùng | Thua trên cả bàn | Hòa trên cả bàn | Thắng trên cả bàn |
|---|---:|---:|---:|
| Thua | 1.863 | 1 | 19 |
| Hòa | 1.965 | 3.487 | 806 |
| Thắng | 86 | 0 | 1.070 |
| Tổng | 3.914 | 3.488 | 1.895 |

- **2.877/9.297** nước đổi giá trị trên **284/320** bàn. Có 2.051 nước giảm và 826 nước tăng. Đáng chú ý, 86 nước thắng nếu chỉ chơi một vùng trở thành nước thua trên bàn đầy đủ. Có 18 bàn chứa một cặp nước trong cùng vùng đảo thứ tự nghiêm ngặt.
- Trong 5.402 nước tối ưu cục bộ, 2.170 nước kém tối ưu toàn bàn, xuất hiện ở 233 thế. Ngược lại, 468 trong 3.700 nước tối ưu toàn bàn kém tối ưu trong chính vùng đó, trên 67 thế. Có 8 thế chỉ một vùng chứa nước tối ưu toàn bàn. Trong 8 lỗi G ở 3k, 3 nước tối ưu cục bộ. Không lỗi nào của C hay G ở mức này do đi vào vùng không chứa nước tối ưu toàn bàn.
- Trên toàn bàn, số nước có tổn thất 0, ½ và 1 lần lượt là 3.700, 3.176 và 2.421. Việc không có đòn thắng tức thì và không có đòn hai đích từ gốc chưa đủ để xếp mọi nước ngang nhau. Ngược lại, nhiều tương tác giữa vùng cũng chưa đủ để tạo sai số engine ở 60k.

Bộ giải C16 với ô vô hiệu hóa và bộ giải mới khớp **9.297/9.297** giá trị trong 640 trò chơi phụ. Trình kiểm chứng riêng dựng lại các đoạn sau khi che ô và kiểm chứng chỉ. Lượt đi chung tạo được tương tác mà không cần đoạn nối trực tiếp. Chưa xác định đây là độ khó chiến lược đối với người.

## Kiểm soát chi phí và kiểm tra ở 60k

A dùng nguyên bản thực thi và cấu hình C16. Với B, tạo bản biên dịch riêng từ ảnh chụp mã Rapfi trong thư mục nghiên cứu, giữ mô hình và cách đánh giá. Tại cả ba vị trí tăng bộ đếm node trong tìm kiếm alpha-beta và VCF, nếu đã đủ thì báo dừng và không vào node tiếp. Bỏ kiểm tra hạn node theo lô, bỏ dừng sớm do mate hoặc còn một lựa chọn và tăng trần độ sâu từ 99 lên 200. Xuất số node cuối chính xác. Không sửa mã hay tệp thực thi đang dùng của sản phẩm. Bởi có khác biệt về cách dừng, không so trực tiếp A với B để ước lượng tác động nhân quả của việc thêm vùng trống.

| Nhánh và cách chọn | Tiến trình | Node ở vòng hoàn chỉnh cuối | Node thực dùng đến khi dừng | Tổng giây ngoài tiến trình, đợt 1 |
|---|---:|---:|---:|---:|
| A · C 60k | 78 | 2.823.747 | 3.083.217–3.133.307 | 54,944 |
| A · G 60k | 234 | 3.425.305 | 3.890.215–4.070.045 | 121,840 |
| B · C 3k | 320 | 845.946 | 960.000 | 104,333 |
| B · G 3k | 960 | 840.534 | 960.000 | 293,070 |
| B · C 60k | 320 | 17.929.039 | 19.116.864 | 170,689 |
| B · G 60k | 960 | 17.710.735 | 19.187.986 | 384,726 |

Ở A, thông báo kK chỉ chặn số node trong [1000k, 1000k+999], nâng cận dưới đến TOTALNODES cuối nếu cần. G vẫn dùng nhiều node hơn C. Ở B, mọi cặp 3k có đúng 3.000 node cho từng phương pháp. Một phần node đã tiêu vào vòng dở dang. Tổng giây gồm khởi động, đọc và kiểm tra kết quả, tối đa bốn tiến trình chạy đồng thời. Ngang số node chưa cân bằng thời gian hoặc số tiến trình. Độ sâu trung vị theo C, a, b, c lần lượt là (26, 17, 20, 22) ở A, (16,5, 7, 10,5, 12) ở B mức 3k và (49,5, 25, 32, 37) ở B mức 60k.

**Mức 60k.** Trên 320 thế, mọi lựa chọn thực hiện được của C, G và từng phiếu đều tối ưu. Có 31 lần C và G chọn khác nước, đều đồng tối ưu. Bốn lượt C và hai lượt thành phần của G trên tổng cộng năm bàn chạm độ sâu 200 trước khi đủ node. Có 315 cặp dùng đúng 60.000 node mỗi bên, đều đúng. Với giả định lấy mẫu độc lập trong tầng này, cận trên Clopper–Pearson hai phía 95% cho mỗi tỷ lệ sai riêng là 1,1643%. Không quan sát lỗi không chứng minh hai phương pháp tương đương.

Nếu yêu cầu đúng 60.000 node cho cả 320 bàn thì chỉ báo sai còn thiếu ở bốn C và hai G. Trên khung hữu hạn, tỷ lệ sai của C nằm trong [0, 4/320], của G trong [0, 2/320], nên hiệu nằm trong **[−0,625, +1,250] đpt**. Những cận này không giả định rằng tăng ngân sách luôn cải thiện nước đi.

**Ghép lại năm cặp ngắn, bổ sung sau khi đo.** Với số node cuối n của bốn tiến trình trên mỗi bàn, lấy t = min(⌊n(C)/6⌋, n(a), ⌊n(b)/2⌋, ⌊n(c)/3⌋). Tìm lại bằng các tiến trình mới với 6t so với t + 2t + 3t. Cả năm cặp đều dùng đúng số node mới, từ 31.230 đến 49.956, tổng 195.228 mỗi phương pháp. Tất cả đều tối ưu. Kết quả này xử lý được chênh lệch chi phí trên từng cặp, nhưng không điền vào năm cặp ở đúng 60.000 node.

Ở A, bốn phiếu có tọa độ cuối khác vòng hoàn chỉnh. G đổi một lựa chọn nhưng số sai giữ nguyên. Ở B mức 60k, bốn phiếu có khác biệt, G đổi hai lựa chọn và vẫn giữ giá trị. Trong cả hai nhánh, mọi lượt chính có vòng hoàn chỉnh và tọa độ hợp lệ.

## Giá trị, chứng chỉ và giới hạn suy luận

Trong Freestyle 19×19 bàn thường, Đen đi trước, mỗi lượt đặt một quân ở ô trống. Năm quân liên tiếp trở lên thắng trước khi xét hòa do đầy bàn. Không có đổi màu, giới hạn thời gian thi đấu, tường, cổng hay bỏ lượt. Với bên đi ở gốc, đặt V(a) bằng 1, ½, 0 khi nước a dẫn đến thắng, hòa, thua nếu hai bên chơi tối ưu. Tổn thất là r(a) = maxᵦ V(b) − V(a). Một lựa chọn **sai** khi r > 0. Chọn khác một nước tối ưu khác vẫn có thể giữ nguyên giá trị. Khi mọi nước đều thua, mọi lựa chọn đều tối ưu theo định nghĩa này.

Mỗi bước giảm số ô trống. Quy nạp ngược lấy min hoặc max tại từng nút giữ V trong tập ba giá trị trên. Bởi vậy một sai lầm chỉ có thể mất ½ hoặc 1. Sau mỗi nước gốc, chỉ cần chứng minh một phía ép thắng hoặc chứng minh cả hai phía đều không ép thắng. Hai chiến lược đều bảo đảm thắng không thể cùng tồn tại vì chúng sẽ cho hai kết quả trái ngược khi đối đầu.

### Cắt nhánh có thể kiểm chứng

Bộ giải C++ độc lập mã hóa mỗi đoạn năm còn khả thi bằng các ô trống phải chiếm. Nó thử mọi nước tại gốc. Ở trong cây, với mục tiêu một bên ép thắng, lượt bên đó là phép hoặc, lượt bên kia là phép và. Chỉ cần một nhánh cho hoặc đúng hay và sai. Chiều còn lại phải bao phủ mọi nước, kể cả nước xa. Dùng lại các quy tắc [C16](accuracy-c16.md) về kết thúc, thắng ngay trước khi phòng thủ, hai đích thắng, chặn bắt buộc, ghép cặp rời nhau và tái sử dụng trạng thái đã được kiểm tra. Tăng giới hạn thử ghép cặp từ 45 lên 120. Không tìm được cặp thì tiếp tục xét nhánh.

**Bổ đề thay nước.** Nếu với *cả hai màu*, mọi đoạn năm còn khả thi chứa ô trống b cũng chứa ô trống a khác b, thì bên đi có thể thay b bằng a mà không giảm kết quả tốt nhất. Để thấy điều này, mô phỏng chiến lược mở đầu b trên bàn thật mở đầu a, hoán đổi a và b trong mọi lượt sau. Các nước vẫn hợp lệ vì đây là song ánh hai ô trống lúc đầu. Một đường thắng của bên đi trong ván mô phỏng dùng b thì cũng cần a, nên vẫn tồn tại ở ván thật. Đường không dùng b cũng được bảo toàn vì ở ván thật bên đi đã chiếm a. Ngược lại, đường thắng mới của đối thủ trong ván thật không thể dùng b vì còn đòi a do bên đi đã giữ. Nó cũng không thể dùng a. Do đó đối thủ không thể thắng sớm hơn, còn bên đi có thể thắng sớm hơn. Hòa không bị đổi thành thua. Đây là so sánh theo thứ tự thắng, hòa, thua, nên cũng bảo toàn cả hai phép thử ép thắng.

Tại mỗi nút rút gọn, chứng chỉ ghi tập con nước được giữ. Trình kiểm tra tự tìm cho **từng** ô bị bỏ một ô thay thế còn trong tập giữ, trên mọi đoạn sống của cả hai bên. Nó kiểm hết các con được giữ và không dùng thứ tự tìm kiếm của bộ giải. Không áp dụng bổ đề để bỏ nước gốc khi đo tổn thất.

### Nếu chưa giải được

Giới hạn đầu là 1.200.000 truy vấn khác nhau về trạng thái và bên cần ép thắng cho mỗi bàn. Chỉ bàn chưa hoàn tất mới được chạy lại từ đầu với 5.000.000 truy vấn. Nếu loại được khả năng bên đi thắng thì V ∈ [0, ½]. Nếu loại được khả năng đối thủ thắng thì V ∈ [½, 1]. Thiếu cả hai chứng minh cho [0, 1]. Với V(b) ∈ [lᵦ, uᵦ] và ít nhất hai nước, tính

    max(0, max_{b≠a} lᵦ − uₐ) ≤ r(a) ≤ max(0, max_{b≠a} uᵦ − lₐ).

Điều này theo ngay từ việc tách hạng b = a, luôn bằng 0, rồi chặn từng hiệu. Nếu chỉ có một nước, r = 0. Cận dưới dương chứng nhận sai, cận trên bằng 0 chứng nhận tối ưu. Khi hai cách chọn trùng ô, hiệu hai chỉ báo sai luôn bằng 0 kể cả khi chưa biết V. Với S là tổng hiệu đã biết, m hiệu chưa biết và N gốc, khoảng [(S−m)/N, (S+m)/N] bao phủ hiệu mẫu. Không dùng số lượt tìm làm cỡ mẫu. Cận do thiếu thông tin khác với khoảng tin cậy do lấy mẫu.

### Từ đồng thuận đến độ đúng

Chỉ quan sát các lựa chọn không xác định được độ đúng. Xét hai nước x, y và mọi lượt đều chọn x. Hai mô hình có (V(x), V(y)) lần lượt là (1, ½) và (½, 1) cho đúng cùng quan sát nhưng tỷ lệ sai bằng 0 và 1. Trộn hai mô hình cho mọi tỷ lệ trung gian. Đây là phản ví dụ về thông tin trong tín hiệu đồng thuận, khi không dùng bàn và bằng chứng độc lập.

Cụ thể hơn, gọi A là sự kiện đồng thuận và e = P(C sai). Từ phân hoạch theo A,

    e = P(A) P(C sai | A) + P(ngoài A) P(C sai | ngoài A).

Muốn dùng đồng thuận để chặn trên e, cần ràng buộc sai chung. Ví dụ, nếu bằng chứng ngoài mẫu bảo đảm P(C sai | A) ≤ ε thì e ≤ ε P(A) + 1 − P(A). Cận này đạt được khi mọi trường hợp ngoài A đều sai và tỷ lệ sai trong A đúng bằng ε. Một cách khác là có tham chiếu J với tỷ lệ sai đã chặn bởi η trên cùng phân bố. Bất cứ khi nào C sai, hoặc J sai hoặc C ≠ J, nên e ≤ η + P(C ≠ J). Khi có nhiều nước đồng tối ưu, bất đồng không tự cho cận dưới dương. Nếu biết nghiệm tối ưu duy nhất thì e ≥ max(0, P(C ≠ J) − η) vì hai cách chọn khác nhau không thể đều đúng. Các lượt xoay cùng một mô hình không tự cung cấp ε, η hay tính độc lập.

## Đối chiếu độc lập và tái lập

Trình kiểm chứng JavaScript phát lại từng lịch sử bằng [GameEngine](../../server/managers/GameEngine.js). Nó tự dựng các đoạn từ từng lỗ, kiểm tra lượt, điều kiện kết thúc, các nước phản thắng, lượng từ của cây, tính hợp lệ của ghép cặp và việc sử dụng lại chứng minh. Các lượt Rapfi được kiểm tra bàn, màu, số quân, mô hình, tính hợp lệ của ô và hướng quy đổi. Chứng chỉ minimax không sử dụng Rapfi.

| Kiểm tra | A | B |
|---|---:|---:|
| Lượt đặt phát lại trước gốc | 25.978 | 106.223 |
| Thử đòn hai đích trên cả hai màu | 4.360 | 18.594 |
| Nước gốc có giá trị chính xác | 2.180/2.180 | 9.297/9.297 |
| Nút kiểm tra tập nước giữ lại | 531.583 | 92.268 |
| Nước con có chứng minh thay thế | 2.408.594 | 697.356 |
| Chứng minh bằng cặp rời nhau | 3.468.439 | 497.816 |
| Truy vấn ở lượt giải cuối | 43.103.350 | 6.038.775 |

- Kiểm tra bổ sung trên tám chứng chỉ nhỏ nhất mỗi nhánh bằng thử đặt từng ô và quét thắng trực tiếp. Kết quả khớp trình kiểm chứng dựa trên đoạn. Hai cách kiểm tra trực tiếp này chỉ cùng chạy trên 16 bàn, còn trình kiểm chứng dựa trên đoạn chạy trên cả 398 bàn.
- Vét cạn độc lập khớp 116/116 nước trên 36 bàn đối chứng C16 còn 1–7 ô, gồm cả nước cuối và trường hợp hai bên có thể thắng ngay. Thử hạn 0, 1, 5, 10, 20 và 100 truy vấn, mọi khoảng còn chứa nghiệm thật. Lô đầu gồm 57 bàn thử che bớt ô không đi qua quy tắc thay nước. Đã bổ sung đối chứng nhắm đúng quy tắc. Tổng cộng khớp 616/616 nước trên 77 bàn thử còn tám ô, trong đó 20 bàn có nút rút gọn. Không cộng đối chứng vào mẫu chính.
- Phát hiện 12/12 thay đổi sai có chủ đích, gồm sai nước đi, bỏ nhánh cần thiết, ghép cặp không hợp lệ, chặn sai, viện dẫn kết quả chưa chứng minh, đổi giá trị, lịch sử hỏng và chứng chỉ thừa hay thiếu. Mã kiểm chứng lịch sử dùng dữ liệu giả lập và không khởi động máy chủ.

### Cách chạy ở máy nghiên cứu

Mã thử nghiệm, ảnh chụp nguồn, lịch sử từng thế, chứng chỉ, chi tiết lỗi và log chỉ nằm trong `~/accuracy-c17`, quyền 0700, umask 077. Cần cả các tệp tham chiếu cục bộ C12, C13, C16 và mã GameEngine được ghi băm. Báo cáo chỉ chứa phương pháp và kết quả tổng hợp.

```bash
cd "$HOME/accuracy-c17"
sha256sum --quiet -c protocol.sha prior.sha assets.sha source.sha meter.sha src.sha frame.sha study.sha traces.sha repeat.sha times.sha
bash reproduce.sh
bash reproduce.sh proofs
bash reproduce.sh fresh
```

Lệnh mặc định tính lại từ log, so chữ ký và các kết quả tất định. Chế độ `proofs` thêm tạo lại mẫu, giải lại, kiểm chứng và đối chứng. Chế độ `fresh` còn mở tiến trình engine mới. Đã chạy lệnh mặc định và kiểm tra các thành phần tạo mẫu, giải, xác minh, tìm kiếm lại và phân tích bằng hai đợt riêng. Chỉ tính mỗi họ một lần. Thời gian thực tìm kiếm A khoảng 44,49 giây mỗi đợt, B khoảng 239,27 và 237,18 giây. Không dùng các số thời gian chịu ảnh hưởng tải máy để kết luận về tốc độ.

| Dấu vết | SHA-256 |
|---|---|
| Giao thức cục bộ trước khi sinh mẫu (`protocol.sha`) | `51ecdf4c5e928e04d2dd074f9ebe0ca780998bd4a0bb688be2090c2b80ad99c9` |
| Khung A và B (`frame.sha`) | `3cf11a9f0e57db59c03ef82be12de74ac853d0508ed9d4623f574defea9dff33` |
| Hồ sơ phân tích (`study.sha`) | `8385c20f9d41a8d7c7abb592dac917ef4ad16adcc070ef83fe045ec824b01217` |
| Rapfi gốc C16 dùng ở A | `ec8b5e8ed6b44365f30999dd2f2516f352b188d99023bf7fb7906fdfef449917` |
| Rapfi đếm node dùng ở B | `daba30f7bd00aec7e626e54ba72eac463737e3343a585cd5d62f94aa68746f04` |
| A · 312 lượt mỗi đợt | `e8e3ade68c33301fd0d3d2a61987e11fa297a8db228efaa9ab6d10b9a218aa06` |
| B · 2.560 lượt mỗi đợt | `d96f76a2432f708da55700bb3d997533381a3aa1571f99a258c01f6c19afc163` |
| Ghép bổ sung · 20 lượt mỗi đợt | `07aac208e05519562e69e5e6982650742df177c8662e863a525c3b3332c078c8` |

Băm cục bộ không có dấu thời gian bên thứ ba. Khung A được băm riêng trước khi đo A, khung chung trước khi đo B. Chữ ký tìm kiếm gồm tên tệp theo thứ tự, mọi dòng INFO trừ SPEED và TOTALTIME, cùng tọa độ cuối. Khớp hai đợt ở cả ba nhóm. Trong B, đối chiếu 13.688 vòng hoàn chỉnh ở ngân sách 3k với phần tương ứng của nhật ký 60k, khớp độ sâu, thứ tự, WINRATE, ô đầu, EVAL và TOTALNODES. Môi trường x86-64, Python 3.14.4, NumPy 2.5.3, SciPy 1.18.1, Node 22.22.1, g++ 15.2.0 và Clang 21.1.8. Thời hạn an toàn 60 giây mỗi tiến trình.

## Bốn câu hỏi sau C17

| Câu hỏi | Kết quả trong phạm vi thí nghiệm | Chưa xác định |
|---|---|---|
| Độ phức tạp ảnh hưởng Accuracy thế nào? | Giới hạn bộ giải làm thay đổi thành phần mẫu và mức sai ước tính của G | Không đo độ khó hoặc Accuracy ở người |
| Tách được chiến thuật và chiến lược không? | Khi các vùng tranh lượt, thứ tự hai nước trong cùng vùng có thể đảo ngay cả khi không có đoạn năm nối chúng | Chưa xác nhận các trục độ khó độc lập |
| Phân bố đánh giá có thêm thông tin gì? | Ba hướng có thể cùng báo 0 cho cùng một nước thua. Cũng có những bất đồng hoàn toàn đồng tối ưu | Chưa đo giá trị dự báo tăng thêm của đuôi Top K hay entropy |
| Tương tác mẫu hình có ích không? | Tập cần chiếm cho phép chứng minh thay nước và đo 2.877 thay đổi giá trị khi ghép vùng | Chưa kiểm tra lợi ích dự báo trên họ bàn mới sau khi biết đầu ra engine |

**Giới hạn chính.** Mẫu B tăng tương tác hình học nhưng chưa tạo đủ sai số ở ngân sách cao. Chỉ hai thế có duy nhất một nước tối ưu. Không diễn giải độ phức tạp hình học như độ khó của người. Bước nghiên cứu tiếp theo là kiểm tra dự báo sai số trên họ bàn khác, chốt trước dùng tọa độ trả về hay vòng hoàn chỉnh, và tách độ ổn định khỏi nhãn minimax độc lập.
