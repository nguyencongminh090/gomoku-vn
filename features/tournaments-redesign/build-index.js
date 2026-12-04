// Builds index.html (comparison page) from shots/measure.json + the direction table below.
// Usage: node features/tournaments-redesign/build-index.js   (run after shoot.js)
const fs = require('fs'), path = require('path');
const DIR = __dirname;
const M = JSON.parse(fs.readFileSync(path.join(DIR, 'shots/measure.json'), 'utf8'));
const py = (n) => { const r = M['m4-hanh-trinh'].find((x) => x.name === n); return r && r.primary ? Math.round(r.primary.bottom) : '?'; };
const A = JSON.parse(fs.readFileSync(path.join(DIR, 'audit/shots/measure.json'), 'utf8'));

const D = [
  { id: 'm1-so-cai', n: 'M1', t: 'Sổ cái', note: 'vstyle-minimalism-swiss', struct: 'Ledger',
    idea: 'Danh sách là một cuốn sổ: mỗi giải một dòng, cột có nhãn (thể thức, bắt đầu, thời gian, kỳ thủ), chia theo trạng thái thay cho tab.',
    why: 'Người chơi quay lại cần so sánh nhanh nhiều giải cùng loại; bảng có nhãn quét nhanh hơn thẻ.',
    risk: 'Dễ thành khô và giống Excel, như lời phàn nàn cũ về trang Xếp hạng; trên điện thoại một dòng chỉ chứa được 3 cột.',
    ax: ['Sổ, bảng có nhãn cột', 'Theo trạng thái giải', 'Cột vòng dạng sổ, phone một vòng có mũi tên', 'Vừa cao', 'Segmented tab trong trang chi tiết'] },
  { id: 'm2-the-moi', n: 'M2', t: 'Thẻ mời', note: 'vstyle-flat-material', struct: 'Stacked sections',
    idea: 'Mỗi giải là một tấm thiệp có khối ngày lớn; một giải nổi bật đứng đầu; trên điện thoại nút chính nằm trong thanh dính ngay trên thanh tab.',
    why: 'Thân thiện, dễ hiểu với người chơi phổ thông; nút chính luôn trong tầm ngón cái.',
    risk: 'Thẻ khó so sánh hơn danh sách (ghi chú bento/flat của NN/g); thanh dính chiếm khoảng 76px màn hình; nhánh vuốt ngang dễ bị bỏ sót.',
    ax: ['Lưới thẻ có khối ngày', 'Một giải nổi bật trước', 'Cột vuốt ngang có đường nối', 'Thấp', 'Chip lọc, tab gạch chân, thanh hành động dính'] },
  { id: 'm3-bang-dieu-khien', n: 'M3', t: 'Bảng điều khiển', note: 'vstyle-bento-modular', struct: 'Bento',
    idea: 'Trang là các ô khác loại: gợi ý đáng tham gia, trận kế tiếp, số trận trực tiếp. Chi tiết không có tab; ô Nhánh đấu là sơ đồ thu nhỏ, bấm để mở sheet đầy đủ.',
    why: 'Thấy mọi thứ quan trọng trong một màn; hợp với người theo dõi nhiều thứ cùng lúc.',
    risk: 'Mắt nhảy giữa các ô, thứ tự đọc kém rõ; ô cao bằng nhau tạo khoảng trống; nhánh đầy đủ cần thêm một lần bấm.',
    ax: ['Ô bento khác cỡ', 'Tổng quan, các ô ngang hàng', 'Sơ đồ thu nhỏ rồi mở sheet', 'Cao', 'Bấm ô mở sheet, không tab'] },
  { id: 'm4-hanh-trinh', n: 'M4', t: 'Hành trình', note: 'vstyle-handmade-organic (chỉ một nét mực SVG)', struct: 'Single column',
    idea: 'Lấy tôi làm trung tâm: trận hôm nay và nút Sẵn sàng ở đầu, rồi giải đã đăng ký, rồi lịch tìm giải theo ngày. Chi tiết là dòng thời gian đường đi của tôi.',
    why: 'Phần lớn là người chơi quay lại, việc chính của họ là trận kế tiếp và vị trí của mình; một cột đọc tốt nhất trên điện thoại.',
    risk: 'Khán giả và người mới thấy nhánh đầy đủ muộn (ẩn trong mục mở rộng); khi không có trận, đầu trang chỉ còn một dòng trống; nét vẽ tay chỉ là điểm nhấn, làm nhiều sẽ thành trang trí rẻ.',
    ax: ['Một cột đọc, dòng thời gian', 'Tôi trước, rồi khám phá', 'Đường đi của tôi, nhánh đầy đủ ẩn', 'Thấp', 'Cuộn một trang, chip neo, mục mở rộng'] },
  { id: 'm5-hai-ngan', n: 'M5', t: 'Hai ngăn', note: 'vpick-page-structure Sticky split trên vstyle-flat-material', struct: 'Sticky split',
    idea: 'Desktop: danh sách bên trái, chi tiết bên phải, không đổi trang. Trang đang đấu lấy cây nhánh có đường nối làm khung chính; điện thoại xem từng vòng.',
    why: 'Theo dõi nhánh tốt nhất; trên desktop đổi giải không mất ngữ cảnh.',
    risk: 'Điện thoại mất lợi thế hai ngăn và quay về danh sách thường; cây nhánh lớn (64 người) cần thu phóng, chưa vẽ.',
    ax: ['Hai ngăn master-detail', 'Theo quan hệ với tôi, chi tiết bên cạnh', 'Cây đầy đủ có đường nối, phone từng vòng', 'Vừa', 'Chọn trong ngăn trái, segmented nhánh'] },
];
const AX = ['Bố cục', 'Thứ bậc thông tin', 'Nhánh và bảng xếp hạng', 'Mật độ', 'Điều hướng'];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const row = (id, name) => (M[id] || []).find((r) => r.name === `${id}-${name}`);
const SCR = [['list', 'Danh sách'], ['reg', 'Chi tiết, chưa đăng ký'], ['live', 'Chi tiết, đang đấu']];
const ok = (b) => b ? '<span class="ok">Đạt</span>' : '<span class="bad">Không</span>';

function measureTable(id) {
  const lines = [];
  for (const [s, label] of SCR) for (const w of [375, 1440]) {
    const d = row(id, `${s}-dark-${w}`), l = row(id, `${s}-light-${w}`), n360 = row(id, `${s}-dark-360`);
    if (!d) continue;
    const p = d.primary || {};
    lines.push(`<tr><td>${label}</td><td class="num">${w}</td><td>${esc(p.text || 'không có')}</td><td class="num">${p.top ?? ''} đến ${p.bottom ?? ''}</td><td>${ok(p.inFirstScreen)}</td>
      <td class="num">${p.w || ''}×${p.h || ''}</td><td class="num">${d.minTarget}</td><td class="num">${d.smallTargets}</td>
      <td class="num">${d.minContrast} / ${l ? l.minContrast : ''}</td><td class="num">${d.contrastFailCount + (l ? l.contrastFailCount : 0)}</td>
      <td class="num">${p.fillVsBg ?? ''} / ${l && l.primary ? l.primary.fillVsBg : ''}</td><td class="num">${d.hscroll}${w === 375 && n360 ? ' / ' + n360.hscroll : ''}</td></tr>`);
  }
  return `<table class="mt"><thead><tr><th>Màn</th><th>Rộng</th><th>Hành động chính</th><th>Vị trí y (px)</th><th>Màn đầu</th><th>Cỡ nút</th><th>Vùng chạm nhỏ nhất</th><th>Số vùng chạm nhỏ</th><th>Tương phản chữ thấp nhất tối / sáng</th><th>Lỗi tương phản</th><th>Nền nút so với nền tối / sáng</th><th>Cuộn ngang 375 / 360</th></tr></thead><tbody>${lines.join('')}</tbody></table>`;
}
function axisMatrix() {
  const head = `<tr><th>Cặp</th>${AX.map((a) => `<th>${a}</th>`).join('')}<th>Số trục khác</th></tr>`;
  let body = '';
  for (let i = 0; i < D.length; i++) for (let j = i + 1; j < D.length; j++) {
    const diff = D[i].ax.map((v, k) => v !== D[j].ax[k]);
    body += `<tr><td>${D[i].n} và ${D[j].n}</td>${diff.map((x) => `<td>${x ? 'khác' : 'giống'}</td>`).join('')}<td class="num"><b>${diff.filter(Boolean).length}</b></td></tr>`;
  }
  return `<table class="mt"><thead><tr><th>Hướng</th>${AX.map((a) => `<th>${a}</th>`).join('')}</tr></thead><tbody>${D.map((d) => `<tr><td><b>${d.n}</b> ${d.t}</td>${d.ax.map((a) => `<td>${esc(a)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <h3>Từng cặp</h3><table class="mt"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}
const fig = (src, cap, cls = '') => `<figure class="${cls}"><a href="${src}"><img src="${src}" alt="${esc(cap)}" loading="lazy"></a><figcaption>${esc(cap)}</figcaption></figure>`;
function card(d) {
  const shots = SCR.map(([s, label]) => `<div class="pair">${fig(`shots/${d.id}-${s}-dark-375.png`, `${label}, 375 tối`, 'ph')}${fig(`shots/${d.id}-${s}-dark-1440.png`, `${label}, 1440 tối`, 'dt')}</div>`).join('');
  return `<section class="dir" id="${d.n}"><header><h2>${d.n} ${d.t}</h2><p class="note">Ghi chú phong cách: <code>${esc(d.note)}</code>, cấu trúc <code>${esc(d.struct)}</code></p></header>
    <dl class="why"><dt>Ý chính</dt><dd>${esc(d.idea)}</dd><dt>Vì sao hợp</dt><dd>${esc(d.why)}</dd><dt>Rủi ro chính</dt><dd>${esc(d.risk)}</dd></dl>
    <p class="links"><a href="mockups/${d.id}.html">Mở mockup</a><a href="mockups/${d.id}.html?mode=light">Bản sáng</a><a href="mockups/${d.id}.html?screen=reg&done=1">Đăng ký xong</a></p>
    ${shots}
    <details><summary>Bản sáng và trạng thái đăng ký xong</summary><div class="pair">${SCR.map(([s, label]) => fig(`shots/${d.id}-${s}-light-375.png`, `${label}, 375 sáng`, 'ph')).join('')}${fig(`shots/${d.id}-reg-done-dark-375.png`, 'Đăng ký xong, 375 tối', 'ph')}</div><div class="pair">${SCR.map(([s, label]) => fig(`shots/${d.id}-${s}-light-1440.png`, `${label}, 1440 sáng`, 'dt')).join('')}</div></details>
    <h3>Số đo</h3>${measureTable(d.id)}</section>`;
}
const auditRows = A.filter((r) => /dark-(375|1440)$/.test(r.name)).map((r) => `<tr><td>${r.name}</td><td>${r.primary.length ? esc(r.primary.map((p) => `${p.t} y=${p.y} cao ${p.h}px`).join(', ')) : 'không có nút chính'}</td><td class="num">${r.minBtnH}</td><td class="num">${r.docH}</td></tr>`).join('');

const html = `<!doctype html><html lang="vi" data-mode="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Giải đấu: 5 hướng thiết kế</title>
<link rel="stylesheet" href="../../client/vendor/fonts/nunito/style.css"><link rel="stylesheet" href="../../client/css/tokens.css">
<style>
body{margin:0;background:var(--c-bg);color:var(--c-ink);font:16px/1.5 Nunito,system-ui,sans-serif}
main{max-width:1500px;margin:0 auto;padding:clamp(16px,3vw,40px)}
h1{font-size:clamp(28px,1rem + 2vw,44px);margin:0 0 6px}h2{margin:0}h3{margin:24px 0 8px}
a{color:var(--c-brand-text);font-weight:800}
.muted{color:var(--c-ink-2)}
nav.toc{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 32px}nav.toc a{padding:8px 14px;border-radius:999px;background:var(--c-surface);text-decoration:none;color:var(--c-ink)}
.mt{width:100%;border-collapse:collapse;font-size:14px;margin:8px 0}.mt th,.mt td{padding:8px 10px;border-bottom:1px solid var(--c-border);text-align:left;vertical-align:top}.mt th{color:var(--c-ink-2);font-weight:800}
.num{font-variant-numeric:tabular-nums}
.ok{color:var(--c-brand-text);font-weight:900}.bad{color:var(--c-error);font-weight:900}
.wrap{overflow-x:auto}
.dir{margin:48px 0;padding-top:24px;border-top:2px solid var(--c-ink)}
.note{margin:4px 0 0;color:var(--c-ink-2)}code{font-size:14px}
.why{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 20px;max-width:1000px}.why dt{font-weight:800;color:var(--c-ink-2)}.why dd{margin:0}
.links{display:flex;flex-wrap:wrap;gap:16px}
.pair{display:flex;gap:16px;align-items:flex-start;margin:16px 0;overflow-x:auto}
figure{margin:0;flex:none}figure img{display:block;border-radius:10px;border:1px solid var(--c-border)}figcaption{font-size:13px;color:var(--c-ink-2);margin-top:4px}
figure.ph img{width:220px}figure.dt img{width:min(780px,70vw)}
.rec{padding:20px;border-radius:16px;background:var(--c-surface);max-width:1000px}
</style></head><body><main>
<h1>Giải đấu: 5 hướng thiết kế</h1>
<p class="muted">Mockup tĩnh, dữ liệu mẫu, cùng ba trạng thái cho cả năm hướng: danh sách, chi tiết khi chưa đăng ký (Thụy Sĩ), chi tiết khi đang đấu (loại kép 8 người, trận của bạn sắp tới). Ảnh chụp với giảm chuyển động. Brief nằm ở mục Tournaments trong <code>DESIGN.md</code>. Kiểm tra màn đầu tính cả thanh điều hướng 56px và thanh tab 64px trên điện thoại.</p>
<nav class="toc">${D.map((d) => `<a href="#${d.n}">${d.n} ${d.t}</a>`).join('')}<a href="#axes">So trục</a><a href="#audit">Màn hiện tại</a></nav>
<section class="rec"><h2>Đề xuất</h2><p>M4 Hành trình: người chơi phần lớn quay lại và việc chính của họ là trận kế tiếp. M4 đặt nút Sẵn sàng ở y=${py('m4-hanh-trinh-list-dark-375')} trên điện thoại, ngay màn đầu của danh sách. Khi hôm nay không có trận (người mới, giữa hai vòng), nút chính là Đăng ký đầu tiên ở y=${py('m4-hanh-trinh-list-nomatch-dark-375')}, vẫn trong màn đầu (xem ảnh <a href="shots/m4-hanh-trinh-list-nomatch-dark-375.png">không có trận</a>). Nếu chọn, lấy cây nhánh của M5 cho mục "Toàn bộ nhánh đấu" trên desktop để khán giả không bị thiệt. Đây là gợi ý, người chọn là bạn.</p></section>
${D.map(card).join('')}
<section class="dir" id="axes"><h2>So trục</h2><p class="muted">Yêu cầu: mỗi cặp khác nhau ít nhất hai trục. Số trục khác đếm theo nhãn; về thực chất, nhánh trên điện thoại của M1 và M5 cùng kiểu (một vòng và nút chuyển vòng), nhưng hai hướng vẫn khác nhau ở bố cục và điều hướng.</p><p class="muted">Cột nền nút: nút tông nhạt ở danh sách M1 và M5 chỉ đạt 1.2 đến 1.3 so với nền. Đây là nút dạng chữ: theo WCAG 1.4.11, khi nền nút không phải thứ duy nhất cho biết đó là nút, nhãn chữ (5.6 đến 6.8:1) mang tính nhận diện, nên không tính là lỗi. Nút chính tô đầy đều từ 3:1 trở lên.</p><div class="wrap">${axisMatrix()}</div></section>
<section class="dir" id="audit"><h2>Màn hiện tại (audit)</h2><p class="muted">Chi tiết trong <a href="audit/audit.md">audit/audit.md</a>.</p>
<div class="pair">${['list', 'detail-draft', 'detail-active'].map((s) => fig(`audit/shots/${s}-dark-375.png`, `${s} 375 tối`, 'ph')).join('')}</div>
<div class="pair">${['list', 'detail-active', 'detail-active-standings'].map((s) => fig(`audit/shots/${s}-light-1440.png`, `${s} 1440 sáng`, 'dt')).join('')}</div>
<div class="wrap"><table class="mt"><thead><tr><th>Ảnh</th><th>Nút filled đang thấy</th><th>Nút thấp nhất (px)</th><th>Chiều cao trang</th></tr></thead><tbody>${auditRows}</tbody></table></div></section>
</main></body></html>`;
fs.writeFileSync(path.join(DIR, 'index.html'), html);
console.log('index.html written', html.length);
