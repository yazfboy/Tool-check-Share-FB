# Hướng dẫn chạy thử nút Quét share (Phase 0)

Nút chạy ngay trong tab Facebook của bạn: chỉ đọc và cuộn khung “lượt chia sẻ”, không bấm nút nào, không gửi dữ liệu đi đâu. Kết quả hiện ngay trên trang Facebook.

Dùng Chrome. Nếu máy có Edge hoặc Cốc Cốc thì thử thêm một lần trên trình duyệt đó.

## 5 bước

1. **Mở trang cài đặt và bật thanh dấu trang.** Nháy đúp file `bookmarklet/cai-dat.html` (mở bằng Chrome), rồi nhấn `Ctrl + Shift + B` để hiện thanh dấu trang. Trên Edge thanh này tên là thanh Yêu thích, phím tắt giống hệt.
2. **Kéo nút vàng “Quét share” lên thanh dấu trang.** Giữ chuột vào nút, kéo lên thanh vừa bật rồi thả. Đừng bấm vào nút trên trang cài đặt. Không kéo được thì xem mục “Tạo bookmark bằng tay” trên trang cài đặt.
3. **Mở danh sách người chia sẻ trên Facebook.** Mở một bài viết trên trang cá nhân có ít nhất 5 lượt chia sẻ công khai. Bấm vào chữ “… lượt chia sẻ” dưới bài để hiện khung “Những người đã chia sẻ”.
4. **Bấm “Quét share” trên thanh dấu trang.** Khung đen hiện ở góc dưới bên phải, tự cuộn đến hết danh sách rồi báo “Xong: … người share”. Trong lúc quét, đừng đóng khung chia sẻ và đừng chuyển tab. Muốn dừng sớm thì bấm **Dừng**.
5. **Đối chiếu và gửi kết quả.** Tự cuộn khung chia sẻ đến hết, so từng người với danh sách trong khung đen. Điền “Phiếu kết quả” ở cuối trang cài đặt, bấm **Copy phiếu** rồi gửi cho Coder.

## Khi bấm nút mà không thấy khung đen

Bấm rồi mà 5 giây sau vẫn không thấy khung đen nghĩa là trình duyệt đã chặn nút. Khi đó chạy bằng Console:

1. Trên trang cài đặt, mở mục “Chạy bằng Console”, bấm **Copy mã Console**.
2. Ở tab Facebook đang mở khung chia sẻ, nhấn `F12` rồi chọn thẻ **Console**.
3. Nếu trình duyệt không cho dán và yêu cầu gõ chữ, gõ `allow pasting` rồi nhấn `Enter`.
4. Dán mã bằng `Ctrl + V` rồi nhấn `Enter`. Khung đen sẽ hiện giống như khi bấm nút.

Facebook luôn in một dòng chữ đỏ cảnh báo trong Console. Đó là cảnh báo chung của Facebook. Chỉ dán mã lấy từ trang cài đặt này.

## Gửi gì cho Coder

- Phiếu kết quả đã điền (không cần gửi danh sách tên).
- Khi có lỗi hoặc kết quả lệch: bấm **Copy chi tiết kỹ thuật** trên khung đen rồi dán kèm phiếu. Phần này đã ẩn tên và link của người share, chỉ có cấu trúc trang để Coder sửa phần nhận diện.
- Ảnh chụp màn hình khung đen nếu tiện.

## Đọc kết quả trên khung đen

- **Xong: N người share**: số người khác nhau đã share, mỗi người một link chuẩn (`https://www.facebook.com/<tên>` hoặc `https://www.facebook.com/profile.php?id=<số>`).
- **×2**: người đó share 2 lần, chỉ tính một người.
- **trùng tên**: hai link khác nhau nhưng cùng tên, cần xem tay.
- **Lượt share thấy trong khung / Facebook báo**: con số Facebook báo thường lớn hơn vì gồm cả share không công khai.
- **Không lấy được link**: lượt share hiện tên nhưng không có link trang cá nhân (ví dụ tài khoản bị hạn chế). Tool ghi tên ra để bạn biết, không đoán sang người khác.
- **Đã bỏ tác giả bài gốc**: tác giả tự share bài của mình thì không tính.
- **Copy danh sách**: chép kết quả dạng `Tên<Tab>Link`, dán được vào Excel/Google Sheets và vào trang điểm danh.

## Cho người phát triển

- Mã nguồn: `bookmarklet/quet-share.js` (cũng chính là bản Console). Sau khi sửa: `node bookmarklet/build.mjs` để tạo lại `quet-share.bookmarklet.txt` và cập nhật `cai-dat.html`.
- Kiểm thử không cần trình duyệt: `node --test "bookmarklet/test/*.test.mjs"`.
- Trang Facebook giả lập (có CSP và Trusted Types như Facebook): `node bookmarklet/test/serve.mjs`, mở `http://127.0.0.1:5179/test/mock-facebook.html?variant=plain`. Các biến thể và đáp án ghi ở đầu `bookmarklet/test/mock-facebook.js`.
