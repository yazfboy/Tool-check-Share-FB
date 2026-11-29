// Kiểm thử logic & an toàn của tiện ích mở rộng (Phase 3).
// Chạy: node --test tests/extension.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const bg = require('../extension/background.js');

const ROOT = path.join(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');

test('AC5: manifest.json chỉ xin quyền scripting, Facebook và domain web điểm danh', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['scripting']);
  for (const hp of manifest.host_permissions) {
    assert.ok(
      hp === 'https://*.facebook.com/*' ||
      hp === 'https://yazfboy.github.io/Tool-check-Share-FB/*' ||
      hp === 'http://127.0.0.1/*' ||
      hp === 'http://localhost/*',
      'quyền host ngoài phạm vi cho phép: ' + hp
    );
  }
  assert.equal(manifest.externally_connectable, undefined);
  assert.equal(manifest.content_scripts.length, 1);
  for (const m of manifest.content_scripts[0].matches) {
    assert.ok(
      m === 'https://yazfboy.github.io/Tool-check-Share-FB/*' ||
      m === 'http://127.0.0.1/*' ||
      m === 'http://localhost/*',
      'content_script match ngoài phạm vi: ' + m
    );
  }
});

test('AC5: mã nguồn tiện ích không đọc cookie/storage, không gọi mạng, không dùng innerHTML/eval', () => {
  for (const file of ['background.js', 'bridge.js', 'fb-scan.js']) {
    const src = fs.readFileSync(path.join(EXT_DIR, file), 'utf8')
      .split(/\r?\n/)
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
      .join('\n');
    const banned = [
      [/\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write/, 'chèn HTML thô'],
      [/\beval\s*\(|new Function\s*\(/, 'eval / new Function'],
      [/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/, 'gửi request mạng'],
      [/document\.cookie|chrome\.cookies|localStorage|sessionStorage|indexedDB/, 'đọc/ghi cookie hoặc kho lưu trữ'],
    ];
    for (const [re, why] of banned) {
      assert.ok(!re.test(src), file + ' chứa mẫu bị cấm (' + why + '): ' + re);
    }
  }
});

test('gói quet-share-extension.zip đã đóng gói và khớp mã nguồn hiện tại', () => {
  const out = execFileSync(process.execPath, [path.join(EXT_DIR, 'pack.mjs'), '--check'], { encoding: 'utf8' });
  assert.match(out, /OK: quet-share-extension\.zip/);
});

test('AC5: isAllowedWebUrl chỉ nhận đúng trang Điểm danh chính thức và bản local dev', () => {
  const allowed = [
    'https://yazfboy.github.io/Tool-check-Share-FB/',
    'https://yazfboy.github.io/Tool-check-Share-FB',
    'https://yazfboy.github.io/Tool-check-Share-FB/index.html',
    'http://localhost:8080/',
    'http://localhost:8080/index.html',
    'http://127.0.0.1:5500/Tool-check-Share-FB/',
    'http://127.0.0.1:5500/Tool-check-Share-FB/index.html',
  ];
  const rejected = [
    'https://example.com/',
    'https://www.facebook.com/',
    'https://yazfboy.github.io/',
    'https://yazfboy.github.io/other-repo/',
    'https://yazfboy.github.io/Tool-check-Share-FB/huong-dan-cai-dat.html',
    'http://yazfboy.github.io/Tool-check-Share-FB/',
    'http://127.0.0.1:5179/test/mock-facebook.html',
    'http://localhost:8080/evil.html',
    'file:///C:/proj/index.html',
    '',
  ];
  for (const u of allowed) assert.equal(bg.isAllowedWebUrl(u), true, 'phải cho phép: ' + u);
  for (const u of rejected) assert.equal(bg.isAllowedWebUrl(u), false, 'phải từ chối: ' + u);
});

test('AC3: validatePostUrl nhận đúng các dạng link bài viết cá nhân và chặn link sai', () => {
  const prod = 'https://yazfboy.github.io/Tool-check-Share-FB/';
  const valid = [
    ['https://www.facebook.com/an.nguyen/posts/pfbid02AbCdEf', 'https://www.facebook.com/an.nguyen/posts/pfbid02AbCdEf'],
    ['m.facebook.com/an.nguyen/posts/123456789', 'https://www.facebook.com/an.nguyen/posts/123456789'],
    ['https://fb.com/share/p/1AbCdEf/', 'https://www.facebook.com/share/p/1AbCdEf/'],
    ['https://www.facebook.com/share/1AbCdEf/', 'https://www.facebook.com/share/1AbCdEf/'],
    ['https://www.facebook.com/permalink.php?story_fbid=pfbid01&id=100012345', 'https://www.facebook.com/permalink.php?story_fbid=pfbid01&id=100012345'],
    ['https://www.facebook.com/photo/?fbid=12345&set=a.1', 'https://www.facebook.com/photo/?fbid=12345&set=a.1'],
    ['https://www.facebook.com/watch/?v=987654', 'https://www.facebook.com/watch/?v=987654'],
    ['https://www.facebook.com/reel/123456789', 'https://www.facebook.com/reel/123456789'],
  ];
  for (const [inp, expected] of valid) {
    const r = bg.validatePostUrl(inp, prod);
    assert.equal(r.ok, true, 'phải nhận: ' + inp);
    assert.equal(r.openUrl, expected, inp);
  }

  const invalid = [
    ['', 'empty'],
    ['   ', 'empty'],
    ['https://google.com/abc', 'not-facebook'],
    ['https://www.facebook.com/', 'home'],
    ['https://www.facebook.com/an.nguyen', 'profile'],
    ['https://www.facebook.com/profile.php?id=100012345', 'profile'],
    ['https://www.facebook.com/people/Nguyen-An/100012345/', 'profile'],
    ['https://www.facebook.com/groups/123456/posts/789/', 'group'],
    ['https://www.facebook.com/share/g/1AbCdEf/', 'group'],
    ['https://www.facebook.com/stories/123456/', 'story'],
    ['https://fb.watch/abc/', 'short-domain'],
  ];
  for (const [inp, sub] of invalid) {
    const r = bg.validatePostUrl(inp, prod);
    assert.equal(r.ok, false, 'phải từ chối: ' + inp);
    assert.equal(r.code, 'INVALID_POST_URL', inp);
    assert.equal(r.subreason, sub, inp);
  }

  // Mock URL chỉ cho phép khi gọi từ localhost, bị chặn khi gọi từ GitHub Pages
  assert.equal(bg.validatePostUrl('http://127.0.0.1:5179/test/mock-facebook.html', 'http://127.0.0.1:5179/').ok, true);
  assert.equal(bg.validatePostUrl('http://127.0.0.1:5179/test/mock-facebook.html', prod).ok, false);
});
