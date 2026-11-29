# STATUS — Tool check share FB

## 1. Trạng thái các Phase
- Phase 0 — Chạy thử bookmarklet trên Facebook thật: **Đang làm — code xong, CHƯA PASS AC.** Trên trang FB giả lập: 15 biến thể + ca biên đạt (2.000 share → 1.998/1.998, 150 s); QA vòng 2 FAIL 1 lỗi [TRONG AC] (≥2 lượt mà quá nửa không có link), đã sửa, chờ QA vòng 3. Chưa chạy trên Facebook thật ⇒ AC1/AC2/AC3/AC6 chưa có số liệu; **chưa kết luận giữ A hay chuyển B**.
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
- Phase 0 (Node >= 18 chỉ để build/test): sửa `bookmarklet/quet-share.js` xong chạy `node bookmarklet/build.mjs` (kiểm: `--check`); test `node --test "bookmarklet/test/*.test.mjs"` (11 test); FB giả lập `node bookmarklet/test/serve.mjs` → `http://127.0.0.1:5179/test/mock-facebook.html?variant=…` (đáp án: `__MOCK__.compare()`).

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
- `bookmarklet/quet-share.js` — nút quét (nguồn = bản dán Console); `build.mjs` → `quet-share.bookmarklet.txt` + nhúng vào `cai-dat.html` (trang cài nút + phiếu kết quả); `HUONG-DAN.md` — 5 bước cho chủ tool.
- `bookmarklet/test/` — unit test, `serve.mjs` + `mock-facebook.*` (FB giả lập có CSP + Trusted Types, nhiều biến thể).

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
- Bookmarklet: code tự chứa trong URL `javascript:` (không tải script ngoài); chỉ DOM API + style CSSOM trong Shadow DOM (không innerHTML/eval/<style>); chỉ cuộn, không bấm, không gửi mạng (có test tĩnh chặn).
- Nhận người share: 2 cách đối chiếu — "list" (nhóm anh em cùng khuôn có avatar) và "article" (role=article ngoài cùng, bỏ bình luận); người share = link gắn với avatar đầu tiên của lượt share, không có thì ghi "không lấy được link". Loại tác giả bài gốc nếu xác định được.
- Cuộn nhảy cuối danh sách, chờ ngẫu nhiên 1–2,2 s; tự chuyển cuộn từng đoạn nếu FB gỡ phần tử; tạm dừng khi tab ẩn; dừng khi 5 vòng không có gì mới.
- "Copy danh sách" theo đúng định dạng Phase 1 (có test đọc bằng `parseShares`).

## 5. Mock tạm / Nợ kỹ thuật / Điểm lệch PLAN.md
- Mock: danh sách người share đang dán tay (Phase 2 thay bằng nút "Quét share").
- `collector.js` chưa xuất mục `Facebook báo: …` (mới có trong dữ liệu mẫu và bộ AC1).
- AC7 Cốc Cốc chưa kiểm (máy dev và máy QA không cài); AC5 dán vào Excel/Sheets mới kiểm qua nội dung clipboard.
- Nợ [NGOÀI AC]: dòng `# Quét lúc…` bị Excel/Sheets bọc ngoặc kép (có `"` hoặc Alt+Enter) → mất thời điểm quét, `Facebook báo` dính dấu `"`. X/Y không sai. Chỗ sửa: `parseShares` lấy dòng thô thay vì ô đã gỡ ngoặc.
- Phase 0 — mock: cấu trúc khung "lượt chia sẻ" của FB thật CHƯA xác minh; mọi kiểm thử trên trang giả lập. Việc còn lại: QA vòng 3 + chủ tool chạy FB thật theo `bookmarklet/HUONG-DAN.md`, gửi phiếu kết quả (Chrome, Edge/Cốc Cốc nếu có) → ghi AC1/AC2/AC3/AC6 + kết luận A/B vào đây.
- Phase 0 nợ [NGOÀI AC] (chủ dự án chọn hoãn): (1) không loại được tác giả tự share / không đọc "Facebook báo" khi số share cuộn khuất hoặc có ≥2 bài trong màn hình; (2) tên bắt đầu bằng `#` mất dòng khi dán sang Phase 1, `=` thành công thức trong Excel; (3) Phase 0 nhận username có `-`/`_`/2 ký tự nhưng Phase 1 loại `not-profile`.
- `collector.js` đã được `bookmarklet/quet-share.js` thay thế; chưa xoá (chờ chủ dự án).
- Nợ [NGOÀI AC]: dán ô tên gắn hyperlink ngoài Facebook (vd zalo.me) → báo "Không có link" thay vì "Không phải link Facebook" kèm link. Vẫn không tính Y. Chỗ sửa: `cellText` trong `js/app.js` chỉ lấy href Facebook.
