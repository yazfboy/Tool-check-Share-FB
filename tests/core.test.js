// Test logic lõi của trang điểm danh. Chạy: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../js/core.js');

const keyOf = (s) => core.normalizeLink(s).key;
const codeOf = (s) => core.normalizeLink(s).code;

// ---------- Chuẩn hoá link (PLAN mục 2 "Khớp hội viên", AC2, AC3) ----------

test('AC2: các dạng link username của cùng một người ra cùng một khoá', () => {
  const variants = [
    'https://www.facebook.com/abc.xyz',
    'm.facebook.com/Abc.Xyz/',
    'fb.com/abc.xyz?mibextid=ZbWKwL',
    'facebook.com/abc.xyz/about',
    'https://web.facebook.com/abc.xyz#',
    'http://mbasic.facebook.com/abc.xyz?refid=17&_rdr',
    '  https://www.facebook.com/ABC.XYZ/  ',
  ];
  for (const v of variants) assert.equal(keyOf(v), 'u:abc.xyz', v);
});

test('AC2: profile.php?id=, /people/.../ID, /groups/.../user/ID cùng là id 123', () => {
  const variants = [
    'https://www.facebook.com/profile.php?id=123&mibextid=ZbWKwL',
    'profile.php?id=123&...',
    'https://m.facebook.com/profile.php/?id=123&sk=about',
    'https://www.facebook.com/people/Ten/123',
    '/people/Ten/123',
    'https://www.facebook.com/people/Nguy%E1%BB%85n-V%C4%83n-A/123/',
    'https://www.facebook.com/groups/999/user/123/',
    '/groups/999/user/123/',
    'https://www.facebook.com/123',
  ];
  for (const v of variants) assert.equal(keyOf(v), 'id:123', v);
});

test('link hợp lệ có link chuẩn để mở', () => {
  assert.equal(core.normalizeLink('m.facebook.com/Abc.Xyz/').url, 'https://www.facebook.com/abc.xyz');
  assert.equal(core.normalizeLink('/groups/999/user/123/').url, 'https://www.facebook.com/profile.php?id=123');
});

test('AC3: link rút gọn facebook.com/share/... bị báo lỗi kèm lý do', () => {
  for (const v of ['https://www.facebook.com/share/1AbCdEf/', 'https://www.facebook.com/share/p/1AbC/', 'facebook.com/share/r/xyz']) {
    const r = core.normalizeLink(v);
    assert.equal(r.ok, false, v);
    assert.equal(r.code, 'share', v);
    assert.ok(r.reason.length > 0, v);
  }
});

test('AC3: link bài viết, ảnh, video không phải trang cá nhân', () => {
  const cases = [
    ['https://www.facebook.com/abc.xyz/posts/pfbid02AbC', 'post'],
    ['https://www.facebook.com/permalink.php?story_fbid=1&id=2', 'post'],
    ['https://www.facebook.com/story.php?story_fbid=1&id=2', 'post'],
    ['https://www.facebook.com/groups/999/posts/123/', 'post'],
    ['https://www.facebook.com/groups/999/permalink/123/', 'post'],
    ['https://www.facebook.com/photo/?fbid=1&set=a.2', 'photo'],
    ['https://www.facebook.com/photo.php?fbid=1', 'photo'],
    ['https://www.facebook.com/abc.xyz/photos/a.1/2/', 'photo'],
    ['https://www.facebook.com/watch/?v=1', 'video'],
    ['https://www.facebook.com/reel/123', 'video'],
    ['https://www.facebook.com/abc.xyz/videos/123/', 'video'],
  ];
  for (const [v, code] of cases) assert.equal(codeOf(v), code, v);
});

test('link không phải trang cá nhân hoặc không phải Facebook bị báo lỗi', () => {
  const cases = [
    ['https://zalo.me/0912345678', 'not-facebook'],
    ['https://notfacebook.com/abc.xyz', 'not-facebook'],
    ['https://www.facebook.com/', 'not-profile'],
    ['https://www.facebook.com/profile.php', 'not-profile'],
    ['https://www.facebook.com/groups/999', 'group'],
    ['https://fb.me/abc', 'short-link'],
  ];
  for (const [v, code] of cases) assert.equal(codeOf(v), code, v);
});

// ---------- Chuẩn hoá tên ----------

test('tên so bỏ dấu, không phân biệt hoa thường', () => {
  assert.equal(core.normalizeName('  NGUYỄN   Văn Đức '), 'nguyen van duc');
  assert.equal(core.normalizeName('Nguyễn Văn Đức'), core.normalizeName('nguyen van duc'));
  // Tiếng Việt dạng tổ hợp (NFD) và dựng sẵn (NFC) phải như nhau
  assert.equal(core.normalizeName('Lê Thị Hương'.normalize('NFD')), 'le thi huong');
});

// ---------- Đọc danh sách hội viên ----------

const pick = (rows, f) => rows.map((r) => r[f]);

test('dán 3 cột STT, Tên, Link có dòng tiêu đề: bỏ tiêu đề, lấy đúng STT, tên, link', () => {
  const text = 'STT\tHọ và tên\tLink Facebook\n1\tNguyễn Văn An\thttps://www.facebook.com/an.nguyen\n2\tTrần Thị Bình\tm.facebook.com/profile.php?id=100012345';
  const p = core.parseMembers(text);
  assert.equal(p.header && p.header.line, 1);
  assert.deepEqual(pick(p.rows, 'line'), [2, 3]);
  assert.deepEqual(pick(p.rows, 'stt'), ['1', '2']);
  assert.deepEqual(pick(p.rows, 'name'), ['Nguyễn Văn An', 'Trần Thị Bình']);
  assert.deepEqual(pick(p.rows, 'key'), ['u:an.nguyen', 'id:100012345']);
});

test('dán 3 cột không có tiêu đề vẫn nhận ra cột STT, tên, link', () => {
  const p = core.parseMembers('1\tNguyễn A\thttps://www.facebook.com/a.one\n2\tTrần B\thttps://www.facebook.com/b.two\r\n');
  assert.equal(p.header, null);
  assert.deepEqual(pick(p.rows, 'stt'), ['1', '2']);
  assert.deepEqual(pick(p.rows, 'name'), ['Nguyễn A', 'Trần B']);
});

test('mỗi dòng một link, dòng trống bị bỏ qua', () => {
  const p = core.parseMembers('https://www.facebook.com/a.one\n\n   \nfb.com/b.two\n');
  assert.deepEqual(pick(p.rows, 'key'), ['u:a.one', 'u:b.two']);
  assert.deepEqual(pick(p.rows, 'line'), [1, 4]);
  assert.deepEqual(pick(p.rows, 'name'), ['', '']);
});

test('cột link đứng trước cột tên', () => {
  const p = core.parseMembers('https://www.facebook.com/a.one\tNguyễn A\nhttps://www.facebook.com/b.two\tTrần B');
  assert.deepEqual(pick(p.rows, 'name'), ['Nguyễn A', 'Trần B']);
  assert.deepEqual(pick(p.rows, 'key'), ['u:a.one', 'u:b.two']);
});

test('tên và link chung một ô ("Tên - link", "link (Tên)")', () => {
  const p = core.parseMembers('Nguyễn Văn An - https://www.facebook.com/an.nguyen\nhttps://www.facebook.com/binh.tran (Trần Bình)');
  assert.deepEqual(pick(p.rows, 'name'), ['Nguyễn Văn An', 'Trần Bình']);
  assert.deepEqual(pick(p.rows, 'key'), ['u:an.nguyen', 'u:binh.tran']);
});

test('nhiều cột phụ (SĐT, ghi chú) không lẫn vào tên', () => {
  const text = 'STT\tHọ tên\tSĐT\tFacebook\tGhi chú\n1\tNguyễn A\t0912345678\thttps://www.facebook.com/a.one\tTrưởng nhóm\n2\tTrần B\t0987654321\thttps://www.facebook.com/b.two\t';
  const p = core.parseMembers(text);
  assert.deepEqual(pick(p.rows, 'name'), ['Nguyễn A', 'Trần B']);
  assert.deepEqual(pick(p.rows, 'stt'), ['1', '2']);
});

test('cột Họ đệm và Tên tách riêng thì ghép lại thành họ tên', () => {
  const p = core.parseMembers('STT\tHọ đệm\tTên\tLink\n1\tNguyễn Văn\tAn\thttps://www.facebook.com/a.one');
  assert.deepEqual(pick(p.rows, 'name'), ['Nguyễn Văn An']);
});

test('AC3: dòng có tên nhưng không có link là dòng lỗi', () => {
  const p = core.parseMembers('1\tNguyễn A\thttps://www.facebook.com/a.one\n2\tTrần B\t\n\t\t\n3\tLê C\thttps://www.facebook.com/c.three');
  assert.deepEqual(pick(p.rows, 'line'), [1, 2, 4]);
  assert.equal(p.rows[1].ok, false);
  assert.equal(p.rows[1].code, 'no-link');
  assert.equal(p.rows[1].name, 'Trần B');
});

test('ô có xuống dòng (Excel bọc trong ngoặc kép) không làm vỡ dòng', () => {
  const p = core.parseMembers('1\t"Nguyễn Văn An\n(Bin)"\thttps://www.facebook.com/a.one\n2\tTrần B\thttps://www.facebook.com/b.two');
  assert.deepEqual(pick(p.rows, 'name'), ['Nguyễn Văn An (Bin)', 'Trần B']);
  assert.deepEqual(pick(p.rows, 'line'), [1, 3]);
});

// ---------- Đọc danh sách người share ----------

test('đọc được đầu ra của collector.js (dòng # và Tên<TAB>Link)', () => {
  const text = [
    '# Quét lúc 09:15:00 29/11/2026 | 3 người | cách lấy: bài share | https://www.facebook.com/chu.tool/posts/123',
    'Nguyễn Văn An\thttps://www.facebook.com/an.nguyen',
    'Trần Bình\thttps://www.facebook.com/profile.php?id=100012345',
    '(không rõ tên)\thttps://www.facebook.com/x.y.z',
  ].join('\n');
  const s = core.parseShares(text);
  assert.deepEqual(s.sharers.map((x) => x.key), ['u:an.nguyen', 'id:100012345', 'u:x.y.z']);
  assert.deepEqual(s.sharers.map((x) => x.name), ['Nguyễn Văn An', 'Trần Bình', '']);
  assert.equal(s.meta.scanTime, '09:15:00 29/11/2026');
  assert.equal(s.meta.seenCount, 3);
  assert.equal(s.meta.postUrl, 'https://www.facebook.com/chu.tool/posts/123');
  assert.equal(s.meta.fbCount, null);
});

test('dòng đầu có "Facebook báo: ..." thì lấy nguyên văn số share Facebook báo', () => {
  const s = core.parseShares('# Quét lúc 09:15:00 29/11/2026 | 1 người | Facebook báo: 1.234 lượt chia sẻ\nA\thttps://www.facebook.com/a.one');
  assert.equal(s.meta.fbCount, '1.234 lượt chia sẻ');
});

test('người share trùng link chỉ tính một lần, dòng không có link trang cá nhân bị bỏ qua và đếm lại', () => {
  const s = core.parseShares('https://www.facebook.com/a.one\nm.facebook.com/A.One/\nhttps://www.facebook.com/share/abc\nKhông có link gì');
  assert.deepEqual(s.sharers.map((x) => x.key), ['u:a.one']);
  assert.equal(s.duplicateCount, 1);
  assert.deepEqual(s.ignored.map((x) => x.code), ['share', 'no-link']);
  assert.equal(s.meta, null);
});

test('dòng dữ liệu có cột STT ghi "#1" không bị coi là dòng thông tin lần quét', () => {
  const s = core.parseShares([
    '# Quét lúc 09:15:00 29/11/2026 | 2 người',
    '#1\tNguyễn Văn An\thttps://www.facebook.com/an.nguyen',
    '#2\tTrần Bình\thttps://www.facebook.com/binh.tran',
  ].join('\n'));
  assert.deepEqual(s.sharers.map((x) => x.key), ['u:an.nguyen', 'u:binh.tran']);
  assert.deepEqual(s.sharers.map((x) => x.line), [2, 3]);
  assert.equal(s.meta.scanTime, '09:15:00 29/11/2026');
});

test('ô nhiều dòng (Alt+Enter) có dòng phụ bắt đầu bằng # vẫn giữ nguyên ô, không mất link', () => {
  const s = core.parseShares([
    '"Nguyễn Văn An\n#TeamA"\thttps://www.facebook.com/an.nguyen',
    'B\thttps://www.facebook.com/b.one',
  ].join('\n'));
  assert.deepEqual(s.sharers.map((x) => x.key), ['u:an.nguyen', 'u:b.one']);
  assert.equal(s.ignored.length, 0);
  assert.equal(s.meta, null);
});

test('dòng "# Quét lúc…" bị Excel/Sheets bọc ngoặc kép (có dấu " hoặc Alt+Enter) vẫn đọc đủ thời điểm và Facebook báo', () => {
  const quoted = core.parseShares([
    '"# Quét lúc 09:15:00 29/11/2026 | 2 người | Facebook báo: ""23"" lượt chia sẻ | https://www.facebook.com/a/posts/1"\t',
    'Nguyễn Văn An\thttps://www.facebook.com/an.nguyen',
  ].join('\n'));
  assert.equal(quoted.meta.scanTime, '09:15:00 29/11/2026');
  assert.equal(quoted.meta.fbCount, '"23" lượt chia sẻ');
  assert.equal(quoted.meta.postUrl, 'https://www.facebook.com/a/posts/1');
  assert.equal(quoted.ignored.length, 0);
  assert.deepEqual(quoted.sharers.map((x) => [x.line, x.key]), [[2, 'u:an.nguyen']]);

  const multiline = core.parseShares([
    '"# Quét lúc 09:15:00\n29/11/2026 | 1 người |\nFacebook báo: 23 lượt chia sẻ"\t',
    'Trần Bình\thttps://www.facebook.com/binh.tran',
  ].join('\n'));
  assert.equal(multiline.meta.scanTime, '09:15:00 29/11/2026');
  assert.equal(multiline.meta.fbCount, '23 lượt chia sẻ');
  assert.equal(multiline.ignored.length, 0);
  assert.deepEqual(multiline.sharers.map((x) => [x.line, x.key]), [[4, 'u:binh.tran']]);
});

// ---------- Đối chiếu ----------

const lines = (arr, f) => arr.map((it) => (f ? f(it) : it.member.line));

test('AC2: khớp link dù hai bên viết link khác dạng; X/Y đếm đúng', () => {
  const members = 'https://www.facebook.com/a.one\nhttps://www.facebook.com/profile.php?id=123\nhttps://www.facebook.com/people/Ten/456';
  const shares = 'm.facebook.com/A.One/\nhttps://www.facebook.com/groups/999/user/123/\nfb.com/789';
  const r = core.compare(members, shares);
  assert.equal(r.X, 2);
  assert.equal(r.Y, 3);
  assert.deepEqual(lines(r.groups.shared), [1, 2]);
  assert.deepEqual(lines(r.groups.notShared), [3]);
  assert.deepEqual(r.groups.outsiders.map((o) => o.sharer.key), ['id:789']);
});

test('AC3: link lỗi và dòng không link vào nhóm lỗi, không tính vào Y; link trùng tính một lần và bị báo', () => {
  const members = [
    'Nguyễn A\thttps://www.facebook.com/a.one',
    'Trần B\thttps://www.facebook.com/share/1AbC/',
    'Lê C\thttps://www.facebook.com/c.three/posts/pfbid0AbC',
    'Phạm D\thttps://www.facebook.com/photo/?fbid=1',
    'Hoàng E\t',
    'Nguyễn A (dòng lặp)\tm.facebook.com/A.One',
    'Vũ G\thttps://www.facebook.com/g.seven',
  ].join('\n');
  const r = core.compare(members, 'https://www.facebook.com/a.one');
  assert.equal(r.Y, 2);
  assert.equal(r.X, 1);
  assert.deepEqual(lines(r.groups.invalid), [2, 3, 4, 5, 6]);
  assert.deepEqual(r.groups.invalid.map((it) => it.code), ['share', 'post', 'photo', 'no-link', 'duplicate']);
  assert.ok(r.groups.invalid.every((it) => it.reason.length > 0));
  assert.equal(r.groups.invalid[4].dupOf, 1);
  assert.equal(r.duplicateCount, 1);
});

test('AC4: hội viên khai profile.php?id=, người share có username trùng tên (khác dấu, hoa thường) thì khớp theo tên', () => {
  const r = core.compare('Nguyễn Văn An\thttps://www.facebook.com/profile.php?id=111', 'NGUYEN van an\thttps://www.facebook.com/an.nguyen');
  assert.equal(r.X, 0);
  assert.equal(r.K, 1);
  assert.equal(r.groups.nameMatched.length, 1);
  assert.equal(r.groups.nameMatched[0].sharer.key, 'u:an.nguyen');
  assert.equal(r.groups.notShared.length, 0);
  assert.equal(r.groups.outsiders.length, 0);
});

test('AC4: có 2 người share trùng tên đó thì không tự khớp', () => {
  const shares = 'Nguyễn Văn An\thttps://www.facebook.com/an.nguyen\nNguyễn Văn An\thttps://www.facebook.com/an.nguyen.2';
  const r = core.compare('Nguyễn Văn An\thttps://www.facebook.com/profile.php?id=111', shares);
  assert.equal(r.K, 0);
  assert.equal(r.groups.nameMatched.length, 0);
  assert.equal(r.groups.notShared.length, 1);
  assert.equal(r.groups.outsiders.length, 2);
});

test('khớp theo tên cả chiều ngược lại: hội viên khai username, người share hiện bằng id', () => {
  const r = core.compare('Trần Bình\thttps://www.facebook.com/binh.tran', 'Tran Binh\thttps://www.facebook.com/profile.php?id=222');
  assert.equal(r.K, 1);
});

test('không khớp theo tên khi hai bên cùng là username (hoặc cùng là id)', () => {
  const r1 = core.compare('Lê C\thttps://www.facebook.com/c.le', 'Lê C\thttps://www.facebook.com/c.le.2');
  assert.equal(r1.K, 0);
  const r2 = core.compare('Lê C\thttps://www.facebook.com/profile.php?id=1', 'Lê C\thttps://www.facebook.com/profile.php?id=2');
  assert.equal(r2.K, 0);
});

test('2 hội viên trùng tên chưa khớp thì không tự khớp theo tên', () => {
  const members = 'Lê C\thttps://www.facebook.com/profile.php?id=1\nLê C\thttps://www.facebook.com/profile.php?id=2';
  const r = core.compare(members, 'Lê C\thttps://www.facebook.com/c.le');
  assert.equal(r.K, 0);
});

test('người share không rõ tên không bao giờ khớp theo tên', () => {
  const r = core.compare('\thttps://www.facebook.com/profile.php?id=1', '(không rõ tên)\thttps://www.facebook.com/x.y.z');
  assert.equal(r.K, 0);
});

test('danh sách share rỗng: mọi hội viên hợp lệ ở nhóm chưa thấy share', () => {
  const r = core.compare('https://www.facebook.com/a.one\nhttps://www.facebook.com/b.two', '');
  assert.equal(r.X, 0);
  assert.equal(r.Y, 2);
  assert.equal(r.groups.notShared.length, 2);
});

// ---------- Xuất ra Excel / Google Sheets ----------

const sampleResult = () =>
  core.compare(
    'STT\tTên\tLink\n1\tNguyễn Văn An\thttps://www.facebook.com/an.nguyen\n2\t=Trần Bình\thttps://www.facebook.com/b.two\n3\tLê Thị Hương\thttps://www.facebook.com/huong.le',
    'Nguyễn Văn An\thttps://www.facebook.com/an.nguyen\nNgười lạ\thttps://www.facebook.com/nguoi.la',
  );

test('copy danh sách chưa thấy share: mỗi dòng cùng số cột, giữ tiếng Việt có dấu', () => {
  const out = core.toTSV(sampleResult(), 'notShared').split('\n');
  const width = out[0].split('\t').length;
  assert.ok(out.every((l) => l.split('\t').length === width));
  assert.ok(out.some((l) => l.includes('Lê Thị Hương') && l.includes('https://www.facebook.com/huong.le')));
  assert.ok(!out.some((l) => l.includes('Nguyễn Văn An')));
});

test('copy toàn bộ: có đủ các nhóm, bảng chi tiết cùng số cột, ô bắt đầu bằng "=" không thành công thức', () => {
  const r = sampleResult();
  const out = core.toTSV(r, 'all').split('\n');
  const headIdx = out.findIndex((l) => l.startsWith('Nhóm\t'));
  assert.ok(headIdx > 0);
  const table = out.slice(headIdx);
  const width = table[0].split('\t').length;
  assert.ok(table.every((l) => l.split('\t').length === width));
  const total = r.groups.shared.length + r.groups.nameMatched.length + r.groups.notShared.length + r.groups.invalid.length + r.groups.outsiders.length;
  assert.equal(table.length - 1, total);
  assert.ok(!out.some((l) => l.split('\t').some((c) => /^[=+\-@]/.test(c))));
});

// ---------- Trường hợp biên ----------

test('link dính liền chữ, tên miền giả, chữ hoa toàn bộ', () => {
  const p = core.parseMembers('Nguyễn A:https://www.facebook.com/a.one');
  assert.deepEqual([p.rows[0].name, p.rows[0].key], ['Nguyễn A', 'u:a.one']);
  assert.equal(codeOf('https://facebook.com.vn/abc.xyz'), 'not-facebook');
  assert.equal(keyOf('HTTPS://WWW.FACEBOOK.COM/ABC.XYZ'), 'u:abc.xyz');
  assert.equal(codeOf('https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com'), 'redirect');
});

test('ô bọc ngoặc có ngoặc kép kép bên trong; tiêu đề cột STT là "#"', () => {
  const p = core.parseMembers('#\tTên\tLink\n1\t"Nguyễn ""Bin"" A"\thttps://www.facebook.com/a.one');
  assert.equal(p.header && p.header.line, 1);
  assert.deepEqual([p.rows[0].stt, p.rows[0].name], ['1', 'Nguyễn "Bin" A']);
});

test('người share trùng: dòng đầu không có tên thì lấy tên ở dòng sau', () => {
  const s = core.parseShares('https://www.facebook.com/a.one\nNguyễn A\thttps://m.facebook.com/a.one');
  assert.deepEqual(s.sharers.map((x) => [x.key, x.name]), [['u:a.one', 'Nguyễn A']]);
});

test('ghi chú: dòng được tính có ghi dòng trùng; khớp tên mơ hồ có ghi để kiểm tra tay', () => {
  const r = core.compare('https://www.facebook.com/a.one\nhttps://m.facebook.com/A.One/', 'https://www.facebook.com/a.one');
  assert.match(r.groups.shared[0].note, /dòng 2/);
  const r2 = core.compare('Nguyễn Văn An\thttps://www.facebook.com/profile.php?id=111',
    'Nguyễn Văn An\thttps://www.facebook.com/an.1\nNguyễn Văn An\thttps://www.facebook.com/an.2');
  assert.match(r2.groups.notShared[0].note, /2 người share trùng tên/);
  assert.ok(r2.groups.outsiders.every((o) => /dòng 1/.test(o.note)));
});

test('tên lấy từ phần chữ còn lại trong ô không bao giờ là một link khác', () => {
  const p = core.parseMembers('facebook.com/a.one https://www.facebook.com/a.one');
  assert.deepEqual([p.rows[0].key, p.rows[0].name], ['u:a.one', '']);
});

test('dữ liệu mẫu demo cho đúng đáp án ghi trong file', () => {
  const sandbox = { window: {} };
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require('node:path').join(__dirname, '../js/sample-data.js'), 'utf8'), sandbox);
  const S = sandbox.window.DIEM_DANH_MAU;
  const r = core.compare(S.members, S.shares);
  const g = r.groups;
  assert.deepEqual(
    { Y: r.Y, X: r.X, K: r.K, chua: g.notShared.length, loi: g.invalid.length, ngoai: g.outsiders.length, trung: r.duplicateCount },
    { Y: 14, X: 9, K: 1, chua: 4, loi: 6, ngoai: 4, trung: 1 },
  );
  assert.equal(r.shares.meta.fbCount, '23 lượt chia sẻ');
});

test('ghi chú người share ngoài danh sách nói đúng lý do không tự khớp', () => {
  const amb = core.compare('Nguyễn Văn An\thttps://www.facebook.com/profile.php?id=111',
    'Nguyễn Văn An\thttps://www.facebook.com/an.1\nNguyễn Văn An\thttps://www.facebook.com/an.2');
  assert.ok(amb.groups.outsiders.every((o) => /2 người share cùng tên/.test(o.note) && /dòng 1/.test(o.note)));
  const same = core.compare('Lê C\thttps://www.facebook.com/c.le', 'Lê C\thttps://www.facebook.com/c.le.2');
  assert.match(same.groups.outsiders[0].note, /khác link/);
  const twoMembers = core.compare('Lê C\thttps://www.facebook.com/profile.php?id=1\nLê C\thttps://www.facebook.com/profile.php?id=2',
    'Lê C\thttps://www.facebook.com/c.le');
  assert.match(twoMembers.groups.outsiders[0].note, /2 hội viên/);
});
