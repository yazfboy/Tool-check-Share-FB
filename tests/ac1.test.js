// AC1: 1.000 hội viên (STT, Tên, Link) + 500 người share -> đúng X/Y, nhanh.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../js/core.js');
const { build, answerText, DATA_DIR, FILES } = require('./tao-du-lieu-ac1.js');

test('AC1: bộ 1.000 hội viên + 500 người share cho đúng đáp án', () => {
  const d = build();
  assert.equal(d.memberRowCount, 1000);
  assert.equal(d.shareRowCount, 500);
  const t0 = performance.now();
  const r = core.compare(d.membersText, d.sharesText);
  const ms = performance.now() - t0;
  const g = r.groups;
  assert.deepEqual(
    { Y: r.Y, X: r.X, K: r.K, notShared: g.notShared.length, invalid: g.invalid.length, outsiders: g.outsiders.length, duplicateCount: r.duplicateCount },
    d.expected,
  );
  assert.equal(r.shares.meta.scanTime, '10:30:00 29/11/2026');
  assert.equal(r.shares.meta.fbCount, '612 lượt chia sẻ');
  assert.ok(ms < 500, 'đối chiếu mất ' + ms.toFixed(0) + ' ms');
});

test('AC1: file dữ liệu trong tests/data đúng với bộ dựng (dán vào trang để test tay)', () => {
  const d = build();
  const read = (f) => fs.readFileSync(path.join(DATA_DIR, f), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(read(FILES.members), d.membersText + '\n');
  assert.equal(read(FILES.shares), d.sharesText + '\n');
  assert.equal(read(FILES.answer), answerText(d));
});
