// Tạo bộ dữ liệu test AC1: 1.000 dòng hội viên (STT, Họ và tên, Link) + 500 dòng người share.
// Đáp án suy ra từ cách dựng dữ liệu, KHÔNG dùng code của trang.
// Chạy: node tests/tao-du-lieu-ac1.js  -> ghi tests/data/ac1-*.tsv và ac1-dap-an.txt
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const HO = 'Nguyễn Trần Lê Phạm Hoàng Huỳnh Phan Vũ Võ Đặng Bùi Đỗ Hồ Ngô Dương Lý Đào Đoàn Vương Trịnh Mai Tô Lâm Hà Tạ Châu Kiều Quách Lương Thái'.split(' ');
const DEM = 'Văn Thị Hữu Minh Thanh Ngọc Quốc Gia Bảo Đức Thu Hoài Anh Kim Xuân Hải Phương Tuấn Khánh Mỹ'.split(' ');
const TEN = ('An Bình Cường Dũng Duy Giang Hà Hải Hạnh Hiếu Hoa Hùng Huy Hương Khoa Lan Linh Long Mai Minh Nam Ngân Ngọc ' +
  'Nhung Phát Phong Phúc Quân Quang Sơn Tài Tâm Thảo Thắng Thư Trang Trí Trung Tú Vy Yến Uyên Việt Vinh Tiến Khang Nhi Hân Lộc Toàn').split(' ');

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}
const boDau = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
const pad = (i) => String(i).padStart(4, '0');

function build() {
  const rand = rng(20261129);
  // 30 x 20 x 50 họ tên khác nhau (khác nhau cả khi bỏ dấu)
  const order = shuffle(Array.from({ length: HO.length * DEM.length * TEN.length }, (_, k) => k), rand);
  let next = 0;
  const newName = () => {
    const k = order[next++];
    return HO[k % HO.length] + ' ' + DEM[Math.floor(k / HO.length) % DEM.length] + ' ' + TEN[Math.floor(k / (HO.length * DEM.length))];
  };

  // 950 hội viên hợp lệ, không trùng. Hội viên 931–932 và 941–950 luôn khai link dạng id.
  const members = [];
  for (let i = 1; i <= 950; i++) {
    const forcedId = (i >= 931 && i <= 932) || i >= 941;
    let v = i % 7;
    if (forcedId && v < 4) v = 4;
    const uname = 'hv.' + pad(i);
    const id = String(100000000000000 + i);
    const links = [
      'https://www.facebook.com/' + uname,
      'm.facebook.com/' + uname.toUpperCase() + '/',
      'fb.com/' + uname + '?mibextid=ZbWKwL',
      'facebook.com/' + uname + '/about',
      'https://www.facebook.com/profile.php?id=' + id + '&mibextid=LQQJ4d',
      'https://www.facebook.com/people/Ten-Hoi-Vien/' + id,
      'https://www.facebook.com/groups/9999/user/' + id + '/',
    ];
    members.push({ i, name: newName(), link: links[v], isId: v >= 4, uname, id });
  }

  const memberRows = members.map((m) => ({ name: m.name, link: m.link }));
  // 30 dòng trùng: hội viên 1–30 khai lại bằng dạng link khác
  for (let i = 1; i <= 30; i++) {
    const m = members[i - 1];
    memberRows.push({ name: m.name, link: m.isId ? 'https://www.facebook.com/' + m.id + '/' : 'https://mbasic.facebook.com/' + m.uname });
  }
  // 20 dòng lỗi: 5 link share, 5 link bài viết, 5 link ảnh, 5 dòng không có link
  for (let k = 1; k <= 5; k++) memberRows.push({ name: newName(), link: 'https://www.facebook.com/share/AbC' + k + 'xYz/' });
  for (let k = 1; k <= 5; k++) memberRows.push({ name: newName(), link: 'https://www.facebook.com/hv.bai' + k + '/posts/pfbid0' + k + 'AbC' });
  for (let k = 1; k <= 5; k++) memberRows.push({ name: newName(), link: 'https://www.facebook.com/photo/?fbid=' + (900000 + k) + '&set=a.1' });
  for (let k = 1; k <= 5; k++) memberRows.push({ name: newName(), link: '' });
  shuffle(memberRows, rand);

  const shareRows = [];
  // 420 người share khớp link với hội viên 1–420, ghi link dạng khác với bên hội viên
  for (let i = 1; i <= 420; i++) {
    const m = members[i - 1];
    const link = m.isId
      ? (i % 2 ? 'https://www.facebook.com/profile.php?id=' + m.id : 'https://m.facebook.com/' + m.id)
      : 'https://web.facebook.com/' + m.uname.toUpperCase() + '?__tn__=R';
    shareRows.push({ name: m.name, link });
  }
  // 10 người khớp theo tên: hội viên 941–950 khai id, người share hiện bằng username, tên viết khác dấu/hoa thường
  for (let i = 941; i <= 950; i++) {
    const m = members[i - 1];
    shareRows.push({ name: i % 2 ? boDau(m.name).toUpperCase() : m.name.toLowerCase(), link: 'https://www.facebook.com/nm.' + pad(i) });
  }
  // Hội viên 931–932: mỗi người có 2 người share trùng tên -> không được tự khớp
  for (let i = 931; i <= 932; i++) {
    const m = members[i - 1];
    shareRows.push({ name: m.name, link: 'https://www.facebook.com/amb.a' + i });
    shareRows.push({ name: m.name, link: 'https://www.facebook.com/amb.b' + i });
  }
  // 66 người share không có trong danh sách
  for (let k = 1; k <= 66; k++) {
    shareRows.push({ name: newName(), link: k % 2 ? 'https://www.facebook.com/ngoai.' + pad(k) : 'https://www.facebook.com/profile.php?id=' + (200000000000000 + k) });
  }
  shuffle(shareRows, rand);

  const membersText = ['STT\tHọ và tên\tLink Facebook']
    .concat(memberRows.map((r, k) => (k + 1) + '\t' + r.name + '\t' + r.link)).join('\n');
  const sharesText = ['# Quét lúc 10:30:00 29/11/2026 | ' + shareRows.length + ' người | cách lấy: bài share | Facebook báo: 612 lượt chia sẻ | https://www.facebook.com/chu.tool/posts/1']
    .concat(shareRows.map((r) => r.name + '\t' + r.link)).join('\n');

  const expected = { Y: 950, X: 420, K: 10, notShared: 520, invalid: 50, outsiders: 70, duplicateCount: 30 };
  return { membersText, sharesText, memberRowCount: memberRows.length, shareRowCount: shareRows.length, expected };
}

const DATA_DIR = path.join(__dirname, 'data');
const FILES = { members: 'ac1-hoi-vien.tsv', shares: 'ac1-nguoi-share.tsv', answer: 'ac1-dap-an.txt' };

function answerText(d) {
  const e = d.expected;
  return [
    'Đáp án bộ dữ liệu AC1 (' + d.memberRowCount + ' dòng hội viên + dòng tiêu đề, ' + d.shareRowCount + ' người share)',
    'X/Y = ' + e.X + '/' + e.Y,
    'Đã share (khớp link): ' + e.X,
    'Khớp theo tên — cần kiểm tra: ' + e.K,
    'Chưa thấy share công khai: ' + e.notShared,
    'Link hội viên lỗi: ' + e.invalid + ' (gồm ' + e.duplicateCount + ' dòng trùng link, 5 link share, 5 link bài viết, 5 link ảnh, 5 dòng không có link)',
    'Người share không có trong danh sách: ' + e.outsiders,
    'Thời điểm quét: 10:30:00 29/11/2026 | Facebook báo: 612 lượt chia sẻ',
    '',
  ].join('\n');
}

if (require.main === module) {
  const d = build();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, FILES.members), d.membersText + '\n', 'utf8');
  fs.writeFileSync(path.join(DATA_DIR, FILES.shares), d.sharesText + '\n', 'utf8');
  fs.writeFileSync(path.join(DATA_DIR, FILES.answer), answerText(d), 'utf8');
  console.log('Đã ghi ' + Object.values(FILES).map((f) => 'tests/data/' + f).join(', '));
}

module.exports = { build, answerText, DATA_DIR, FILES };
