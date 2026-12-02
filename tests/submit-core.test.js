// Kiểm thử đơn vị lõi Kiểm link share hội viên nộp (js/submit-core.js) — AC1, AC2, AC3.
// Chạy: node --test tests/submit-core.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');
const S = require('../js/submit-core.js');

test('AC2: parsePostUrl và extractIdsFromPostUrl nhận đủ mọi dạng link bài viết Facebook', () => {
  const cases = [
    ['https://www.facebook.com/share/p/1VjGonL8dz/', 'share_short', 'share:1VjGonL8dz'],
    ['https://fb.com/share/v/1AbCdEfGh/', 'share_short', 'share:1AbCdEfGh'],
    ['https://www.facebook.com/share/r/1XyZaBcDe/', 'share_short', 'share:1XyZaBcDe'],
    ['https://www.facebook.com/share/1ShortTok9/', 'share_short', 'share:1ShortTok9'],
    ['https://www.facebook.com/MTP.Fan/posts/pfbid02a2mX5MaAbCdEfGh12345', 'posts', 'pfbid:pfbid02a2mX5MaAbCdEfGh12345'],
    ['m.facebook.com/an.nguyen/posts/1741205907361795', 'posts', 'num:1741205907361795'],
    ['https://www.facebook.com/permalink.php?story_fbid=pfbid02AbCdEf123456&id=100012345678', 'permalink.php', 'pfbid:pfbid02AbCdEf123456'],
    ['https://www.facebook.com/story.php?story_fbid=1741205907361795&id=100044172082436', 'story.php', 'num:1741205907361795'],
    ['https://www.facebook.com/photo/?fbid=1741205114028541&set=a.123456789', 'photo', 'num:1741205114028541'],
    ['https://www.facebook.com/MTP.Fan/photos/a.123456789/1741205114028541/', 'photos', 'num:1741205114028541'],
    ['https://www.facebook.com/reel/1155337490594335/', 'reel', 'num:1155337490594335'],
    ['https://www.facebook.com/groups/381262060347025/permalink/1687000729773145/', 'group_post', 'num:1687000729773145'],
  ];

  for (const [raw, kind, expectedId] of cases) {
    const r = S.parsePostUrl(raw);
    assert.equal(r.ok, true, 'Phải chấp nhận: ' + raw);
    assert.equal(r.kind, kind, 'Sai loại link cho: ' + raw);
    assert.ok(r.postIds.includes(expectedId), `Thiếu ID ${expectedId} trong ${JSON.stringify(r.postIds)} (${raw})`);
  }

  // Link không phải bài viết phải bị loại
  const bad = [
    '',
    'không phải link',
    'https://google.com/abc',
    'https://www.facebook.com/',
    'https://www.facebook.com/an.nguyen',
    'https://www.facebook.com/profile.php?id=100012345678',
    'https://www.facebook.com/groups/381262060347025/',
    'https://www.facebook.com/share/g/1AbCdEf/',
    'https://www.facebook.com/stories/123456789/',
    'https://fb.watch/abc123/',
  ];
  for (const b of bad) {
    const r = S.parsePostUrl(b);
    assert.equal(r.ok, false, 'Phải từ chối: ' + b);
  }
});

test('parseSubmissions: đọc chuẩn dữ liệu copy từ Google Sheet (có/không tiêu đề, có thời gian, tên, đảo cột, link lỗi)', () => {
  const members = C.parseMembers([
    'Họ tên\tLink Facebook',
    'Nguyễn An\thttps://www.facebook.com/an.nguyen',
    'Trần Bình\thttps://www.facebook.com/profile.php?id=100050402503596',
    'Lê Chi\thttps://www.facebook.com/le.chi',
  ].join('\n'));

  const sheet = [
    'Dấu thời gian\tHọ và tên\tLink trang cá nhân\tLink bài share',
    '2026-12-01 08:15:00\tNguyễn An\thttps://www.facebook.com/an.nguyen\thttps://www.facebook.com/an.nguyen/posts/pfbid02ValidShare001',
    '01/12/2026 08:20\tTrần Bình\thttps://www.facebook.com/profile.php?id=100050402503596\thttps://www.facebook.com/share/p/1ShortShare2/',
    // Đảo ngược cột link hội viên <-> link bài share trên 1 dòng
    '01/12/2026 08:25\tLê Chi\thttps://www.facebook.com/le.chi/posts/pfbid02SwappedCol003\thttps://www.facebook.com/le.chi',
    // Dán nhầm link trang cá nhân vào ô link bài share
    '01/12/2026 08:30\tNguyễn An\thttps://www.facebook.com/an.nguyen\thttps://www.facebook.com/an.nguyen',
    // Người ngoài danh sách hội viên
    '01/12/2026 08:35\tKhách lạ\thttps://www.facebook.com/nguoi.la\thttps://www.facebook.com/nguoi.la/posts/pfbid02OutsiderPost4',
  ].join('\n');

  const parsed = S.parseSubmissions(sheet, members);
  assert.equal(parsed.columns.time, 0);
  assert.equal(parsed.columns.name, 1);
  assert.equal(parsed.columns.member, 2);
  assert.equal(parsed.columns.share, 3);
  assert.equal(parsed.rows.length, 5);

  assert.equal(parsed.rows[0].memberKey, 'u:an.nguyen');
  assert.equal(parsed.rows[0].inMemberList, true);
  assert.equal(parsed.rows[0].shareParsed.ok, true);

  assert.equal(parsed.rows[1].memberKey, 'id:100050402503596');
  assert.equal(parsed.rows[1].shareParsed.isShortShare, true);

  // Dòng đảo cột được tự sửa lại đúng vai trò
  assert.equal(parsed.rows[2].memberKey, 'u:le.chi');
  assert.equal(parsed.rows[2].shareParsed.ok, true);
  assert.equal(parsed.rows[2].shareParsed.postIds.includes('pfbid:pfbid02SwappedCol003'), true);

  // Dòng dán nhầm link trang cá nhân vào cột bài share -> shareParsed.ok === false
  assert.equal(parsed.rows[3].memberKey, 'u:an.nguyen');
  assert.equal(parsed.rows[3].shareParsed.ok, false);

  // Người ngoài danh sách
  assert.equal(parsed.rows[4].memberKey, 'u:nguoi.la');
  assert.equal(parsed.rows[4].inMemberList, false);
});

test('AC1 & AC3: evaluateVerification và summarizeSubmissions tính đúng 5 trạng thái, X/Y, nộp nhiều link, chưa nộp, ngoài danh sách', () => {
  const members = C.parseMembers([
    'Nguyễn An\thttps://www.facebook.com/an.nguyen',
    'Trần Bình\thttps://www.facebook.com/profile.php?id=100050402503596',
    'Lê Chi\thttps://www.facebook.com/le.chi',
    'Phạm Dũng\thttps://www.facebook.com/pham.dung',
    'Hoàng Em\thttps://www.facebook.com/hoang.em',
    'Vũ Phong\thttps://www.facebook.com/vu.phong', // Chưa nộp link
  ].join('\n'));

  const sheet = [
    // 1. An: nộp 1 link sai bài + 2 link hợp lệ -> chỉ tính 1 lần trong X (AC3)
    'Nguyễn An\thttps://www.facebook.com/an.nguyen\thttps://www.facebook.com/an.nguyen/posts/pfbid02WrongPost0001',
    'Nguyễn An\thttps://www.facebook.com/an.nguyen\thttps://www.facebook.com/an.nguyen/posts/pfbid02ValidAn000001',
    'Nguyễn An\thttps://www.facebook.com/an.nguyen\thttps://www.facebook.com/share/p/1ValidAnShort/',
    // 2. Bình (lưu bằng id số): nộp link share hợp lệ mở ra có cả u:tran.binh và id:100050402503596
    'Trần Bình\thttps://www.facebook.com/profile.php?id=100050402503596\thttps://www.facebook.com/tran.binh/posts/pfbid02ValidBinh0002',
    // 3. Chi: nộp bài của người khác đăng (wrong_author)
    'Lê Chi\thttps://www.facebook.com/le.chi\thttps://www.facebook.com/other.user/posts/pfbid02OtherAuth0003',
    // 4. Dũng: bài đã xoá / riêng tư (unavailable)
    'Phạm Dũng\thttps://www.facebook.com/pham.dung\thttps://www.facebook.com/pham.dung/posts/9999999999999999',
    // 5. Em: nộp link không phải bài viết (invalid_link)
    'Hoàng Em\thttps://www.facebook.com/hoang.em\thttps://www.facebook.com/hoang.em',
    // 6. Người ngoài danh sách hội viên nộp link hợp lệ -> hiện riêng ở outsiders, KHÔNG cộng vào X/Y
    'Khách Lạ\thttps://www.facebook.com/khach.la\thttps://www.facebook.com/khach.la/posts/pfbid02ValidGuest009',
  ].join('\n');

  const parsed = S.parseSubmissions(sheet, members);
  const origInfo = {
    postIds: ['num:1744562633692789', 'num:1155337490594335'],
    authorKeys: ['u:mtp.fan', 'id:100044172082436'],
    finalUrl: 'https://www.facebook.com/reel/1155337490594335/',
  };

  const resultsMap = {};
  const mockExt = {
    'sub-1': { status: 'ok', authorKeys: ['u:an.nguyen'], authorName: 'Nguyễn An', ownPostIds: ['pfbid:pfbid02WrongPost0001'], sharedPostIds: ['num:999888777666'], hasEmbeddedShare: true },
    'sub-2': { status: 'ok', authorKeys: ['u:an.nguyen'], authorName: 'Nguyễn An', ownPostIds: ['pfbid:pfbid02ValidAn000001'], sharedPostIds: ['num:1744562633692789'], hasEmbeddedShare: true },
    'sub-3': { status: 'ok', authorKeys: ['u:an.nguyen'], authorName: 'Nguyễn An', ownPostIds: ['num:222333444555'], sharedPostIds: ['num:1155337490594335'], hasEmbeddedShare: true },
    'sub-4': { status: 'ok', authorKeys: ['u:tran.binh', 'id:100050402503596'], authorName: 'Trần Bình', ownPostIds: ['pfbid:pfbid02ValidBinh0002'], sharedPostIds: ['num:1744562633692789'], hasEmbeddedShare: true },
    'sub-5': { status: 'ok', authorKeys: ['u:other.user'], authorName: 'Người Khác', ownPostIds: ['pfbid:pfbid02OtherAuth0003'], sharedPostIds: ['num:1744562633692789'], hasEmbeddedShare: true },
    'sub-6': { status: 'unavailable', note: 'Bài viết đã xoá hoặc để riêng tư' },
    // sub-7 là invalid_link, không cần qua extension
    'sub-8': { status: 'ok', authorKeys: ['u:khach.la'], authorName: 'Khách Lạ', ownPostIds: ['pfbid:pfbid02ValidGuest009'], sharedPostIds: ['num:1744562633692789'], hasEmbeddedShare: true },
  };

  for (const row of parsed.rows) {
    resultsMap[row.id] = S.evaluateVerification(row, origInfo, mockExt[row.id]);
  }

  // Kiểm đúng 5 trạng thái từng dòng (AC1)
  assert.equal(resultsMap['sub-1'].status, S.STATUS.WRONG_POST);
  assert.equal(resultsMap['sub-2'].status, S.STATUS.VALID);
  assert.equal(resultsMap['sub-3'].status, S.STATUS.VALID);
  assert.equal(resultsMap['sub-4'].status, S.STATUS.VALID);
  assert.equal(resultsMap['sub-5'].status, S.STATUS.WRONG_AUTHOR);
  assert.equal(resultsMap['sub-6'].status, S.STATUS.UNAVAILABLE);
  assert.equal(resultsMap['sub-7'].status, S.STATUS.INVALID_LINK);
  assert.equal(resultsMap['sub-8'].status, S.STATUS.VALID);

  const summary = S.summarizeSubmissions(members, parsed, resultsMap);
  assert.equal(summary.Y, 6);
  assert.equal(summary.X, 2); // Chỉ An (1 lần dù có 2 link đúng + 1 link sai) và Bình
  assert.equal(summary.groups.validMembers.length, 2);
  assert.equal(summary.groups.notSubmitted.length, 1);
  assert.equal(summary.groups.notSubmitted[0].member.name, 'Vũ Phong');
  assert.equal(summary.groups.failedMembers.length, 3); // Chi, Dũng, Em
  assert.equal(summary.groups.outsiders.length, 1);
  assert.equal(summary.groups.outsiders[0].sub.memberKey, 'u:khach.la');

  // Nộp thẳng link bài gốc (không phải bài share) -> không hợp lệ
  const directSub = {
    id: 'direct',
    memberKey: 'u:an.nguyen',
    rawShareLink: 'https://www.facebook.com/reel/1155337490594335/',
    shareParsed: S.parsePostUrl('https://www.facebook.com/reel/1155337490594335/'),
  };
  const directEv = S.evaluateVerification(directSub, origInfo, {
    status: 'ok',
    authorKeys: ['u:mtp.fan'],
    authorName: 'M-TP',
    ownPostIds: ['num:1155337490594335'],
    sharedPostIds: [],
    hasEmbeddedShare: false,
  });
  assert.equal(directEv.status, S.STATUS.WRONG_AUTHOR);
});

test('toSubmitTSV: xuất đủ cột, không bị lỗi formula injection Excel', () => {
  const members = C.parseMembers('=CMD()\thttps://www.facebook.com/an.nguyen\nChưa Nộp\thttps://www.facebook.com/chua.nop');
  const parsed = S.parseSubmissions('https://www.facebook.com/an.nguyen\thttps://www.facebook.com/an.nguyen/posts/pfbid02Valid123456', members);
  const ev = S.evaluateVerification(parsed.rows[0], { postIds: ['num:1111111'] }, {
    status: 'ok',
    authorKeys: ['u:an.nguyen'],
    authorName: 'An',
    ownPostIds: ['pfbid:pfbid02Valid123456'],
    sharedPostIds: ['num:1111111'],
    hasEmbeddedShare: true,
  });
  const summary = S.summarizeSubmissions(members, parsed, { 'sub-1': ev });

  const tsvAll = S.toSubmitTSV(summary, 'allLinks');
  assert.match(tsvAll, /'=CMD\(\)/);
  assert.match(tsvAll, /Hợp lệ/);

  const tsvMiss = S.toSubmitTSV(summary, 'notSubmitted');
  assert.match(tsvMiss, /Chưa Nộp/);
  assert.match(tsvMiss, /Chưa nộp link/);
});

test('Chế độ chỉ dán link bài share (không cần cột link trang cá nhân): tự khớp hội viên theo người đăng', () => {
  const members = C.parseMembers([
    'Lê Vanh\thttps://www.facebook.com/le.vanh.584361',
    'Trần Bình\thttps://www.facebook.com/profile.php?id=100050402503596',
    'Chưa Nộp\thttps://www.facebook.com/chua.nop',
  ].join('\n'));

  // 1. Chỉ dán mỗi dòng đúng 1 link bài share (có cả 1 dòng lỡ dán nhầm link trang cá nhân)
  const shareOnly = [
    'https://www.facebook.com/share/p/1ValidVanh/',
    'https://www.facebook.com/le.vanh.584361/posts/pfbid02ValidVanh2',
    'https://www.facebook.com/share/p/1WrongPostBinh/',
    'https://www.facebook.com/share/p/1ValidOutsider/',
    'https://www.facebook.com/share/p/1DeletedPost/',
    'https://www.facebook.com/le.vanh.584361', // dán nhầm link profile -> Link lỗi
  ].join('\n');

  const parsed = S.parseSubmissions(shareOnly, members);
  assert.equal(parsed.rows.length, 6);
  for (const r of parsed.rows) {
    assert.equal(r.hasMemberLink, false, 'Không có link trang cá nhân riêng ở dòng ' + r.line);
  }
  assert.equal(parsed.rows[0].shareParsed.ok, true);
  assert.equal(parsed.rows[5].shareParsed.ok, false); // dán nhầm link profile -> Link lỗi

  // Trước khi bấm Check: chưa bị đẩy nhầm sang Ngoài danh sách hội viên
  const beforeCheck = S.summarizeSubmissions(members, parsed, {});
  assert.equal(beforeCheck.groups.outsiders.length, 0);
  assert.equal(beforeCheck.groups.allLinks.length, 6);

  const origInfo = { postIds: ['num:1744562633692789'], authorKeys: ['u:mtp.fan'] };
  const ext = {
    'sub-1': { status: 'ok', authorKeys: ['u:le.vanh.584361'], authorName: 'Lê Vanh', authorUrl: 'https://www.facebook.com/le.vanh.584361', ownPostIds: ['num:111'], sharedPostIds: ['num:1744562633692789'], hasEmbeddedShare: true },
    'sub-2': { status: 'ok', authorKeys: ['u:le.vanh.584361'], authorName: 'Lê Vanh', authorUrl: 'https://www.facebook.com/le.vanh.584361', ownPostIds: ['pfbid:pfbid02ValidVanh2'], sharedPostIds: ['num:1744562633692789'], hasEmbeddedShare: true },
    'sub-3': { status: 'ok', authorKeys: ['u:tran.binh', 'id:100050402503596'], authorName: 'Trần Bình', authorUrl: 'https://www.facebook.com/tran.binh', ownPostIds: ['num:222'], sharedPostIds: ['num:999999999'], hasEmbeddedShare: true },
    'sub-4': { status: 'ok', authorKeys: ['u:nguoi.ngoai'], authorName: 'Khách Ngoài', authorUrl: 'https://www.facebook.com/nguoi.ngoai', ownPostIds: ['num:333'], sharedPostIds: ['num:1744562633692789'], hasEmbeddedShare: true },
    'sub-5': { status: 'unavailable', note: 'Bài đã xoá hoặc riêng tư' },
  };
  const resultsMap = {};
  for (const r of parsed.rows) {
    resultsMap[r.id] = S.evaluateVerification(r, origInfo, ext[r.id]);
  }

  assert.equal(resultsMap['sub-1'].status, S.STATUS.VALID);
  assert.equal(resultsMap['sub-2'].status, S.STATUS.VALID);
  assert.equal(resultsMap['sub-3'].status, S.STATUS.WRONG_POST);
  assert.equal(resultsMap['sub-4'].status, S.STATUS.VALID);
  assert.equal(resultsMap['sub-5'].status, S.STATUS.UNAVAILABLE);
  assert.equal(resultsMap['sub-6'].status, S.STATUS.INVALID_LINK);

  const summary = S.summarizeSubmissions(members, parsed, resultsMap);
  assert.equal(summary.X, 1); // Lê Vanh nộp 2 link hợp lệ -> tính 1 lần
  assert.equal(summary.Y, 3);
  assert.equal(summary.groups.validMembers.length, 1);
  assert.equal(summary.groups.validMembers[0].member.key, 'u:le.vanh.584361');
  assert.equal(summary.groups.failedMembers.length, 1);
  assert.equal(summary.groups.failedMembers[0].member.key, 'id:100050402503596');
  assert.equal(summary.groups.notSubmitted.length, 1);
  assert.equal(summary.groups.notSubmitted[0].member.key, 'u:chua.nop');
  assert.equal(summary.groups.outsiders.length, 1);
  assert.equal(summary.groups.outsiders[0].authorName, 'Khách Ngoài');

  const tsv = S.toSubmitTSV(summary, 'all');
  assert.match(tsv, /Lê Vanh/);
  assert.match(tsv, /Khách Ngoài/);

  // 2. Bảng Google Sheet chỉ gồm Thời gian + Tên + Link bài share (không có cột link trang cá nhân)
  const sheetNoProf = [
    'Thời gian\tHọ và tên\tLink bài share',
    '02/12/2026 14:00\tLê Vanh\thttps://www.facebook.com/share/p/1ValidVanh/',
    '02/12/2026 14:05\tTrần Bình\thttps://www.facebook.com/tran.binh',
  ].join('\n');
  const p2 = S.parseSubmissions(sheetNoProf, members);
  assert.equal(p2.columns.member, -1);
  assert.equal(p2.columns.share, 2);
  assert.equal(p2.rows[0].hasMemberLink, false);
  assert.equal(p2.rows[0].shareParsed.ok, true);
  assert.equal(p2.rows[1].hasMemberLink, false);
  assert.equal(p2.rows[1].shareParsed.ok, false);
});

