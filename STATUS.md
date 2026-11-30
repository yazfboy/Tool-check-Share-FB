# STATUS — Tool check share FB

## 1. Trạng thái các Phase
- Phase 0 — Thử nghiệm nhận diện người share: **Đã xong** (15 biến thể + ca 2.000 share).
- Phase 1 — Trang điểm danh: **Đã xong** (QA PASS AC; nợ dòng `# Quét lúc…` bọc ngoặc đã trả ở Phase 3).
- Phase 2 — Nút quét share: **Đã gộp vào Phase 3** (hướng B — extension).
- Phase 3 — Extension + nút Check + GitHub Pages: **Đã xong** (nền v1.0.0, nâng cấp sang quét ẩn danh ở Phase 4).
- Phase 4 — Quét bằng cửa sổ ẩn danh (v1.1.0): **Đã xong** (QA PASS AC trên Chrome/Edge, GitHub Pages live `cec308f`, đã test thực tế đủ 3 bài Facebook thật).
- Phase 5 — Check tag bạn bè: **Chưa làm** (đợt sau).

## 2. Stack & Lệnh chạy
- HTML/CSS/JS thuần + Chrome Extension Manifest V3 (`v1.1.0`, `"incognito": "spanning"`); không thư viện ngoài, không npm install, không server/analytics.
- Link cố định (GitHub Pages, nhánh `gh-pages`): `https://yazfboy.github.io/Tool-check-Share-FB/` (hướng dẫn cài + bật ẩn danh: `/huong-dan-cai-dat.html`, gói tải: `/extension/quet-share-extension.zip`, 26.918 byte).
- Đóng gói / kiểm gói zip: `node extension/pack.mjs` / `node extension/pack.mjs --check`.
- Unit test (Node >= 22, 58 test): `node --test tests/core.test.js tests/ac1.test.js tests/extension.test.js` (47) và `node --test "bookmarklet/test/*.test.mjs"` (11).
- E2E trình duyệt thật (CDP Chrome/Edge/Cốc Cốc): Phase 4 `node tests/e2e-extension.js` (19 check/trình duyệt); hồi quy Phase 1 `node tests/e2e-trinh-duyet.js` (20 check/trình duyệt).
- Tiện ích khác: `node tests/tao-du-lieu-ac1.js`, `node bookmarklet/test/serve.mjs`, `node bookmarklet/build.mjs`.

## 3. Bản đồ file/thư mục chính
- `PLAN.md`, `STATUS.md` — kế hoạch v2 và ảnh chụp trạng thái toàn dự án.
- `index.html`, `css/diem-danh.css`, `js/core.js`, `js/app.js`, `js/sample-data.js` — web điểm danh (ô hội viên, ô link bài + Check/Huỷ, phát hiện extension & quyền ẩn danh, thông báo lỗi tiếng Việt, 5 nhóm kết quả, xuất TSV).
- `huong-dan-cai-dat.html`, `css/huong-dan.css`, `js/huong-dan.js` — trang hướng dẫn cài + bật chế độ ẩn danh có hình SVG cho Chrome, Edge, Cốc Cốc.
- `extension/` — MV3 `v1.1.0` (`manifest.json`, `background.js`, `bridge.js`, `fb-scan.js`, `icons/`, `pack.mjs`, `quet-share-extension.zip`).
- `docs/` — `dinh-dang-du-lieu-share.md`, `huong-dan-nghiem-thu-fb-that.md`.
- `tests/` — unit test (`core.test.js`, `ac1.test.js`, `extension.test.js`), E2E CDP (`e2e-trinh-duyet.js`, `e2e-extension.js`), `tests/data/`.
- `bookmarklet/` — mã nhận diện Phase 0 (`quet-share.js`, `build.mjs`, `cai-dat.html`) và FB giả lập `bookmarklet/test/`; `collector.js` bản nháp cũ.

## 4. Thư viện & Quyết định kỹ thuật quan trọng
- Không thư viện ngoài; CSP chặt `default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'none'`; chỉ lưu danh sách hội viên vào `localStorage` (`diem-danh-share:hoi-vien:v1`).
- Quyền extension tối thiểu: `permissions: ["scripting"]`, `incognito: "spanning"`, `host_permissions` chỉ `https://*.facebook.com/*`, `https://yazfboy.github.io/Tool-check-Share-FB/*`, `http://localhost/*`, `http://127.0.0.1/*` (không `tabs`/`cookies`/`file:///*`/`externally_connectable`).
- Luồng quét ẩn danh (`background.js`, `bridge.js`, `fb-scan.js`): kiểm `chrome.extension.isAllowedIncognitoAccess()`, chỉ mở `chrome.windows.create({ incognito: true })` (tuyệt đối không fallback tab thường); đóng sạch cửa sổ ẩn danh khi xong/huỷ/lỗi; nếu phiên ẩn danh đang đăng nhập sẵn FB thì dừng báo `INCOGNITO_LOGGED_IN`; `bridge.js` dùng `CustomEvent` gỡ bản cũ xuyên isolated world để bật ẩn danh xong bấm Check chạy ngay không cần F5; không đọc cookie/storage, không gọi mạng, không thao tác ghi FB.
- Nhận diện FB thật chế độ khách (`fb-scan.js`): tự đóng hộp thoại nhắc login khách (`✕`), `scrollIntoView` nút số lượt share trước khi bấm, hỗ trợ bài nhóm công khai `/groups/<id>/(posts|permalink)/<id>`, lọc bình luận `?comment_id=` và `[role="article"]` không có `profile_name`, nhận diện đủ thẻ bật Story 24h qua `[data-ad-rendering-role="profile_name"]`, bỏ qua thanh tua video/khung tải trong bình luận, nhích cuộn `1.6×clientHeight` kích hoạt `IntersectionObserver`, timeout mặc định 25 phút.
- Đối chiếu & xuất (`js/core.js`): khoá `id:<số>` / `u:<username>`; `X` = chỉ khớp link, khớp tên 1-1 khác loại khoá tách riêng `+K cần kiểm tra`; xuất TSV escape `= + - @` bằng `'`.
- Kết quả test FB thật Phase 4 (3 bài, quét bằng cửa sổ ẩn danh thật, 0 cửa sổ sót lại):
  - Bài 1 (`https://www.facebook.com/share/p/1HFgN1fX8x/`, bài nhóm công khai): tool thấy 4/4 người (07:56, FB báo `16 shares`) và 2/2 người (08:48, FB báo `17 shares`, `39,6s`; QA live GH Pages: `2` người, FB báo `18 shares`, `39,2s`) — khớp 100% với xem tay tab ẩn danh cùng thời điểm, web tính đúng `X/Y`.
  - Bài 2 — nhiều share nhất (`https://www.facebook.com/share/p/1VjGonL8dz/`, bài video): **tool thấy `179` người có link** (+ `33` tài khoản khóa link ghi ở `# Không lấy được link`), **Facebook báo `1K shares`**, **thời gian quét `6 phút 20 giây` (`380s`)**, không bị chặn đòi đăng nhập.
  - Bài 3 (`https://www.facebook.com/share/p/1ACcKcm7Pm/`, bài nhiều ảnh): tool thấy `2` người (`Unofficial MONO`, `Thanh Binh Pham`), Facebook báo `63 shares`, `53,3s`, khớp 100% xem tay tab ẩn danh, không lẫn bình luận `?comment_id=`.
  - Lỗi thực tế đã gặp và đã sửa khi test 3 bài: (1) chặn nhầm link nhóm công khai sau redirect `/share/p/` → cho phép `/groups/<id>/(posts|permalink)/<id>`; (2) hộp thoại nhắc login khách che nút số share ngoài viewport → tự đóng `✕` và `scrollIntoView`; (3) bình luận khách `role="article"` không `aria-label` làm lẫn người bình luận / rơi bộ đếm về 0 → lọc `?comment_id=` và yêu cầu `profile_name`; (4) trang/nick bật Story 24h không có `<a href>` quanh avatar (`M-TP Entertainment`/`M-TP Talent`) → gom thẻ theo `[data-ad-rendering-role="profile_name"]`; (5) thanh tua video/khung tải trong bình luận gây `TIMEOUT` giả sau khi đã gom đủ → lọc khỏi `isLoading()` và chỉ `TIMEOUT` khi 0 người; (6) `bridge.js` cũ còn sống sau khi bật ẩn danh → dùng `CustomEvent` gỡ xuyên isolated world.

## 5. Mock tạm / Nợ kỹ thuật / Điểm lệch PLAN.md
- Không có mock tạm trong mã sản phẩm; máy dev/QA chưa cài Cốc Cốc nên E2E tự động chỉ chạy trên Chrome 158 và Edge 158 (Cốc Cốc dùng nhân Chromium, đã có hướng dẫn hình ảnh riêng).
- Điểm lệch `PLAN.md` đã chốt với chủ dự án: (1) bấm `Huỷ` đóng cửa sổ ẩn danh và về trạng thái chờ, bỏ phần quét dở; (2) Phase 4 thay lỗi `NOT_LOGGED_IN` bằng `INCOGNITO_NOT_ALLOWED` / `INCOGNITO_LOGGED_IN`, bài không công khai đòi đăng nhập cứng báo `POST_UNAVAILABLE`.
- Nợ `[NGOÀI AC]` cộng dồn: (1) khung chia sẻ có nút *"Xem thêm"* (`seemore`) không tự bấm và chưa có cảnh báo riêng trên web; (2) dán bảng có hyperlink ngoài FB xen dòng FB báo *"Không có link"* thay vì *"Không phải link Facebook"* (vẫn loại khỏi `Y`); (3) lệch tập ký tự username (`-`/`_`/2 ký tự) giữa bộ quét và `core.js`; (4) `collector.js` chưa xoá (chờ chủ dự án).
