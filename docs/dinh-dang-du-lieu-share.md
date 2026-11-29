# Định dạng dữ liệu người share (chốt ở Phase 1)

Đây là dữ liệu mà nút "Quét share" (Phase 2) đưa vào trang điểm danh. Hiện tại người dùng dán tay vào ô "Người đã share bài". Định dạng này tương thích với đầu ra của `collector.js`, chỉ thêm một mục tuỳ chọn là `Facebook báo`.

## Dạng chung

Văn bản thuần UTF-8, mỗi dòng một người, các cột cách nhau bằng phím Tab (TSV). Đây cũng là dạng copy-paste được từ Excel/Sheets.

```
# Quét lúc 09:15:00 29/11/2026 | 312 người | cách lấy: bài share | Facebook báo: 1,2K lượt chia sẻ | https://www.facebook.com/abc/posts/123
Nguyễn Văn An<TAB>https://www.facebook.com/an.nguyen
Trần Thị Bình<TAB>https://www.facebook.com/profile.php?id=100012345678901
(không rõ tên)<TAB>https://www.facebook.com/x.y.z
```

## Dòng thông tin lần quét (tuỳ chọn)

- Dòng bắt đầu bằng `#`. Có thể có nhiều dòng như vậy, các mục được gộp lại.
- Các mục cách nhau bằng `|`, thứ tự tuỳ ý. Mục nào không có thì bỏ đi. Mục không nhận ra thì bị bỏ qua.
- Khi nhận nhãn, trang không phân biệt chữ hoa thường và có dấu hay không dấu.

| Mục | Ví dụ | Trang hiển thị |
|---|---|---|
| `Quét lúc <thời điểm>` | `Quét lúc 09:15:00 29/11/2026` | "Quét lúc", giữ nguyên chuỗi |
| `<số> người` | `312 người` | Không dùng. Trang tự đếm số người đọc được từ các dòng dữ liệu |
| `cách lấy: <mô tả>` | `cách lấy: bài share` | Chưa hiển thị |
| `Facebook báo: <chuỗi>` | `Facebook báo: 1,2K lượt chia sẻ` | "Facebook báo", giữ nguyên chuỗi Facebook hiện (có thể là dạng rút gọn như 1,2K) |
| link bài viết (bắt đầu bằng `http`) | `https://www.facebook.com/abc/posts/123` | "Bài viết", bấm được nếu là link Facebook |

## Dòng dữ liệu

- `Tên<TAB>Link trang cá nhân`. Trang tự nhận cột nào là link, nên thứ tự cột có thể đổi, có thể thêm cột khác, hoặc chỉ có link.
- Link nên ở dạng chuẩn `https://www.facebook.com/<username>` hoặc `https://www.facebook.com/profile.php?id=<số>`. Trang vẫn chuẩn hoá được các dạng khác: `m.` / `web.` / `fb.com`, tham số thừa, `/people/.../ID`, `/groups/.../user/ID`.
- Tên `(không rõ tên)` (collector ghi khi không đọc được tên) được coi là không có tên và không bao giờ dùng để khớp theo tên.
- Dòng trùng người (cùng khoá sau chuẩn hoá) chỉ tính một lần.
- Dòng không có link trang cá nhân hợp lệ bị bỏ qua, và trang báo số dòng bị bỏ.
- Trong tên, ký tự Tab và xuống dòng phải đổi thành dấu cách (collector.js đã làm việc này với Tab).

## Gợi ý cho Phase 2

- Cách chuyển dữ liệu từ tab Facebook sang trang do Phase 2 tự chọn. Nội dung truyền đi chính là chuỗi văn bản ở trên, để trang dùng chung một bộ đọc với khi dán tay (`DiemDanhCore.parseShares(text)` trong `js/core.js`).
- Trong `js/app.js`, dữ liệu đi vào qua ô `#shares`: gán `value` rồi phát sự kiện `input`. Phase 2 có thể gọi đúng đường này sau khi nhận dữ liệu.
- Không được đưa dữ liệu lên URL gửi tới server (query string). Nếu dùng URL thì chỉ được đặt sau dấu `#`.
