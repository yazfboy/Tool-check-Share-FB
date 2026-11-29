# Hướng dẫn tự chạy nghiệm thu trên Facebook thật (Phase 3)

Tài liệu này dành cho **chủ tool** và **một thành viên trong team chưa từng dùng công cụ** tự chạy nghiệm thu trên Facebook thật (vì Coder không đăng nhập tài khoản Facebook cá nhân hộ bạn). Sau khi chạy xong, bạn chỉ cần điền **Phiếu thu kết quả** ở cuối file và gửi lại cho Coder để cập nhật vào `STATUS.md`.

---

## Phần A — Dành cho chủ tool: bật GitHub Pages (1 lần duy nhất)

1. Mở trang cấu hình repo trên GitHub: `https://github.com/yazfboy/Tool-check-Share-FB/settings/pages`
2. Ở mục **Build and deployment → Source**, chọn **Deploy from a branch**.
3. Ở mục **Branch**, chọn nhánh **`gh-pages`**, thư mục **`/ (root)`**, rồi bấm **Save**.
4. Chờ khoảng 1–2 phút rồi mở link cố định của web:
   `https://yazfboy.github.io/Tool-check-Share-FB/`

---

## Phần B — Kiểm thử AC1, AC2, AC3, AC5, AC6, AC7 (chủ tool chạy trên Facebook thật)

### Chuẩn bị
- Mở trình duyệt **Chrome** (đã đăng nhập sẵn tài khoản Facebook của bạn).
- Vào link web cố định: `https://yazfboy.github.io/Tool-check-Share-FB/`
- Nếu máy chưa cài tiện ích: làm theo khung hướng dẫn ngay trên trang (tải `quet-share-extension.zip`, giải nén, mở `chrome://extensions`, bật *Chế độ dành cho nhà phát triển* → *Tải tiện ích đã giải nén*).

### Kịch bản 1 — Quét bài thật & đối chiếu 100% (AC1, AC2, AC6)
1. Ở ô **1. Danh sách hội viên**: dán danh sách hội viên thật của nhóm (từ Excel / Google Sheets).
2. Đóng hẳn tab web rồi mở lại `https://yazfboy.github.io/Tool-check-Share-FB/` → kiểm tra danh sách hội viên vẫn tự hiện lại (AC6).
3. Ở ô **2. Bài viết & người đã share**: dán link một bài viết thật trên **trang cá nhân** có **ít nhất 5 lượt chia sẻ công khai**, bấm **Check** (không chạm chuột/bàn phím vào cửa sổ Facebook vừa bật lên).
4. Quan sát:
   - Trên web hiện tiến độ (*Đang mở bài viết…* → *Đang mở khung lượt chia sẻ…* → *Đang cuộn danh sách — đã thấy N người…*).
   - Cửa sổ Facebook tự đóng khi quét xong và trang web tự hiện kết quả **X/Y** trong dưới 3 phút (AC1).
5. Tự mở lại bài viết đó trên Facebook, bấm vào dòng *“… lượt chia sẻ”* và tự cuộn tay đến hết khung:
   - Đối chiếu từng người hiện trong khung với danh sách tool vừa đọc được (ô 2 / các tab kết quả).
   - Kiểm tra xem có khớp **100%** không, và chắc chắn **không lẫn** người được tag trong lời share, tác giả bài gốc, hoặc người bình luận (AC2).

### Kịch bản 2 — Bấm Huỷ giữa chừng & các thông báo lỗi tiếng Việt (AC3)
1. **Huỷ giữa chừng**: dán lại link bài viết, bấm **Check**, chờ đến lúc hiện *“Đang cuộn danh sách…”* thì bấm nút **Huỷ** → cửa sổ Facebook đóng ngay, trang web quay về trạng thái chờ.
2. **Link không phải bài viết**: dán `https://www.facebook.com/zuck` (link trang cá nhân) hoặc `https://google.com`, bấm **Check** → hiện báo lỗi tiếng Việt rõ lý do và cách sửa.
3. **Bài không mở được / không công khai**: dán link một bài viết để *Chỉ mình tôi* (mà nick khác không xem được) hoặc link hỏng `https://www.facebook.com/permalink.php?story_fbid=999999999&id=1`, bấm **Check** → cửa sổ đóng và báo *“Bài viết không mở được hoặc không để công khai”*.
4. **Bài không có lượt share nào**: dán link một bài mới đăng trên trang cá nhân chưa ai share (`0 lượt chia sẻ`), bấm **Check** → báo *“Bài viết không có lượt chia sẻ nào hiển thị”*.
5. **Chưa đăng nhập Facebook** *(tuỳ chọn kiểm trên cửa sổ khách / hồ sơ trình duyệt chưa login FB)*: cài tiện ích trên hồ sơ chưa đăng nhập Facebook rồi bấm **Check** → báo *“Chưa đăng nhập Facebook trên trình duyệt này”*.

### Kịch bản 3 — Kiểm quyền & tab Network (AC5)
1. Vào `chrome://extensions` → bấm **Chi tiết (Details)** ở tiện ích *Điểm danh share bài Facebook* → mục **Quyền truy cập trang web (Site access)** chỉ có `facebook.com`, `yazfboy.github.io` và `localhost`/`127.0.0.1`.
2. Trên trang Điểm danh, nhấn `F12` → chọn thẻ **Network**, tải lại trang và bấm **Check**: kiểm tra không có bất kỳ request nào gửi đi ngoài trang Điểm danh và Facebook.

### Kịch bản 4 — Bài nhiều lượt share nhất đang có (AC7)
1. Chọn bài viết trên trang cá nhân có **nhiều lượt chia sẻ nhất** hiện có của bạn.
2. Dán link vào ô 2, bấm **Check** và bấm giờ (hoặc xem đồng hồ tiến độ trước lúc hoàn tất).
3. Ghi lại 3 con số vào phiếu bên dưới: **Số người tool thấy**, **Số lượt share Facebook báo**, và **Thời gian quét**.

---

## Phần C — Người mới trong team tự cài và dùng thử (AC4)

Nhờ **1 người trong team chưa từng dùng tool**:
1. Tự mở `https://yazfboy.github.io/Tool-check-Share-FB/` (chưa cài tiện ích), bấm **Check** → trang hiện hướng dẫn cài đặt.
2. Người đó tự làm theo hướng dẫn (không cần ai chỉ tay) để cài và chạy ra kết quả **X/Y** trên **Chrome**, và thử thêm trên **ít nhất một trong hai trình duyệt Edge hoặc Cốc Cốc**.

---

## Phiếu thu kết quả gửi lại cho Coder

Bạn hãy copy khung dưới đây, điền kết quả thực tế rồi dán lại vào khung chat cho Coder:

```text
PHIẾU KẾT QUẢ NGHIỆM THU FACEBOOK THẬT (PHASE 3)

1. AC1 (Bài >= 5 share công khai trên Chrome):
   - Kết quả X/Y ra tự động, cửa sổ FB tự đóng trong <= 3 phút: [ĐẠT / LỖI: ...]
   - Thời gian quét bài này: [... giây]

2. AC2 (Đối chiếu tay khung "lượt chia sẻ" của bài ở AC1):
   - Số người đếm tay trong khung: [... người]
   - Số người tool lấy được: [... người]
   - Có lẫn người được tag / tác giả bài gốc / người comment không: [KHÔNG / CÓ: ...]

3. AC3 (Bấm Huỷ & các thông báo lỗi):
   - Bấm Huỷ giữa chừng đóng tab FB và về trạng thái chờ: [ĐẠT / LỖI: ...]
   - Các trường hợp lỗi hiện tiếng Việt rõ ràng, không treo: [ĐẠT / LỖI: ...]

4. AC4 (Người mới trong team tự cài theo hướng dẫn):
   - Trên Chrome: [ĐẠT / LỖI: ...]
   - Trên Edge hoặc Cốc Cốc (ghi rõ trình duyệt nào): [Edge / Cốc Cốc — ĐẠT / LỖI: ...]
   - Chỗ nào trong hướng dẫn gây bối rối (nếu có): [...]

5. AC6 (Link GitHub Pages cố định):
   - Link đã mở được và nhớ danh sách hội viên khi mở lại: [ĐẠT / LỖI: ...]

6. AC7 (Bài nhiều lượt share nhất đang có — để ghi vào STATUS.md):
   - Số người tool thấy: [... người]
   - Số lượt share Facebook báo: [...]
   - Thời gian quét: [... phút ... giây]
   - Trình duyệt dùng quét AC7: [Chrome / Edge / Cốc Cốc]
```
