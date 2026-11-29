# STATUS — Tool check share FB

## 1. Trạng thái các Phase
- Phase 0 — Chạy thử bookmarklet trên Facebook thật: **Đang làm** (phiên riêng, thư mục `bookmarklet/`, chưa commit). Phiên Phase 0 tự gộp phần của mình vào file này.
- Phase 1 — Trang điểm danh: **Đã xong** (QA PASS AC 2 lượt; Cốc Cốc chưa kiểm vì máy chưa cài).
- Phase 2 — Nút "Quét share" hoàn chỉnh: Chưa làm.
- Phase 3 — Phát hành cho team: Chưa làm.
- Phase 4 — Check tag bạn bè: Chưa làm (đợt sau).

## 2. Stack & Lệnh chạy
- HTML/CSS/JS thuần, không thư viện, không build, không server, không npm install.
- Chạy: mở thẳng `index.html` (file://) bằng Chrome / Edge / Cốc Cốc.
- Test logic + AC1: `node --test tests/core.test.js tests/ac1.test.js` (Node >= 22; `node --test tests/` lỗi trên Node 24).
- Test trình duyệt thật (CDP, headless, hồ sơ tạm): `node tests/e2e-trinh-duyet.js`; đường dẫn khác thì đặt CHROME_PATH / EDGE_PATH / COCCOC_PATH, chụp màn hình thì đặt SHOT_DIR.
- Tạo lại dữ liệu AC1: `node tests/tao-du-lieu-ac1.js` (ra `tests/data/`; đáp án 420/950).

## 3. Bản đồ file/thư mục chính
- `PLAN.md` — kế hoạch (mục 2: quy tắc khớp hội viên).
- `collector.js` — script quét bản nháp (tham khảo, chưa chạy trên FB thật).
- `index.html` — trang điểm danh (CSP chặn mạng; nạp core.js → sample-data.js → app.js).
- `js/core.js` — `DiemDanhCore` (UMD, chạy cả trình duyệt lẫn Node): chuẩn hoá link, đọc bảng dán, `parseMembers`, `parseShares`, `compare`, `toTSV`.
- `js/app.js` — giao diện: nhập/dán, lưu localStorage, hiện kết quả 5 nhóm, copy.
- `js/sample-data.js` — dữ liệu mẫu demo (`window.DIEM_DANH_MAU`, đáp án 9/14).
- `css/diem-danh.css` — giao diện "sổ điểm danh".
- `docs/dinh-dang-du-lieu-share.md` — định dạng dữ liệu người share đã chốt cho Phase 2.
- `tests/` — test logic, AC1, e2e trình duyệt, bộ sinh dữ liệu.
- `bookmarklet/` — của Phase 0.

## 4. Thư viện & Quyết định kỹ thuật quan trọng
- Không thư viện ngoài. Script dạng `<script>` thường (không module) để chạy được trên file://.
- Riêng tư: CSP `default-src 'none'; connect-src 'none'; img-src data:`…; không analytics; không đưa dữ liệu vào URL (nếu cần thì chỉ sau `#`).
- Lưu: chỉ danh sách hội viên, localStorage key `diem-danh-share:hoi-vien:v1`. Danh sách người share không lưu.
- Khoá người: `id:<số>` hoặc `u:<username thường>`. Gộp m./web./touch./fb.com, bỏ tham số, `/about`…, `/people/x/ID`, `/groups/x/user/ID`.
- Link lỗi (không tính Y): share/, bài viết, ảnh, video, story, nhóm, page, link chuyển hướng, không phải FB, không có link; dòng trùng link vào nhóm lỗi "Trùng link với dòng N".
- X = chỉ khớp link (chủ dự án chốt). Khớp theo tên hiện riêng "+K cần kiểm tra": tên bỏ dấu, không phân biệt hoa thường, đúng 1 hội viên ↔ 1 người share còn lại, khác loại khoá (id vs username).
- Định dạng dữ liệu người share (chốt): TSV UTF-8 `Tên<TAB>Link`; dòng thông tin quét = một ô bắt đầu bằng `#`, các mục cách nhau `|`: `Quét lúc …`, `N người`, `cách lấy: …`, `Facebook báo: <chuỗi>` (mới), link bài viết. Tên `(không rõ tên)` = không có tên. Chi tiết: `docs/dinh-dang-du-lieu-share.md`.
- Phase 2 đưa dữ liệu vào: gán `#shares.value` rồi phát sự kiện `input` (dùng chung bộ đọc `parseShares`).
- Dán bảng có hyperlink: đọc HTML clipboard bằng DOMParser (không tải gì), lấy href Facebook trong ô.
- Văn bản dán > 20.000 ký tự dùng `setRangeText` (execCommand quá chậm).
- Xuất TSV: ô bắt đầu bằng `= + - @` thêm `'`; Tab/xuống dòng trong ô đổi thành dấu cách.

## 5. Mock tạm / Nợ kỹ thuật / Điểm lệch PLAN.md
- Mock: danh sách người share đang dán tay (Phase 2 thay bằng nút "Quét share").
- `collector.js` chưa xuất mục `Facebook báo: …` (mới có trong dữ liệu mẫu và bộ AC1).
- AC7 Cốc Cốc chưa kiểm (máy dev và máy QA không cài); AC5 dán vào Excel/Sheets mới kiểm qua nội dung clipboard.
- Nợ [NGOÀI AC]: dòng `# Quét lúc…` bị Excel/Sheets bọc ngoặc kép (có `"` hoặc Alt+Enter) → mất thời điểm quét, `Facebook báo` dính dấu `"`. X/Y không sai. Chỗ sửa: `parseShares` lấy dòng thô thay vì ô đã gỡ ngoặc.
- Nợ [NGOÀI AC]: dán ô tên gắn hyperlink ngoài Facebook (vd zalo.me) → báo "Không có link" thay vì "Không phải link Facebook" kèm link. Vẫn không tính Y. Chỗ sửa: `cellText` trong `js/app.js` chỉ lấy href Facebook.
