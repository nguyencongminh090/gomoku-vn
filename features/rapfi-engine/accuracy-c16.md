# C16 · Sai số tham chiếu khi đã biết giá trị minimax

17/12/2026 · [Bàn giao và giao thức đề xuất](accuracy-research-handoff.md) · [Bốn câu hỏi](accuracy-complexity.md) · [C11](accuracy-c11-theory.md) · [C12](accuracy-c12.md) · [C13](accuracy-c13.md) · [C15](accuracy-c15.md)

**C16A.** Trên 320 tàn cuộc tự tạo có cả nước hòa và nước thua, một hướng C chọn tối ưu **320/320**, bỏ phiếu ba hướng G chọn tối ưu **319/320**. Mức giảm tỷ lệ sai khi chuyển từ C sang G là **−0,3125 điểm phần trăm** (đpt), khoảng bảo thủ 97,5% [−2,2211, +1,5715] đpt, p một phía = 1. Chưa có bằng chứng G giảm sai. Khoảng này loại trừ mức giảm 5 đpt dùng để lập kế hoạch trên phân bố đã chọn. Một cặp có kết quả khác nhau không đủ kết luận G kém hơn. Không quan sát lỗi C cũng chưa bảo đảm C luôn đúng.

**C16B.** Trong mô hình chính, chính sách nền chọn tối ưu với xác suất 80%, chính sách có tư vấn luôn theo một lượt Rapfi riêng. Nếu chỉ biết một tín hiệu và hai chính sách có trọng số bằng nhau, trùng C cho phép phân loại đúng tối đa **81,08%**, bảo toàn giá trị **60,00%**, biết cả hai **81,08%** trên phân bố thực nghiệm. Chênh lệch có ý nghĩa dưới chính mô hình này. Đổi chính sách nền có thể đảo dấu tương tác theo số nước tối ưu. Chưa kiểm định giả thuyết về độ khó hoặc hỗ trợ trên người.

**Điểm nối hai nhánh.** So với C, G trùng máy tư vấn nhiều hơn 17 lần nhưng bỏ lỡ một thế thắng. Dùng tham chiếu chính xác hơn có thể làm tín hiệu trùng máy phân biệt kém đi. Không thay đổi cách tính Accuracy, sản phẩm hay kiểm duyệt.

## Đối tượng và giao thức khóa trước

Đây là nghiên cứu cục bộ trên **Freestyle 19×19 bàn thường**, không có đồng hồ, đầu hàng, thỏa thuận hòa, tường, cổng hay đổi màu. Đen đi trước. Cạnh bàn không nối. Từ năm quân liên tiếp trở lên là thắng, xét trước hòa do đầy bàn. Mỗi gốc là một lịch sử mới với cùng luật và tiện ích cho mọi phương pháp. Mục tiêu là phân bố **có điều kiện theo bộ sinh và bộ lọc dưới đây**. Các thế này không phải mẫu ngẫu nhiên từ ván người chơi.

- Đã kiểm tra các manifest được chỉ định của C12, C13 và C15. Dùng bản thực thi và cấu hình NNUE đóng băng của [C12](accuracy-c12.md), quy tắc đọc của [C13](accuracy-c13.md). Không mở dữ liệu định danh. Ba mẫu thử gồm 12, 36 và 100 thế đạt điều kiện hình học, lần lượt dùng seed 160010, 160011 và 160012. Bộ 36 đối chứng nhỏ dùng seed 160016. Khóa thiết kế sau thử và trước khi sinh mẫu chính.
- Một đề xuất thứ i dùng Python Random với số nguyên big-endian từ SHA-256 của chuỗi ASCII `161719/i`, i viết thập phân bắt đầu ở 0. Chọn đều số lỗ 24–29 và cạnh 6 hoặc 7, chọn đều góc trên trái để hình vuông nằm trong bàn rồi lấy mẫu đều không hoàn lại các lỗ bên trong. Xáo các ô còn lại và tô xen kẽ. Liệt kê 1.020 đoạn năm theo bốn phương. Đoạn vi phạm có năm quân cùng màu hoặc bốn quân cùng màu và một lỗ. Tối đa 1.500 lần, chọn đều một đoạn vi phạm, một quân trên đoạn và một quân khác màu trên bàn rồi đổi chỗ. Bỏ nếu còn vi phạm. Xáo riêng từng màu, xen kẽ từ Đen, áp đối xứng ngẫu nhiên trong D₄. Mỗi hướng được chọn với xác suất 1/8.
- Bỏ nếu một trong hai màu có thể đặt một quân tạo ít nhất hai ô thắng ngay phân biệt. Không bên nào thắng ngay ở gốc. Do đó mọi nước đều sống qua bốn lượt theo [C12](accuracy-c12.md), vì đối phương không thể tạo hai đích sau lượt hai và bên đi luôn có thể chặn một đích duy nhất. Vẫn có nhiều nước **thua** khi chơi đến hết.
- Giải từ mọi ô hợp lệ, tối đa 180.000 truy vấn khác nhau dạng (tập quân mới mỗi màu, bên cần ép thắng) mỗi gốc. Nhận nếu giải xong, có ít nhất một nước hòa và một nước thua. Có thể có nước thắng. Dừng ở 320 gốc đầu tiên trong tối đa 30.000 đề xuất theo thứ tự i. Không bù mẫu theo đầu ra Rapfi. Có **8.154** đề xuất đến mốc dừng, gồm 1 lỗi sửa bàn, 7.441 có đòn hai đích, 78 vượt hạn giải, 314 đã giải nhưng thiếu tương phản yêu cầu và 320 được nhận. Tỷ lệ bộ giải hoàn tất trên đề xuất qua lọc hình học là 634/712. Chỉ 320 gốc được nhận có kiểm chứng chính đầy đủ. Không gán nhãn cho 78 gốc vượt hạn.
- Kiểm tra trùng theo màu, lượt, tập quân ở năm nước đầu và tại gốc qua D₄ với bàn tự tạo C12–C13, mẫu thử, đối chứng và trong mẫu chính. Giữa các bàn C16 còn so hình lỗ và các tập lỗ hoàn thành đoạn năm cho từng bên sau tịnh tiến và D₄. Không có va chạm liên quan đến mẫu chính, không bỏ bản trùng để tạo độc lập. C11 tự tạo dùng 15×15. Không kiểm tra chéo kho ván riêng hay tuyên bố độc lập với mọi khai cuộc đã từng chơi.
- Với luồng đề xuất độc lập cùng luật và phép nhận chỉ phụ thuộc đề xuất hiện tại, xác suất gốc đầu được nhận thuộc A bằng tổng chuỗi hình học, tức P(A ∩ nhận)/P(nhận). Lặp từ phần đuôi độc lập cho cùng phân bố. Trần số lần thử chỉ liên quan đến chuỗi chỉ báo nhận. Điều kiện đạt đủ mẫu trước trần không chọn thêm theo nội dung trong nhóm đã nhận. Máy sinh giả ngẫu nhiên mô phỏng giả định này. Đơn vị là **một gốc mỗi họ**, mọi nước, góc, chính sách và lần chạy lại của gốc đi cùng nhau.

## Chứng minh và kiểm chứng độc lập

### Từ hai mệnh đề ép thắng đến toàn bộ tập tối ưu

Gọi U là tập nước hợp lệ, V(a) là tiện ích tối ưu của bên vừa đi a. Ở lá, thắng, hòa, thua có giá trị 1, ½, 0. Số ô trống giảm nghiêm ngặt. Quy nạp ngược, mỗi nút chọn max hoặc min của tập hữu hạn không rỗng các giá trị con khi chưa kết thúc. Phép chọn giữ nguyên miền {0, ½, 1}. Với r(a) = maxᵦ V(b) − V(a), tổn thất dương chỉ có thể là ½ hoặc 1. Giá trị ½ của r đòi hỏi chứng minh hòa ở a hoặc ở cực đại. WINRATE hữu hạn không phải chứng chỉ.

Sau mỗi a, xét riêng hai mệnh đề “bên vừa đi ép thắng” và “đối thủ ép thắng”. Một chiến lược thắng của mỗi bên không thể cùng tồn tại vì cho chúng đấu nhau sẽ tạo hai kết quả trên cùng ván. Nếu cả hai mệnh đề đều sai thì giá trị bằng ½ theo quy nạp trên. Ở lượt bên cần thắng, mệnh đề là phép **hoặc** trên mọi nước. Ở lượt bên kia, đó là phép **và**. Chứng minh hoặc đúng hay và sai chỉ cần một nhân chứng, hai chiều còn lại phải duyệt hết hoặc dùng bổ đề tương đương. Trạng thái lặp qua thứ tự đi khác chỉ được viện dẫn sau khi đã kiểm xong đúng bàn, mục tiêu và kết luận.

1. **Kết thúc và phản thắng.** Mỗi đường mới chứa một đoạn năm qua quân vừa đặt, kể cả đường dài hơn năm. Kiểm tra kết thúc trước khi mở nhánh. Khi có nước thắng ngay của bên đi, bên đó thắng dù đối phương cũng có đe dọa.
2. **Chặn bắt buộc.** Nếu bên đi không thể thắng ngay, hai đích thắng khác nhau của bên kia bảo đảm thua vì một quân chỉ che được một đích. Với đúng một đích, mọi nước khác thua ngay lượt sau. Giá trị tốt nhất vì thế bằng giá trị sau nước chặn, kể cả khi chặn cũng thua. Đây là lý do được rút gọn nhánh trong chứng minh. Vẫn xét **mọi** nước tại gốc.
3. **Bác bỏ ép thắng bằng ghép cặp.** Với bên A muốn thắng, bỏ các đoạn năm đã có quân đối phương. Nếu có các cặp ô trống rời nhau sao cho mỗi đoạn còn lại chứa trọn ít nhất một cặp, bên kia có thể ngăn A thắng. Khi A chiếm đầu thứ nhất của một cặp còn nguyên, chiếm ngay đầu kia. Nếu cặp đã có quân phòng thủ hoặc A đi ngoài cặp, chọn tùy ý. Khi bên phòng thủ đi trước cũng chọn tùy ý. Không cặp nào có thể thuộc trọn về A trước khi đáp, do các cặp rời nhau. Mỗi đường thắng của A cần một cặp trọn vẹn, mâu thuẫn. Nếu tìm cặp thất bại sau giới hạn nội bộ, bộ giải tiếp tục phân nhánh. Không tìm thấy cặp không chứng minh thắng.
4. **Độc lập.** Bộ giải C++ dùng các tập lỗ của đoạn năm và lưu chứng chỉ. Trình kiểm chứng JavaScript phát lại lịch sử bằng [GameEngine](../../server/managers/GameEngine.js), tự dựng lại các đoạn từ từng lỗ, kiểm tra tính hợp lệ, lượng từ, nước chặn, phản thắng, ghép cặp, trạng thái cuối, tham chiếu lặp và kết thúc đúng cuối chứng chỉ. Không dùng Top K, EVAL, J hay nước đi của Rapfi để giới hạn cây. Không có thắng trước gốc vì thêm quân cùng màu không phá chuỗi Freestyle của màu đó. Việc phát lại từng nước là kiểm tra bổ sung.

Đã kiểm **107.001** lượt đặt, **17.038** phép thử tạo hai đích trên cả hai màu, **8.519** nước gốc và hai mệnh đề mỗi nước. Có 620.637 lần chứng minh bằng cặp, 74.803 lần mở toàn bộ tập nước hợp lệ tại một nút và 163.669 lần dùng lại kết quả đã kiểm. Chạy lại với phép quét tia trực tiếp của GameEngine cho các đích thắng trong nhánh buộc chặn và nhánh hai đích cho cùng kết quả. Các số này mô tả công việc, không tăng cỡ mẫu. Kiểm tra âm phát hiện 10/10 sai lệch cố ý, gồm tráo giá trị, mất nhánh, chặn sai, ghép cặp lỗi, viện dẫn chưa chứng minh, kết thúc giả, lịch sử sai và chứng chỉ bị cắt. Trong chạy thử, trình kiểm tra từng bắt lỗi ghi thiếu ô chặn. Sửa trước khi khóa và giải lại cho cùng dãy giá trị.

Đối chứng độc lập khác dùng vét cạn không cắt theo đe dọa trên 36 bàn còn 1–7 lỗ. Đủ 116 giá trị khớp, có sáu thế cả hai bên có thể thắng ngay, sáu thế đi ô cuối thắng và sáu thế đi ô cuối hòa. Sáu thế F có đúng một đích phải chặn, không có phản thắng ngay và chặn không thua. Cả C, G, J và hai phương pháp ngân sách thấp đều chọn đúng trên 6/6. Không cộng các đối chứng dễ này vào mẫu chính.

### Khi chỉ biết cận

Với V(b) ∈ [lᵦ,uᵦ] trên mọi b, tách b = a cho hạng 0 chính xác. Khi đó

    max({0} ∪ {lᵦ − uₐ | b ≠ a}) ≤ r(a) ≤ max({0} ∪ {uᵦ − lₐ | b ≠ a}).

Hai đầu sắc nếu chỉ biết tích các khoảng với đầu mút khả thi. Đặt a ở đầu cao và các nước khác ở đầu thấp để đạt cận dưới, đảo lại để đạt cận trên. Ràng buộc chung giữa các nhánh có thể làm hẹp khoảng. Với tiện ích rời rạc cần giao với {0, ½, 1} trước. Ví dụ V(a) ∈ [½,1] và mọi b khác có uᵦ ≤ ½ thì r(a) = 0. Dùng maxᵦ uᵦ − lₐ bao gồm a có thể cho nhầm cận trên lỏng ½. Đã đối chiếu công thức bằng vét cạn 1.554 hộp khoảng cho 1–4 nước. Cận dưới dương chứng minh sai, cận trên 0 chứng minh tối ưu. Các trường hợp còn lại để chưa biết.

## C16A · G có làm giảm xác suất sai?

Mỗi lượt dùng tiến trình mới, yêu cầu một luồng, single-PV không hạn chế ô. Đọc vòng hoàn chỉnh sâu nhất, đưa tọa độ về gốc. C dùng 60k node ở hướng gốc. G lấy đa số giữa a = 10k gốc, b = 20k xoay 90°, c = 30k xoay 180°, nếu cả ba khác nhau lấy c. Có tám trường hợp phải dùng quy tắc này. J dùng 120k phản chiếu x ↦ 18−x, khác tiến trình và ngân sách nhưng cùng mô hình. J chỉ làm đối chiếu và tư vấn. Cả 1.600 lượt C, a, b, c, J có đánh giá NNUE, tọa độ hợp lệ, vòng hoàn chỉnh và nước đầu khớp tọa độ cuối.

| Trên 320 gốc | G tối ưu | G sai | Tổng |
|---|---:|---:|---:|
| C tối ưu | 319 | 1 | 320 |
| C sai | 0 | 0 | 0 |
| Tổng | 319 | 1 | 320 |

Trong 8.519 nước, 1.179 thắng, 1.564 hòa và 5.776 thua. Tổn thất 0, ½ và 1 lần lượt xuất hiện ở **1.866, 3.091 và 3.562** nước. Trung bình tổn thất trên mỗi gốc bằng 0 với C và 1/640 với G. Phân tầng dưới đây được khóa trước. Các dòng có giao nhau, không cộng dồn hay kiểm định từng dòng.

| Tầng | Gốc | C sai | G sai | C ≠ G | C ≠ J | G ≠ J |
|---|---:|---:|---:|---:|---:|---:|
| Toàn bộ | 320 | 0 | 1 | 38 | 49 | 32 |
| Đen đi | 167 | 0 | 0 | 16 | 21 | 16 |
| Trắng đi | 153 | 0 | 1 | 22 | 28 | 16 |
| Tối đa hòa | 110 | 0 | 0 | 25 | 32 | 23 |
| Có thể thắng | 210 | 0 | 1 | 13 | 17 | 9 |
| Một nước tối ưu | 23 | 0 | 0 | 0 | 0 | 0 |
| Nhiều nước tối ưu | 297 | 0 | 1 | 38 | 49 | 32 |
| Cả năm lượt không bão hòa | 110 | 0 | 0 | 25 | 32 | 23 |

Không bão hòa yêu cầu không báo mate và WINRATE nằm nghiêm ngặt giữa 0 và 1 ở cả năm lượt. Tầng này tình cờ trùng chính xác 110 gốc tối đa hòa, nhưng đây là bộ lọc phụ thuộc đầu ra. Không dùng để chọn mẫu kiểm định. Trong 38 bất đồng C–G có 37 lần cả hai đều tối ưu. J cũng tối ưu 320/320. Mọi bất đồng C–J trong mẫu đều là khác lựa chọn đồng tối ưu.

### Phản ví dụ có chứng chỉ

Trên gốc duy nhất G sai, có ba nước thắng, hai hòa và 23 thua. C và J chọn nước thắng. Cả ba phiếu đều in **EVAL 0**. Phiếu b chọn nước thắng, a và c chọn cùng một nước chỉ hòa. Đa số làm mất ½. Trên toàn mẫu, cả ba EVAL trùng ở 302 gốc, trong đó bốn gốc cho giá trị minimax khác nhau giữa các phiếu. Các phiếu a, b, c lần lượt sai 4, 0, 1 lần. Đây là so sánh giữa các lượt tìm khác nhau. Không suy từ đây ra tỷ lệ sai của mọi trường hợp hòa EVAL trong cùng một danh sách MultiPV.

### Kiểm định và độ chính xác

Khóa hai kiểm định chính A và B ở mức 0,025 mỗi kiểm định. Bất đẳng thức hợp chặn xác suất bác bỏ nhầm ít nhất một giả thuyết đúng ở 0,05 mà không cần A và B độc lập. Các phân tích khác mang tính mô tả.

Đặt X = 1{r(C)>0} − 1{r(G)>0}, δ = E[X]. Kiểm định H₀ là δ ≤ 0 so với H₁ là δ > 0. Gọi π₊ và π₋ là xác suất X bằng +1 và −1. Đặt ρ = π₊ + π₋. Khi ρ > 0, khi biết có D cặp lệch, số dấu dương có phân bố nhị thức với tham số π₊/ρ = (1 + δ/ρ)/2. Dưới H₀ tham số này tối đa ½. Ghép mỗi phép thử bằng cùng một biến đều cho thấy đuôi trên tăng theo tham số. Dùng đuôi tại ½, quy ước p = 1 nếu D = 0. Ở đây D = 1, số dấu dương bằng 0 nên p = 1. Phép thử dựa trên độc lập cùng phân bố của các gốc, không đòi C và G độc lập trên một gốc.

Đảo hai đuôi nhị thức cho từng π ở mức 98,75%, mỗi đuôi 0,00625. Trừ hai khoảng theo [L₊ − U₋, U₊ − L₋] cho khoảng cho δ với độ phủ ít nhất 97,5% như [C12](accuracy-c12.md). Khoảng Clopper–Pearson 95% riêng cho tỷ lệ sai C là [0, 1,1462%], G là [0,0079%, 1,7288%]. Không dùng khoảng riêng để so hai phương pháp.

Với k(d) là số dấu dương nhỏ nhất có đuôi tại ½ không quá 0,025 hoặc d+1 nếu không có, công suất kế hoạch là tổng theo d của P[Bin(320,ρ)=d] nhân P[Bin(d,(1+δ/ρ)/2)≥k(d)]. Với ρ = 0,08 và δ = 0,05 được 87,74%. Với δ = 0,03 chỉ còn 39,76%. Khi ρ = δ = 0,01, công suất chỉ 10,44% vì phải có ít nhất sáu cặp lệch dù mọi lệch đều có lợi cho G.

Độ phủ chung 320/320, không có ô chưa chứng nhận. Nếu thiếu, từng X chưa biết đóng góp [−1,1], riêng C = G đóng góp đúng 0 dù chưa biết đúng hay sai. Khi S là tổng các hiệu đã biết và còn m hiệu chưa biết trong N gốc, biên mẫu là [(S−m)/N, (S+m)/N]. Không điền các cặp chưa giải vào ô cùng đúng. Nếu chỉ biết hai tọa độ C và G trong mẫu này, biên sẽ rộng đến [−38/320, +38/320]. Chứng chỉ thu hẹp biên mẫu xuống một điểm. Sai số lấy mẫu vẫn còn.

### Chi phí và thử nghiệm ngân sách thấp

| Phương pháp | Tiến trình | Tổng TOTALNODES ở vòng đủ | Tổng node cuối theo mức làm tròn | Tổng giây đo ngoài tiến trình, đợt 1 |
|---|---:|---:|---:|---:|
| C | 320 | 9.628.382 | 10.584.672–10.754.315 | 139,351 |
| G | 960 | 12.010.077 | 13.273.291–13.843.674 | 302,785 |
| J | 320 | 16.682.990 | 18.307.736–18.473.046 | 190,674 |
| C₆₀₀ | 320 | 160.028 | 195.355 | 74,012 |
| G₆₀₀ | 960 | 129.158 | 197.164 | 219,049 |

Dùng cận làm tròn của [C13](accuracy-c13.md) với kK thuộc [1000k, 1000k+999] và chặn dưới bằng TOTALNODES. Nếu thiếu vòng đầy đủ, cột TOTALNODES chỉ cộng phần quan sát được. Độ sâu trung vị của C, a, b, c, J lần lượt 26, 20, 24, 26, 26. Đồng hồ ngoài bao gồm khởi động, đọc và kiểm tra kết quả, chịu ảnh hưởng của tải máy. Bốn tiến trình có thể chạy đồng thời. Tổng giây không phải thời gian chờ thực. Dù cùng hạn mức 60k, cận dưới node thực tế của G còn cao hơn cận trên của C. Chưa kiểm định ở cùng số node thực dùng hay cùng thời gian. Tất cả 320 cặp đều có chứng chỉ và lựa chọn hợp lệ, nên quy tắc dừng suy luận khi thiếu cặp không bị kích hoạt.

Thử riêng **C₆₀₀** một hướng 600 node và **G₆₀₀** ba hướng 100, 200, 300 với cùng quy tắc bỏ phiếu. Dùng tọa độ cuối đã khóa trước vì 9/320 và 281/960 lượt thiếu vòng đủ. Trong các lượt có vòng đủ, 12 và 20 lượt có tọa độ cuối khác vòng đó. Không gộp với kiểm định chính.

| Tổn thất C₆₀₀ theo hàng, G₆₀₀ theo cột | 0 | ½ | 1 |
|---|---:|---:|---:|
| 0 | 253 | 25 | 9 |
| ½ | 5 | 20 | 1 |
| 1 | 1 | 2 | 4 |

C₆₀₀ sai 33 lần, G₆₀₀ sai 61 lần, tổn thất trung bình 0,0625 và 0,1171875. Hai phương pháp đồng ý sai trên **15** gốc và cùng sai nhưng khác tọa độ trên 12 gốc. Đây là đối chứng trực tiếp cho việc X = 0 không chứng nhận đúng.

## C16B · Trùng máy chấm hay bảo toàn giá trị?

Giữ nguyên bàn và nước a cho mọi máy chấm S. Đặt M = 1{a = S}, O = 1{r(a) = 0}. Phân biệt O với bằng EVAL, W, Wc và tổn thất liên tiếp của [C13](accuracy-c13.md). Trên một gốc, M ≤ O với mọi a **khi và chỉ khi** S tối ưu. Chiều thuận lấy a = S, chiều ngược dùng định nghĩa. Nếu S sai thì sao chép S cho (1,0). G có trường hợp này. Không cần suy đoán giá trị ngoài Top K vì đã giải toàn bộ.

### Chính sách giả lập

- **U** chọn đều trên mọi ô hợp lệ. **H** chọn đều trong tập tối ưu với xác suất 0,8 và đều trong phần còn lại với xác suất 0,2. **T** như H nhưng trong nhánh tối ưu dành 75% cho nước đầu theo y rồi x tăng dần, 25% chọn đều trong tập tối ưu. H và T dùng tri thức về nghiệm để định nghĩa phân bố. Không có dữ liệu khảo sát nào ấn định các xác suất này.
- Máy tư vấn J được chạy riêng, giữ nguyên nước đầu khi đồng giá trị theo thứ tự engine, không xem máy chấm. Tính độc lập của tiến trình không kéo theo độc lập sai số mô hình. Khi không làm theo, dùng lại chính sách nền. Xét xác suất làm theo λ bằng 0, ¼ (nhận tư vấn với xác suất ½, làm theo với xác suất ½ khi nhận), 1. Đối chứng cực hạn dùng chính máy chấm làm tư vấn. Kịch bản chính so H với luôn theo J, chấm bằng C.
- Với từng gốc và máy chấm, tính trực tiếp xác suất bốn ô dưới mỗi chính sách. Lấy trung bình đều qua gốc trước khi tính tỷ số hay trị tuyệt đối. Không lấy trung bình các tỷ số từng gốc. Trong mô hình này λ cố định nên phép trộn tuyến tính giao hoán với lấy trung bình.

### Chứng minh cho một lần quan sát

Gọi p, q là xác suất trúng Y dưới nền và có tư vấn. Tỷ số khả dĩ là q/p khi trúng, (1−q)/(1−p) khi trượt. Mẫu số 0 và tử dương cho +∞. Nếu cả hai bằng 0 thì biến cố không xảy ra dưới hai chính sách, tỷ số không xác định. Không làm trơn.

Với hai trọng số bằng nhau và phân bố P, Q trên các kết quả y, ở mỗi y chọn chính sách có khối lượng lớn hơn. Mọi quy tắc ngẫu nhiên chỉ lấy tổ hợp lồi của hai khối lượng đó. Xác suất đúng tối đa khi chỉ quan sát tín hiệu là

    B = ½ Σᵧ max(Pᵧ,Qᵧ) = ½(1 + TV),    TV = ½ Σᵧ |Qᵧ − Pᵧ|.

Đẳng thức dùng max(u,v) = (u+v+|u−v|)/2. Với một biến nhị phân, TV = |q−p|. Với (M,O), cộng cả bốn ô. Gộp theo O không làm tăng TV do bất đẳng thức tam giác. Đặt hₘₒ = Qₘₒ − Pₘₒ. Khi đó

    B(M,O) − B(O) = ¼ Σₒ (|h₀ₒ| + |h₁ₒ| − |h₀ₒ + h₁ₒ|).

Phần tăng dương đúng khi trong ít nhất một lớp O, hai hiệu khác 0 và trái dấu. Phần tăng bằng 0 chưa suy ra độc lập có điều kiện vì xác suất có thể thay đổi nhưng quyết định phân loại tối ưu vẫn như cũ. Khi Qλ = (1−λ)P + λQ, TV và phần tăng đều nhân λ. Tỷ số khi trúng thành 1 + λ(R−1) nếu p > 0. Tỷ số lớn ở một biến cố hiếm không bảo đảm toàn bộ tín hiệu phân biệt tốt.

### Phản ví dụ theo cả hai chiều

1. Năm nước đồng tối ưu có C trong đó. Nền đều trên năm, tư vấn luôn chọn C. M có tỷ số khi trúng 5 và B = 90%, O có tỷ số 1 và B = 50%. Tỷ số khi trượt O là 0/0.
2. C và một nước khác cùng tối ưu, nước thứ ba thua. Hai chính sách cùng chọn C với xác suất 0,2. Phần còn lại lần lượt chọn nước thua và nước tối ưu khác. B(M) = 50%, B(O) = 90%. Không có thứ tự phổ quát giữa hai tín hiệu.
3. Xét bốn nước gồm x, y tối ưu và z, w thua. Cho P = (0,2 · 0,2 · 0,1 · 0,5), Q = (0,2 · 0,3 · 0,4 · 0,1). Đổi tham chiếu từ z sang x làm tổn thất của tham chiếu giảm từ 1 xuống 0 nhưng B(M) giảm từ 65% xuống 50%. B(O) giữ 55%, B(M,O) giảm từ 70% xuống 55%. Hai phân bố hành động không hề đổi.

### Kiểm định ghép cặp chính

Với mỗi gốc i, tính dᵢY = P(Y=1 | i, theo J) − P(Y=1 | i, H). Đặt μY = E[dᵢY]. Kiểm định hai phía H₀ là Δ = |μM| − |μO| = 0. Dùng cùng gốc, cùng hành động và lấy hiệu trước khi tính bất định. Tại H, mọi nước cụ thể có xác suất tối đa 0,8 và P(O=1 | i,H) = 0,8. Vì thế dᵢM ∈ [−0,8,1] và dᵢO ∈ [−0,8,0,2].

Đặt h(w,α) = w√(ln(4/α)/(2n)) cho độ rộng miền w. Thật vậy, đạo hàm hai của log hàm sinh moment là phương sai dưới trọng số mũ. Biến trên đoạn rộng w có phương sai tối đa w²/4 do bình phương khoảng cách tới trung điểm bị chặn bởi w²/4. Tích phân hai lần sau khi trừ kỳ vọng, nhân qua gốc độc lập rồi dùng Markov và tối ưu tham số mũ cho mỗi đuôi ≤ exp(−2nh²/w²). Cộng bốn đuôi cho hai khoảng đồng thời với α = 0,025. Không cần hai tín hiệu độc lập.

Cắt mỗi khoảng theo miền khả thi. Ảnh [l,u] qua trị tuyệt đối là [max(0,l,−u), max(|l|,|u|)]. Trừ hai ảnh theo đầu đối diện. Quy tắc đúng cả tại điểm gấp 0. Tổng hai bán kính trước cắt là 0,24934. Ở mức sai 0,20, tổng bán kính là 0,19157. Do trị tuyệt đối là hàm Lipschitz hằng số 1, với xác suất ít nhất 80%, ước lượng Δ cách giá trị thật không quá 0,19157. Nếu |Δ| ≥ 0,45, khoảng kiểm định khi ấy loại 0 vì 0,45 > 0,19157 + 0,24934. Đây là bảo đảm công suất bảo thủ, không phải công suất suy ra sau đo.

| Tín hiệu | p nền H | q theo J | Hiệu | Tỷ số trúng | Tỷ số trượt | Phân loại đúng tối đa |
|---|---:|---:|---:|---:|---:|---:|
| M theo C | 0,225372 | 0,846875 | 0,621503 | 3,7577 | 0,1977 | 81,075% |
| O | 0,800000 | 1,000000 | 0,200000 | 1,2500 | 0 | 60,000% |

**Δ = 0,421503**, khoảng ít nhất 97,5% **[0,261212, 0,670844]**, bác bỏ H₀ trong mô hình đã khóa. Dưới H₀, |Δ ước lượng| bị chặn bởi tổng hai sai số tuyệt đối. Áp cùng bất đẳng thức cho ngưỡng quan sát t cho cận p bảo thủ min(1, 4 exp(−2nt²/2,8²)) ≈ 2,01 × 10⁻⁶. Chênh xác suất phân loại đúng là Δ/2, ở đây 21,075 đpt với khoảng [13,061, 33,542] đpt. Độ phủ chung 320/320. Kết quả dựa vào cả giả định H và độ tương đồng của J với C. Cụ thể trên mẫu này, C luôn tối ưu nên p của M bằng 0,8 lần trung bình của 1/k, với k là số nước tối ưu. Nhiều cách đi đồng tối ưu làm xác suất này nhỏ đi dù tỷ lệ giữ giá trị của H vẫn bằng 0,8.

### Bốn ô và khả năng phân biệt theo kịch bản

Mỗi ô dữ liệu của bảng đầu là một vectơ theo thứ tự **00 · 01 · 10 · 11** của (M,O), ghi bằng xác suất. Cột J là phân bố khi luôn theo tư vấn. Các số được làm tròn độc lập. Mỗi bàn có trọng số 1/320.

| Chấm | Nền U | Nền H | Nền T | Theo J |
|---|---|---|---|---|
| C | 0,780404 · 0,181888 · 0,000000 · 0,037708 | 0,200000 · 0,574628 · 0,000000 · 0,225372 | 0,200000 · 0,573032 · 0,000000 · 0,226968 | 0,000000 · 0,153125 · 0,000000 · 0,846875 |
| G | 0,780293 · 0,182000 · 0,000112 · 0,037596 | 0,199975 · 0,575461 · 0,000025 · 0,224539 | 0,199975 · 0,580740 · 0,000025 · 0,219260 | 0,000000 · 0,100000 · 0,000000 · 0,900000 |
| C₆₀₀ | 0,776548 · 0,185744 · 0,003856 · 0,033852 | 0,199100 · 0,613809 · 0,000900 · 0,186191 | 0,199100 · 0,624077 · 0,000900 · 0,175923 | 0,000000 · 0,284375 · 0,000000 · 0,715625 |
| G₆₀₀ | 0,773335 · 0,188957 · 0,007069 · 0,030638 | 0,198294 · 0,641097 · 0,001706 · 0,158903 | 0,198294 · 0,660899 · 0,001706 · 0,139101 | 0,000000 · 0,321875 · 0,000000 · 0,678125 |

Với tỷ lệ làm theo λ, bốn ô bằng (1−λ) lần cột nền cộng λ lần cột J. Cộng hai ô 10, 11 để có tỷ lệ trùng và hai ô 01, 11 để có tỷ lệ tối ưu. Khi λ = 0, cả ba xác suất phân loại đúng là 50%, phần tăng bằng 0 và mọi tỷ số trúng, trượt có mẫu số dương đều bằng 1. Đối chứng sao chép dùng phân bố tập trung tại M = 1, với xác suất O = 1 bằng tỷ lệ tham chiếu tối ưu trong bảng C16A.

Bảng sau ghi tỷ số khả dĩ **trúng / trượt** cho từng tín hiệu, ba xác suất phân loại đúng tối đa theo % và phần tăng so với chỉ O theo đpt. “Chép” dùng nền H và sao chép đúng máy chấm. Chỉ dòng chấm C, nền H, λ = 1 được dùng để kiểm định.

| Chấm | Nền | λ | M trúng / trượt | O trúng / trượt | M | O | (M,O) | Tăng |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| C | U | ¼ | 6,365 / 0,790 | 1,888 / 0,750 | 60,115 | 59,755 | 60,115 | 0,360 |
| C | U | 1 | 22,459 / 0,159 | 4,554 / 0,000 | 90,458 | 89,020 | 90,458 | 1,438 |
| C | H | ¼ | 1,689 / 0,799 | 1,062 / 0,750 | 57,769 | 52,500 | 57,769 | 5,269 |
| C | H | 1 | 3,758 / 0,198 | 1,250 / 0,000 | 81,075 | 60,000 | 81,075 | 21,075 |
| C | T | ¼ | 1,683 / 0,800 | 1,062 / 0,750 | 57,749 | 52,500 | 57,749 | 5,249 |
| C | T | 1 | 3,731 / 0,198 | 1,250 / 0,000 | 80,995 | 60,000 | 80,995 | 20,995 |
| C | Chép | 1 | 4,437 / 0,000 | 1,250 / 0,000 | 88,731 | 60,000 | 88,731 | 28,731 |
| G | U | ¼ | 6,717 / 0,776 | 1,888 / 0,750 | 60,779 | 59,755 | 60,780 | 1,025 |
| G | U | 1 | 23,868 / 0,104 | 4,554 / 0,000 | 93,115 | 89,020 | 93,120 | 4,100 |
| G | H | ¼ | 1,752 / 0,782 | 1,062 / 0,750 | 58,443 | 52,500 | 58,443 | 5,943 |
| G | H | 1 | 4,008 / 0,129 | 1,250 / 0,000 | 83,772 | 60,000 | 83,773 | 23,773 |
| G | T | ¼ | 1,776 / 0,782 | 1,062 / 0,750 | 58,509 | 52,500 | 58,509 | 6,009 |
| G | T | 1 | 4,104 / 0,128 | 1,250 / 0,000 | 84,036 | 60,000 | 84,037 | 24,037 |
| G | Chép | 1 | 4,453 / 0,000 | 1,246 / 0,016 | 88,772 | 59,844 | 88,772 | 28,928 |
| C₆₀₀ | U | ¼ | 5,495 / 0,824 | 1,888 / 0,750 | 58,474 | 59,755 | 59,755 | 0,000 |
| C₆₀₀ | U | 1 | 18,978 / 0,296 | 4,554 / 0,000 | 83,896 | 89,020 | 89,020 | 0,000 |
| C₆₀₀ | H | ¼ | 1,706 / 0,837 | 1,062 / 0,750 | 56,607 | 52,500 | 56,618 | 4,118 |
| C₆₀₀ | H | 1 | 3,825 / 0,350 | 1,250 / 0,000 | 76,427 | 60,000 | 76,472 | 16,472 |
| C₆₀₀ | T | ¼ | 1,762 / 0,836 | 1,062 / 0,750 | 56,735 | 52,500 | 56,746 | 4,246 |
| C₆₀₀ | T | 1 | 4,047 / 0,345 | 1,250 / 0,000 | 76,940 | 60,000 | 76,985 | 16,985 |
| C₆₀₀ | Chép | 1 | 5,345 / 0,000 | 1,121 / 0,516 | 90,645 | 54,844 | 90,645 | 35,802 |
| G₆₀₀ | U | ¼ | 5,246 / 0,834 | 1,888 / 0,750 | 58,005 | 59,755 | 59,755 | 0,000 |
| G₆₀₀ | U | 1 | 17,984 / 0,334 | 4,554 / 0,000 | 82,021 | 89,020 | 89,020 | 0,000 |
| G₆₀₀ | H | ¼ | 1,806 / 0,846 | 1,062 / 0,750 | 56,469 | 52,500 | 56,490 | 3,990 |
| G₆₀₀ | H | 1 | 4,222 / 0,383 | 1,250 / 0,000 | 75,876 | 60,000 | 75,961 | 15,961 |
| G₆₀₀ | T | ¼ | 1,954 / 0,844 | 1,062 / 0,750 | 56,716 | 52,500 | 56,738 | 4,238 |
| G₆₀₀ | T | 1 | 4,816 / 0,375 | 1,250 / 0,000 | 76,866 | 60,000 | 76,951 | 16,951 |
| G₆₀₀ | Chép | 1 | 6,226 / 0,000 | 1,012 / 0,953 | 91,970 | 50,469 | 91,970 | 41,501 |

### Khi đổi tham chiếu

- Dưới H và luôn theo J, chuyển **G → C** sửa được một lựa chọn dưới mức tối ưu, nhưng B(M) giảm từ 83,772% xuống 81,075%. J trùng G ở 288/320 gốc và trùng C ở 271/320. Với C, thêm M khi đã biết O tăng 21,075 đpt. Thêm O khi đã biết M cho mức tăng 0 dù hai tín hiệu khác nhau. Với G, ô (1,0) dưới H có xác suất 0,000025, bằng 0,2 chia cho 25 nước kém tối ưu ở gốc G sai rồi chia 320.
- Trong trường hợp U và luôn theo J, khi chấm bằng một hướng 600 node, M có tỷ số trúng 18,978 so với 4,554 của O, nhưng B(M) chỉ 83,896% so với B(O) 89,020%. Ngay trên cùng tập bàn, O phân biệt tốt hơn M ở ngân sách thấp và kém hơn M ở ngân sách chính khi dùng nền U.
- Sáu thế F bắt buộc chặn và 23 gốc chính chỉ có một nước tối ưu đều cho M = O khi chấm C hoặc G. Với H, tỷ lệ trúng 0,8 tăng lên 1 khi luôn theo J. Cả ba xác suất phân loại đúng đều bằng 60%, hoặc 52,5% nếu λ = ¼. Trên 297 gốc nhiều nước tối ưu, với H, chấm C và luôn theo J, B(M) = B(M,O) = 82,707% và B(O) = 60%. Không coi hai nhóm F và một nước tối ưu là cùng một chiến thuật.
- **Kiểm tra ngoài mẫu mang tính thăm dò.** Học quy tắc chọn chính sách có khối lượng lớn hơn ở mỗi ô trên 160 gốc đầu, hòa thì chọn nền. Tính xác suất đúng theo hai chính sách trên 160 gốc cuối. Với H và luôn theo J, ba số M, O, (M,O) là 80,130%, 60,000%, 80,130% khi chấm C và 83,568%, 60,000%, 83,568% khi chấm G. Cách chia này không thuộc hai kiểm định chính. Cả hai nửa dùng cùng bộ sinh, chưa có kiểm định chuyển sang miền bàn khác.

### Tỷ số theo tầng và độ nhạy

Gọi k là số nước tối ưu. Dùng k = 1 và k > 1 làm hai tầng mô phỏng. Đặt R₁ và R₊ là tỷ số khi trúng tương ứng, θ = ln R₁ − ln R₊ khi các tỷ lệ dương hữu hạn. Đây là kiểm tra bằng đại số trên các chính sách biết trước. Chưa có cơ sở gọi tầng nào khó hơn với con người.

| Chấm | Nền | Tín hiệu | R₁ khi λ = 1 | R₊ khi λ = 1 | θ khi λ = 1 | θ khi λ = ¼ |
|---|---|---|---:|---:|---:|---:|
| C | U | M | 26,613 | 22,138 | +0,184 | +0,164 |
| G | U | M | 26,613 | 23,656 | +0,118 | +0,105 |
| C hoặc G | U | O | 26,613 | 4,279 | +1,828 | +1,403 |
| C | H | M | 1,250 | 4,617 | −1,307 | −0,583 |
| G | H | M | 1,250 | 4,957 | −1,378 | −0,627 |
| C hoặc G | H | O | 1,250 | 1,250 | 0 | 0 |

R₁ > 1 ở mọi dòng trên khi λ = 1 và khi λ = ¼, nhưng dấu θ của M đảo giữa U và H. Ở H, nền đã trùng C tới 80% khi k = 1, chỉ còn 18,087% khi k > 1. Với λ không đổi và dương, Rλ = 1 + λ(R−1) bảo toàn thứ tự. Nếu λ tùy tầng, tính chất này mất. Chẳng hạn với H và M chấm C, đặt λ = 1 ở tầng một nước, 0,01 ở tầng nhiều nước sẽ cho 1,25 > 1,036 thay vì 1,25 < 4,617.

**Thiếu có chọn lọc.** Không có thiếu trên mẫu chính. Nếu chỉ quan sát 90% khối lượng từng chính sách mỗi tầng và cho 10% còn lại tùy ý, từ tỷ lệ quan sát p,q suy ra R thuộc [9q/(9p+1), (9q+1)/(9p)] khi mẫu số dương. Lấy log rồi trừ hai khoảng đối diện cho biên bảo thủ của θ. Giữ các tỷ lệ trên làm phần quan sát, với nền H, chấm C, xét M và λ = 1 thì R₁ ∈ [1,098, 1,389], θ ∈ [−1,561, −0,722]. Khi λ = ¼, R₁ ∈ [0,933, 1,201], θ ∈ [−0,993, +0,018]. Với U, C, M và λ = 1, khoảng θ cũng qua 0, [−1,316, +1,662]. Đây là biên nhận dạng, không phải khoảng tin cậy.

Ví dụ tạo tương tác giả khi θ thật bằng 0 cho H và O. Ở mỗi tầng loại ngẫu nhiên 10% phía có tư vấn. Phía nền loại khối lượng 0,1 toàn là trúng ở tầng một nước và toàn là trượt ở tầng nhiều nước. Tỷ lệ nền quan sát thành 7/9 và 8/9, nên θ quan sát bằng ln(8/7) ≈ 0,134. Đảo cách loại sẽ đảo dấu.

## Bốn câu hỏi sau C16

| Câu hỏi gốc | Điều đã phân biệt được | Điều còn thiếu |
|---|---|---|
| Độ phức tạp ảnh hưởng Accuracy? | Dấu tương tác M thay đổi khi đổi chính sách nền trên cùng bàn | Chưa đo độ khó tự chơi, hành vi hay Accuracy ở người |
| Chiến thuật và chiến lược có tách được? | Tất cả nước qua bốn lượt nhưng 5.776/8.519 nước thua, số nước tối ưu từ 1 đến 23 | Chưa nhận diện nhóm kế hoạch chiến lược hay chứng minh chúng độc lập với chiến thuật |
| Phân bố đánh giá cho biết gì? | Ba EVAL bằng nhau vẫn có thể ứng với giá trị minimax khác nhau giữa các lượt tìm | Chưa kiểm tra giá trị dự báo tăng thêm của đuôi Top K trên họ bàn mới |
| Tương tác mẫu hình có ích? | Cặp ô rời nhau cho chứng chỉ ngăn thắng, có thể kiểm lại độc lập | Chưa chứng minh lợi ích dự báo sau khi đã biết đặc trưng engine |

**Giới hạn và phép thử tiếp.** Quy tắc nhận làm giàu các thế có tổn thất ½ và loại các gốc quá khó cho bộ giải trong hạn mức. Thí nghiệm tiếp theo có thể khóa một bộ sinh có hai vùng trống cách nhau, giữ cả gốc chưa giải, chỉ dùng cận trên các hiệu chưa biết và ghép chi phí bằng số node thực tế. Để kiểm tra sai lệch do giới hạn bộ giải, tách hẳn nghiên cứu về 78 gốc vượt hạn khỏi mẫu xác nhận mới. Không dùng C16 để hiệu chuẩn xác suất hỗ trợ, suy luận về tài khoản hoặc đặt ngưỡng can thiệp.

## Tái lập cục bộ

Mã, lịch sử, chứng chỉ từng nước, phản ví dụ cụ thể và log nằm riêng ở `~/accuracy-c16` với thư mục 0700 và umask 077. Chỉ công bố phương pháp và số liệu tổng hợp. Các lệnh cần bộ tệp riêng đã khóa trên máy nghiên cứu. Bản sao kho đơn lẻ không đủ để chạy lại.

```bash
cd "$HOME/accuracy-c16"
sha256sum --quiet -c protocol.sha source.sha assets.sha pilots.sha frame.sha study.sha traces.sha repeated.sha
bash reproduce.sh
bash reproduce.sh fresh
```

Lệnh mặc định sinh lại mẫu, nghiệm và đối chứng, kiểm chứng lịch sử, thử chứng chỉ hỏng rồi so kết quả từ log. Chế độ `fresh` tìm kiếm lại, so chữ ký, bảng, danh sách sai, mô phỏng và kiểm thêm bằng quét trực tiếp với GameEngine ở các nhánh đe dọa. Đã chạy hai đợt tiến trình mới và so các đầu ra tất định, đồng thời kiểm tra lệnh mặc định. Không cộng lượt lặp vào mẫu. Thời gian thực của hai đợt chính khoảng 232,28 và 193,37 giây.

- Rapfi 0.43.02, cấu hình mix9svq Freestyle, Python 3.14.4, NumPy 2.5.3, SciPy 1.18.1, Node 22.22.1, g++ 15.2.0 với C++20. Mỗi lượt giới hạn thời gian bảo vệ 60 giây. Tệp thực thi Rapfi có SHA-256 `ec8b5e8ed6b44365f30999dd2f2516f352b188d99023bf7fb7906fdfef449917`.
- SHA-256 của `protocol.sha` trước khi sinh mẫu là `337b74ed29203e66fbeff83c260e0e3f19a8adf324ad544bbc97d863d94af12b`. Của `frame.sha` trước khi tìm kiếm là `365ce0ade0d8205b1d9ea4e5c01b1873a0c149528932c959c022330ea3b77e86`. Của `study.sha` sau phân tích là `90a2865ea08aa2ba86e9a990ea56c8231731478e7d0455d4c914883e093af5cf`. Đây là khóa cục bộ, không có dấu thời gian của bên thứ ba.
- Chữ ký SHA-256 cho 2.880 lượt mỗi đợt chính là `4906fd5958ebf3087e56fc18254a6a84e55e463258c1f222c50ee4a9219c23f1`. Cho 54 lượt trên sáu F mỗi đợt là `1e3d597a46387fb9bab56c7a69cc12ff9690a1cfde037732474cdb702320b27c`. Băm theo thứ tự tên tệp, gồm tên, các dòng INFO trừ TOTALTIME và SPEED, cùng tọa độ cuối. Kết quả phân tích, mô phỏng và chi tiết các lỗi khớp từng byte.
- Tính phân bố bằng phân số, kiểm chéo bằng NumPy RNG seed 161720 với 1.000 lần chọn mỗi gốc cho mỗi tổ hợp nền và λ. Sai lệch lớn nhất trong 144 xác suất ô là 0,001299. Kiểm tra công thức Bayes bằng liệt kê tất cả quy tắc quyết định trên 3.969 trường hợp gồm ba tín hiệu, ba lựa chọn máy chấm và các phân bố trên ba nước theo bước 0,2. Số lần mô phỏng không phải cỡ mẫu suy luận.
