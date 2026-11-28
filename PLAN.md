# PLAN.md — Tool điểm danh share bài Facebook

## 1. Mục tiêu & Phạm vi
**Bài toán:** Chủ tool có danh sách link trang cá nhân Facebook của hội viên. Mỗi lần có một bài viết (đăng trên trang cá nhân), cần biết **bao nhiêu hội viên đã share và là ai**. Kết quả chỉ để điểm danh: không tính điểm, không lưu lịch sử, không xử phạt.

**Người dùng:** chủ tool và vài người trong team, dùng trình duyệt nhân Chrome (Chrome, Edge, Cốc Cốc) trên máy tính, đã đăng nhập Facebook sẵn.

**In-scope (đợt này):**
- Trang web điểm danh mở bằng link cố định: dán danh sách hội viên một lần (tự nhớ ở lần sau), xem kết quả **X/Y hội viên đã share**, danh sách đã share / chưa thấy share / link hội viên lỗi, và người share không có trong danh sách. Copy kết quả dán được vào Excel/Google Sheets.
- Nút bookmark "Quét share": người dùng bấm khi đang mở khung "lượt chia sẻ" của bài trên Facebook → tự cuộn hết danh sách, gom người share, tự chuyển kết quả sang trang điểm danh (không copy-paste tay).
- Hướng dẫn cài đặt và sử dụng cho người không rành kỹ thuật.

**Out-of-scope:** share chế độ Bạn bè / Chỉ mình tôi / Messenger (Facebook không cho ai xem; quy định hội viên share Công khai); like/reaction; bài trong Group hoặc Fanpage; điện thoại; lưu lịch sử nhiều bài; danh sách hội viên dùng chung giữa các máy; check tag bạn bè (để đợt sau).

**Anti-goal (làm vậy là hỏng dù tool chạy):** gửi/lưu cookie, token, mật khẩu Facebook ở bất kỳ đâu; gửi danh sách hội viên lên server; tool tự thao tác ghi trên Facebook (like, comment, share, bấm nút khác ngoài cuộn và mở danh sách); quét dồn dập khiến nick người dùng bị Facebook hạn chế; báo "chưa share" như một sự thật (chỉ được nói "chưa thấy share công khai").

## 2. Ràng buộc cấp cao
- **Hướng đã chốt — A: trang web tĩnh + bookmarklet.** Lý do: trang web ở domain khác không đọc được Facebook dù trình duyệt đã đăng nhập; bookmarklet chạy ngay trong tab Facebook của người dùng, không cần cài gì, không đụng tới nick. Dự phòng — B: extension Chrome, chỉ dùng nếu Phase 0 chứng minh Facebook chặn bookmarklet. Loại — C: server đăng nhập nick Facebook (dễ checkpoint/khoá nick, lộ cookie, trái điều khoản Facebook).
- **Không có API:** Graph API không trả danh sách người share và không đọc được bài trên trang cá nhân → dữ liệu chỉ lấy từ giao diện Facebook bản web. Facebook có CSP và có thể bật Trusted Types: code chạy trên trang Facebook không được chèn HTML bằng chuỗi; Phase 0 phải xác nhận bookmarklet chạy được.
- **Xử lý tại trình duyệt:** trang điểm danh là web tĩnh, toàn bộ đối chiếu chạy trên máy người dùng; danh sách hội viên lưu trong trình duyệt của từng người.
- **Khớp hội viên:** chuẩn hoá link trước khi so (www / m. / web. / fb.com, `profile.php?id=`, tham số thừa, dấu `/` cuối, chữ hoa thường, dạng `/people/.../ID`, `/groups/.../user/ID`). Link rút gọn `facebook.com/share/...` không giải được → báo lỗi để người dùng thay bằng link trang cá nhân. Cùng một người có thể hiện bằng username ở chỗ này và `profile.php?id=` ở chỗ kia → cho khớp dự phòng theo tên (bỏ dấu, không phân biệt hoa thường), chỉ khi khớp đúng 1 người, và đánh dấu "khớp theo tên — cần kiểm tra". Link trùng trong danh sách hội viên chỉ tính một lần.
- **Quét người share:** chỉ lấy người đã share (không lấy người được tag trong lời share, tác giả bài gốc, người comment); tự dừng khi hết danh sách; có độ trễ ngẫu nhiên giữa các lần cuộn; người dùng dừng sớm được và vẫn giữ phần đã quét.
- **Kết quả là "theo những gì Facebook cho thấy":** khung "lượt chia sẻ" thường ít hơn con số share Facebook báo (con số đó gồm cả share không công khai), và mỗi tài khoản có thể thấy hơi khác nhau (chặn, hạn chế). Không làm nguồn dữ liệu thứ hai. Trang kết quả ghi rõ: thời điểm quét, số người tool thấy, và số lượt share Facebook báo nếu đọc được, để người xem tự hiểu chênh lệch.
- **Ai quét:** bất kỳ ai trong team, bằng nick Facebook của chính họ, trên bài đăng trên trang cá nhân (của chủ tool hoặc người khác).
- **Nơi đặt web:** GitHub Pages, bằng tài khoản GitHub của chủ tool (cần tới ở Phase 3). Không đặt trên nơi chặn truyền dữ liệu vào trang.
- **Nếu phải chuyển sang B:** extension cài thủ công (chế độ nhà phát triển) cho team nhỏ, có hướng dẫn kèm hình. Không đưa lên Chrome Web Store.
- **Tài liệu tham khảo:** `collector.js` là script quét bản nháp (dán vào Console, copy tay), mới chỉ chạy trên trang giả lập, **chưa chạy trên Facebook thật**. Phase 0 có thể bắt đầu từ nó, không bắt buộc giữ.
- **Quy mô (giả định):** ≤ 3.000 hội viên, ≤ 2.000 lượt share mỗi bài; thử trên bài nhiều share nhất đang có.
- **Để builder tự quyết:** cách chuyển dữ liệu từ tab Facebook sang trang điểm danh, cách tìm khung danh sách và người share trong giao diện Facebook, cấu trúc code, thư viện, giao diện cụ thể.
- **Rủi ro:** Facebook đổi giao diện → nút quét hỏng, cần sửa lại phần nhận diện; quét qua giao diện là vùng xám điều khoản Facebook.

## 3. Bản đồ Phase
- **Phase 0 — Chạy thử trên Facebook thật (go/no-go)** — không phụ thuộc. Một bookmarklet thử nghiệm; chủ tool bấm trên khung "lượt chia sẻ" của 1–2 bài thật trên trang cá nhân. Kết quả: bookmarklet có chạy không; danh sách tool lấy có khớp 100% với những người hiện trong khung khi cuộn tay đến hết không; có lẫn người không share (người được tag, tác giả gốc) không. Kết luận giữ A hay chuyển B.
- **Phase 1 — Trang điểm danh** — không phụ thuộc (làm song song Phase 0). Dán danh sách hội viên (có hoặc không có cột tên, từ Excel/Sheets), tự nhớ; nhận danh sách người share (tạm dán tay để thử); ra X/Y và các nhóm kết quả; copy ra Excel. Chốt định dạng dữ liệu người share. Demo bằng dữ liệu mẫu.
- **Phase 2 — Nút "Quét share" hoàn chỉnh** — phụ thuộc Phase 0 (giữ A hay B) và Phase 1 (định dạng dữ liệu). Tự cuộn hết, chỉ lấy người share, tự chuyển sang trang điểm danh và hiện kết quả ngay; trang điểm danh có chỗ cài nút (kéo lên thanh bookmark).
- **Phase 3 — Phát hành cho team** — phụ thuộc Phase 2. Đưa lên link cố định; hướng dẫn 3 bước cho người mới; một người trong team chưa từng dùng tự làm từ đầu đến khi ra kết quả.
- *(Đợt sau)* **Phase 4 — Check tag bạn bè** — phụ thuộc Phase 2, 3.
