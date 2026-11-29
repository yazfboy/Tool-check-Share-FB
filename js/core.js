/*
 * core.js — logic thuần của trang điểm danh (không đụng DOM, không mạng).
 * Dùng được trong trình duyệt (window.DiemDanhCore) và trong Node để test (require).
 *
 * Khoá chuẩn của một người: "id:<số>" hoặc "u:<username viết thường>".
 * Định dạng dữ liệu người share (Phase 2 đưa vào trang): xem docs/dinh-dang-du-lieu-share.md
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DiemDanhCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WWW = 'https://www.facebook.com/';

  const REASONS = {
    'no-link': 'Không có link',
    'bad-url': 'Link không đọc được',
    'not-facebook': 'Không phải link Facebook',
    'short-link': 'Link rút gọn (fb.me, fb.watch, m.me) không giải được — hãy thay bằng link trang cá nhân',
    share: 'Link rút gọn dạng facebook.com/share/... không giải được — hãy thay bằng link trang cá nhân',
    post: 'Link bài viết, không phải link trang cá nhân',
    photo: 'Link ảnh, không phải link trang cá nhân',
    video: 'Link video/reel, không phải link trang cá nhân',
    story: 'Link tin (story), không phải link trang cá nhân',
    group: 'Link nhóm, không phải link trang cá nhân',
    page: 'Link Fanpage/sự kiện, không phải link trang cá nhân',
    redirect: 'Link chuyển hướng của Facebook, không phải link trang cá nhân',
    'not-profile': 'Không nhận ra link trang cá nhân',
  };

  const GROUP_ORDER = ['shared', 'nameMatched', 'notShared', 'invalid', 'outsiders'];
  const GROUP_LABEL = {
    shared: 'Đã share (khớp link)',
    nameMatched: 'Khớp theo tên — cần kiểm tra',
    notShared: 'Chưa thấy share công khai',
    invalid: 'Link hội viên lỗi',
    outsiders: 'Người share không có trong danh sách',
  };

  // Đoạn đầu đường dẫn không phải trang cá nhân -> mã lỗi
  const SEG_CODE = {};
  const addSeg = (code, list) => list.split(' ').forEach((s) => { SEG_CODE[s] = code; });
  addSeg('post', 'permalink.php story.php posts permalink story notes note.php');
  addSeg('photo', 'photo.php photo photos media');
  addSeg('video', 'video.php watch reel reels videos live');
  addSeg('story', 'stories');
  addSeg('page', 'pages pg page events event');
  addSeg('share', 'share');
  addSeg('redirect', 'l.php');
  addSeg('not-profile', 'share.php sharer sharer.php hashtag marketplace gaming notifications messages friends ' +
    'bookmarks saved search help policies privacy settings login login.php home.php ads business commerce legal ' +
    'terms checkpoint dialog plugins ufi composer donate fundraisers me app_scoped_user_id watchparty games apps ' +
    'developers recover reg r.php campaign about');
  // /<username>/<đoạn này>/<còn nữa> là một bài / ảnh / video cụ thể
  const SUB_CODE = { posts: 'post', permalink: 'post', activity: 'post', story: 'post', photos: 'photo', photo: 'photo',
    'photo.php': 'photo', videos: 'video', video: 'video', reel: 'video', reels: 'video', live: 'video' };

  // ---------- Chuỗi ----------

  function stripAccents(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  }
  /** Tên để so khớp: bỏ dấu, viết thường, bỏ ký tự không phải chữ/số. */
  function normalizeName(s) {
    return stripAccents(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  /** Chuẩn hoá ô tiêu đề / nhãn: bỏ dấu, viết thường, gộp khoảng trắng (giữ dấu câu như "#"). */
  function headerNorm(s) {
    return stripAccents(s).toLowerCase().replace(/\s+/g, ' ').trim();
  }
  const NO_NAME = new Set(['khong ro ten', 'khong co ten', 'unknown', 'no name']);
  /** Tên để hiển thị: gộp khoảng trắng; "(không rõ tên)" của collector coi như không có tên. */
  function cleanName(s) {
    const t = String(s || '').replace(/[​-‍﻿]/g, '').replace(/\s+/g, ' ').trim();
    return NO_NAME.has(normalizeName(t)) ? '' : t;
  }

  // ---------- Link ----------

  const fail = (code, reason) => ({ ok: false, code, reason: reason || REASONS[code] });
  const okKey = (key) => ({
    ok: true, key, code: null, reason: '',
    url: key.startsWith('id:') ? WWW + 'profile.php?id=' + key.slice(3) : WWW + key.slice(2),
  });
  const dec = (x) => { try { return decodeURIComponent(x); } catch (e) { return x; } };

  // (1) link có tên miền Facebook  (2) link web khác  (3) đường dẫn Facebook không có tên miền
  const LINK_RE = /(?<![\w.@-])((?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:facebook\.com|fb\.com|fb\.me|fb\.watch|m\.me)(?![\w-]|\.[a-z])(?:[/?#:][^\s<>"'`]*)?)|(https?:\/\/[^\s<>"'`]+)|(?<![^\s"'(<[])(\/?(?:profile\.php\?|people\/[^\s/?#]+\/\d|groups\/[^\s/?#]+\/user\/\d)[^\s<>"'`]*)/gi;
  const TRAIL_RE = /[.,;:!?)\]}>'"”’…]+$/u;

  /** Tìm link trong một ô: ưu tiên link Facebook, không có thì link web khác. */
  function findLink(text) {
    if (!text) return null;
    LINK_RE.lastIndex = 0;
    let m, other = null;
    while ((m = LINK_RE.exec(text))) {
      const raw = m[0].replace(TRAIL_RE, '');
      if (!raw) continue;
      const hit = { raw, start: m.index, end: m.index + raw.length };
      if (m[1]) return Object.assign(hit, { kind: 'fb', url: /^https?:\/\//i.test(raw) ? raw : 'https://' + raw });
      if (m[3]) return Object.assign(hit, { kind: 'fb', url: WWW + raw.replace(/^\//, '') });
      if (!other) other = Object.assign(hit, { kind: 'url', url: raw });
    }
    return other;
  }

  /** Phân loại một URL Facebook đầy đủ -> {ok, key, url} hoặc {ok:false, code, reason}. */
  function classifyFacebookUrl(href) {
    let u;
    try { u = new URL(href); } catch (e) { return fail('bad-url'); }
    const host = u.hostname.toLowerCase();
    if (/(^|\.)(fb\.me|fb\.watch|m\.me)$/.test(host)) return fail('short-link');
    if (!/(^|\.)(facebook|fb)\.com$/.test(host)) return fail('not-facebook');
    if (/^(l|lm)\./.test(host)) return fail('redirect');
    const segs = u.pathname.split('/').filter(Boolean).map(dec);
    const low = segs.map((x) => x.toLowerCase());
    if (!low.length) return fail('not-profile', 'Link trang chủ Facebook, thiếu phần trang cá nhân');
    const s0 = low[0];
    const isNum = (x) => /^\d+$/.test(x || '');
    if (s0 === 'profile.php') {
      const id = (u.searchParams.get('id') || '').trim();
      return isNum(id) ? okKey('id:' + id) : fail('not-profile', 'Link profile.php thiếu id');
    }
    if (s0 === 'profile' && isNum(low[1])) return okKey('id:' + low[1]);
    if (s0 === 'people') return isNum(low[2]) ? okKey('id:' + low[2]) : fail('not-profile', 'Link /people/ thiếu id');
    if (s0 === 'groups') {
      if (low[2] === 'user' && isNum(low[3])) return okKey('id:' + low[3]);
      if (low[2] === 'posts' || low[2] === 'permalink') return fail('post', 'Link bài viết trong nhóm, không phải link trang cá nhân');
      return fail('group');
    }
    if (SEG_CODE[s0]) return fail(SEG_CODE[s0]);
    const name = s0.replace(/^@/, '');
    let key;
    if (isNum(name)) key = 'id:' + name;
    else if (/^[a-z0-9.]{3,}$/.test(name) && !/\.php$/.test(name)) key = 'u:' + name;
    else return fail('not-profile');
    if (low[2] !== undefined && SUB_CODE[low[1]]) return fail(SUB_CODE[low[1]]);
    return okKey(key);
  }

  /** Chuẩn hoá một đoạn chữ có chứa link trang cá nhân. */
  function normalizeLink(text) {
    const hit = findLink(String(text == null ? '' : text).trim());
    if (!hit) return fail('no-link');
    const r = hit.kind === 'url' ? fail('not-facebook') : classifyFacebookUrl(hit.url);
    r.raw = hit.raw;
    return r;
  }

  // ---------- Bảng dán từ Excel / Google Sheets ----------

  function nextDelim(s, i) {
    while (i < s.length && s[i] !== '\t' && s[i] !== '\n' && s[i] !== '\r') i++;
    return i;
  }
  /** Tách văn bản dạng TSV -> [{line, cells}]. Ô bọc "..." (ô có xuống dòng của Excel/Sheets) được ghép lại. */
  function parseTable(text) {
    const s = String(text == null ? '' : text).replace(/^﻿/, '');
    const n = s.length;
    const rows = [];
    let i = 0, line = 1, rowLine = 1, cells = [];
    for (;;) {
      let field;
      let quoted = false;
      if (s[i] === '"') {
        let j = i + 1, buf = '', nl = 0;
        while (j < n) {
          const c = s[j];
          if (c === '"') {
            if (s[j + 1] === '"') { buf += '"'; j += 2; continue; }
            const nx = s[j + 1];
            quoted = nx === undefined || nx === '\t' || nx === '\n' || nx === '\r';
            break;
          }
          if (c === '\t') break; // ô bọc ngoặc thật không chứa tab
          if (c === '\n') nl++;
          buf += c;
          j++;
        }
        if (quoted) { field = buf; line += nl; i = j + 1; }
      }
      if (!quoted) { const e = nextDelim(s, i); field = s.slice(i, e); i = e; }
      cells.push(field);
      if (i >= n) { rows.push({ line: rowLine, cells }); break; }
      if (s[i] === '\t') { i++; continue; }
      i += s[i] === '\r' && s[i + 1] === '\n' ? 2 : 1;
      rows.push({ line: rowLine, cells });
      cells = [];
      line++;
      rowLine = line;
    }
    return rows;
  }

  const HEADER_EXACT = new Set(('stt|tt|#|no|no.|so tt|so thu tu|ho|ho dem|ho lot|ho va ten dem|ho va dem|ten|ho ten|' +
    'ho va ten|name|full name|fullname|hoi vien|thanh vien|link|links|url|facebook|fb|profile|nick|tai khoan|' +
    'trang ca nhan|sdt|so dien thoai|dien thoai|phone|ghi chu|note|notes|email|gioi tinh|ngay sinh|nam sinh|' +
    'dia chi|lop|nhom|chuc vu|vai tro').split('|'));
  const HEADER_PREFIX = /^(link|url|facebook|fb|ten|ho ten|ho va ten|trang ca nhan|nick|tai khoan|profile|stt|so thu tu|ghi chu|so dien thoai|sdt)\b/;
  const STT_HEAD = new Set(['stt', 'tt', '#', 'no', 'no.', 'so tt', 'so thu tu', 'so']);
  const HO_HEAD = new Set(['ho', 'ho dem', 'ho lot', 'ho va ten dem', 'ho va dem']);
  const NAME_HEAD = /^(ho va ten|ho ten|ten|name|full ?name|hoi vien|thanh vien|biet danh|nick ?name)\b/;

  const isHeaderCell = (c) => { const h = headerNorm(c); return !!h && (HEADER_EXACT.has(h) || HEADER_PREFIX.test(h)); };
  const isEmptyRow = (r) => r.cells.every((c) => !c.trim());

  function isNameLike(text) {
    const t = String(text || '').trim();
    if (!t || t.length > 80) return false;
    if (!/\p{L}/u.test(t)) return false;
    if (/\S@\S+\.[a-z]{2,}/i.test(t)) return false; // email
    const digits = (t.match(/\d/g) || []).length;
    if (digits > t.length * 0.3) return false;
    return t.split(/\s+/).length <= 8;
  }

  /** Tên lấy từ phần chữ còn lại trong ô chứa link, ví dụ "Nguyễn A - https://..." */
  function remainderName(cell, hit) {
    const rest = (cell.slice(0, hit.start) + ' ' + cell.slice(hit.end))
      .replace(LINK_RE, ' ')
      .replace(/^[\s\-–—:|,;()[\]]+|[\s\-–—:|,;()[\]]+$/g, '').trim();
    return isNameLike(rest) ? rest : '';
  }

  /** Đọc bảng (hội viên hoặc người share): tự nhận cột link, cột tên, cột STT, dòng tiêu đề. */
  function analyze(text, preRows) {
    const rows = (preRows || parseTable(text)).filter((r) => !isEmptyRow(r));
    const info = rows.map((r) => r.cells.map((c) => findLink(c)));
    const ncol = rows.reduce((mx, r) => Math.max(mx, r.cells.length), 0);

    const countCols = (kind) => {
      const cnt = new Array(ncol).fill(0);
      info.forEach((cells) => cells.forEach((h, c) => { if (h && h.kind === kind) cnt[c]++; }));
      return cnt;
    };
    const argmax = (arr) => arr.reduce((best, v, i) => (v > (best < 0 ? 0 : arr[best]) ? i : best), -1);
    let linkCol = argmax(countCols('fb'));
    if (linkCol < 0) linkCol = argmax(countCols('url'));

    let header = null;
    if (rows.length && info[0].every((h) => !h) && rows[0].cells.some(isHeaderCell)) {
      header = rows.shift();
      info.shift();
    }

    let sttCol = -1;
    let nameCols = [];
    if (header) {
      const hn = header.cells.map(headerNorm);
      const find = (pred) => hn.findIndex((h, i) => i !== linkCol && pred(h, i));
      sttCol = find((h) => STT_HEAD.has(h));
      const hoCol = find((h) => HO_HEAD.has(h));
      const tenCol = find((h) => h === 'ten');
      if (hoCol >= 0 && tenCol >= 0) nameCols = [hoCol, tenCol];
      else {
        const c = find((h, i) => i !== sttCol && NAME_HEAD.test(h));
        if (c >= 0) nameCols = [c];
      }
    }
    if (sttCol < 0) {
      for (let c = 0; c < ncol && sttCol < 0; c++) {
        if (c === linkCol) continue;
        const vals = rows.map((r) => (r.cells[c] || '').trim()).filter(Boolean);
        const ints = vals.filter((v) => /^\d{1,6}\.?$/.test(v)).length;
        if (vals.length && vals.length >= rows.length * 0.5 && ints >= vals.length * 0.9) sttCol = c;
      }
    }
    if (!nameCols.length) {
      let best = -1, bestScore = 0;
      for (let c = 0; c < ncol; c++) {
        if (c === linkCol || c === sttCol) continue;
        let score = 0;
        rows.forEach((r, k) => { if (!info[k][c] && isNameLike(r.cells[c])) score++; });
        if (score > bestScore) { best = c; bestScore = score; }
      }
      if (best >= 0 && bestScore >= Math.max(1, rows.length * 0.3)) nameCols = [best];
    }

    const out = rows.map((r, k) => {
      const cells = r.cells;
      let hit = linkCol >= 0 ? info[k][linkCol] : null;
      let hitCol = linkCol;
      if (!hit || hit.kind !== 'fb') {
        const f = info[k].findIndex((h) => h && h.kind === 'fb');
        if (f >= 0) { hit = info[k][f]; hitCol = f; }
        else if (!hit) {
          const g = info[k].findIndex((h) => h);
          if (g >= 0) { hit = info[k][g]; hitCol = g; }
        }
      }
      let name = nameCols.filter((c) => c !== hitCol || !hit).map((c) => (cells[c] || '').trim()).filter(Boolean).join(' ');
      if (!name && hit) name = remainderName(cells[hitCol], hit);
      // Không có cột tên, hoặc dòng này lệch cột so với các dòng khác: lấy ô giống tên đầu tiên trong dòng
      if (!name && (!nameCols.length || (hit && hitCol !== linkCol))) {
        name = cells.find((c, i) => i !== sttCol && (!hit || i !== hitCol) && !info[k][i] && isNameLike(c)) || '';
      }
      const stt = sttCol >= 0 && sttCol !== hitCol ? (cells[sttCol] || '').trim() : '';
      const link = hit ? hit.raw : (linkCol >= 0 ? (cells[linkCol] || '').trim() : '');
      const base = { line: r.line, stt, name: cleanName(name), link };
      if (!hit) return Object.assign(base, fail('no-link'));
      if (hit.kind === 'url') return Object.assign(base, fail('not-facebook'));
      return Object.assign(base, classifyFacebookUrl(hit.url));
    });

    return { rows: out, header, ncol, columns: { link: linkCol, name: nameCols, stt: sttCol } };
  }

  /** Danh sách hội viên -> {rows:[{line, stt, name, link, ok, key, url, code, reason}], header, columns} */
  function parseMembers(text) {
    return analyze(text);
  }

  /** Đọc dòng "# ..." đầu dữ liệu share. Mục cách nhau bởi "|". */
  function parseMeta(lines) {
    if (!lines.length) return null;
    const meta = { scanTime: null, seenCount: null, mode: null, postUrl: null, fbCount: null };
    const afterLabel = (seg) => seg.replace(/^\s*\S+\s+[^\s:]+\s*:?\s*/, '').trim(); // bỏ 2 chữ nhãn và dấu ":"
    for (const raw of lines) {
      for (const line of String(raw).split(/\r?\n(?=\s*#)/)) {
        for (let seg of line.replace(/^\s*#+/, '').split('|')) {
          seg = seg.replace(/\s+/g, ' ').trim();
          if (!seg) continue;
          const n = headerNorm(seg);
          let m;
          if (/^quet luc\b/.test(n)) meta.scanTime = afterLabel(seg) || null;
          else if ((m = /^(\d[\d.,\s]*)\s*nguoi\b/.exec(n))) meta.seenCount = parseInt(m[1].replace(/\D/g, ''), 10);
          else if (/^cach lay\b/.test(n)) meta.mode = seg.replace(/^[^:]*:\s*/, '').trim() || null;
          else if (/^facebook bao\b/.test(n)) meta.fbCount = afterLabel(seg) || null;
          else if (/^https?:\/\//i.test(seg)) meta.postUrl = seg;
        }
      }
    }
    return meta;
  }

  /** Danh sách người share -> {sharers:[{line,name,key,url}], ignored, duplicateCount, meta} */
  function parseShares(text) {
    const src = String(text == null ? '' : text);
    // Dòng thông tin lần quét = một ô duy nhất (các ô còn lại trống) bắt đầu bằng "#".
    // Lấy thẳng ô đã gỡ ngoặc từ parseTable để không hỏng khi Excel/Sheets bọc "..." (có dấu " hoặc Alt+Enter).
    const metaLines = [], dataRows = [];
    for (const row of parseTable(src)) {
      if (/^\s*#/.test(row.cells[0]) && row.cells.slice(1).every((c) => !c.trim())) metaLines.push(row.cells[0]);
      else dataRows.push(row);
    }
    const a = analyze(null, dataRows);
    const sharers = [], ignored = [], byKey = new Map();
    let duplicateCount = 0;
    for (const r of a.rows) {
      if (!r.ok) { ignored.push({ line: r.line, text: r.link || r.name, code: r.code, reason: r.reason }); continue; }
      const prev = byKey.get(r.key);
      if (prev) {
        duplicateCount++;
        if (!prev.name && r.name) prev.name = r.name;
        continue;
      }
      const sh = { line: r.line, name: r.name, key: r.key, url: r.url };
      byKey.set(r.key, sh);
      sharers.push(sh);
    }
    return { sharers, ignored, duplicateCount, meta: parseMeta(metaLines), header: a.header };
  }

  // ---------- Đối chiếu ----------

  const keyType = (key) => key.slice(0, key.indexOf(':'));
  const pushTo = (map, k, v) => { const a = map.get(k); if (a) a.push(v); else map.set(k, [v]); };

  /**
   * Đối chiếu hội viên với người share. Nhận chuỗi hoặc kết quả parseMembers/parseShares.
   * X = số hội viên khớp link; K = số khớp theo tên (cần kiểm tra); Y = số hội viên có link hợp lệ, không tính trùng.
   */
  function compare(memberInput, shareInput) {
    const members = typeof memberInput === 'object' && memberInput ? memberInput : parseMembers(memberInput);
    const shares = typeof shareInput === 'object' && shareInput ? shareInput : parseShares(shareInput);
    const groups = { shared: [], nameMatched: [], notShared: [], invalid: [], outsiders: [] };

    const entries = [], byKey = new Map();
    let duplicateCount = 0;
    for (const m of members.rows) {
      if (!m.ok) { groups.invalid.push({ member: m, code: m.code, reason: m.reason, note: '' }); continue; }
      const first = byKey.get(m.key);
      if (first) {
        duplicateCount++;
        first.dupLines.push(m.line);
        groups.invalid.push({ member: m, code: 'duplicate', reason: 'Trùng link với dòng ' + first.member.line + ' — chỉ tính 1 lần', dupOf: first.member.line, note: '' });
        continue;
      }
      const e = { member: m, dupLines: [] };
      byKey.set(m.key, e);
      entries.push(e);
    }

    const sharerByKey = new Map(shares.sharers.map((s) => [s.key, s]));
    const used = new Set();
    const linkMatch = new Map();
    for (const e of entries) {
      const s = sharerByKey.get(e.member.key);
      if (s) { linkMatch.set(e, s); used.add(s.key); }
    }

    // Khớp dự phòng theo tên: chỉ khi đúng 1 hội viên và đúng 1 người share (chưa khớp link) cùng tên,
    // và một bên là id, bên kia là username.
    const memByName = new Map(), shByName = new Map();
    for (const e of entries) if (!linkMatch.has(e)) { const n = normalizeName(e.member.name); if (n) pushTo(memByName, n, e); }
    for (const s of shares.sharers) if (!used.has(s.key)) { const n = normalizeName(s.name); if (n) pushTo(shByName, n, s); }
    const nameMatch = new Map();
    for (const [n, ms] of memByName) {
      const ss = shByName.get(n);
      if (ss && ms.length === 1 && ss.length === 1 && keyType(ms[0].member.key) !== keyType(ss[0].key)) {
        nameMatch.set(ms[0], ss[0]);
        used.add(ss[0].key);
      }
    }

    const dupNote = (e) => (e.dupLines.length ? 'Link này còn ở dòng ' + e.dupLines.join(', ') + ' (chỉ tính 1 lần)' : '');
    const join = (...parts) => parts.filter(Boolean).join('; ');
    for (const e of entries) {
      const ls = linkMatch.get(e), ns = nameMatch.get(e);
      if (ls) { groups.shared.push({ member: e.member, sharer: ls, dupLines: e.dupLines, note: dupNote(e) }); continue; }
      if (ns) {
        groups.nameMatched.push({ member: e.member, sharer: ns, dupLines: e.dupLines, note: join('Người share: ' + (ns.name || '(không rõ tên)') + ' — ' + ns.url, dupNote(e)) });
        continue;
      }
      let note = '';
      const n = normalizeName(e.member.name);
      const ss = n ? shByName.get(n) : null;
      if (ss) {
        const ms = memByName.get(n);
        if (ss.length > 1) note = 'Có ' + ss.length + ' người share trùng tên — không tự khớp, cần kiểm tra tay';
        else if (ms.length > 1) note = 'Có 1 người share trùng tên nhưng ' + ms.length + ' hội viên cùng tên — không tự khớp: ' + ss[0].url;
        else note = 'Có người share trùng tên nhưng khác link: ' + ss[0].url;
      }
      groups.notShared.push({ member: e.member, dupLines: e.dupLines, hint: note, note: join(note, dupNote(e)) });
    }

    // Ghi chú cho dòng hội viên lỗi có người share trùng tên (giúp sửa link)
    for (const it of groups.invalid) {
      if (it.code === 'duplicate') continue;
      const n = normalizeName(it.member.name);
      const ss = n ? (shByName.get(n) || []).filter((s) => !used.has(s.key)) : [];
      if (ss.length) it.note = 'Có người share trùng tên: ' + ss.map((s) => s.url).join(', ');
    }

    const invalidByName = new Map();
    for (const it of groups.invalid) {
      if (it.code === 'duplicate') continue;
      const n = normalizeName(it.member.name);
      if (n) pushTo(invalidByName, n, it.member.line);
    }
    for (const s of shares.sharers) {
      if (used.has(s.key)) continue;
      let note = '';
      const n = normalizeName(s.name);
      if (n) {
        const ms = memByName.get(n);
        const bad = invalidByName.get(n);
        const ss = shByName.get(n);
        const where = ms ? 'dòng ' + ms.map((e) => e.member.line).join(', ') : '';
        if (ms && ss.length > 1) note = 'Có ' + ss.length + ' người share cùng tên, trùng với hội viên ' + where + ' — không tự khớp';
        else if (ms && ms.length > 1) note = 'Trùng tên với ' + ms.length + ' hội viên (' + where + ') — không tự khớp';
        else if (ms) note = 'Trùng tên với hội viên ' + where + ' nhưng khác link — không tự khớp';
        else if (bad) note = 'Trùng tên với hội viên dòng ' + bad.join(', ') + ' (link hội viên lỗi)';
      }
      groups.outsiders.push({ sharer: s, note });
    }

    return { X: groups.shared.length, K: groups.nameMatched.length, Y: entries.length, duplicateCount, groups, members, shares };
  }

  // ---------- Xuất văn bản để dán vào Excel / Google Sheets ----------

  function tsvCell(v) {
    let s = v == null ? '' : String(v);
    s = s.replace(/[\t\r\n]+/g, ' ').trim();
    if (/^[=+\-@]/.test(s)) s = "'" + s; // không để bảng tính hiểu thành công thức
    return s;
  }
  const tsvRow = (cells) => cells.map(tsvCell).join('\t');

  /** which: 'all' (toàn bộ kết quả) hoặc 'notShared' (chỉ danh sách chưa thấy share). */
  function toTSV(result, which) {
    const hasStt = result.members.columns.stt >= 0;
    const memCols = (m) => [m.line].concat(hasStt ? [m.stt] : [], [m.name, m.link]);
    const memHead = ['Dòng'].concat(hasStt ? ['STT'] : [], ['Tên', 'Link']);
    const g = result.groups;

    if (which === 'notShared') {
      return [tsvRow(memHead.concat('Ghi chú'))]
        .concat(g.notShared.map((it) => tsvRow(memCols(it.member).concat(it.note))))
        .join('\n');
    }

    const lines = [tsvRow(['Kết quả điểm danh share bài Facebook'])];
    lines.push(tsvRow([GROUP_LABEL.shared, result.X]));
    lines.push(tsvRow([GROUP_LABEL.nameMatched, result.K]));
    lines.push(tsvRow([GROUP_LABEL.notShared, g.notShared.length]));
    lines.push(tsvRow(['Hội viên có link hợp lệ (Y)', result.Y]));
    lines.push(tsvRow([GROUP_LABEL.invalid, g.invalid.length]));
    lines.push(tsvRow([GROUP_LABEL.outsiders, g.outsiders.length]));
    lines.push(tsvRow(['Số người share đọc được', result.shares.sharers.length]));
    const meta = result.shares.meta;
    if (meta) {
      if (meta.scanTime) lines.push(tsvRow(['Thời điểm quét', meta.scanTime]));
      if (meta.fbCount) lines.push(tsvRow(['Facebook báo', meta.fbCount]));
      if (meta.postUrl) lines.push(tsvRow(['Bài viết', meta.postUrl]));
    }
    lines.push('');
    lines.push(tsvRow(['Nhóm'].concat(memHead, 'Ghi chú')));
    const blankMem = memHead.length;
    for (const key of GROUP_ORDER) {
      for (const it of g[key]) {
        let cells;
        if (key === 'outsiders') {
          cells = new Array(blankMem).fill('');
          cells[blankMem - 2] = it.sharer.name;
          cells[blankMem - 1] = it.sharer.url;
          cells.push(it.note);
        } else if (key === 'invalid') {
          cells = memCols(it.member).concat([it.reason + (it.note ? '; ' + it.note : '')]);
        } else {
          cells = memCols(it.member).concat([it.note]);
        }
        lines.push(tsvRow([GROUP_LABEL[key]].concat(cells)));
      }
    }
    return lines.join('\n');
  }

  return {
    normalizeLink, normalizeName, cleanName, findLink, parseTable, parseMembers, parseShares, compare, toTSV,
    GROUP_ORDER, GROUP_LABEL, REASONS,
  };
});
