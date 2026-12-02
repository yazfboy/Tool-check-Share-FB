/*
 * submit-core.js — lõi đọc danh sách link share hội viên nộp (từ Google Sheet / Form),
 * chuẩn hoá mọi dạng link bài viết, đánh giá trạng thái từng link, tổng hợp X/Y và xuất TSV.
 * Không đụng chạm js/core.js (quy tắc khớp hội viên Phase 1 giữ nguyên 100%).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./core.js'));
  } else {
    root.DiemDanhSubmit = factory(root.DiemDanhCore);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';

  const STATUS = Object.freeze({
    VALID: 'valid',
    WRONG_POST: 'wrong_post',
    WRONG_AUTHOR: 'wrong_author',
    UNAVAILABLE: 'unavailable',
    INVALID_LINK: 'invalid_link',
    PENDING: 'pending',
    UNCHECKED: 'unchecked',
  });

  const STATUS_LABEL = Object.freeze({
    valid: 'Hợp lệ',
    wrong_post: 'Không phải share bài này',
    wrong_author: 'Không phải của hội viên này',
    unavailable: 'Không mở được',
    invalid_link: 'Link lỗi',
    pending: 'Đang chờ kiểm tra',
    unchecked: 'Chưa kiểm tra (đã huỷ)',
  });

  const GROUP_ORDER = Object.freeze([
    'allLinks',
    'validMembers',
    'notSubmitted',
    'failedMembers',
    'outsiders',
    'invalidMembers',
  ]);

  const GROUP_LABEL = Object.freeze({
    allLinks: 'Tất cả link nộp',
    validMembers: 'Đã share hợp lệ',
    notSubmitted: 'Chưa nộp link',
    failedMembers: 'Đã nộp nhưng chưa hợp lệ',
    outsiders: 'Ngoài danh sách hội viên',
    invalidMembers: 'Link hội viên lỗi',
  });

  const BLOCKED_ROOT = new Set([
    'events', 'event', 'pages', 'pg', 'page', 'marketplace', 'gaming', 'games',
    'stories', 'friends', 'messages', 'notifications', 'settings', 'hashtag',
    'search', 'login', 'login.php', 'saved', 'bookmarks', 'help', 'policies',
    'privacy', 'ads', 'business', 'recover', 'checkpoint', 'reg', 'r.php',
    'sharer', 'sharer.php', 'share.php', 'me', 'home.php', 'composer', 'dialog',
  ]);

  const POST_SUB = new Set([
    'posts', 'permalink', 'activity', 'story', 'photos', 'photo',
    'videos', 'video', 'reel', 'reels', 'live',
  ]);

  function safeDec(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  function trimUrl(s) {
    return String(s == null ? '' : s).trim().replace(/[.,;:!?)\]}>'"”’…]+$/u, '');
  }

  /** Tìm tất cả URL (hoặc tên miền facebook.com không có http) xuất hiện trong một ô văn bản. */
  function extractUrls(text) {
    const s = String(text == null ? '' : text);
    const re = /(https?:\/\/[^\s<>"'`]+|(?:(?:www|m|web|mbasic|touch)\.)?(?:facebook\.com|fb\.com|fb\.me|fb\.watch|m\.me)\/[^\s<>"'`]*)/gi;
    const out = [];
    let m;
    while ((m = re.exec(s))) {
      const u = trimUrl(m[0]);
      if (u) out.push(u);
    }
    return out;
  }

  /** Trích tập mã định danh bài viết (pfbid, numeric id, pcb id) từ một URL Facebook. */
  function extractIdsFromPostUrl(rawUrl) {
    const ids = new Set();
    if (!rawUrl || typeof rawUrl !== 'string') return ids;
    let u;
    try { u = new URL(rawUrl); } catch (e) { return ids; }

    const addId = (val) => {
      if (!val) return;
      const s = String(val).trim();
      if (/^pfbid[A-Za-z0-9]{10,}$/.test(s)) {
        ids.add('pfbid:' + s);
      } else if (/^\d{6,}$/.test(s)) {
        ids.add('num:' + s);
      }
    };

    const host = u.hostname.toLowerCase();
    if (host === '127.0.0.1' || host === 'localhost') {
      const mid = u.searchParams.get('postId') || u.searchParams.get('id');
      if (mid) ids.add('mock:' + mid);
      return ids;
    }

    const segs = u.pathname.split('/').filter(Boolean).map(safeDec);
    const s0 = (segs[0] || '').toLowerCase();
    const s1 = (segs[1] || '').toLowerCase();
    const s2 = (segs[2] || '').toLowerCase();

    // Query params
    addId(u.searchParams.get('story_fbid'));
    addId(u.searchParams.get('fbid'));
    addId(u.searchParams.get('v'));
    addId(u.searchParams.get('multi_permalinks'));
    const setParam = u.searchParams.get('set') || '';
    const pcb = /(?:^|\.)(?:pcb|gm|pb)\.(\d{6,})/.exec(setParam);
    if (pcb) addId(pcb[1]);

    // Path segments
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (/^pfbid[A-Za-z0-9]{10,}$/.test(seg)) {
        addId(seg);
      }
    }

    if (s0 === 'groups' && segs.length >= 4 && (s2 === 'posts' || s2 === 'permalink')) {
      addId(segs[3]);
    } else if (s0 === 'reel' || s0 === 'reels' || s0 === 'videos' || s0 === 'posts' || s0 === 'permalink' || s0 === 'photos' || s0 === 'photo') {
      if (segs[1]) addId(segs[1]);
      if (segs[2]) addId(segs[2]);
    } else if (segs.length >= 3 && POST_SUB.has(s1)) {
      // /<user>/posts/<id>, /<user>/posts/<slug>/<id>, /<user>/photos/<set>/<id>, /<user>/videos/<id>
      addId(segs[segs.length - 1]);
      if (segs.length >= 3) addId(segs[2]);
    } else if (s0 === 'people' && segs.length >= 5 && POST_SUB.has((segs[3] || '').toLowerCase())) {
      addId(segs[segs.length - 1]);
    } else if (s0 === 'p' && segs.length >= 4 && POST_SUB.has(s2)) {
      addId(segs[segs.length - 1]);
    }

    // Dạng rút gọn /share/... chỉ dùng làm token nhận diện phụ (sau redirect mới có id thật)
    if (s0 === 'share') {
      const tok = (s1 === 'p' || s1 === 'v' || s1 === 'r') ? segs[2] : segs[1];
      if (tok && tok.length >= 5) ids.add('share:' + tok);
    }

    return ids;
  }

  /**
   * Kiểm tra và chuẩn hoá một link bài viết Facebook (dùng cho cả link bài gốc và link bài share).
   * Nhận đầy đủ: /share/..., posts/pfbid..., permalink.php, story.php, photo/photos, videos/watch/reel, groups/.../posts|permalink.
   */
  function parsePostUrl(raw, opts) {
    const allowMock = !!(opts && opts.allowMock);
    const trimmed = String(raw == null ? '' : raw).trim();
    if (!trimmed) return { ok: false, reason: 'Ô link đang để trống' };

    const urls = extractUrls(trimmed);
    let candidate = urls.length ? urls[0] : trimUrl(trimmed);
    if (!/^https?:\/\//i.test(candidate) && /^(?:[a-z0-9-]+\.)*(?:facebook\.com|fb\.com|fb\.me|fb\.watch|m\.me)(?:\/|$)/i.test(candidate)) {
      candidate = 'https://' + candidate;
    }

    let u;
    try { u = new URL(candidate); } catch (e) {
      return { ok: false, reason: 'Không phải đường dẫn hợp lệ' };
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { ok: false, reason: 'Không phải đường dẫn hợp lệ' };
    }

    const host = u.hostname.toLowerCase();

    if (allowMock && u.protocol === 'http:' && (host === '127.0.0.1' || host === 'localhost')) {
      if (u.pathname.startsWith('/mock-post') || u.pathname.startsWith('/mock-share') || u.pathname.startsWith('/test/mock-')) {
        const ids = extractIdsFromPostUrl(u.href);
        return {
          ok: true,
          openUrl: u.href,
          canonicalUrl: u.href,
          kind: 'mock',
          isMock: true,
          isShortShare: u.pathname.includes('/share/'),
          postIds: Array.from(ids),
          ownerKey: null,
        };
      }
      return { ok: false, reason: 'Không phải link bài viết Facebook' };
    }

    if (/(^|\.)(fb\.me|fb\.watch|m\.me)$/.test(host)) {
      return { ok: false, reason: 'Link rút gọn tên miền ngoài (fb.me / fb.watch)' };
    }
    if (!/(^|\.)(facebook\.com|fb\.com)$/.test(host) || /^(l|lm)\./.test(host)) {
      return { ok: false, reason: 'Không phải link Facebook' };
    }

    const segs = u.pathname.split('/').filter(Boolean).map(safeDec);
    if (!segs.length) return { ok: false, reason: 'Là link trang chủ Facebook, không phải bài viết' };

    const s0 = segs[0].toLowerCase();
    const s1 = (segs[1] || '').toLowerCase();
    const s2 = (segs[2] || '').toLowerCase();
    const s3 = (segs[3] || '').toLowerCase();

    if (s0 === 'stories') return { ok: false, reason: 'Là link Tin (Story), không phải bài viết' };
    if (BLOCKED_ROOT.has(s0)) return { ok: false, reason: 'Không phải link bài viết Facebook' };

    let kind = '';
    let isShortShare = false;
    let ownerKey = null;

    if (s0 === 'groups') {
      if ((segs.length >= 4 && (s2 === 'posts' || s2 === 'permalink')) || u.searchParams.get('multi_permalinks')) {
        kind = 'group_post';
      } else {
        return { ok: false, reason: 'Là link trang chủ Nhóm, không phải bài viết cụ thể' };
      }
    } else if (s0 === 'share') {
      if (s1 === 'g') return { ok: false, reason: 'Là link Nhóm (/share/g/), không phải bài viết' };
      if ((s1 === 'p' || s1 === 'v' || s1 === 'r') && segs.length >= 3 && segs[2]) {
        kind = 'share_short';
        isShortShare = true;
      } else if (segs.length >= 2 && segs[1] && !['g', 'p', 'v', 'r'].includes(s1)) {
        kind = 'share_short';
        isShortShare = true;
      } else {
        return { ok: false, reason: 'Link /share/ không đầy đủ' };
      }
    } else if (s0 === 'permalink.php' || s0 === 'story.php') {
      if (u.searchParams.get('story_fbid') || u.searchParams.get('fbid')) {
        kind = s0;
        const oid = u.searchParams.get('id');
        if (oid && /^\d+$/.test(oid)) ownerKey = 'id:' + oid;
      } else {
        return { ok: false, reason: 'Link permalink.php/story.php thiếu story_fbid' };
      }
    } else if (s0 === 'photo' || s0 === 'photo.php' || s0 === 'photos') {
      if (u.searchParams.get('fbid') || segs.length >= 2) {
        kind = 'photo';
      } else {
        return { ok: false, reason: 'Link ảnh thiếu mã ảnh (fbid)' };
      }
    } else if (s0 === 'video.php' || s0 === 'watch') {
      if (u.searchParams.get('v') || segs.length >= 2) {
        kind = 'video';
      } else {
        return { ok: false, reason: 'Link video thiếu mã video' };
      }
    } else if (s0 === 'reel' || s0 === 'reels' || s0 === 'videos' || s0 === 'posts' || s0 === 'permalink' || s0 === 'notes') {
      if (segs.length >= 2 && segs[1]) kind = s0;
      else return { ok: false, reason: 'Link bài viết thiếu mã bài' };
    } else if (s0 === 'note.php') {
      if (u.searchParams.get('note_id') || u.search.length > 1) kind = 'note';
      else return { ok: false, reason: 'Link ghi chú không hợp lệ' };
    } else if (s0 === 'profile.php') {
      if (u.searchParams.get('story_fbid') || u.searchParams.get('fbid')) {
        kind = 'profile_post';
        const oid = u.searchParams.get('id');
        if (oid && /^\d+$/.test(oid)) ownerKey = 'id:' + oid;
      } else {
        return { ok: false, reason: 'Là link trang cá nhân, không phải link bài viết' };
      }
    } else if (s0 === 'people') {
      if (segs.length >= 5 && POST_SUB.has(s3)) {
        kind = 'people_post';
        if (/^\d+$/.test(segs[2])) ownerKey = 'id:' + segs[2];
      } else {
        return { ok: false, reason: 'Là link trang cá nhân, không phải link bài viết' };
      }
    } else if (s0 === 'p') {
      if (segs.length >= 4 && POST_SUB.has(s2)) {
        kind = 'p_post';
      } else {
        return { ok: false, reason: 'Là link trang cá nhân, không phải link bài viết' };
      }
    } else {
      if (segs.length === 1) {
        return { ok: false, reason: 'Là link trang cá nhân, không phải link bài viết' };
      }
      if (POST_SUB.has(s1) && (segs.length >= 3 || u.searchParams.get('fbid') || u.searchParams.get('v'))) {
        kind = s1;
        const pNorm = C.normalizeLink('https://www.facebook.com/' + segs[0]);
        if (pNorm.ok) ownerKey = pNorm.key;
      } else {
        return { ok: false, reason: 'Không phải link bài viết Facebook' };
      }
    }

    const open = new URL(u.href);
    open.protocol = 'https:';
    open.hostname = 'www.facebook.com';
    open.hash = '';
    const ids = extractIdsFromPostUrl(open.href);
    return {
      ok: true,
      openUrl: open.href,
      canonicalUrl: open.href,
      kind,
      isMock: false,
      isShortShare,
      postIds: Array.from(ids),
      ownerKey,
    };
  }

  // ---------- Đọc danh sách link share hội viên nộp (copy từ Google Sheet / Form) ----------

  const RE_TIMESTAMP = /^(?:\d{1,4}[\/\-]\d{1,2}[\/\-]\d{1,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM|SA|CH))?)?|\d{1,2}:\d{2}(?::\d{2})?\s+\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})$/i;
  const RE_SUB_HEADER = /^(?:dấu\s*thời\s*gian|thời\s*gian|timestamp|stt|#|họ\s*(?:và\s*)?tên|tên|hội\s*viên|link\s*(?:fb|facebook|trang\s*cá\s*nhân|cá\s*nhân|hội\s*viên|bài\s*share|chia\s*sẻ|share|bài\s*viết)|bài\s*share|facebook|profile|url|email|ghi\s*chú)$/i;
  const RE_SHARE_COL_HDR = /(?:share|chia\s*sẻ|bài\s*viết|bài\s*đăng|link\s*bài|nộp)/i;
  const RE_MEMBER_COL_HDR = /(?:trang\s*cá\s*nhân|cá\s*nhân|hội\s*viên|profile|nick|fb\s*của|tài\s*khoản)/i;
  const RE_TIME_COL_HDR = /(?:thời\s*gian|timestamp|ngày|giờ)/i;
  const RE_NAME_COL_HDR = /(?:họ\s*(?:và\s*)?tên|^tên$|hội\s*viên|người\s*nộp)/i;

  function looksLikeSubHeaderRow(cells, opts) {
    const nonEmpty = cells.map((c) => String(c || '').trim()).filter(Boolean);
    if (!nonEmpty.length) return false;
    // Nếu có bất kỳ URL Facebook thật nào trong dòng thì KHÔNG phải dòng tiêu đề
    for (const c of nonEmpty) {
      if (extractUrls(c).length > 0) return false;
    }
    let hits = 0;
    for (const c of nonEmpty) {
      if (RE_SUB_HEADER.test(c) || RE_SHARE_COL_HDR.test(c) || RE_MEMBER_COL_HDR.test(c) || RE_TIME_COL_HDR.test(c) || RE_NAME_COL_HDR.test(c)) {
        hits++;
      }
    }
    return hits >= Math.min(2, nonEmpty.length);
  }

  function classifyCell(cell, opts) {
    const s = String(cell || '').trim();
    if (!s) return { type: 'empty' };
    if (RE_TIMESTAMP.test(s)) return { type: 'time' };
    const urls = extractUrls(s);
    if (urls.length >= 2) return { type: 'multi_url', urls };
    if (urls.length === 1) {
      const pPost = parsePostUrl(urls[0], opts);
      if (pPost.ok) return { type: 'post', url: urls[0], parsed: pPost };
      const pProf = C.normalizeLink(urls[0]);
      if (pProf.ok) return { type: 'profile', url: urls[0], parsed: pProf };
      return { type: 'other_url', url: urls[0] };
    }
    if (/^\d+$/.test(s) && s.length <= 5) return { type: 'stt' };
    return { type: 'text', text: s };
  }

  /**
   * Đọc dữ liệu nộp từ Google Sheet / Form và đối chiếu hội viên với membersResult (từ DiemDanhCore.parseMembers).
   */
  function parseSubmissions(text, membersResult, opts) {
    const parsedTable = C.parseTable(text || '');
    const rawRows = parsedTable.filter((r) => r.cells.some((c) => String(c || '').trim() !== ''));
    if (!rawRows.length) {
      return { header: null, ncol: 0, columns: { time: -1, name: -1, member: -1, share: -1 }, rows: [] };
    }

    let header = null;
    let startIdx = 0;
    if (looksLikeSubHeaderRow(rawRows[0].cells, opts)) {
      header = rawRows[0].cells.map((c) => String(c || '').trim());
      startIdx = 1;
    }

    const dataRows = rawRows.slice(startIdx);
    const ncol = rawRows.reduce((m, r) => Math.max(m, r.cells.length), 0);

    // Chấm điểm từng cột để xác định cột thời gian, cột link hội viên, cột link bài share, cột tên
    const colStats = Array.from({ length: ncol }, (_, idx) => ({
      idx,
      time: 0,
      profile: 0,
      post: 0,
      otherUrl: 0,
      text: 0,
      stt: 0,
      nonEmpty: 0,
      hdr: header ? (header[idx] || '') : '',
    }));

    for (const r of dataRows) {
      for (let j = 0; j < ncol; j++) {
        const cls = classifyCell(r.cells[j] || '', opts);
        if (cls.type === 'empty') continue;
        colStats[j].nonEmpty++;
        if (cls.type === 'time') colStats[j].time++;
        else if (cls.type === 'profile') colStats[j].profile++;
        else if (cls.type === 'post') colStats[j].post++;
        else if (cls.type === 'other_url') colStats[j].otherUrl++;
        else if (cls.type === 'stt') colStats[j].stt++;
        else if (cls.type === 'text') colStats[j].text++;
      }
    }

    let timeCol = -1;
    let memberCol = -1;
    let shareCol = -1;
    let nameCol = -1;

    if (ncol >= 2) {
      // 1. Cột thời gian
      for (const cs of colStats) {
        if (cs.hdr && RE_TIME_COL_HDR.test(cs.hdr) && cs.profile === 0 && cs.post === 0) { timeCol = cs.idx; break; }
      }
      if (timeCol < 0) {
        let best = null;
        for (const cs of colStats) {
          if (cs.nonEmpty && cs.time / cs.nonEmpty >= 0.6 && cs.profile === 0 && cs.post === 0) {
            if (!best || cs.time > best.time) best = cs;
          }
        }
        if (best) timeCol = best.idx;
      }

      // 2. Cột link bài share
      let bestShare = null;
      for (const cs of colStats) {
        if (cs.idx === timeCol) continue;
        const hdrBonus = cs.hdr && RE_SHARE_COL_HDR.test(cs.hdr) ? 1000 : 0;
        const score = hdrBonus + cs.post * 10 + cs.otherUrl * 2 - cs.profile * 2;
        if ((hdrBonus > 0 || cs.post > 0) && (!bestShare || score > bestShare.score)) {
          bestShare = { idx: cs.idx, score };
        }
      }
      if (bestShare) shareCol = bestShare.idx;

      // 3. Cột link trang cá nhân hội viên
      let bestMember = null;
      for (const cs of colStats) {
        if (cs.idx === timeCol || cs.idx === shareCol) continue;
        const hdrBonus = cs.hdr && RE_MEMBER_COL_HDR.test(cs.hdr) ? 1000 : 0;
        const score = hdrBonus + cs.profile * 10 - cs.post * 3;
        if ((hdrBonus > 0 || cs.profile > 0) && (!bestMember || score > bestMember.score)) {
          bestMember = { idx: cs.idx, score };
        }
      }
      if (bestMember) memberCol = bestMember.idx;

      // Nếu chưa xác định shareCol nhưng đã có memberCol (ví dụ tất cả dòng nộp đều dán link lỗi vào cột share)
      if (shareCol < 0 && memberCol >= 0) {
        let fallback = null;
        for (const cs of colStats) {
          if (cs.idx === timeCol || cs.idx === memberCol) continue;
          const urlCount = cs.post + cs.otherUrl + cs.profile;
          if (urlCount > 0 && (!fallback || urlCount > fallback.urlCount)) {
            fallback = { idx: cs.idx, urlCount };
          }
        }
        if (fallback) shareCol = fallback.idx;
      }

      // 4. Cột tên
      for (const cs of colStats) {
        if (cs.idx === timeCol || cs.idx === memberCol || cs.idx === shareCol) continue;
        if (cs.hdr && RE_NAME_COL_HDR.test(cs.hdr)) { nameCol = cs.idx; break; }
      }
      if (nameCol < 0) {
        let bestName = null;
        for (const cs of colStats) {
          if (cs.idx === timeCol || cs.idx === memberCol || cs.idx === shareCol) continue;
          if (cs.text > 0 && cs.stt < cs.nonEmpty && (!bestName || cs.text > bestName.text)) {
            bestName = cs;
          }
        }
        if (bestName) nameCol = bestName.idx;
      }
    }

    // Dựng bảng tra hội viên theo khoá link chính xác của Phase 1
    const memberByKey = new Map();
    if (membersResult && Array.isArray(membersResult.rows)) {
      for (const m of membersResult.rows) {
        if (m.ok && m.key && !memberByKey.has(m.key)) {
          memberByKey.set(m.key, m);
        }
      }
    }

    const rows = [];
    dataRows.forEach((rawRow, idx) => {
      const cells = rawRow.cells.map((c) => String(c || '').trim());
      let timestamp = timeCol >= 0 ? (cells[timeCol] || '') : '';
      let submittedName = nameCol >= 0 ? (cells[nameCol] || '') : '';
      let rawMemberCell = memberCol >= 0 ? (cells[memberCol] || '') : '';
      let rawShareCell = shareCol >= 0 ? (cells[shareCol] || '') : '';

      // Xử lý linh hoạt trường hợp chỉ dán link bài share (không có cột link trang cá nhân),
      // hoặc chỉ có 1 cột chứa cả 2 link cách nhau bằng khoảng trắng, hoặc dòng thiếu cột.
      if (memberCol < 0 || shareCol < 0) {
        const allUrls = [];
        for (let j = 0; j < cells.length; j++) {
          if (j === timeCol) continue;
          const us = extractUrls(cells[j]);
          for (const u of us) allUrls.push({ url: u, col: j });
        }

        if (shareCol >= 0 && memberCol < 0) {
          // Bảng có cột link bài share và KHÔNG có cột link trang cá nhân (chế độ chỉ nộp link share)
          // Chỉ tách link trang cá nhân nếu cùng dòng có >= 2 URL (1 profile + 1 post)
          if (allUrls.length >= 2) {
            let foundProf = '';
            let foundPost = '';
            for (const item of allUrls) {
              const pPost = parsePostUrl(item.url, opts);
              const pProf = !pPost.ok ? C.normalizeLink(item.url) : { ok: false };
              if (!foundProf && pProf.ok) foundProf = item.url;
              else if (!foundPost && pPost.ok) foundPost = item.url;
            }
            if (foundProf && foundPost) {
              rawMemberCell = foundProf;
              rawShareCell = foundPost;
            }
          }
        } else if (allUrls.length >= 2) {
          // Có từ 2 URL trở lên trên dòng (ví dụ dán "link_profile link_share" trên 1 dòng)
          for (const item of allUrls) {
            const pPost = parsePostUrl(item.url, opts);
            const pProf = !pPost.ok ? C.normalizeLink(item.url) : { ok: false };
            if (!rawMemberCell && pProf.ok) {
              rawMemberCell = item.url;
            } else if (!rawShareCell && pPost.ok) {
              rawShareCell = item.url;
            }
          }
          for (const item of allUrls) {
            if (item.url === rawMemberCell || item.url === rawShareCell) continue;
            if (!rawShareCell) rawShareCell = item.url;
            else if (!rawMemberCell) rawMemberCell = item.url;
          }
        } else if (allUrls.length === 1) {
          // Chỉ có 1 URL trên dòng:
          // - Nếu có cột link hội viên riêng (memberCol >= 0) và URL nằm đúng cột hội viên -> giữ ở rawMemberCell.
          // - Ngược lại (chỉ dán mỗi dòng 1 link bài share, không cần link trang cá nhân) -> đưa vào rawShareCell
          //   (link bài viết hợp lệ sẽ tự đọc người đăng khi Check; dán nhầm link trang cá nhân ra Link lỗi).
          if (!(memberCol >= 0 && allUrls[0].col === memberCol)) {
            rawShareCell = allUrls[0].url;
          }
        } else if (!rawShareCell) {
          // Không có URL nào trên dòng: lấy ô chữ cuối không phải thời gian/tên/hội viên (hoặc ô duy nhất nếu 1 cột)
          if (cells.length === 1 && cells[0]) {
            rawShareCell = cells[0];
          } else if (cells.length >= 2) {
            for (let j = cells.length - 1; j >= 0; j--) {
              if (j === timeCol || j === nameCol || j === memberCol) continue;
              if (cells[j] && cells[j] !== rawMemberCell) { rawShareCell = cells[j]; break; }
            }
          }
        }
      }

      // Trường hợp đặc biệt: trên cùng 1 dòng, người nộp lỡ đảo ngược cột link hội viên <-> link bài share
      if (memberCol >= 0 && shareCol >= 0) {
        const mAsPost = parsePostUrl(rawMemberCell, opts);
        const sAsProf = C.normalizeLink(rawShareCell);
        if (mAsPost.ok && sAsProf.ok && !C.normalizeLink(rawMemberCell).ok && !parsePostUrl(rawShareCell, opts).ok) {
          const tmp = rawMemberCell;
          rawMemberCell = rawShareCell;
          rawShareCell = tmp;
        }
      }

      const memberUrls = extractUrls(rawMemberCell);
      const memberUrlCandidate = memberUrls.length ? memberUrls[0] : rawMemberCell;
      const memberNorm = C.normalizeLink(memberUrlCandidate);
      const matchedMember = memberNorm.ok ? (memberByKey.get(memberNorm.key) || null) : null;

      // Nếu không có cột tên riêng, thử tách tên nằm chung ô với link hội viên
      if (!submittedName && rawMemberCell && memberUrls.length) {
        const rest = rawMemberCell.replace(memberUrls[0], ' ').replace(/[-–—|()[\]]/g, ' ').replace(/\s+/g, ' ').trim();
        if (rest && !/^https?:/i.test(rest)) submittedName = rest;
      }

      const shareParsed = parsePostUrl(rawShareCell, opts);

      rows.push({
        id: 'sub-' + (idx + 1),
        line: rawRow.line,
        timestamp,
        submittedName,
        rawMemberLink: memberUrlCandidate,
        memberKey: memberNorm.ok ? memberNorm.key : '',
        memberKind: memberNorm.ok ? (memberNorm.key.startsWith('id:') ? 'id' : 'username') : '',
        memberCanonicalUrl: memberNorm.ok ? (memberNorm.url || '') : '',
        hasMemberLink: memberNorm.ok,
        memberLinkOk: memberNorm.ok,
        memberLinkError: memberNorm.ok ? '' : (memberNorm.reason || 'Link hội viên không hợp lệ'),
        matchedMember,
        inMemberList: !!matchedMember,
        rawShareLink: rawShareCell,
        shareParsed,
      });
    });

    return {
      header,
      ncol,
      columns: { time: timeCol, name: nameCol, member: memberCol, share: shareCol },
      rows,
    };
  }

  // ---------- Đánh giá 1 link share sau khi extension kiểm trang Facebook ----------

  function toSet(arr) {
    const s = new Set();
    if (!arr) return s;
    for (const v of arr) if (v) s.add(String(v));
    return s;
  }

  function hasIntersection(setA, setB) {
    if (!setA.size || !setB.size) return false;
    for (const x of setA) {
      if (setB.has(x)) return true;
    }
    return false;
  }

  /**
   * Đánh giá kết quả kiểm 1 dòng link nộp dựa trên:
   * - sub: dòng từ parseSubmissions
   * - origInfo: { postIds: string[], authorKeys: string[], finalUrl: string }
   * - verifyData: kết quả extension trả về cho link share đó
   */
  function evaluateVerification(sub, origInfo, verifyData) {
    if (!sub.shareParsed || !sub.shareParsed.ok) {
      return {
        status: STATUS.INVALID_LINK,
        note: (sub.shareParsed && sub.shareParsed.reason) || 'Link không phải bài viết Facebook',
        authorName: '',
        authorUrl: '',
        finalUrl: sub.rawShareLink || '',
      };
    }

    if (!verifyData) {
      return {
        status: STATUS.UNCHECKED,
        note: 'Chưa kiểm tra (đã huỷ trước khi tới dòng này)',
        authorName: '',
        authorUrl: '',
        finalUrl: sub.shareParsed.openUrl,
      };
    }

    if (verifyData.status === 'invalid_link') {
      return {
        status: STATUS.INVALID_LINK,
        note: verifyData.note || 'Link chuyển hướng không phải một bài viết cụ thể',
        authorName: '',
        authorUrl: '',
        finalUrl: verifyData.finalUrl || sub.shareParsed.openUrl,
      };
    }

    if (verifyData.status === 'unavailable') {
      return {
        status: STATUS.UNAVAILABLE,
        note: verifyData.note || 'Không mở được bài viết (để riêng tư, đã xoá hoặc link hỏng)',
        authorName: '',
        authorUrl: '',
        finalUrl: verifyData.finalUrl || sub.shareParsed.openUrl,
      };
    }

    const origIds = toSet(origInfo && origInfo.postIds);
    const shareOwnIds = toSet(verifyData.ownPostIds);
    const sharedIds = toSet(verifyData.sharedPostIds);
    const authorKeys = toSet(verifyData.authorKeys);

    // Kiểm tra người đăng bài share có đúng hội viên này không
    let authorMatches = false;
    if (sub.memberKey) {
      authorMatches = authorKeys.has(sub.memberKey);
    }

    // Kiểm tra bài gốc mà bài này share có đúng bài gốc đang điểm danh không
    let postMatches = false;
    if (origIds.size > 0 && sharedIds.size > 0) {
      postMatches = hasIntersection(origIds, sharedIds);
    }

    // Trường hợp hội viên dán thẳng link bài gốc (không phải bài share lại của mình)
    const isDirectOriginalPost = !verifyData.hasEmbeddedShare && hasIntersection(origIds, shareOwnIds);

    const authorLabel = verifyData.authorName
      ? verifyData.authorName + (verifyData.authorUrl ? ' (' + verifyData.authorUrl.replace(/^https?:\/\/(www\.)?/i, '') + ')' : '')
      : (verifyData.authorUrl ? verifyData.authorUrl.replace(/^https?:\/\/(www\.)?/i, '') : 'không rõ');

    const authorKeyList = Array.from(authorKeys);

    if (isDirectOriginalPost) {
      if (!authorMatches && sub.memberKey) {
        return {
          status: STATUS.WRONG_AUTHOR,
          note: 'Đây là link bài gốc của ' + authorLabel + ', không phải bài share do hội viên này đăng',
          authorName: verifyData.authorName || '',
          authorUrl: verifyData.authorUrl || '',
          authorKeys: authorKeyList,
          finalUrl: verifyData.finalUrl || sub.shareParsed.openUrl,
        };
      }
      return {
        status: STATUS.WRONG_POST,
        note: 'Link nộp là chính bài viết gốc, không phải bài chia sẻ lại',
        authorName: verifyData.authorName || '',
        authorUrl: verifyData.authorUrl || '',
        authorKeys: authorKeyList,
        finalUrl: verifyData.finalUrl || sub.shareParsed.openUrl,
      };
    }

    // Chế độ chỉ nộp link bài share (không dán kèm link trang cá nhân):
    // tự nhận hội viên theo tác giả bài share đọc được từ Facebook khi tổng hợp với ô 1.
    if (!sub.memberKey) {
      if (!postMatches) {
        return {
          status: STATUS.WRONG_POST,
          note: verifyData.hasEmbeddedShare
            ? 'Bài của ' + authorLabel + ' có share bài nhưng là một bài viết khác'
            : 'Bài của ' + authorLabel + ' không phải lượt chia sẻ của bài gốc',
          authorName: verifyData.authorName || '',
          authorUrl: verifyData.authorUrl || '',
          authorKeys: authorKeyList,
          finalUrl: verifyData.finalUrl || sub.shareParsed.openUrl,
        };
      }
      return {
        status: STATUS.VALID,
        note: 'Đúng bài share của bài gốc — tự nhận người đăng: ' + authorLabel,
        authorName: verifyData.authorName || '',
        authorUrl: verifyData.authorUrl || '',
        authorKeys: authorKeyList,
        finalUrl: verifyData.finalUrl || sub.shareParsed.openUrl,
      };
    }

    if (!authorMatches) {
      const extra = !postMatches ? '; ngoài ra bài này cũng không phải share bài gốc' : '';
      return {
        status: STATUS.WRONG_AUTHOR,
        note: 'Người đăng bài share là ' + authorLabel + extra,
        authorName: verifyData.authorName || '',
        authorUrl: verifyData.authorUrl || '',
        authorKeys: authorKeyList,
        finalUrl: verifyData.finalUrl || sub.shareParsed.openUrl,
      };
    }

    if (!postMatches) {
      return {
        status: STATUS.WRONG_POST,
        note: verifyData.hasEmbeddedShare
          ? 'Hội viên này có share bài nhưng là một bài viết khác'
          : 'Bài viết này do hội viên đăng nhưng không phải lượt chia sẻ của bài gốc',
        authorName: verifyData.authorName || '',
        authorUrl: verifyData.authorUrl || '',
        authorKeys: authorKeyList,
        finalUrl: verifyData.finalUrl || sub.shareParsed.openUrl,
      };
    }

    return {
      status: STATUS.VALID,
      note: 'Đúng hội viên đăng và đúng là bài share của bài gốc',
      authorName: verifyData.authorName || '',
      authorUrl: verifyData.authorUrl || '',
      authorKeys: authorKeyList,
      finalUrl: verifyData.finalUrl || sub.shareParsed.openUrl,
    };
  }

  // ---------- Tổng hợp X/Y và các nhóm kết quả (AC3) ----------

  /**
   * Tổng hợp kết quả toàn bộ lượt kiểm link nộp:
   * - Y = số hội viên hợp lệ trong danh sách hội viên (không tính trùng, giống Phase 1).
   * - X = số hội viên hợp lệ có ít nhất 1 link trạng thái Hợp lệ (nộp nhiều link chỉ tính 1 lần).
   * - Hội viên không nộp link nào -> nhóm notSubmitted ("Chưa nộp link").
   * - Link nộp của người không có trong danh sách hội viên -> nhóm outsiders (hiện riêng, không tính vào X/Y).
   */
  function summarizeSubmissions(membersResult, parsedSubs, resultsMap) {
    const members = membersResult || C.parseMembers('');
    const subs = parsedSubs || { rows: [] };
    const map = resultsMap || {};

    const validMembersList = [];
    const seenKeys = new Map();
    const invalidMembers = [];
    let duplicateMemberCount = 0;

    for (const m of members.rows) {
      if (!m.ok) {
        invalidMembers.push({ member: m, reason: m.reason || 'Link không hợp lệ', note: '' });
        continue;
      }
      if (seenKeys.has(m.key)) {
        duplicateMemberCount++;
        const first = seenKeys.get(m.key);
        invalidMembers.push({
          member: m,
          reason: 'Trùng link hội viên với dòng ' + first.line,
          note: 'Chỉ tính 1 lần ở dòng ' + first.line,
        });
        continue;
      }
      seenKeys.set(m.key, m);
      validMembersList.push(m);
    }

    const Y = validMembersList.length;
    const subsByMemberKey = new Map();
    const allLinks = [];
    const outsiders = [];

    const statusCounts = {
      valid: 0,
      wrong_post: 0,
      wrong_author: 0,
      unavailable: 0,
      invalid_link: 0,
      pending: 0,
      unchecked: 0,
    };

    for (const sub of subs.rows) {
      let ev = map[sub.id];
      if (!ev) {
        if (!sub.shareParsed || !sub.shareParsed.ok) {
          ev = {
            status: STATUS.INVALID_LINK,
            note: (sub.shareParsed && sub.shareParsed.reason) || 'Link không phải bài viết Facebook',
            authorName: '',
            authorUrl: '',
            finalUrl: sub.rawShareLink || '',
          };
        } else {
          ev = {
            status: STATUS.PENDING,
            note: 'Chưa bấm Check',
            authorName: '',
            authorUrl: '',
            finalUrl: sub.shareParsed.openUrl,
          };
        }
      }

      if (statusCounts[ev.status] != null) statusCounts[ev.status]++;
      const evAuthorKeys = Array.isArray(ev.authorKeys) ? ev.authorKeys : [];
      const entry = {
        sub,
        status: ev.status,
        statusLabel: STATUS_LABEL[ev.status] || ev.status,
        note: ev.note || '',
        authorName: ev.authorName || '',
        authorUrl: ev.authorUrl || '',
        authorKeys: evAuthorKeys,
        finalUrl: ev.finalUrl || sub.rawShareLink || '',
        resolvedMember: null,
        inMemberList: false,
      };

      if (sub.memberKey) {
        // Dòng nộp có dán kèm link trang cá nhân hội viên: đối chiếu đúng hội viên đã khai
        if (seenKeys.has(sub.memberKey)) {
          entry.resolvedMember = seenKeys.get(sub.memberKey);
          entry.inMemberList = true;
          allLinks.push(entry);
          if (!subsByMemberKey.has(sub.memberKey)) subsByMemberKey.set(sub.memberKey, []);
          subsByMemberKey.get(sub.memberKey).push(entry);
        } else {
          entry.inMemberList = false;
          outsiders.push(entry);
        }
      } else {
        // Dòng nộp CHỈ có link bài share: tự đối chiếu người đăng (authorKeys) vào danh sách hội viên ô 1
        let matched = null;
        for (const ak of evAuthorKeys) {
          if (seenKeys.has(ak)) { matched = seenKeys.get(ak); break; }
        }
        // Fallback nếu link không mở được nhưng bản thân URL bài share có sẵn username/id chủ bài trùng hội viên
        if (!matched && ev.status === STATUS.UNAVAILABLE && sub.shareParsed && sub.shareParsed.ownerKey && seenKeys.has(sub.shareParsed.ownerKey)) {
          matched = seenKeys.get(sub.shareParsed.ownerKey);
        }

        if (matched) {
          entry.resolvedMember = matched;
          entry.inMemberList = true;
          allLinks.push(entry);
          if (!subsByMemberKey.has(matched.key)) subsByMemberKey.set(matched.key, []);
          subsByMemberKey.get(matched.key).push(entry);
        } else if (
          ev.status === STATUS.PENDING ||
          ev.status === STATUS.UNCHECKED ||
          ev.status === STATUS.UNAVAILABLE ||
          ev.status === STATUS.INVALID_LINK
        ) {
          // Chưa mở bài hoặc link hỏng/riêng tư nên chưa xác định được người đăng -> giữ ở bảng chính, chưa đẩy sang Ngoài danh sách
          entry.inMemberList = null;
          allLinks.push(entry);
        } else {
          // Đã đọc được người đăng trên Facebook nhưng không có trong danh sách hội viên ô 1
          entry.inMemberList = false;
          if (entry.status === STATUS.VALID) {
            const who = entry.authorName || entry.authorUrl || 'không rõ';
            entry.note = 'Đúng bài share của bài gốc, nhưng người đăng (' + who + ') không có trong danh sách hội viên';
          }
          outsiders.push(entry);
        }
      }
    }

    const validMembers = [];
    const notSubmitted = [];
    const failedMembers = [];

    for (const m of validMembersList) {
      const list = subsByMemberKey.get(m.key) || [];
      if (!list.length) {
        notSubmitted.push({ member: m, status: 'not_submitted', statusLabel: 'Chưa nộp link', note: 'Không thấy link nộp nào của hội viên này' });
        continue;
      }
      const valids = list.filter((x) => x.status === STATUS.VALID);
      if (valids.length > 0) {
        const extra = list.length > 1
          ? 'Nộp ' + list.length + ' link (' + valids.length + ' hợp lệ) — chỉ tính 1 lần'
          : '1 link hợp lệ';
        validMembers.push({
          member: m,
          status: STATUS.VALID,
          statusLabel: STATUS_LABEL.valid,
          bestLink: valids[0],
          submissions: list,
          note: extra,
        });
      } else {
        const reasons = Array.from(new Set(list.map((x) => x.statusLabel))).join('; ');
        failedMembers.push({
          member: m,
          status: list[0].status,
          statusLabel: reasons,
          submissions: list,
          note: 'Đã nộp ' + list.length + ' link nhưng chưa có link hợp lệ (' + reasons + ')',
        });
      }
    }

    return {
      X: validMembers.length,
      Y,
      members,
      submissions: subs,
      duplicateMemberCount,
      statusCounts,
      groups: {
        allLinks,
        validMembers,
        notSubmitted,
        failedMembers,
        outsiders,
        invalidMembers,
      },
    };
  }

  // ---------- Xuất TSV ra Excel / Google Sheets ----------

  function tsvCell(v) {
    let s = v == null ? '' : String(v);
    s = s.replace(/[\t\r\n]+/g, ' ').trim();
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return s;
  }
  const tsvRow = (cells) => cells.map(tsvCell).join('\t');

  /** which: 'all' hoặc 'notSubmitted' */
  function toSubmitTSV(summary, which, meta) {
    const hasStt = summary.members.columns.stt >= 0;
    const memHead = ['Dòng HV'].concat(hasStt ? ['STT'] : [], ['Tên hội viên', 'Link hội viên']);
    const memCols = (m) => [m ? m.line : ''].concat(hasStt ? [m ? m.stt : ''] : [], [m ? m.name : '', m ? m.link : '']);
    const g = summary.groups;

    if (which === 'notSubmitted') {
      return [tsvRow(memHead.concat(['Trạng thái', 'Ghi chú']))]
        .concat(g.notSubmitted.map((it) => tsvRow(memCols(it.member).concat([it.statusLabel, it.note]))))
        .join('\n');
    }

    const lines = [tsvRow(['Kết quả kiểm link share hội viên nộp'])];
    lines.push(tsvRow(['Hội viên đã share hợp lệ (X)', summary.X]));
    lines.push(tsvRow(['Hội viên có link hợp lệ (Y)', summary.Y]));
    lines.push(tsvRow(['Chưa nộp link', g.notSubmitted.length]));
    lines.push(tsvRow(['Đã nộp nhưng chưa hợp lệ', g.failedMembers.length]));
    lines.push(tsvRow(['Tổng link nộp của hội viên', g.allLinks.length]));
    lines.push(tsvRow(['Link nộp ngoài danh sách hội viên', g.outsiders.length]));
    lines.push(tsvRow(['Link hội viên lỗi', g.invalidMembers.length]));
    if (meta) {
      if (meta.checkedAt) lines.push(tsvRow(['Thời điểm kiểm tra', meta.checkedAt]));
      if (meta.origUrl) lines.push(tsvRow(['Bài viết gốc', meta.origUrl]));
      if (meta.cancelled) lines.push(tsvRow(['Ghi chú lượt kiểm', 'Đã huỷ giữa chừng — giữ lại kết quả đã kiểm']));
    }
    lines.push('');

    // Bảng 1: Tổng hợp theo từng hội viên (X/Y)
    lines.push(tsvRow(['Nhóm'].concat(memHead, ['Trạng thái', 'Link bài share', 'Ghi chú'])));
    for (const it of g.validMembers) {
      lines.push(tsvRow([GROUP_LABEL.validMembers].concat(memCols(it.member), [it.statusLabel, it.bestLink ? it.bestLink.sub.rawShareLink : '', it.note])));
    }
    for (const it of g.failedMembers) {
      const firstUrl = it.submissions[0] ? it.submissions[0].sub.rawShareLink : '';
      lines.push(tsvRow([GROUP_LABEL.failedMembers].concat(memCols(it.member), [it.statusLabel, firstUrl, it.note])));
    }
    for (const it of g.notSubmitted) {
      lines.push(tsvRow([GROUP_LABEL.notSubmitted].concat(memCols(it.member), [it.statusLabel, '', it.note])));
    }
    for (const it of g.invalidMembers) {
      lines.push(tsvRow([GROUP_LABEL.invalidMembers].concat(memCols(it.member), ['Link hội viên lỗi', '', it.reason + (it.note ? '; ' + it.note : '')])));
    }
    for (const it of g.outsiders) {
      const outName = it.authorName || it.sub.submittedName || '';
      const outLink = it.sub.memberCanonicalUrl || it.authorUrl || it.sub.rawMemberLink || '';
      const blank = hasStt ? ['', '', outName, outLink] : ['', outName, outLink];
      lines.push(tsvRow([GROUP_LABEL.outsiders].concat(blank, [it.statusLabel, it.sub.rawShareLink, it.note])));
    }

    // Bảng 2: Chi tiết từng dòng link nộp
    if (g.allLinks.length || g.outsiders.length) {
      lines.push('');
      lines.push(tsvRow(['Chi tiết từng dòng link nộp']));
      lines.push(tsvRow(['Dòng nộp', 'Thời gian', 'Tên', 'Link hội viên', 'Link bài share', 'Trong DS', 'Trạng thái', 'Ghi chú']));
      for (const it of g.allLinks.concat(g.outsiders)) {
        const s = it.sub;
        const rm = it.resolvedMember || s.matchedMember;
        const name = (rm && rm.name) || it.authorName || s.submittedName || '';
        const mLink = (rm && rm.url) || s.memberCanonicalUrl || it.authorUrl || s.rawMemberLink || '';
        const inListLabel = it.inMemberList === true ? 'Có' : (it.inMemberList === null ? 'Chưa xác định' : 'Ngoài danh sách');
        lines.push(tsvRow([
          s.line,
          s.timestamp,
          name,
          mLink,
          s.rawShareLink,
          inListLabel,
          it.statusLabel,
          it.note,
        ]));
      }
    }

    return lines.join('\n');
  }

  return {
    STATUS,
    STATUS_LABEL,
    GROUP_ORDER,
    GROUP_LABEL,
    extractUrls,
    extractIdsFromPostUrl,
    parsePostUrl,
    parseSubmissions,
    evaluateVerification,
    summarizeSubmissions,
    toSubmitTSV,
  };
});
