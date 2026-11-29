# STATUS — Tool check share FB

## 1. Trạng thái các Phase
- Phase 0 — Thử nghiệm nhận diện người share: **Đã xong phần code + test giả lập** (15 biến thể + ca 2.000 share); kiểm trên FB thật gộp vào Phase 3.
- Phase 1 — Trang điểm danh: **Đã xong** (QA PASS AC; nợ dòng `# Quét lúc…` bị Excel/Sheets bọc ngoặc đã trả ở Phase 3).
- Phase 2 — Nút quét share: **Đã gộp vào Phase 3** (chủ dự án chốt hướng B — extension).
- Phase 3 — Extension + nút Check + phát hành GitHub Pages: **Code & QA tự động đã PASS AC** (Chrome, Edge, GitHub Pages live); **chờ chủ tool & người mới chạy nghiệm thu FB thật** để bổ sung số liệu AC1/AC2/AC4/AC7.
- Phase 4 — Check tag bạn bè: **Chưa làm** (đợt sau).

## 2. Stack & Lệnh chạy
- HTML/CSS/JS thuần + Chrome Extension Manifest V3; không thư viện ngoài, không npm install, không server/analytics.
- Link cố định (GitHub Pages, nhánh `gh-pages`): `https://yazfboy.github.io/Tool-check-Share-FB/` (hướng dẫn cài: `/huong-dan-cai-dat.html`, gói tải: `/extension/quet-share-extension.zip`).
- Chạy local: mở qua HTTP server nội bộ `http://localhost` / `http://127.0.0.1` (để nối extension), hoặc mở `index.html` qua `file://` (chế độ dán tay).
- Đóng gói / kiểm gói zip extension: `node extension/pack.mjs` (kiểm khớp nguồn: `node extension/pack.mjs --check`).
- Unit test (Node >= 22): `node --test tests/core.test.js tests/ac1.test.js tests/extension.test.js` (47 test); Phase 0: `node --test "bookmarklet/test/*.test.mjs"` (11 test).
- E2E trình duyệt thật (CDP headless trên Chrome/Edge/Cốc Cốc): hồi quy Phase 1 `node tests/e2e-trinh-duyet.js`; nạp extension MV3 thật Phase 3 `node tests/e2e-extension.js`.
- Sinh dữ liệu AC1: `node tests/tao-du-lieu-ac1.js`; server FB giả lập: `node bookmarklet/test/serve.mjs`; build bookmarklet: `node bookmarklet/build.mjs`.

## 3. Bản đồ file/thư mục chính
- `PLAN.md`, `STATUS.md` — kế hoạch v2 (hướng B) và ảnh chụp trạng thái toàn dự án.
- `index.html`, `css/diem-danh.css`, `js/core.js`, `js/app.js`, `js/sample-data.js` — web điểm danh (ô hội viên, ô link bài + Check/Huỷ, phát hiện extension, 7 báo lỗi tiếng Việt, 5 nhóm kết quả, xuất TSV).
- `huong-dan-cai-dat.html`, `css/huong-dan.css`, `js/huong-dan.js` — trang hướng dẫn cài extension có hình minh hoạ SVG cho Chrome, Edge, Cốc Cốc.
- `extension/` — tiện ích MV3 (`manifest.json`, `background.js`, `bridge.js`, `fb-scan.js`, `icons/`, `pack.mjs`, `quet-share-extension.zip`).
- `docs/` — `dinh-dang-du-lieu-share.md` (chuẩn TSV người share), `huong-dan-nghiem-thu-fb-that.md` (quy trình & phiếu nghiệm thu FB thật).
- `tests/` — unit test (`core.test.js`, `ac1.test.js`, `extension.test.js`), E2E CDP (`e2e-trinh-duyet.js`, `e2e-extension.js`), bộ dữ liệu `tests/data/`.
- `bookmarklet/` — mã nhận diện Phase 0 (`quet-share.js`, `build.mjs`, `cai-dat.html`) và trang FB giả lập `bookmarklet/test/`; `collector.js` bản nháp cũ.

## 4. Thư viện & Quyết định kỹ thuật quan trọng
- Không thư viện ngoài; CSP chặt `default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'none'`; chỉ lưu danh sách hội viên vào `localStorage` (`diem-danh-share:hoi-vien:v1`).
- Quyền extension tối thiểu: `permissions: ["scripting"]`, `host_permissions` chỉ `https://*.facebook.com/*`, `https://yazfboy.github.io/Tool-check-Share-FB/*`, `http://localhost/*`, `http://127.0.0.1/*` (không `tabs`, `cookies`, `file:///*`, `externally_connectable`).
- Giao tiếp Web ↔ Extension: `bridge.js` (top-frame, kiểm đường dẫn + `meta[name="diem-danh-app"]`) nối `window.postMessage` với `background.js`; `background.js` kiểm tra kép `sender.url`, tự nhúng `bridge.js` khi mới cài (`onInstalled`), mở cửa sổ popup FB, chỉ tiêm `fb-scan.js` vào tab vừa mở và tự đóng tab khi xong/lỗi/huỷ.
- Quét & nhận diện (`fb-scan.js`): không `innerHTML`/`eval`/mạng/cookie; kiểm đăng nhập & khả dụng, chỉ bấm nút số `… lượt chia sẻ` để mở khung; đối chiếu `list` + `article` theo avatar đầu tiên, trích ID từ `/Slug-<id>`, loại tác giả gốc/comment/mention, tự chuyển `step` khi danh sách ảo hoá, trễ cuộn ngẫu nhiên 1–2,2s.
- Đối chiếu & xuất (`js/core.js`): khoá `id:<số>` / `u:<username>`; `X` = chỉ khớp link, khớp tên 1-1 khác loại khoá tách riêng `+K cần kiểm tra`; dòng `# Quét lúc…` đọc từ ô đã gỡ ngoặc của `parseTable`; kết quả quét gán vào `#shares.value` rồi phát sự kiện `input`; xuất TSV escape `= + - @` bằng `'`.

## 5. Mock tạm / Nợ kỹ thuật / Điểm lệch PLAN.md
- Nghiệm thu trên Facebook thật (chờ chủ tool chạy theo `docs/huong-dan-nghiem-thu-fb-that.md`): AC1/AC2 trên bài thật, AC4 người mới tự cài + Cốc Cốc (máy dev/QA chưa cài Cốc Cốc), AC7 bài nhiều share nhất (số người tool thấy / số lượt share FB báo / thời gian quét: *chờ điền*).
- Điểm lệch `PLAN.md` đã chốt với chủ dự án: bấm `Huỷ` đóng tab FB và đưa web về trạng thái chờ, bỏ phần quét dở (theo AC3 thay vì giữ phần đã quét ở `PLAN.md` dòng 55).
- Nợ `[NGOÀI AC]` Phase 3: (1) lượt share ẩn danh dùng icon `<svg>` nhỏ 24–27px (không link, không `<image>`/`<circle>`) bị xếp sau avatar ≥28px của bài đính kèm trong `firstAvatarImage`; (2) biến thể khung chia sẻ có nút *"Xem thêm"* (`seemore`) không tự bấm (đúng quy tắc an toàn) nhưng chưa hiện cảnh báo riêng trên web.
- Nợ `[NGOÀI AC]` Phase 0/1 giữ nguyên: (1) dán bảng có ô tên gắn hyperlink ngoài FB xen dòng FB báo *"Không có link"* thay vì *"Không phải link Facebook"* (vẫn loại khỏi `Y`); (2) lệch tập ký tự username (`-`/`_`/2 ký tự) giữa bộ quét và `core.js`; (3) `collector.js` chưa xoá (chờ chủ dự án).
