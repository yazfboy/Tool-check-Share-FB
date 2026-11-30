# PLAN.md — Tool điểm danh share bài Facebook (v2: hướng B — extension)

## 1. Mục tiêu & Phạm vi
**Bài toán:** Chủ tool có danh sách link trang cá nhân Facebook của hội viên. Mỗi lần có một bài viết đăng trên trang cá nhân, cần biết **bao nhiêu hội viên đã share và là ai**. Kết quả chỉ để điểm danh: không tính điểm, không lưu lịch sử, không xử phạt.

**Trải nghiệm phải đạt:** mở web điểm danh → dán link bài + danh sách hội viên → bấm Check → ra kết quả. Người dùng **không phải thao tác gì bên Facebook**.

**Người dùng:** chủ tool và vài người trong team, trình duyệt nhân Chrome (Chrome, Edge, Cốc Cốc) trên máy tính. Đã cài extension một lần và bật cho extension chạy ở chế độ ẩn danh. Không cần đăng nhập Facebook (từ Phase 4).

**In-scope (đợt này):**
- Web điểm danh mở bằng link cố định:
  - Dán danh sách hội viên một lần (tự nhớ ở lần sau).
  - Có ô dán link bài và nút Check.
  - Hiện kết quả **X/Y hội viên đã share** và 5 nhóm: đã share / khớp theo tên cần kiểm tra / chưa thấy share công khai / link hội viên lỗi / người share ngoài danh sách.
  - Copy kết quả dán được sang Excel/Google Sheets.
- Extension cài tay một lần. Khi web bấm Check, extension:
  - Mở bài trong cửa sổ ẩn danh, không đăng nhập Facebook (từ Phase 4).
  - Mở khung "lượt chia sẻ", cuộn hết danh sách, gom người share.
  - Đóng cửa sổ ẩn danh và trả kết quả về web.
- Web hiện tiến độ quét, cho huỷ giữa chừng, báo lỗi rõ ràng. Web phát hiện máy chưa cài extension và chỉ cách cài.
- Hướng dẫn cài extension và cách dùng cho người không rành kỹ thuật.

**Out-of-scope:**
- Share để chế độ Bạn bè / Chỉ mình tôi / gửi qua Messenger. Facebook không cho ai xem; thay vào đó quy định hội viên share Công khai.
- Like/reaction; bài trong Group hoặc Fanpage.
- Điện thoại; Chrome Web Store.
- Quét nhiều bài cùng lúc (mỗi lần Check một bài).
- Lưu lịch sử; danh sách hội viên dùng chung giữa các máy.
- Check tag bạn bè (để đợt sau).

**Anti-goal (làm vậy là hỏng dù tool chạy được):**
- Đọc, lưu hay gửi cookie, token, mật khẩu Facebook.
- Gửi danh sách hội viên hay kết quả lên bất kỳ server nào.
- Extension đọc bất cứ gì ngoài bài được yêu cầu, chạy khi không có lệnh từ web điểm danh, hoặc xin quyền rộng hơn mức cần (chỉ Facebook và domain web điểm danh).
- Thao tác ghi trên Facebook: like, comment, share, hay bấm bất cứ gì ngoài việc mở bài, mở khung lượt chia sẻ và cuộn.
- Quét dồn dập khiến nick bị Facebook hạn chế.
- Báo "chưa share" như một sự thật; chỉ được nói "chưa thấy share công khai".

## 2. Ràng buộc cấp cao
- **Hướng đã chốt: B — web tĩnh + extension cài tay.**
  - Lý do: trang web ở domain khác không đọc được Facebook, dù trình duyệt đã đăng nhập.
  - Hướng A (nút bookmark) bị loại vì người dùng vẫn phải thao tác bên Facebook. Phần nhận diện người share làm ở Phase 0 (`bookmarklet/quet-share.js`) được dùng lại.
  - Hướng C (server giữ nick Facebook) bị loại: dễ bị checkpoint/khoá nick, lộ cookie, trái điều khoản Facebook.
- **Extension:**
  - Cài tay bằng chế độ nhà phát triển, chạy được trên Chrome, Edge, Cốc Cốc.
  - Chỉ nhận lệnh từ web điểm danh: link chính thức, và bản chạy local khi dev.
  - Các trường hợp phải báo lỗi rõ cho web: chưa đăng nhập Facebook, bài không mở được hoặc không công khai, không thấy khung lượt chia sẻ, Facebook đổi giao diện khiến không nhận diện được.
- **Không có API:** Graph API không trả danh sách người share và không đọc được bài trên trang cá nhân. Dữ liệu chỉ lấy từ giao diện Facebook bản web.
- **Xử lý tại trình duyệt:**
  - Toàn bộ đối chiếu chạy trên máy người dùng. Danh sách hội viên lưu trong trình duyệt của từng người.
  - Giữ quy tắc riêng tư của Phase 1 (CSP chặn mạng, không analytics).
- **Khớp hội viên:** giữ đúng quy tắc đã làm ở Phase 1 (STATUS mục 4), giữ định dạng dữ liệu người share đã chốt (`docs/dinh-dang-du-lieu-share.md`). X chỉ tính khớp link; khớp theo tên hiện riêng thành "+K cần kiểm tra".
- **Quét:**
  - Chỉ lấy người đã share: không lấy người được tag trong lời share, tác giả bài gốc, người comment.
  - Có độ trễ ngẫu nhiên giữa các lần cuộn; tự dừng khi hết danh sách; huỷ được và vẫn giữ phần đã quét.
- **Kết quả là "theo những gì Facebook cho thấy":** khung lượt chia sẻ thường ít hơn con số share Facebook báo. Trang kết quả ghi thời điểm quét, số người tool thấy, và số lượt share Facebook báo nếu đọc được.
- **Quét bằng cửa sổ ẩn danh (từ Phase 4):**
  - Giao diện Facebook trên máy tính khi đã đăng nhập có thể giấu danh sách người share. Giao diện cho khách (chưa đăng nhập) vẫn hiện đủ share công khai và không giới hạn cuộn (chủ tool đã thử).
  - Không dùng nick nào: không rủi ro bị khoá nick, và ai trong team quét cũng ra cùng kết quả.
  - Không tự chuyển sang quét bằng tab đã đăng nhập khi ẩn danh lỗi; báo lỗi rõ ràng cho người dùng.
- **Nơi đặt web:** GitHub Pages, tài khoản GitHub của chủ tool (cần ở Phase 3).
- **Quy mô (giả định):** ≤ 3.000 hội viên, ≤ 2.000 lượt share mỗi bài; thử trên bài nhiều share nhất đang có.
- **Để builder tự quyết:** cách web nói chuyện với extension, cách extension mở bài và tìm khung lượt chia sẻ, cấu trúc code, giao diện cụ thể. Không thêm thư viện ngoài nếu không cần (STATUS mục 4).
- **Rủi ro:** Facebook đổi giao diện thì phần nhận diện hỏng, cần sửa lại. Quét qua giao diện là vùng xám trong điều khoản Facebook.

## 3. Bản đồ Phase
- **Phase 0 — Chạy thử trên Facebook thật** — dừng ở mức code + test trên Facebook giả lập. Phần nhận diện người share được dùng lại ở Phase 3. Việc kiểm trên Facebook thật gộp vào AC của Phase 3.
- **Phase 1 — Trang điểm danh** — ✅ xong.
- **Phase 2** — gộp vào Phase 3 (chủ dự án chốt).
- **Phase 3 — Extension + nút Check + phát hành web** — phụ thuộc Phase 0 (code nhận diện) và Phase 1.
  - Web thêm ô link bài và nút Check.
  - Extension làm toàn bộ việc quét, rồi đưa kết quả vào web theo định dạng đã chốt.
  - Web có tiến độ, huỷ, báo lỗi, và phát hiện máy chưa cài extension.
  - Đưa web lên GitHub Pages với link cố định; đóng gói extension kèm hướng dẫn cài có hình.
  - Trả nợ còn lại của Phase 1.
  - Nghiệm thu trên Facebook thật: chủ tool chạy, và một người trong team chưa từng dùng tự cài và tự ra được kết quả.
  - **Rủi ro do gộp:** phần nhận diện chỉ được kiểm trên Facebook thật ở cuối phase. Nếu fail, phải sửa phần nhận diện rồi nghiệm thu lại.
- **Phase 4 — Quét bằng cửa sổ ẩn danh** — phụ thuộc Phase 3. Extension quét trong cửa sổ ẩn danh thay vì tab đã đăng nhập. Hướng dẫn cài thêm bước bật chế độ ẩn danh. Coder tự nghiệm thu trên Facebook thật (không cần nick) và tự sửa lỗi đến khi pass.
- *(Đợt sau)* **Phase 5 — Check tag bạn bè** — phụ thuộc Phase 4.
