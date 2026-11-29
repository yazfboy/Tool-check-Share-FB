// Kiểm thử không cần trình duyệt: node --test bookmarklet/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { build, compact, inject, PATHS } from '../build.mjs';

const src = readFileSync(PATHS.src, 'utf8');
const built = build(src);
const builtCode = decodeURIComponent(built.url.slice('javascript:'.length));

// Nạp quet-share.js ở chế độ kiểm thử (TEST.noRun): chỉ lấy hàm thuần, không đụng DOM.
function loadApi(code) {
  const TEST = { noRun: true };
  const ctx = vm.createContext({ window: { __QUET_SHARE_TEST__: TEST }, URL, console });
  vm.runInContext(code, ctx);
  return TEST.api;
}

const variants = { 'nguồn (bản Console)': loadApi(src), 'bản bookmarklet đã build': loadApi(builtCode) };

const PROFILE_CASES = [
  ['https://www.facebook.com/NguyenVanA?__cft__[0]=AZXabc&__tn__=-UC%2CP-R', 'u:nguyenvana', 'https://www.facebook.com/nguyenvana'],
  ['https://m.facebook.com/nguyenvana/', 'u:nguyenvana', 'https://www.facebook.com/nguyenvana'],
  ['https://web.facebook.com/nguyen.van.a?ref=bookmarks', 'u:nguyen.van.a', 'https://www.facebook.com/nguyen.van.a'],
  ['https://facebook.com/nguyenvana', 'u:nguyenvana', 'https://www.facebook.com/nguyenvana'],
  ['https://fb.com/NguyenVanA', 'u:nguyenvana', 'https://www.facebook.com/nguyenvana'],
  ['http://mbasic.facebook.com/nguyenvana', 'u:nguyenvana', 'https://www.facebook.com/nguyenvana'],
  ['/nguyenvana?__cft__[0]=AZ&__tn__=-UC', 'u:nguyenvana', 'https://www.facebook.com/nguyenvana'],
  ['https://www.facebook.com/profile.php?id=100012345678901&__cft__[0]=AZ&__tn__=-UC%2CP-R', 'id:100012345678901', 'https://www.facebook.com/profile.php?id=100012345678901'],
  ['https://www.facebook.com/profile.php?sk=about&id=100012345678901', 'id:100012345678901', 'https://www.facebook.com/profile.php?id=100012345678901'],
  ['https://www.facebook.com/people/Nguy%E1%BB%85n-V%C4%83n-A/100012345678901/', 'id:100012345678901', 'https://www.facebook.com/profile.php?id=100012345678901'],
  ['https://www.facebook.com/groups/123456789/user/100012345678901/?__cft__[0]=AZ', 'id:100012345678901', 'https://www.facebook.com/profile.php?id=100012345678901'],
  ['https://www.facebook.com/100012345678901', 'id:100012345678901', 'https://www.facebook.com/profile.php?id=100012345678901'],
  ['https://www.facebook.com/p/Nguyen-Van-A-100064123456789/', 'id:100064123456789', 'https://www.facebook.com/profile.php?id=100064123456789']
];

const NOT_PROFILE = [
  'https://www.facebook.com/nguyenvana/posts/pfbid0abc?__cft__[0]=AZ',
  'https://www.facebook.com/nguyenvana/photos/a.1/2',
  'https://www.facebook.com/permalink.php?story_fbid=1&id=100012345678901',
  'https://www.facebook.com/story.php?story_fbid=1&id=2',
  'https://www.facebook.com/hashtag/thanhvien',
  'https://www.facebook.com/groups/123456789/',
  'https://www.facebook.com/share/1AbCdEf/',
  'https://www.facebook.com/photo/?fbid=123',
  'https://www.facebook.com/watch/?v=1',
  'https://www.facebook.com/reel/123',
  'https://www.facebook.com/stories/123',
  'https://www.facebook.com/events/1',
  'https://www.facebook.com/me',
  'https://www.facebook.com/',
  'https://www.facebook.com/profile.php',
  'https://l.facebook.com/l.php?u=https%3A%2F%2Fexample.com',
  'https://www.example.com/nguyenvana',
  'https://notfacebook.com/nguyenvana',
  '#',
  '',
  null,
  'javascript:void(0)'
];

for (const [label, api] of Object.entries(variants)) {
  test('chuẩn hoá link trang cá nhân — ' + label, () => {
    for (const [href, key, url] of PROFILE_CASES) {
      const p = api.profileOf(href);
      assert.ok(p, 'phải nhận là trang cá nhân: ' + href);
      assert.equal(p.key, key, href);
      assert.equal(p.url, url, href);
      assert.ok(!/[?&]__(cft|tn)__/.test(p.url), 'link chuẩn không được còn tham số theo dõi: ' + p.url);
    }
    for (const href of NOT_PROFILE) assert.equal(api.profileOf(href), null, 'không phải trang cá nhân: ' + href);
  });

  test('nhận tiêu đề khung và số lượt chia sẻ — ' + label, () => {
    for (const t of ['Những người đã chia sẻ nội dung này', 'Những người đã chia sẻ', 'People who shared this', 'Lượt chia sẻ', 'Shares']) assert.ok(api.RE_TITLE.test(t), t);
    for (const t of ['Bài viết của Nguyễn Văn A', 'Chia sẻ', 'Share', 'Bình luận', '']) assert.ok(!api.RE_TITLE.test(t), t);
    for (const t of ['37 lượt chia sẻ', '1,2K lượt chia sẻ', '1.2K shares', '1 share', '40 chia sẻ']) assert.ok(api.RE_COUNT_TEXT.test(t), t);
    for (const t of ['Chia sẻ', '37 bình luận', '12 lượt thích']) assert.ok(!api.RE_COUNT_TEXT.test(t), t);
  });

  test('so tên bỏ dấu — ' + label, () => {
    assert.equal(api.foldName('  Nguyễn   Thị Lan '), 'nguyen thi lan');
    assert.equal(api.foldName('ĐẶNG Đức'), 'dang duc');
    assert.equal(api.clean('A​n B'), 'An B');
  });
}

// Hợp đồng với Phase 1: chuỗi "Copy danh sách" phải đọc đúng bằng DiemDanhCore.parseShares (js/core.js ở gốc repo).
const CORE = new URL('../../js/core.js', import.meta.url);
test('Copy danh sách đọc được bằng bộ đọc của trang điểm danh (Phase 1)', { skip: !existsSync(CORE) && 'chưa có js/core.js' }, () => {
  const core = createRequire(import.meta.url)(CORE.pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  const api = variants['bản bookmarklet đã build'];
  const res = {
    when: '07:33:18 29/11/2026', strategy: 'list', fbCount: '1,2K lượt chia sẻ', endReason: 'stopped',
    page: 'https://www.facebook.com/tacgia.baigoc/posts/pfbid0ORIGINAL',
    people: [
      { name: 'Nguyễn Văn An', url: 'https://www.facebook.com/an.nguyen' },
      { name: 'Tên\tcó tab\nxuống dòng', url: 'https://www.facebook.com/profile.php?id=100012345678901' },
      { name: '', url: 'https://www.facebook.com/x.y.z' }
    ],
    unknown: ['Trần Văn Ẩn'],
    excluded: { name: 'Tác Giả Bài Gốc', url: 'https://www.facebook.com/tacgia.baigoc' }
  };
  const parsed = core.parseShares(api.toTsv(res));
  assert.deepEqual(parsed.sharers.map((s) => s.url), res.people.map((p) => p.url));
  assert.equal(parsed.ignored.length, 0, 'không dòng nào bị bỏ: ' + JSON.stringify(parsed.ignored));
  assert.equal(parsed.duplicateCount, 0);
  assert.equal(parsed.sharers[1].name, 'Tên có tab xuống dòng');
  assert.ok(!parsed.sharers[2].name, '"(không rõ tên)" phải được coi là không có tên');
  assert.equal(parsed.meta.fbCount, '1,2K lượt chia sẻ');
  assert.equal(parsed.meta.seenCount, 3);
  assert.equal(parsed.meta.postUrl, res.page);
  assert.equal(core.parseShares(api.toTsv({ ...res, fbCount: '' })).meta.fbCount, null, 'không đọc được số thì bỏ mục Facebook báo');
});

test('build: bookmarklet giải mã lại đúng mã, không còn ký tự dễ hỏng', () => {
  assert.equal(builtCode, built.code);
  assert.ok(built.url.startsWith('javascript:(function quetSharePhase0()'));
  const body = built.url.slice('javascript:'.length);
  assert.ok(!/[\n\r\t#"<>&]/.test(body), 'còn ký tự thô có thể bị trình duyệt cắt');
  assert.ok(!/%(?![0-9A-F]{2})/.test(body), 'còn dấu % chưa mã hoá');
  assert.ok(!/[^\x00-\x7F]/.test(body), 'còn ký tự ngoài ASCII');
  assert.doesNotThrow(() => new Function(built.code));
  assert.ok(compact(src).split('\n').every((l) => !l.startsWith('//')));
});

test('build: quet-share.bookmarklet.txt và cai-dat.html khớp nguồn hiện tại', () => {
  assert.equal(readFileSync(PATHS.txt, 'utf8'), built.url + '\n', 'chạy lại: node bookmarklet/build.mjs');
  const page = readFileSync(PATHS.page, 'utf8');
  assert.equal(page, inject(page, built.block), 'chạy lại: node bookmarklet/build.mjs');
});

// Biến khai báo sau dòng start() chưa có giá trị khi lượt quét đầu tiên chạy (đã gây lỗi ở vòng QA 2).
test('không khai báo biến trạng thái sau khi đã gọi start()', () => {
  const lines = src.split(/\r?\n/);
  const at = lines.findIndex((l) => l.includes('start().catch(crash);'));
  assert.ok(at > 0, 'không thấy dòng start().catch(crash);');
  const late = lines.slice(at + 1).filter((l) => /^  var \w+/.test(l) && !/^  var SK_ATTRS\b/.test(l));
  assert.deepEqual(late, [], 'chuyển các khai báo này lên trước start(): ' + late.join(' | '));
});

test('an toàn: không chèn HTML bằng chuỗi, không bấm nút, không gửi dữ liệu đi', () => {
  const code = compact(src);
  const banned = [
    [/\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write/, 'chèn HTML bằng chuỗi (Trusted Types chặn)'],
    [/\beval\s*\(|new Function\s*\(|setTimeout\s*\(\s*['"`]|setInterval\s*\(\s*['"`]/, 'chạy chuỗi như code'],
    [/createElement\(\s*['"](style|script|iframe|link)['"]/, 'chèn thẻ style/script/iframe/link'],
    [/\.click\s*\(|dispatchEvent\s*\(|new (Mouse|Pointer|Keyboard)Event/, 'tự bấm hoặc giả lập thao tác'],
    [/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\.src\s*=|import\s*\(/, 'gửi/tải dữ liệu qua mạng'],
    [/localStorage|sessionStorage|indexedDB|document\.cookie/, 'đọc/ghi kho dữ liệu của trang Facebook']
  ];
  for (const [re, why] of banned) assert.ok(!re.test(code), 'không được có: ' + why + ' (' + re + ')');
});
