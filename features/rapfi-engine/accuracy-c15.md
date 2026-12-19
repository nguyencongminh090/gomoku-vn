# C15 · Thiết kế kiểm định độc lập trên người chơi

17/12/2026 · [Bốn câu hỏi](accuracy-complexity.md) · [C12](accuracy-c12.md) · [C13](accuracy-c13.md) · [C14](accuracy-c14.md)

**Chỉ thiết kế và mô phỏng.** Chưa tuyển người, chưa thu thập dữ liệu hay xác nhận khả năng nhận diện hành vi. Trong kịch bản giả định có 10% dữ liệu thiếu ngẫu nhiên, với mức tương tác mục tiêu ln(1,25), 192 khối cho công suất 95,55% khi hỗ trợ mọi lượt và 41,40% khi hỗ trợ ngẫu nhiên một nửa số lượt. Nếu việc thiếu giá trị phụ thuộc kết quả, kiểm định trên phần quan sát có thể sai gần như chắc chắn dù tương tác thật bằng 0.

## Đại lượng và thiết kế đề xuất

Chỉ Freestyle 19×19 bàn thường, cấu hình NNUE đã xác minh ở C13. Gọi p_d là xác suất trúng khi tự chơi, q_d là xác suất trúng khi được phân vào một chế độ hỗ trợ, với d là dễ hoặc khó. Mỗi chế độ, mỗi sự kiện có tham số riêng.

    R_d = q_d / p_d
    θ = ln R_khó − ln R_dễ
    θ > 0 ⇔ q_khó p_dễ > q_dễ p_khó    khi bốn tỷ lệ dương.

Một lần trúng có tỷ số khả dĩ q_d/p_d. Một lần trượt có tỷ số (1−q_d)/(1−p_d). Vì thế θ so lượng bằng chứng của **một lần trúng** giữa hai tầng. Để nói lần trúng ở tầng khó ủng hộ hỗ trợ còn cần R_khó > 1. Chẳng hạn R_dễ = 0,5 và R_khó = 0,8 vẫn cho θ > 0. Không nhân các tỷ số biên qua nhiều lượt phụ thuộc. Báo cáo cả trượt, R từng tầng và R chung với trọng số hai tầng bằng nhau.

1. **Đồng thuận.** Chỉ thực hiện sau khi có phép và người tham gia đồng ý. Dùng môi trường nghiên cứu tách biệt với ván xếp hạng. Kiểm soát việc tiếp cận công cụ trong nhánh tự chơi. Ở nhánh tư vấn, ghi phân bổ, gợi ý đã hiển thị và thời điểm nhận độc lập với độ trùng. Người chơi được quyền bỏ qua gợi ý. Phân tích chính theo phân bổ, báo riêng sai lệch tuân thủ. Không suy ra đã tư vấn từ chính nước đi.
2. **Độ khó độc lập.** Dùng nhóm tự chơi hiệu chuẩn tách khỏi người kiểm định. Trong từng tầng trình độ và thời gian, ước lượng trước xác suất trượt từng sự kiện, kiểm tra hiệu chuẩn trên nhóm tự chơi khác. Có thể khóa hai nhóm một phần ba thấp nhất và cao nhất theo xác suất trượt, loại phần giữa và giữ quy tắc hòa tại biên. Dùng một bảng phân tầng chính theo trùng C để so sánh các sự kiện trên cùng thế. Muốn phân tầng riêng theo sự kiện phải khóa thêm một nghiên cứu. Chỉ coi F/Q là đặc trưng bàn. Tách tập phát triển, kiểm định và lặp độc lập theo cả người và họ thế, gồm khai cuộc, thế con và các ảnh D₄. Nhóm hiệu chuẩn có thể giải các thế cần phân tầng trong cùng đợt, không góp lượt vào kiểm định.
3. **Phân bổ.** Mỗi khối gồm chín người cùng tầng trình độ trước ván, ba người mỗi nhánh theo hoán vị ngẫu nhiên. Ba nhánh gồm tự chơi, tư vấn mọi lượt và tư vấn với xác suất 1/2 độc lập mỗi lượt. Cả chín người giải cùng tám họ thế mới, bốn dễ và bốn khó. Mỗi người gặp một biến thể của mỗi họ một lần. Xáo thứ tự, cân bằng màu, giai đoạn và mức quen khai cuộc, cố định ngân sách thời gian, ghi đồng hồ mỗi lượt. Phân bổ độc lập hướng gợi ý và hướng chấm, cân bằng các tổ hợp qua khối. Đổi hướng quan sát của người chơi cũng phải đưa tọa độ về cùng hệ. Không dùng chung người hoặc họ thế giữa các khối.
4. **Đo.** Chốt một hướng C 60k như C13. Kiểm tra riêng trùng C, trùng Top 1 của B (M₁₀), bằng EVAL (E), trong 2 điểm phần trăm cùng gốc (W) và trong 2 điểm phần trăm khi so hai thế con (Wc). Xác định trước tính đầy đủ B ở từng hướng, công bố cả phần bị mất. Trên gốc B đủ, ngoài danh sách là trượt M₁₀, chưa biết E và W. Tìm thế con cho mọi nước ngoài danh sách khi đo Wc, dùng giá trị đúng nếu đã kết thúc. Với B ngắn, báo các đích cần B là thiếu. Nếu giới hạn đích ở tập B đủ, định nghĩa lại dân số đích **trước** phân bổ và báo riêng C trên toàn bộ. Báo L và Accuracy = 100 − L bằng hiệu trung bình. Không cộng điểm cho các sự kiện lồng nhau.
5. **Quyết định.** Hai nhánh hỗ trợ nhân năm sự kiện cho mười kiểm định một phía H₀ là θ ≤ 0. Mỗi phép dùng 0,005, kiểm soát mức sai chung 0,05 bằng bất đẳng thức hợp nếu từng p hợp lệ. R chung là mô tả trong C15. Không kiểm định thêm theo góc, trình độ, ngưỡng hoặc cỡ mẫu đã xem. Chọn một cỡ mẫu trước tuyển, không tiếp tục lấy mẫu theo p. Tỷ lệ bằng 0, mất hẳn ô hay không có sai số chuẩn hợp lệ dẫn tới không kết luận hữu hạn, không làm trơn tùy ý.
6. **Tái kiểm định.** Lặp với người và họ thế mới, giữ nguyên nhánh, định nghĩa, mô hình và cách xử lý thiếu. Báo cận dưới một phía 99,5% cho từng θ, khoảng hai phía mô tả, tỷ lệ thiếu và biên xấu nhất. Đối chiếu xác suất dự đoán với tỷ lệ quan sát theo các khoảng khóa trước, Brier và log loss, có bất định theo khối. Không dùng kết quả nhóm để đặt ngưỡng tài khoản. Tỷ lệ báo nhầm trong mô phỏng dưới đây là xác suất bác bỏ nhầm ít nhất một giả thuyết nghiên cứu, không phải xác suất quy sai cho người chơi.

## Hai nguồn phụ thuộc và chứng minh sai số chuẩn

Lặp cùng người và cùng thế tạo phụ thuộc chéo. [Westfall, Kenny và Judd](https://pubmed.ncbi.nlm.nih.gov/25111580/) phân tích vì sao tăng riêng số người có thể không đủ. Thiết kế này gom cả hai nguồn phụ thuộc vào khối độc lập. Thêm một khối tăng cả hai loại mẫu. Không tách từng nước ra làm đơn vị độc lập.

Với K khối, trong một ô nhánh × độ khó đặt Hᵢ là số trúng, Nᵢ là số có kết quả, tối đa 12 mỗi khối. Tỷ lệ gộp ước lượng E[Hᵢ]/E[Nᵢ] bằng H̄/N̄. Đại lượng này trùng tỷ lệ đích đầy đủ nếu thiếu hoàn toàn ngẫu nhiên trong ô. Nói chung nó chỉ là tỷ lệ trên phần quan sát. Dùng tổng hợp các lượt trúng lẫn trượt, không lấy trung bình log của từng khối.

Với các trung bình dương, khai triển bậc nhất của ln H̄ − ln N̄ cho đóng góp đã định tâm Hᵢ/H̄ − Nᵢ/N̄. Cộng bốn đóng góp của cùng khối theo dấu +, −, −, + lần lượt cho hỗ trợ khó, hỗ trợ dễ, tự chơi khó, tự chơi dễ, gọi kết quả là Zᵢ. Khi đó

    SE² = Σᵢ (Zᵢ − Z̄)² / [K(K−1)].

Đưa tất cả vào cùng Zᵢ giữ các hiệp phương sai trong khối. Dưới giả định khối độc lập cùng phân bố, các biến bị chặn có phương sai hữu hạn. Định lý giới hạn trung tâm đa biến và khai triển trên cho xấp xỉ chuẩn khi phương sai giới hạn dương. Mô phỏng dùng ngưỡng t với K−1 bậc tự do cho θ̂/SE. Đây là xấp xỉ, không có bảo đảm mức chính xác hữu hạn. Nếu phân tầng tuyển khác tỷ trọng đích, phải khóa trọng số, tính lại phương sai phân tầng và mô phỏng lại.

**Kiểm tra hữu hạn bảo thủ.** Khi quan sát đủ và cùng mẫu số, có thể kiểm tra dấu bằng tích chéo mà không dùng log. Lấy từng cặp khối độc lập (i,j), tính Dᵢⱼ = Qᵢ,khó Pⱼ,dễ − Qᵢ,dễ Pⱼ,khó với Q, P là tỷ lệ khối. Độc lập giữa hai khối bảo đảm E Dᵢⱼ bằng tích chéo đích. Lấy trung bình Dᵢⱼ và Dⱼᵢ để dùng cả hai chiều. Với m = ⌊K/2⌋ cặp không giao nhau, từng trung bình thuộc [−1,1]. Theo [chứng minh hàm sinh C11](accuracy-c11-theory.md#paired-engine-test), dưới H₀, xác suất trung bình vượt u > 0 tối đa exp(−mu²/2). Ở K = 192 và α = 0,005 cần u khoảng 0,332, lớn hơn nhiều hiệu ứng thiết kế 0,40 × 0,60 − 0,78 × 0,24 = 0,0528 của C trong kịch bản chính. Cận này minh họa giá của bảo đảm không dựa vào xấp xỉ, không dùng để tính công suất trong bảng.

## Mô phỏng đã khóa

4.000 thí nghiệm giả lập độc lập cho mỗi kịch bản, NumPy PCG64 với seed 151719–151722. Cùng dòng thí nghiệm dùng các tiền tố 24, 48, 96, 192 khối. Các cỡ mẫu trong cùng kịch bản phụ thuộc nhau. Mỗi khối có 72 quyết định. Chưa tính người dùng để ước lượng độ khó, đợt lặp và hao hụt tuyển dụng.

| Sự kiện | Tự chơi dễ / khó | Tư vấn đủ dễ / khó | θ đủ | θ gián đoạn |
|---|---:|---:|---:|---:|
| C | 0,60 / 0,24 | 0,78 / 0,40 | 0,2485 | 0,1479 |
| M₁₀ | 0,55 / 0,20 | 0,72 / 0,34 | 0,2613 | 0,1564 |
| E | 0,60 / 0,24 | 0,76 / 0,40 | 0,2744 | 0,1625 |
| W | 0,76 / 0,48 | 0,87 / 0,68 | 0,2131 | 0,1194 |
| Wc | 0,84 / 0,66 | 0,92 / 0,82 | 0,1261 | 0,0679 |

Đây là xác suất **giả định**, không ước lượng từ C10–C14. Dưới giả thuyết không, thay mọi q bằng 1,08p. Khi tư vấn ngẫu nhiên một nửa, tỷ lệ biên là (p+q)/2 nên θ bằng 0 dưới giả thuyết không dù cả hai nhánh có thể trúng nhiều hơn tự chơi.

Cộng vào xác suất từng lượt 0,028 lần dấu ngẫu nhiên chung cho một người, 0,024 lần dấu chung cho một họ thế và 0,016 lần dấu riêng của họ thế khi được tư vấn. Các dấu độc lập, nhận ±1 đồng xác suất. Hiệu ứng có kỳ vọng 0, bảo toàn trung bình biên và không đẩy xác suất ngoài [0,1]. Dùng cùng biến đều cho M₁₀, E, W để bảo toàn thứ tự trong mô hình giả lập. C và Wc dùng hai biến đều khác. Giả định này đơn giản hóa phụ thuộc thực giữa nước và danh sách. Phân tầng khó dễ coi như biết đúng. Hiệu ứng của góc và đồng hồ được gộp vào tỷ lệ biên. Mô phỏng giả sử đã có B đủ trước khi xét thiếu do từng lượt hoặc ngoài danh sách. Vì vậy công suất không bao gồm việc mất nguyên họ thế như F/T ở C13. Cần đo lại các tham số đó ở thử nghiệm tự nguyện.

### Thiếu ngẫu nhiên 10% mỗi lượt

| K | Người / họ thế | Công suất C đủ / gián đoạn | Bác bỏ nhầm ≥1/10 dưới θ = 0 | Khoảng 95% Monte Carlo cho tỷ lệ nhầm |
|---|---:|---:|---:|---:|
| 24 | 216 / 192 | 14,95% / 3,73% | 150/4.000 | 3,18–4,39% |
| 48 | 432 / 384 | 39,85% / 9,85% | 145/4.000 | 3,07–4,25% |
| 96 | 864 / 768 | 77,30% / 23,13% | 163/4.000 | 3,48–4,74% |
| 192 | 1.728 / 1.536 | 98,53% / 52,23% | 176/4.000 | 3,79–5,08% |

Tại K = 96, công suất cho M₁₀, E, W, Wc lần lượt bằng 69,98%, 85,83%, 98,48%, 92,05% khi tư vấn đủ và 20,05%, 28,80%, 46,03%, 26,03% khi gián đoạn. Khoảng nhị thức chính xác 95% của công suất C tại K = 96 là [75,97%, 78,59%] và [21,83%, 24,46%]. Khoảng Monte Carlo chỉ lượng hóa sai số do số lần mô phỏng, không bao gồm sai số chọn giả định. Mức nhầm gần 5% trong vài kịch bản không chứng minh kiểm soát đồng đều với mọi phân bố.

### Phản ví dụ khi thiếu ngoài danh sách

Giữ xác suất thiếu ngẫu nhiên 10%. Trong phần còn lại chỉ cho phép thiếu thêm E, W khi trượt M₁₀. Xác suất thiếu thêm là 0,80 nếu có tư vấn, gặp thế khó và trượt W, còn lại là 0,10. Đây là kịch bản gây sai lệch có chủ đích. E và W tuân M₁₀ ≤ E ≤ W trong mô phỏng nên việc ẩn này tương thích với mọi lần trùng Top 1 đều đã biết giá trị.

Chứng minh mức lệch dưới θ = 0. Đặt m, t, w là tỷ lệ tự chơi của M₁₀, sự kiện đang xét E hoặc W, và W trong một tầng. Gọi a là xác suất tư vấn và r = 1 + 0,08a. Bỏ thừa số thiếu ngẫu nhiên chung. Trong các lần trúng t, chỉ phần ngoài m có thể bị ẩn với xác suất 0,10. Mẫu số mất thêm 0,70 lần xác suất tư vấn và trượt W ở tầng khó. Do đó

    t_quan_sát = r(0,9t + 0,1m) / [0,9 + 0,1mr − 0,7a · 1{khó} · (1−1,08w)].

Thay số cho θ quan sát **+0,45825** ở nhánh đủ và **+0,20362** ở nhánh gián đoạn dù θ thật bằng 0. Ở 24 khối, 3.973/4.000 thí nghiệm bác bỏ nhầm ít nhất một giả thuyết cho dân số đầy đủ, khoảng Monte Carlo 95% [99,02%, 99,55%]. Ở 48, 96 và 192 khối con số này là 4.000/4.000 mỗi cỡ. Tăng mẫu làm ước lượng sai mục tiêu chính xác hơn.

Kiểm tra thêm biên phân bố tự do bằng ℓ = số trúng đã biết chia tổng lượt và u = ℓ + tỷ lệ thiếu cho từng ô. Chỉ khi ℓ(hỗ trợ,khó)ℓ(tự chơi,dễ) > u(tự chơi,khó)u(hỗ trợ,dễ) thì dấu dương được giữ trong mọi cách điền thiếu cho sự kiện đó. Đây là kiểm tra dấu mẫu, chưa tính sai số lấy mẫu. Ở 192 khối, ngay trong kịch bản thay thế thiếu ngẫu nhiên 10%, **0/4.000** lần vừa có ý nghĩa vừa giữ dấu xấu nhất cho C đủ. Kết luận công suất cao phụ thuộc nghiêm ngặt vào giả định thiếu.

### Đúng mức tối thiểu dự kiến và khả năng lặp lại

Phân tích bổ sung sau khi xem mô phỏng đầu, khóa riêng seed 151730 và 151731. Đổi q_khó của C từ 0,40 về 0,39 để θ đủ đúng ln(1,25). Giữ các tham số khác. Không dùng để chọn cỡ mẫu sau khi thu thập.

| Thiếu | Khối | Công suất C đủ | Công suất C gián đoạn | Vừa bác bỏ vừa giữ dấu ở biên xấu nhất, đủ / gián đoạn |
|---|---:|---:|---:|---:|
| 10% | 96 | 66,18% | 18,30% | 0 / 0 trên 4.000 |
| 10% | 192 | 95,55% | 41,40% | 0 / 0 trên 4.000 |
| 10% | 384 | 99,98% | 78,70% | 0 / 0 trên 4.000 |
| 1% | 192 | 97,03% | 46,80% | 3.881 / 1.872 trên 4.000 |

Tại 192 khối và thiếu 10%, các khoảng 95% cho hai công suất là [94,86%, 96,17%] và [39,87%, 42,94%]. Với hai đợt độc lập cùng luật và xác suất thành công π, xác suất cả hai thành công là π², xấp xỉ 91,30% và 17,14%. Ngay 384 khối cho nhánh gián đoạn chỉ đạt 78,70% [77,40%, 79,96%] trong kịch bản này. Đây không phải chỉ tiêu tuyển. Cần giảm mất dữ liệu, định lượng sai số phân loại khó và kiểm tra lại công suất theo hiệu ứng nhỏ nhất của từng sự kiện trước khi chốt một cỡ mẫu.

## Tái lập

```bash
cd "$HOME/accuracy-c15"
bash reproduce.sh
```

Python 3.14.4, NumPy 2.5.3, SciPy 1.18.1. SHA-256 manifest chính `48cf8a299d258f740b4344ae932160af627f265559f13f26291088ffb8bc5d47`, bổ sung `032359f60eda8883a755c28f096e45c748d1da56df7f0e0089ec2a9c593d019e`. Đã chạy lại và so đầu ra, kiểm tra độc lập công thức sai số chuẩn và độ lệch do thiếu. Không dùng dữ liệu cá nhân trong mô phỏng.

## Bốn câu hỏi sau C12–C15

| Câu hỏi | Bằng chứng và giới hạn | Thử nghiệm có thể bác bỏ giả thuyết tiếp theo |
|---|---|---|
| Độ phức tạp ảnh hưởng Accuracy? | C13 có L khác nhau theo độ phủ. C14 không có hỗ trợ chung. C15 cho thấy thiếu có chọn lọc có thể tạo tương tác giả | Đánh giá L, trùng và bảo toàn giá trị trên người tự chơi khác với nhóm định độ khó, thử cả quan hệ phi tuyến |
| Chiến thuật và chiến lược có tách được? | F và T đều chỉ có một nước sống nhưng khác độ lộ đòn. Chưa xác nhận tính độc lập với kế hoạch chiến lược | Ghép các thế cùng áp lực chiến thuật, phân nhóm kế hoạch độc lập bởi người chấm không biết kết quả rồi kiểm tra độ nhất trí |
| Phân bố đánh giá thêm thông tin gì? | C13 có 43/73 lần đổi đầu giữa hai ngân sách MultiPV và 13/73 lần W khác Wc. Chưa đo lợi ích dự đoán trên người | So Brier và log loss ngoài mẫu với mô hình nền linh hoạt theo chênh lệch hai nước đầu, thêm đuôi, entropy, độ phủ lần lượt |
| Tương tác mẫu hình có ích ngoài engine? | C12 chứng minh tường có thể xóa cả phản thắng. Tập sống trên ô chung có thể tăng hoặc giảm. Chưa có bằng chứng dự báo tăng thêm | So mô hình chỉ đếm mẫu với mô hình thêm giao điểm, chặn chung và phản thắng, cùng ngân sách, cùng miền hỗ trợ, trên người và họ thế mới |

Không có kết quả nào ở đây xác nhận nhãn hỗ trợ ở người, hiệu chuẩn ngưỡng xử lý hoặc cho phép suy luận về một cá nhân.
