# PLAN.md — Tool điểm danh share bài Facebook (v4)

## 1. Mục tiêu & Phạm vi
**Bài toán:** Chủ tool có danh sách link trang cá nhân Facebook của hội viên. Mỗi lần có một bài viết đăng trên trang cá nhân, cần biết **bao nhiêu hội viên đã share và là ai**. Kết quả chỉ để điểm danh: không tính điểm, không lưu lịch sử, không xử phạt.

**Người dùng:** chủ tool và vài người trong team, trình duyệt nhân Chrome (Chrome, Edge, Cốc Cốc) trên máy tính, đã cài extension một lần.

**Hai cách kiểm trên cùng web điểm danh:**
1. **Kiểm link share hội viên nộp — cách chính (từ Phase 4).**
   - Hội viên share bài, rồi gửi link bài share của mình. Gợi ý: gửi qua Google Form, kết quả tự đổ vào Google Sheet.
   - Chủ tool dán danh sách link nộp (từ Sheet) và link bài gốc vào web, rồi bấm Check.
   - Extension mở lần lượt từng link share (được phép hiện tab/cửa sổ), kiểm 2 điều: đúng là share của bài gốc, đúng là do hội viên đó đăng.
2. **Quét khung "lượt chia sẻ" — giữ nguyên như Phase 3.** Không làm thêm, vì giao diện Facebook trên máy tính hay giấu danh sách này.

**In-scope:**
- Danh sách hội viên dán một lần, web tự nhớ.
- Kết quả X/Y kèm bảng chi tiết, copy được ra Excel/Google Sheets.
- Tiến độ, huỷ, báo lỗi rõ ràng.
- Hướng dẫn cài và sử dụng.
- Phase 5: làm đẹp giao diện.

**Out-of-scope:**
- Like/reaction; bài trong Group hoặc Fanpage.
- Điện thoại; Chrome Web Store; server.
- Tích hợp API Google Form/Sheet (chỉ dán tay).
- Chạy ngầm hoàn toàn (hiện tab là được).
- Lưu lịch sử; danh sách hội viên dùng chung giữa các máy.
- Check tag bạn bè (để đợt sau).

**Anti-goal (làm vậy là hỏng dù tool chạy được):**
- Đọc, lưu hay gửi cookie, token, mật khẩu Facebook.
- Gửi danh sách hội viên hay kết quả lên server.
- Extension đọc gì ngoài các link được yêu cầu, hoặc xin quyền ngoài Facebook và domain web.
- Thao tác ghi trên Facebook: chỉ được mở bài, mở khung lượt chia sẻ, cuộn.
- Quét dồn dập khiến nick bị Facebook hạn chế.
- Báo "chưa share" như một sự thật. Chỉ được nói "chưa thấy share" hoặc "chưa nộp link".

## 2. Ràng buộc cấp cao
- **Kiến trúc:** web tĩnh (GitHub Pages) và extension cài tay, đã chạy từ Phase 3. Không đổi kiến trúc này.
- **Không có API dùng được:**
  - Graph API không trả danh sách người share.
  - Lấy dữ liệu qua việc hội viên đăng nhập Facebook vào tool thì cần Meta duyệt app hoặc thêm từng hội viên làm tester, kèm server. Đã loại hướng này.
- **Kiểm link share:**
  - Được mở bằng tab thường đã đăng nhập Facebook, chỉ để xem.
  - "Hợp lệ" nghĩa là tài khoản đang dùng xem được bài share đó, bài đó là share của đúng bài gốc, và người đăng là đúng hội viên đó. Vì thế người dùng nick khác nhau có thể ra kết quả hơi khác.
  - Nhận mọi dạng link bài: rút gọn `/share/...`, `posts/pfbid…`, `permalink.php`, `story.php`, ảnh. Cả link bài gốc lẫn link share đều phải nhận được các dạng này.
- **Hướng quét bằng cửa sổ ẩn danh (Phase 4 ban đầu): dừng.** Lý do fail ghi vào STATUS.md.
- **Khớp hội viên:** giữ đúng quy tắc của Phase 1 (STATUS mục 4) và định dạng dữ liệu người share đã chốt. X chỉ tính khớp link.
- **Riêng tư:** toàn bộ xử lý chạy trên máy người dùng. Danh sách hội viên lưu trong trình duyệt. Giữ CSP chặn mạng của web.
- **Quy mô (giả định):** ≤ 3.000 hội viên; mỗi lần kiểm vài chục đến vài trăm link nộp. Có nghỉ ngẫu nhiên giữa các link.
- **Phase 5 (làm đẹp):** hiệu ứng không được làm chậm hay che thao tác chính, phải tôn trọng cài đặt giảm chuyển động của hệ điều hành, không thêm request mạng ngoài (font, thư viện phải nằm trong repo). Phạm vi cụ thể chốt khi giao Phase 5.
- **Để builder tự quyết:** cách đọc tác giả và bài gốc từ trang share, cấu trúc code, giao diện cụ thể.
- **Rủi ro:** Facebook đổi giao diện thì phần đọc trang hỏng. Quét qua giao diện là vùng xám trong điều khoản Facebook.

## 3. Bản đồ Phase
- **Phase 0** — code nhận diện người share (dùng trong Phase 3). Kết thúc.
- **Phase 1 — Trang điểm danh** — ✅ xong.
- **Phase 2** — gộp vào Phase 3.
- **Phase 3 — Extension + nút Check + phát hành web** — ✅ đã deploy. Quét khung lượt chia sẻ giữ nguyên.
- **Phase 4 — Kiểm link share hội viên nộp** — phụ thuộc Phase 3. Đổi từ "quét bằng cửa sổ ẩn danh" (dừng) sang thêm chế độ kiểm link nộp. Coder tự nghiệm thu trên Facebook thật và tự sửa lỗi đến khi pass.
- **Phase 5 — Làm đẹp giao diện** (motion, animation, hero, hiệu ứng) — phụ thuộc Phase 4. Phạm vi chốt sau.
- *(Đợt sau)* **Phase 6 — Check tag bạn bè** — phụ thuộc Phase 4.
