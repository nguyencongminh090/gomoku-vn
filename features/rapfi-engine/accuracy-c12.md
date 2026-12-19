# C12 · Tường có làm Rapfi đổi Top 1 nhiều hơn khi xoay bàn?

17/12/2026 · [Giao thức gốc](accuracy-research-handoff.md) · [C13](accuracy-c13.md) · [C14](accuracy-c14.md) · [C15](accuracy-c15.md)

**Chưa đo được hiệu ứng với cùng NNUE.** Tệp Rapfi của C11 tắt NNUE trên WALL. Với **bộ đánh giá cổ điển ở cả hai phía** trong thí nghiệm khả thi riêng, tỷ lệ đổi nước đầu là 32/160 ở mỗi phía. Chênh lệch 0 điểm phần trăm (đpt), khoảng tin cậy bảo thủ 95% [−10,94, +10,94] đpt, p một phía = 0,572232. Chưa có bằng chứng về mức tăng. Hai tỷ lệ mẫu bằng nhau vẫn cho phép khác biệt đáng kể trong phân bố sinh thế.

## Điều kiện để so sánh được

Đã kiểm tra các manifest [C10](accuracy-c10.md), [C11](accuracy-c11.md) và tính lại chữ ký 2.783 lượt, khớp `e749f68bb09791a86fa372654739ce81209a864b37e0b196630906a3d43303bc`. Dùng đúng tệp thực thi đã khóa, có cùng băm với bản lưu trước PERF-05. Tệp đang ở tên mặc định trong thư mục build của Rapfi có băm khác, không dùng thay thế.

Trên một lịch sử chạy thử riêng, cùng cấu hình mix9svq, cả hai tiến trình đều thông báo thiết lập evaluator. Chỉ bàn thường có tải trọng số Freestyle, xác nhận tải xong và dòng `Evaluator Eval[Black]` trong `TRACESEARCH`. WALL chỉ có đánh giá tĩnh. Kết quả này khớp với phần *Search without an evaluator* của `Rapfi/docs/protocol-wall.md` và nhánh đặt lại evaluator trong `Rapfi/search/searchthread.cpp`. Kiểm tra trực tiếp quan trọng vì mã nguồn hiện tại và bản thực thi đóng băng có thể khác nhau.

Gọi s(l,e) là tỷ lệ đổi theo bố cục l và bộ đánh giá e trên cùng phân bố lịch sử. Đặt K là cổ điển, N là NNUE, W là WALL và P là thường. Nếu để cấu hình tự chuyển, ta đo

    s(W,K) − s(P,N) = [s(W,K) − s(P,K)] + [s(P,K) − s(P,N)].

Ngay khi hạng đầu bằng 0, hạng sau vẫn có thể khác 0. Cả hai đều không xác định s(W,N). Ví dụ nếu s(P,N) = 0,2 thì đặt s(W,N) bằng 0 hoặc 1 đều phù hợp với những gì quan sát được ở ba ô còn lại. **Số cặp dùng chung NNUE bằng 0**, không có ước lượng hay p cho câu hỏi đó.

Sau kiểm tra này, trước khi tìm kiếm trên mẫu chính, khóa riêng đối chứng K/K. Trong bản sao cục bộ bỏ mục `model.evaluator`, giữ nguyên mô hình cổ điển, không đặt trọng số NNUE trong thư mục chạy K. Yêu cầu không có dòng tải NNUE lẫn đánh giá mạng ở cả hai phía. Dừng suy luận nếu sai chế độ, nước bất hợp lệ, trùng đơn vị hoặc khác chữ ký khi chạy lại. Không thay đổi engine, máy chủ hay cách chấm điểm. Mọi kết luận thực nghiệm dưới đây giới hạn ở K/K và bộ sinh cụ thể.

## Luật và đơn vị lấy mẫu

Đối chiếu [GameEngine](../../server/managers/GameEngine.js), [hằng số](../../server/engine/constants.js), [bộ sinh tường](../../server/generators/WallGenerator.js), [cấu hình](../../server/config.js) và [đối chứng P5](../../tools/accuracy-19.js). Chỉ Freestyle 19×19, không cổng, không nối biên, không đổi màu. Tường chặn đường, không phải quân, không tiêu lượt. Tọa độ từ 0 đến 18. Trên WALL, Đen đầu cách một tường đúng 1 theo chuẩn cực đại, kể cả đường chéo. Đen thứ hai cách Đen đầu ít nhất 4. GameEngine nhận vùng đi đầu từ bên gọi nên phải kiểm tra cả cách dựng vùng. Kiểm tra trực tiếp nước vào tường, ngoài vùng, kề chéo, khoảng cách 3 và 4, ô biên, đường sáu quân, tường ngắt đường và năm quân sát tường cho hai màu.

**Lấy mẫu trước kết quả.** Python Random(121719), duyệt ô theo x rồi y. Lấy ngẫu nhiên không hoàn lại ba ô trong [4,14]² ngoài vùng 3×3 trung tâm. Lấy lại cả bộ ba nếu có khoảng cách Chebyshev dưới 5. Các số 4 và 5 theo hằng số đang dùng. Chọn đều độ dài từ {11,12,19,20,27,28}. Chọn đều ô đi đầu trong hợp các lân cận hợp lệ. Ở lượt thứ ba chọn đều trong các ô hợp lệ. Ở mỗi lượt còn lại, xác suất 0,85 chọn đều một quân đã đặt rồi chọn đều ô hợp lệ cách nó tối đa 2. Nếu vùng đó rỗng hoặc ở nhánh 0,15, chọn đều trên toàn miền hợp lệ.

- Một cặp gồm một lịch sử và một bộ ba tường. Bỏ tường nhưng giữ từng quân, màu, thứ tự và bên đi. Loại cả cặp nếu một phía sai luật hoặc đã kết thúc. Nhận 160/162, hai lịch sử đã kết thúc. Số cặp theo sáu độ dài lần lượt là 18, 29, 24, 27, 36, 26.
- Xét khóa nhỏ nhất qua tám đối xứng D₄ trên luật, kích thước, lượt, hai tập quân và tập tường. Có 320 khóa khai cuộc năm quân và 320 khóa gốc phân biệt. Không phải loại trùng. Xoay mọi ô bằng (x,y) ↦ (18−y,x), đưa nước về bằng (u,v) ↦ (v,18−u).
- Phép loại dựa trên thuộc tính riêng của từng đề xuất. Với các đề xuất độc lập, xác suất mẫu nhận đầu tiên thuộc A là tổng theo số lần trượt trước đó, bằng P(A ∩ nhận)/P(nhận). Lập lại từ phần đuôi độc lập cho cùng luật lấy mẫu. Seed cố định tái tạo một hiện thực của giả định này. Nếu lọc liên mẫu hoặc lặp nhiều bố cục một lịch sử, chứng minh độc lập này không còn tự động đúng.

### Chứng minh tập nước sống qua bốn lượt

Gọi U là ô trống hợp lệ sau khai cuộc. Với mỗi màu, bỏ mọi đoạn dài năm chứa tường hay quân đối phương. Đoạn còn một lỗ cho một ô thắng, đoạn còn hai lỗ cho một cạnh giữa chúng. Gộp trùng theo ô và theo cạnh. Mọi đường thắng Freestyle mới đều chứa một đoạn năm qua quân vừa đặt, kể cả đường dài hơn năm. Gọi A, B là tập thắng ngay của bên đi và đối thủ. Nₐ, Nᵦ là tập láng giềng trong hai đồ thị.

Nước z thuộc A luôn sống. Nếu z ngoài A và B còn ô ngoài z, đối thủ thắng ngay. Nếu không, z bị loại khi và chỉ khi tồn tại x ∈ U khác z sao cho

    |Nᵦ(x) ∖ {z}| ≥ 2    và    (A ∪ Nₐ(z)) ∖ {x} = ∅.

Thật vậy, sau z, x, mọi thắng mới của đối thủ phải dùng x, và ở nước thứ ba bên đi thắng được đúng trên tập ở vế phải. Nếu tập đó rỗng, một nước phòng thủ chỉ chiếm được một đích. Hai đích phân biệt bảo đảm đối thủ thắng lượt bốn. Với nhiều nhất một đích, chặn đích ấy nếu có là đủ, vì thêm quân phòng thủ không thể sinh đường thắng cho đối thủ. Lập luận tính cả hết ô và chỉ xét chân trời bốn lượt. [Đối chiếu định nghĩa C10](accuracy-c10-theory.md#2-tactical-pressure-interactions-and-spatial-diversity).

Một bộ kiểm tra riêng chơi lại bằng GameEngine, thử từng ô bằng quét tia của trò chơi cho cả hai màu và đặt thử quân tấn công, tìm đích thứ hai trên các đường qua quân đó. Chỉ cần xét trong bán kính 4 với ít nhất ba quân cùng màu khác, theo tính chất đoạn năm. Đã khớp **12.968 lượt đặt, 434.224 phép thử ô/màu** ở 640 gốc kể cả xoay, và tập sống tại 320 gốc ban đầu. Tập tính lại sau xoay bằng ảnh của tập gốc. Thêm 16 đối chứng tách riêng gồm cả hai màu và hai bố cục, mỗi tổ hợp có thắng ngay, chặn ngay, phòng thủ tiềm ẩn và thế yên.

Ký hiệu I là có thắng ngay, F là không có thắng ngay và phải chặn một đích duy nhất với đúng một nước sống, T là không có thắng ngay hai phía với đúng một nước sống, Q là không có thắng ngay và mọi ô đều sống, O là phần còn lại. Các cặp thường → WALL gồm 101 Q→Q, 40 O→O, 10 I→I, 4 F→F, 3 O→Q, 1 I→Q và 1 O→F. Giữ cả năm cặp đổi loại. Trong năm cặp đó chỉ một cặp đổi Top 1 khi xoay, ở WALL.

**Phản ví dụ cho tính đơn điệu.** Sau khi bỏ chính các ô tường khỏi miền so sánh, 152 tập sống không đổi, 5 tập tăng nghiêm ngặt và 3 tập giảm nghiêm ngặt. Kiểm tra hậu nghiệm cho cả ba trường hợp giảm tìm được một đòn x tạo ít nhất hai đích mà mọi phản thắng lượt ba sau z, x trên bàn thường đều nằm ở ô nay thành tường. Chặn đường có thể xóa chính cơ hội phản công. Số ô chơi được luôn giảm không suy ra chiều biến đổi của tập sống trên các ô chung.

## Kiểm định đã khóa

Đặt S bằng 1 nếu Top 1 đổi sau khi đưa tọa độ về, 0 nếu giữ. Δ = E[S_W − S_P]. Kiểm định một phía H₀ là Δ ≤ 0, H₁ là Δ > 0, α = 0,05. Mỗi cặp đóng góp đúng một hiệu. Số lần chạy lại dùng để kiểm tra tái lập, không cộng vào n. Gọi π₊, π₋ là xác suất chỉ W đổi, chỉ P đổi, q = π₊ + π₋. Khi q > 0, Δ = π₊ − π₋ và xác suất dấu dương trong cặp bất đồng là (1 + Δ/q)/2. Dưới H₀ nó tối đa 1/2. Có thể ghép các dấu bằng cùng biến đều để thấy xác suất đuôi tăng theo tham số.

Với b, c là số quan sát hai loại, D = b+c, điều kiện theo D cho b phân bố nhị thức. Dùng [McNemar chính xác có điều kiện](https://pmc.ncbi.nlm.nih.gov/articles/PMC3716987/) với p = 2⁻ᴰ Σ từ j=b đến D của C(D,j), quy ước p = 1 khi D = 0. Gọi k(d) là b nhỏ nhất có đuôi ≤ 0,05, dùng d+1 nếu không có. Công suất vô điều kiện từ định luật xác suất toàn phần là

    Σ từ d=0 đến n P[Bin(n,q)=d] · P[Bin(d,(1+Δ/q)/2) ≥ k(d)].

Chọn n = 160 cho mức tăng có ý nghĩa thiết kế 0,15 và q giả định 0,50. Công suất 0,8311. Với Δ = 0,10 chỉ còn 0,5143 và tại Δ = 0 là 0,0392. Không điều chỉnh n theo q quan sát, không dừng sớm theo p. Đây là giả định lập kế hoạch.

Mỗi số b, c riêng có biên nhị thức với n lần thử. Đảo hai đuôi nhị thức để được [khoảng Clopper–Pearson](https://www.itl.nist.gov/div898/software/dataplot/refman2/auxillar/exacbino.htm) mức 97,5% từng biên, mỗi đuôi 0,0125. Xác suất ít nhất một khoảng trượt tối đa 0,05 dù b, c phụ thuộc. Trừ hai khoảng theo [L₊ − U₋, U₊ − L₋] cho khoảng ít nhất 95% của Δ. Đây là khoảng hai phía bảo thủ, không phải phép đảo trực tiếp kiểm định một phía.

Nếu thiếu m cặp, mỗi hiệu chưa biết trong [−1,1] cho biên mẫu [(b−c−m)/(n+m), (b−c+m)/(n+m)] với n cặp đủ. Không ước lượng từ phần đủ khi n = 0. Nếu m > 0, chỉ mô tả phần đủ khi không có căn cứ về cơ chế thiếu. Biên mẫu khác với khoảng bất định do lấy mẫu.

| Bàn thường ↓ / WALL → | Giữ | Đổi | Tổng |
|---|---:|---:|---:|
| Giữ | 113 | 15 | 128 |
| Đổi | 15 | 17 | 32 |
| Tổng | 128 | 32 | 160 |

Đủ 160/160. D = 30, b = 15, p = 0,572232. Với D chẵn, đuôi gồm cả điểm giữa nên p lớn hơn 0,5. Riêng 101 cặp Q→Q có 12 bất đồng mỗi chiều. So theo tọa độ **cuối** thay cho vòng hoàn chỉnh có 15 chỉ WALL và 13 chỉ thường. Phân tích này chỉ để kiểm tra độ nhạy.

## Ngân sách, độ phủ và sai số tham chiếu

Một tiến trình mới mỗi lượt tìm, một luồng, tối đa bốn tiến trình cùng lúc, RULE 0, STRENGTH 100, STYLE 0, SHOW_DETAIL 2. Gửi lại toàn bộ tường dưới dạng `x,y,3` trong `YXBOARD`. Mã 1 là quân bên sắp đi, 2 là đối phương. Đối chiếu toàn bàn, số lượt và bên đi qua `TRACEBOARD`, kiểm tra `TRACESEARCH`, mọi nước đầu PV và tọa độ cuối. Chọn độ sâu lớn nhất đủ các chỉ số PV với nước đầu khác nhau, sắp theo WINRATE giảm rồi chỉ số PV tăng. Không bù node. Không suy ra tính đúng của toàn bộ PV hoặc độ mạnh khi chơi.

C và R là single-PV 60k gốc và xoay. P là single-PV 20k gốc. A, B, Z lần lượt là MultiPV 10 ở 20k gốc, 60k gốc và 60k xoay. Các phép đo phụ dưới đây không thêm kiểm định.

| Chỉ số | Thường | WALL |
|---|---:|---:|
| C đổi so với P | 18/160 | 14/160 |
| C khác tọa độ cuối, R khác tọa độ cuối | 3, 4 | 5, 4 |
| Độ sâu trung vị C, R, B đủ | 26, 26, 10 | 22,5, 22,5, 9 |
| Tổng TOTALNODES ở vòng đủ cuối C, R | 3.755.287, 3.531.360 | 3.856.736, 3.804.423 |
| C có mate, C ở 0 hoặc 100% | 124, 124 | 114, 114 |
| B đủ, B ngắn | 77, 83 | 80, 80 |
| B đủ có mate, ở đầu mút, có vòng sâu hơn dở dang | 39, 39, 66 | 43, 43, 75 |
| A→B, B→Z, C→B đổi trên các lượt đủ tương ứng | 32, 29, 34 trên 77 | 39, 30, 42 trên 80 |
| P trúng B đầu, bằng EVAL kể cả trúng, trong 2 đpt | 41/77, 44/76, 58/76 | 38/80, 46/79, 62/79 |
| P ngoài B đủ | 1/77 | 1/80 |

TOTALNODES là bộ đếm lúc báo vòng, không bao gồm mọi công việc sau đó. Với C, 149 và 150 lượt có thông báo node cuối, các lượt thắng ngay còn lại thiếu trường này. Giả sử K được cắt xuống theo nghìn như `nodesText` trong mã cục bộ, tổng riêng các lượt có thông báo nằm trong [4.772.066, 4.851.086] và [5.256.330, 5.342.443]. Không khẳng định cùng thời gian hay số node thực. Có 77 cặp đủ để so đổi B→Z, 13 chỉ WALL, 14 chỉ thường. Với 83 cặp thiếu, biên toàn mẫu [−52,5, +51,25] đpt. Toàn bộ F đều thiếu B đủ ở cả hai phía. Nước ngoài danh sách trượt trùng chính xác, giá trị chưa biết. Không diễn giải mate do máy báo thành chứng minh.

## Tái lập cục bộ

Python 3.14.4, SciPy 1.18.1, NumPy 2.5.3, Node 22.22.1, Rapfi 0.43.02 clang++ 21.1.8 AVX512 VNNI. Các băm SHA-256 sau nhận diện đầu vào. Manifest có trước các lượt tìm chính, không có dấu thời gian bên ngoài.

| Tệp | SHA-256 |
|---|---|
| Nhị phân | `ec8b5e8ed6b44365f30999dd2f2516f352b188d99023bf7fb7906fdfef449917` |
| Cấu hình C11 | `070e99bb79cddc5d72f8ef506ba9fe0a377f3641911f494494f1d74cb2b95c2b` |
| Trọng số Freestyle | `6bc0d1b0ff8e1d857f7f412923cd458f38f1a435087c91ae71fec3676c23ef62` |
| Cấu hình K | `202b024be8c09e700adc10b9e5175d54b1f196071fcc9e40c3e085f62edecde8` |
| Mô hình cổ điển | `43df37edecf24ec434b9b966775bf43aba135e1ae3f69bf0a1b5aed169ee4713` |
| Manifest giao thức C12 | `a757452cee8c2d1cc42e7b961829196ef0e8af72f200e43929b6d49434e8b320` |

```bash
cd "$HOME/accuracy-c12"
bash reproduce.sh
bash reproduce.sh fresh
```

Lệnh đầu kiểm tra băm, chạy lại đối chứng, sinh lại và so từng thế, kiểm tra luật và phân tích bản ghi. Lệnh sau tính lại cả mẫu bằng tiến trình mới trong thư mục riêng. Hai đợt 1.920 lượt mỗi đợt cùng chữ ký `96831054a0d4c6a0deae6fe39c0ae5c48600cc1150e32505c0cf0ec41a14d849`. Băm tên bản ghi theo thứ tự, các dòng INFO trừ SPEED và TOTALTIME, cùng tọa độ cuối. Đã so cả báo cáo tổng hợp. Mã và bản ghi chỉ có trong không gian riêng. Không dùng P5 làm mẫu xác nhận.

**Phạm vi dùng tiếp.** Có thể dùng bộ kiểm tra luật cho các tiền tố đúng điều kiện trên và dùng bàn thường NNUE trong [C13](accuracy-c13.md). WALL cổ điển chỉ là đối chứng khả thi. Chưa chứng minh tương thích NNUE, hiệu chuẩn winrate, tính tương đương với WASM hay khả năng đo hỗ trợ ở người chơi.
