# STATUS — Tool check share FB

## 1. Trạng thái các Phase
- Phase 0 — Thử nghiệm nhận diện người share: **Đã xong** (15 biến thể + ca 2.000 share).
- Phase 1 — Trang điểm danh: **Đã xong** (QA PASS AC; hồi quy Chrome/Edge 20/20 pass).
- Phase 2 — Nút quét share: **Đã gộp vào Phase 3** (hướng B — extension).
- Phase 3 — Extension + nút Check + GitHub Pages: **Đã xong** (giữ nguyên chế độ quét khung lượt chia sẻ).
- Phase 4 — Kiểm link share hội viên nộp (`v1.2.0`): **Đã xong** (QA PASS AC trên Chrome/Edge & bản live GH Pages `cd7e1b4`; hướng quét ẩn danh `v1.1.0` **đã dừng**, giữ nguyên code quét khung cũ).
- Phase 5 — Làm đẹp giao diện: **Chưa làm** (chờ chốt phạm vi).
- Phase 6 — Check tag bạn bè: **Chưa làm** (đợt sau).

## 2. Stack & Lệnh chạy
- HTML/CSS/JS thuần + Chrome Extension Manifest V3 (`v1.2.0`, `"incognito": "spanning"`); không thư viện ngoài, không `npm install`, không server/analytics.
- Link cố định (GitHub Pages, nhánh `gh-pages`): `https://yazfboy.github.io/Tool-check-Share-FB/` (hướng dẫn: `/huong-dan-cai-dat.html`, gói tải: `/extension/quet-share-extension.zip`, `36.390` byte, SHA-256 `a6dc1e53a3a02891a01fdc8c5f3149f6dfdd88d866911b7b5b617c4ab223eaf1`).
- Đóng gói / kiểm gói zip: `node extension/pack.mjs` / `node extension/pack.mjs --check`.
- Unit test (Node >= 22, 62 test): `node --test tests/core.test.js tests/ac1.test.js tests/extension.test.js tests/submit-core.test.js bookmarklet/test/unit.test.mjs`.
- E2E trình duyệt thật (CDP Chrome/Edge/Cốc Cốc): Phase 4 + hồi quy chế độ cũ `node tests/e2e-extension.js` (23 check/trình duyệt); hồi quy Phase 1 `node tests/e2e-trinh-duyet.js` (20 check/trình duyệt).

## 3. Bản đồ file/thư mục chính
- `PLAN.md`, `STATUS.md` — kế hoạch v4 và ảnh chụp trạng thái toàn dự án.
- `index.html`, `css/diem-danh.css`, `js/core.js`, `js/submit-core.js`, `js/app.js`, `js/sample-data.js` — web điểm danh 2 chế độ: chính (*Kiểm link share hội viên nộp*, mặc định trên `http/https`) và cũ (*Quét khung lượt chia sẻ / Dán tay*, mặc định trên `file://`, giữ nguyên Phase 1 & 3).
- `huong-dan-cai-dat.html`, `css/huong-dan.css`, `js/huong-dan.js` — hướng dẫn cài `v1.2.0` có hình SVG cho Chrome, Edge, Cốc Cốc (Bước 3 bật ẩn danh đánh dấu tuỳ chọn cho chế độ quét cũ).
- `extension/` — MV3 `v1.2.0` (`manifest.json`, `background.js`, `bridge.js`, `fb-verify.js`, `fb-scan.js` [giữ nguyên], `icons/`, `pack.mjs`, `quet-share-extension.zip`).
- `docs/` — `dinh-dang-du-lieu-share.md` (giữ nguyên), `huong-dan-nghiem-thu-fb-that.md`.
- `tests/` — unit (`core.test.js`, `ac1.test.js`, `extension.test.js`, `submit-core.test.js`), E2E CDP (`e2e-trinh-duyet.js`, `e2e-extension.js`), `tests/data/`.
- `bookmarklet/` — mã nhận diện Phase 0 (`quet-share.js`, `build.mjs`, `cai-dat.html`) và FB giả lập `bookmarklet/test/`; `collector.js` bản nháp cũ.

## 4. Thư viện & Quyết định kỹ thuật quan trọng
- Không thư viện ngoài; CSP chặt `default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'none'`; chỉ lưu danh sách hội viên vào `localStorage` (`diem-danh-share:hoi-vien:v1`).
- Quyền extension tối thiểu: `permissions: ["scripting"]`, `incognito: "spanning"`, `host_permissions` chỉ `https://*.facebook.com/*`, `https://yazfboy.github.io/Tool-check-Share-FB/*`, `http://localhost/*`, `http://127.0.0.1/*` (không `tabs`/`cookies`/`file:///*`/`externally_connectable`); không đọc cookie/storage, không gọi mạng, không `innerHTML`/`eval`, không thao tác ghi FB.
- Chế độ chính — Kiểm link share hội viên nộp (`js/submit-core.js`, `extension/fb-verify.js`, `background.js` `START_VERIFY_LINKS`/`CANCEL_VERIFY_LINKS`):
  - Nhận đủ dạng link `/share/...`, `posts/pfbid...`, `permalink.php`, `story.php`, `photo`/`photos`, `videos`/`reel`/`groups/.../(posts|permalink)` cho cả bài gốc lẫn bài share; đọc bảng copy từ Google Sheet/Form (tự nhận cột thời gian, tên, link hội viên, link share, tự đổi nếu lỡ đảo cột).
  - Mở lần lượt từng link trong cửa sổ popup thường (`incognito: false`, dùng phiên đăng nhập sẵn, không cần bật ẩn danh), chỉ đọc dữ liệu Relay JSON (`actors` lấy cả `id` số lẫn username + `attached_story` khớp theo `ownTokens` của bài đang mở để không lẫn bài gợi ý) kết hợp fallback DOM `[data-ad-rendering-role="profile_name"]`; nghỉ ngẫu nhiên `1,5–3,2s` giữa các link thật; đóng sạch cửa sổ khi xong/huỷ/lỗi; huỷ giữa chừng giữ nguyên kết quả đã kiểm.
  - 5 trạng thái mỗi link (`Hợp lệ`, `Không phải share bài này`, `Không phải của hội viên này`, `Không mở được`, `Link lỗi`), `X/Y` đếm mỗi hội viên có ≥ 1 link `Hợp lệ` đúng 1 lần, không nộp ra `Chưa nộp link`, người ngoài DS tách riêng `Ngoài danh sách hội viên`; xuất TSV escape `= + - @`.
- Chế độ cũ — Quét khung lượt chia sẻ / Dán tay (`js/core.js`, `extension/fb-scan.js`, `START_SCAN`/`CANCEL_SCAN`): giữ nguyên không sửa, không xoá; `core.js` khớp khoá `id:<số>` / `u:<username>` và `+K` khớp tên 1-1.
- **Lý do dừng hướng quét bằng cửa sổ ẩn danh (`v1.1.0`):**
  - Phiên ẩn danh không đăng nhập bị Facebook ẩn toàn bộ lượt share bạn bè / không công khai nên hụt nặng (`1ACcKcm7Pm`: FB báo `63` chỉ thấy `2`; `1HFgN1fX8x`: FB báo `17–18` chỉ thấy `2`; `1VjGonL8dz`: FB báo `1K` chỉ thấy `179` có link + `33` khoá link).
  - Bài trên trang cá nhân không để công khai bị chặn cứng màn hình đăng nhập (`login-wall`), không quét được.
  - Facebook giới hạn tốc độ và cắt phân trang khách theo IP sau vài lần quét liên tục.
- **Nghiệm thu trên Facebook thật (`v1.2.0`, 0 tab/cửa sổ sót lại):**
  - Ca 1 (bài gốc `https://www.facebook.com/reel/1155337490594335/`, 7 dòng nộp, `0:41`, `X/Y = 2/5`): `posts/pfbid02MX4uD...` (`mtptown`) → `Hợp lệ`; `permalink.php?...&id=100050402503596` (HV lưu bằng `profile.php?id=100050402503596`) → `Hợp lệ`; `story.php?story_fbid=1773199304370136&id=100050402503596` (link thứ 2 của `mtptown`) → `Hợp lệ` (chỉ tính 1 lần vào `X`); bài share của `mtptown` nộp dưới `unofficialmono` → `Không phải của hội viên này`; `/share/p/1VjGonL8dz/` (`MTP.Fan`) → `Không phải share bài này`; `mtptown/posts/99999999999999999` → `Không mở được`; `https://www.facebook.com/mtptown` → `Link lỗi`; HV không nộp → `Chưa nộp link`.
  - Ca 2 (bài gốc rút gọn `https://www.facebook.com/share/p/1VjGonL8dz/` + bài share bài khác của `mtptown`, `0:04`, `X/Y = 0/5`): đúng `Không phải share bài này`.
  - Ca 3 (QA chạy độc lập trên GH Pages live + giải nén `.zip` `v1.2.0`, 6 dòng FB thật, `34s`, `X/Y = 1/4`, `notSubmitted: 1`, `outsiders: 1`, `fbTabsRemaining: 0`) + spam Check/Huỷ trên FB thật → PASS 100%.
  - Lỗi gặp & đã sửa khi làm `v1.2.0`: (1) JSON Relay tải sẵn nhiều bài gợi ý ngoài bài đang mở → lọc story chứa `ownTokens` từ URL/canonical/`og:url`; (2) `submit-core.js` đọc nhầm `m.valid`/`m.error` thay vì `m.ok`/`m.reason` của `core.js` → sửa đồng bộ; (3) `app.js` cập nhật `extState` trước khi `PING` xong và chưa tự mở hướng dẫn khi đổi sang chế độ quét cũ → thêm cờ `ext.checked` và gọi `refreshExtUi(true)` trong `setMode()`.

## 5. Mock tạm / Nợ kỹ thuật / Điểm lệch PLAN.md
- Không có mock tạm trong mã sản phẩm; máy dev/QA chưa cài Cốc Cốc nên E2E tự động chỉ chạy trên Chrome 158 và Edge 158 (đã có hướng dẫn SVG riêng cho Cốc Cốc); không có lỗi `[NGOÀI AC]` mới ở `v1.2.0`.
- Ghi chú AC5: chủ dự án yêu cầu tự build & tự test trước, nên ca thử FB thật dùng bộ bài công khai đã xác thực trên Facebook (`reel/1155337490594335`, `mtptown/posts/pfbid02MX...`, `/share/p/1VjGonL8dz/`); sẵn sàng chạy thêm nếu chủ dự án gửi link nội bộ.
- Nợ `[NGOÀI AC]` cũ cộng dồn từ chế độ quét khung (giữ nguyên không sửa): (1) nút *"Xem thêm"* trong khung share; (2) hyperlink ngoài FB xen dòng FB ở ô 1 báo *"Không có link"* thay vì *"Không phải link Facebook"* (vẫn loại khỏi `Y`); (3) lệch nhẹ ký tự username giữa bộ quét cũ và `core.js`; (4) `collector.js` bản nháp cũ chưa xoá.
