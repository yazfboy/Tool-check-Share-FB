/*
 * fb-verify.js — đọc thông tin một trang bài viết / bài share trên Facebook (chỉ đọc, không thao tác ghi).
 * Dùng cho chế độ "Kiểm link share hội viên nộp" (Phase 4 cập nhật).
 * Không dùng innerHTML / eval / mạng / cookie / localStorage.
 */
(function () {
  'use strict';

  if (window.__diemDanhFbVerifyLoaded) return;
  window.__diemDanhFbVerifyLoaded = true;

  var RE_UNAVAILABLE = /(bạn hiện không xem được nội dung này|nội dung này hiện không hiển thị|trang này không hiển thị|trang này không khả dụng|liên kết có thể đã hỏng|không tìm thấy trang này|this content isn['’]t available|this page isn['’]t available|broken link|content isn['’]t available right now)/i;
  var RE_HARD_LOGIN_WALL = /(bạn phải đăng nhập để tiếp tục|you must log in to continue|log in or sign up to view)/i;
  var RE_COMMENT_HREF = /[?&](?:reply_)?comment_id=/i;
  var PROFILE_NAME_SEL = '[data-ad-rendering-role="profile_name"]';

  var RESERVED = new Set((
    'about ad_campaign ads adsmanager albums apps appcenter bookmarks business campaign careers checkpoint comment ' +
    'comments community composer confirmemail dialog donate events explore facebook feeds find-friends friends ' +
    'fundraisers gaming games groups hashtag help home instantgames jobs l latest legal live login logout ' +
    'marketplace me media memories messages messenger mobile music news notes notifications offers onthisday page ' +
    'pages pay people permalink photo photos places plugins policies policy posts privacy profile reel reels reg ' +
    'saved search settings share sharer shorts stories story tag terms topic topics tv ufi video videos watch weather'
  ).split(' '));

  var POST_SUB = new Set([
    'posts', 'permalink', 'activity', 'story', 'photos', 'photo',
    'videos', 'video', 'reel', 'reels', 'live'
  ]);

  function safeDec(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  function clean(t) {
    return String(t == null ? '' : t).replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
  }

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function normalizeProfileUrl(href) {
    if (!href) return null;
    var s = String(href).trim();
    if (!s || s.charAt(0) === '#' || /^(javascript|mailto|tel|data|blob):/i.test(s)) return null;
    var u;
    try { u = new URL(s, 'https://www.facebook.com/'); } catch (e) { return null; }
    var host = u.hostname.toLowerCase();
    if (!/(^|\.)(facebook\.com|fb\.com)$/.test(host) || /^(l|lm)\./.test(host)) return null;
    var seg = u.pathname.split('/').filter(Boolean).map(safeDec);
    if (!seg.length) return null;
    var first = seg[0].toLowerCase();
    if (first === 'profile.php') {
      var qid = (u.searchParams.get('id') || '').trim();
      return /^\d+$/.test(qid) ? { key: 'id:' + qid, url: 'https://www.facebook.com/profile.php?id=' + qid } : null;
    }
    if (first === 'people') {
      return seg.length >= 3 && /^\d+$/.test(seg[2]) ? { key: 'id:' + seg[2], url: 'https://www.facebook.com/profile.php?id=' + seg[2] } : null;
    }
    if (first === 'groups') {
      return seg.length >= 4 && seg[2].toLowerCase() === 'user' && /^\d+$/.test(seg[3])
        ? { key: 'id:' + seg[3], url: 'https://www.facebook.com/profile.php?id=' + seg[3] }
        : null;
    }
    if (first === 'p') {
      var m = seg.length >= 2 ? /-(\d{6,})$/.exec(seg[1]) : null;
      return m ? { key: 'id:' + m[1], url: 'https://www.facebook.com/profile.php?id=' + m[1] } : null;
    }
    if (/^\d+$/.test(first) && seg.length === 1) {
      return { key: 'id:' + first, url: 'https://www.facebook.com/profile.php?id=' + first };
    }
    if (RESERVED.has(first) || first.indexOf('.php') !== -1) return null;
    if (!/^[a-z0-9._-]{2,80}$/.test(first)) return null;
    if (seg.length === 1 || POST_SUB.has((seg[1] || '').toLowerCase())) {
      return { key: 'u:' + first, url: 'https://www.facebook.com/' + first };
    }
    return null;
  }

  function extractIdsFromUrl(rawUrl) {
    var ids = [];
    var seen = new Set();
    var add = function (prefix, val) {
      if (!val) return;
      var k = prefix + ':' + String(val).trim();
      if (!seen.has(k)) { seen.add(k); ids.push(k); }
    };
    var addToken = function (val) {
      if (!val) return;
      var s = String(val).trim();
      if (/^pfbid[A-Za-z0-9]{10,}$/.test(s)) add('pfbid', s);
      else if (/^\d{6,}$/.test(s)) add('num', s);
    };
    if (!rawUrl || typeof rawUrl !== 'string') return ids;
    var u;
    try { u = new URL(rawUrl, location.href); } catch (e) { return ids; }
    var host = u.hostname.toLowerCase();
    if (host === '127.0.0.1' || host === 'localhost') {
      var mid = u.searchParams.get('postId') || u.searchParams.get('id');
      if (mid) add('mock', mid);
      return ids;
    }

    var segs = u.pathname.split('/').filter(Boolean).map(safeDec);
    var s0 = (segs[0] || '').toLowerCase();
    var s1 = (segs[1] || '').toLowerCase();
    var s2 = (segs[2] || '').toLowerCase();

    addToken(u.searchParams.get('story_fbid'));
    addToken(u.searchParams.get('fbid'));
    addToken(u.searchParams.get('v'));
    addToken(u.searchParams.get('multi_permalinks'));
    var setParam = u.searchParams.get('set') || '';
    var pcb = /(?:^|\.)(?:pcb|gm|pb)\.(\d{6,})/.exec(setParam);
    if (pcb) addToken(pcb[1]);

    for (var i = 0; i < segs.length; i++) {
      if (/^pfbid[A-Za-z0-9]{10,}$/.test(segs[i])) addToken(segs[i]);
    }
    if (s0 === 'groups' && segs.length >= 4 && (s2 === 'posts' || s2 === 'permalink')) {
      addToken(segs[3]);
    } else if (s0 === 'reel' || s0 === 'reels' || s0 === 'videos' || s0 === 'posts' || s0 === 'permalink' || s0 === 'photos' || s0 === 'photo') {
      if (segs[1]) addToken(segs[1]);
      if (segs[2]) addToken(segs[2]);
    } else if (segs.length >= 3 && POST_SUB.has(s1)) {
      addToken(segs[segs.length - 1]);
      addToken(segs[2]);
    } else if (s0 === 'people' && segs.length >= 5 && POST_SUB.has((segs[3] || '').toLowerCase())) {
      addToken(segs[segs.length - 1]);
    } else if (s0 === 'p' && segs.length >= 4 && POST_SUB.has(s2)) {
      addToken(segs[segs.length - 1]);
    }

    return ids;
  }

  function isRedirectedToNonPost(isMock) {
    if (isMock) return '';
    var p = (location.pathname || '/').toLowerCase();
    var segs = p.split('/').filter(Boolean);
    if (!segs.length) return 'Link chuyển hướng về trang chủ Facebook';
    var s0 = segs[0];
    if (s0 === 'login' || s0 === 'login.php' || s0 === 'checkpoint' || s0 === 'recover' || s0 === 'reg' || s0 === 'r.php') {
      return ''; // xử lý ở nhánh unavailable (login wall)
    }
    if (s0 === 'stories') return 'Link chuyển hướng sang Tin (Story), không phải bài viết';
    if (s0 === 'groups' && segs.length < 4 && !/[?&]multi_permalinks=/i.test(location.search)) {
      return 'Link chuyển hướng sang trang chủ Nhóm, không phải bài viết cụ thể';
    }
    if (s0 === 'profile.php' && !/[?&](?:story_fbid|fbid)=/i.test(location.search)) {
      return 'Link chuyển hướng sang trang cá nhân, không phải bài viết';
    }
    if (segs.length === 1 && s0 !== 'watch' && s0 !== 'photo' && s0 !== 'photo.php' && s0 !== 'permalink.php' && s0 !== 'story.php' && s0 !== 'video.php') {
      return 'Link chuyển hướng sang trang cá nhân, không phải bài viết';
    }
    return '';
  }

  function isLoginWallUrl(isMock) {
    if (isMock) return false;
    var p = (location.pathname || '/').toLowerCase();
    return /^\/(login|login\.php|checkpoint|recover|reg\b|r\.php)/i.test(p);
  }

  function dismissGuestLoginModal() {
    var dlgs = document.querySelectorAll('[role="dialog"],[role="alertdialog"]');
    for (var i = 0; i < dlgs.length; i++) {
      var d = dlgs[i];
      if (!d.querySelector('input[name="pass"],input[type="password"]')) continue;
      var closeBtn = d.querySelector('[aria-label="Close"],[aria-label="Đóng"],[aria-label="close"]');
      if (closeBtn) {
        try { closeBtn.click(); } catch (e) {}
        return true;
      }
    }
    return false;
  }

  function hasUnavailableMessage() {
    var scope = document.querySelector('[role="main"]') || document.body;
    if (!scope) return false;
    var txt = clean(scope.textContent).slice(0, 2500);
    return RE_UNAVAILABLE.test(txt) || RE_HARD_LOGIN_WALL.test(txt);
  }

  function addAllToSet(targetSet, items) {
    if (!items) return;
    for (var i = 0; i < items.length; i++) {
      if (items[i]) targetSet.add(String(items[i]));
    }
  }

  function extractAttachmentMediaIds(attachments, outSet, depth) {
    if (!attachments || depth > 8) return;
    if (Array.isArray(attachments)) {
      for (var i = 0; i < attachments.length; i++) extractAttachmentMediaIds(attachments[i], outSet, depth + 1);
      return;
    }
    if (typeof attachments !== 'object') return;
    if (attachments.url && typeof attachments.url === 'string') {
      addAllToSet(outSet, extractIdsFromUrl(attachments.url));
    }
    if (attachments.wwwURL && typeof attachments.wwwURL === 'string') {
      addAllToSet(outSet, extractIdsFromUrl(attachments.wwwURL));
    }
    if (attachments.media && typeof attachments.media === 'object') {
      if (attachments.media.id && /^\d{6,}$/.test(String(attachments.media.id))) {
        outSet.add('num:' + String(attachments.media.id));
      }
      if (attachments.media.url) addAllToSet(outSet, extractIdsFromUrl(attachments.media.url));
    }
    if (attachments.target && typeof attachments.target === 'object') {
      if (attachments.target.id && /^\d{6,}$/.test(String(attachments.target.id))) {
        outSet.add('num:' + String(attachments.target.id));
      }
      if (attachments.target.url) addAllToSet(outSet, extractIdsFromUrl(attachments.target.url));
    }
    var subKeys = ['styles', 'attachment', 'all_subattachments', 'subattachments', 'nodes', 'edges', 'node'];
    for (var k = 0; k < subKeys.length; k++) {
      if (attachments[subKeys[k]]) extractAttachmentMediaIds(attachments[subKeys[k]], outSet, depth + 1);
    }
  }

  function collectActorInfo(actors, authorKeysSet, authorMeta) {
    if (!Array.isArray(actors)) return;
    for (var i = 0; i < actors.length; i++) {
      var a = actors[i];
      if (!a || typeof a !== 'object') continue;
      if (a.id && /^\d+$/.test(String(a.id))) {
        authorKeysSet.add('id:' + String(a.id));
        if (!authorMeta.url) authorMeta.url = 'https://www.facebook.com/profile.php?id=' + String(a.id);
      }
      var uRaw = a.url || a.profile_url || '';
      if (uRaw) {
        var norm = normalizeProfileUrl(uRaw);
        if (norm) {
          authorKeysSet.add(norm.key);
          authorMeta.url = norm.url;
        }
      }
      if (a.name && !authorMeta.name) {
        authorMeta.name = clean(a.name).slice(0, 120);
      }
    }
  }

  function extractFromJsonScripts(ownTokenStrings, mode) {
    var ownIds = new Set();
    var sharedIds = new Set();
    var authorKeys = new Set();
    var authorMeta = { name: '', url: '' };
    var hasEmbeddedShare = false;
    var foundStoryMatch = false;

    var rawTokens = Array.from(ownTokenStrings);

    function objectMatchesOwn(obj) {
      if (!rawTokens.length) return false;
      var fields = [obj.post_id, obj.top_level_post_id, obj.legacy_story_hideable_id, obj.wwwURL, obj.url];
      for (var i = 0; i < fields.length; i++) {
        var f = fields[i];
        if (!f) continue;
        var fs = String(f);
        for (var j = 0; j < rawTokens.length; j++) {
          if (fs === rawTokens[j] || fs.indexOf(rawTokens[j]) !== -1) return true;
        }
      }
      return false;
    }

    function walk(obj, depth) {
      if (!obj || typeof obj !== 'object' || depth > 26) return;
      if (Array.isArray(obj)) {
        for (var i = 0; i < obj.length; i++) walk(obj[i], depth + 1);
        return;
      }
      if ((obj.actors || obj.attached_story || obj.comet_sections || obj.attachments) && objectMatchesOwn(obj)) {
        foundStoryMatch = true;
        if (obj.post_id && /^\d{6,}$/.test(String(obj.post_id))) ownIds.add('num:' + String(obj.post_id));
        if (obj.top_level_post_id && /^\d{6,}$/.test(String(obj.top_level_post_id))) ownIds.add('num:' + String(obj.top_level_post_id));
        if (obj.legacy_story_hideable_id && /^\d{6,}$/.test(String(obj.legacy_story_hideable_id))) ownIds.add('num:' + String(obj.legacy_story_hideable_id));
        if (typeof obj.wwwURL === 'string') addAllToSet(ownIds, extractIdsFromUrl(obj.wwwURL));
        if (typeof obj.url === 'string') addAllToSet(ownIds, extractIdsFromUrl(obj.url));

        if (Array.isArray(obj.actors) && obj.actors.length) {
          collectActorInfo(obj.actors, authorKeys, authorMeta);
        }
        if (mode === 'original' && obj.attachments) {
          extractAttachmentMediaIds(obj.attachments, ownIds, 0);
        }

        var att = obj.attached_story ||
          (obj.comet_sections && obj.comet_sections.content && obj.comet_sections.content.story && obj.comet_sections.content.story.attached_story) ||
          null;
        if (att && typeof att === 'object') {
          var hasRealAtt = !!(att.post_id || att.wwwURL || att.url || att.legacy_story_hideable_id || (Array.isArray(att.actors) && att.actors.length));
          if (hasRealAtt) {
            hasEmbeddedShare = true;
            if (att.post_id && /^\d{6,}$/.test(String(att.post_id))) sharedIds.add('num:' + String(att.post_id));
            if (att.top_level_post_id && /^\d{6,}$/.test(String(att.top_level_post_id))) sharedIds.add('num:' + String(att.top_level_post_id));
            if (att.legacy_story_hideable_id && /^\d{6,}$/.test(String(att.legacy_story_hideable_id))) sharedIds.add('num:' + String(att.legacy_story_hideable_id));
            if (typeof att.wwwURL === 'string') addAllToSet(sharedIds, extractIdsFromUrl(att.wwwURL));
            if (typeof att.url === 'string') addAllToSet(sharedIds, extractIdsFromUrl(att.url));
            if (att.attachments) extractAttachmentMediaIds(att.attachments, sharedIds, 0);
          }
        }
      }

      var keys = Object.keys(obj);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (key === 'comments' || key === 'feedback' || key === 'ufi') continue;
        walk(obj[key], depth + 1);
      }
    }

    var scripts = document.querySelectorAll('script[type="application/json"]');
    for (var s = 0; s < scripts.length; s++) {
      var text = scripts[s].textContent || '';
      if (text.length < 40) continue;
      var hasAnyToken = false;
      for (var t = 0; t < rawTokens.length; t++) {
        if (text.indexOf(rawTokens[t]) !== -1) { hasAnyToken = true; break; }
      }
      if (!hasAnyToken) continue;
      try {
        var parsed = JSON.parse(text);
        walk(parsed, 0);
      } catch (e) {}
    }

    return {
      foundStoryMatch: foundStoryMatch,
      ownIds: ownIds,
      sharedIds: sharedIds,
      authorKeys: authorKeys,
      authorName: authorMeta.name,
      authorUrl: authorMeta.url,
      hasEmbeddedShare: hasEmbeddedShare
    };
  }

  function extractFromDom(mode, ownIdsSet) {
    var authorKeys = new Set();
    var authorName = '';
    var authorUrl = '';
    var sharedIds = new Set();
    var ownIds = new Set();
    var hasEmbeddedShare = false;

    // 1. Hỗ trợ trang Facebook giả lập trên localhost trong bộ E2E
    var mockEl = document.querySelector('[data-mock-post]');
    if (mockEl) {
      var st = mockEl.getAttribute('data-mock-status') || 'ok';
      if (st === 'unavailable' || st === 'invalid_link') {
        return {
          mockStatus: st,
          mockNote: mockEl.getAttribute('data-mock-note') || '',
          ownIds: ownIds, sharedIds: sharedIds, authorKeys: authorKeys, authorName: '', authorUrl: '', hasEmbeddedShare: false
        };
      }
      var mAuthorUrl = mockEl.getAttribute('data-author-url') || '';
      var mAuthorId = mockEl.getAttribute('data-author-id') || '';
      var mAuthorName = mockEl.getAttribute('data-author-name') || '';
      if (mAuthorId && /^\d+$/.test(mAuthorId)) authorKeys.add('id:' + mAuthorId);
      if (mAuthorUrl) {
        var norm = normalizeProfileUrl(mAuthorUrl);
        if (norm) { authorKeys.add(norm.key); authorUrl = norm.url; }
      }
      authorName = mAuthorName;
      (mockEl.getAttribute('data-own-post-ids') || '').split(',').map(clean).filter(Boolean).forEach(function (id) { ownIds.add(id); });
      (mockEl.getAttribute('data-shared-post-ids') || '').split(',').map(clean).filter(Boolean).forEach(function (id) { sharedIds.add(id); });
      hasEmbeddedShare = mockEl.getAttribute('data-has-share') === '1' || sharedIds.size > 0;
      return {
        mockStatus: 'ok',
        ownIds: ownIds, sharedIds: sharedIds, authorKeys: authorKeys, authorName: authorName, authorUrl: authorUrl, hasEmbeddedShare: hasEmbeddedShare
      };
    }

    // 2. Trang Facebook thật: tìm vùng chứa bài viết chính (dialog bài viết hoặc [role="main"])
    var postDlg = null;
    var dlgs = document.querySelectorAll('[role="dialog"]');
    for (var i = 0; i < dlgs.length; i++) {
      if (dlgs[i].querySelector('input[name="pass"],input[type="password"]')) continue;
      if (dlgs[i].querySelector(PROFILE_NAME_SEL)) { postDlg = dlgs[i]; break; }
    }
    var scope = postDlg || document.querySelector('[role="main"]') || document.body;
    if (!scope) {
      return { ownIds: ownIds, sharedIds: sharedIds, authorKeys: authorKeys, authorName: '', authorUrl: '', hasEmbeddedShare: false };
    }

    var pnames = [];
    scope.querySelectorAll(PROFILE_NAME_SEL).forEach(function (pn) {
      if (pn.closest('[role="article"]') && pn.closest('[role="article"]').querySelector('a[href*="comment_id="]')) return;
      pnames.push(pn);
    });

    if (pnames.length >= 1) {
      var firstLink = pnames[0].querySelector('a[href]');
      if (firstLink) {
        var n0 = normalizeProfileUrl(firstLink.getAttribute('href'));
        if (n0) { authorKeys.add(n0.key); authorUrl = n0.url; }
        authorName = clean(firstLink.textContent).slice(0, 120);
      } else {
        authorName = clean(pnames[0].textContent).slice(0, 120);
      }
    }

    if (pnames.length >= 2) {
      hasEmbeddedShare = true;
    }

    // Quét các link bài/ảnh/video/reel trong phạm vi bài viết (bỏ qua bình luận)
    var anchors = scope.querySelectorAll('a[href]');
    for (var j = 0; j < anchors.length; j++) {
      var a = anchors[j];
      var h = a.getAttribute('href') || '';
      if (RE_COMMENT_HREF.test(h)) continue;
      var art = a.closest('[role="article"]');
      if (art && art.querySelector('a[href*="comment_id="]') && !art.querySelector(PROFILE_NAME_SEL)) continue;
      var extracted = extractIdsFromUrl(h);
      if (!extracted.length) continue;
      if (mode === 'original') {
        // Trên trang bài gốc: gom thêm link ảnh/video thuộc chính bài viết này
        if (/\/(photo|photos|video|videos|reel|watch)/i.test(h) || /[?&]fbid=|[?&]v=/i.test(h)) {
          addAllToSet(ownIds, extracted);
        }
      } else {
        // Trên trang bài share: nếu link bài khác với ownIdsSet thì là ứng viên bài được share
        for (var k = 0; k < extracted.length; k++) {
          if (!ownIdsSet.has(extracted[k])) {
            sharedIds.add(extracted[k]);
            hasEmbeddedShare = true;
          }
        }
      }
    }

    return {
      ownIds: ownIds,
      sharedIds: sharedIds,
      authorKeys: authorKeys,
      authorName: authorName,
      authorUrl: authorUrl,
      hasEmbeddedShare: hasEmbeddedShare
    };
  }

  function ownerFromUrl(rawUrl) {
    if (!rawUrl) return null;
    var u;
    try { u = new URL(rawUrl, location.href); } catch (e) { return null; }
    var host = u.hostname.toLowerCase();
    if (!/(^|\.)(facebook\.com|fb\.com)$/.test(host)) return null;
    var segs = u.pathname.split('/').filter(Boolean).map(safeDec);
    if (!segs.length) return null;
    var s0 = segs[0].toLowerCase();
    if (s0 === 'permalink.php' || s0 === 'story.php' || s0 === 'profile.php') {
      var oid = u.searchParams.get('id');
      return oid && /^\d+$/.test(oid) ? { key: 'id:' + oid, url: 'https://www.facebook.com/profile.php?id=' + oid } : null;
    }
    if (s0 === 'people' && segs.length >= 3 && /^\d+$/.test(segs[2])) {
      return { key: 'id:' + segs[2], url: 'https://www.facebook.com/profile.php?id=' + segs[2] };
    }
    if (segs.length >= 2 && POST_SUB.has((segs[1] || '').toLowerCase())) {
      return normalizeProfileUrl('https://www.facebook.com/' + segs[0]);
    }
    return null;
  }

  async function inspectPage(msg) {
    var mode = (msg && msg.mode) === 'original' ? 'original' : 'share';
    var isMock = !!(msg && msg.isMock);
    var fast = !!(isMock && msg && msg.fast);

    // Chờ DOM / JSON của trang bài viết sẵn sàng
    var waitUntil = Date.now() + (fast ? 600 : 8500);
    while (Date.now() < waitUntil) {
      dismissGuestLoginModal();
      if (isLoginWallUrl(isMock)) break;
      if (isRedirectedToNonPost(isMock)) break;
      if (document.querySelector('[data-mock-post]')) break;
      if (document.querySelector(PROFILE_NAME_SEL)) {
        await sleep(fast ? 40 : 450);
        break;
      }
      if (hasUnavailableMessage()) {
        await sleep(fast ? 60 : 500);
        dismissGuestLoginModal();
        if (!document.querySelector(PROFILE_NAME_SEL)) break;
      }
      await sleep(fast ? 40 : 250);
    }

    dismissGuestLoginModal();

    var finalUrl = location.href;

    if (isLoginWallUrl(isMock)) {
      return {
        ok: true,
        status: 'unavailable',
        finalUrl: finalUrl,
        note: 'Facebook yêu cầu đăng nhập mới xem được bài viết này (hoặc phiên đăng nhập đã hết hạn)'
      };
    }

    var badRedirect = isRedirectedToNonPost(isMock);
    if (badRedirect) {
      return {
        ok: true,
        status: 'invalid_link',
        finalUrl: finalUrl,
        note: badRedirect
      };
    }

    var canonical = (document.querySelector('link[rel="canonical"]') || {}).href || '';
    var ogUrl = (document.querySelector('meta[property="og:url"]') || {}).content || '';

    var ownIds = new Set();
    addAllToSet(ownIds, extractIdsFromUrl(finalUrl));
    addAllToSet(ownIds, extractIdsFromUrl(canonical));
    addAllToSet(ownIds, extractIdsFromUrl(ogUrl));

    var rawTokenStrings = new Set();
    ownIds.forEach(function (k) {
      var colon = k.indexOf(':');
      if (colon >= 0) rawTokenStrings.add(k.slice(colon + 1));
    });

    var jsonRes = isMock
      ? { foundStoryMatch: false, ownIds: new Set(), sharedIds: new Set(), authorKeys: new Set(), authorName: '', authorUrl: '', hasEmbeddedShare: false }
      : extractFromJsonScripts(rawTokenStrings, mode);

    jsonRes.ownIds.forEach(function (id) { ownIds.add(id); });

    var domRes = extractFromDom(mode, ownIds);
    if (domRes.mockStatus === 'unavailable' || domRes.mockStatus === 'invalid_link') {
      return {
        ok: true,
        status: domRes.mockStatus,
        finalUrl: finalUrl,
        note: domRes.mockNote || ''
      };
    }

    domRes.ownIds.forEach(function (id) { ownIds.add(id); });

    var authorKeys = new Set();
    jsonRes.authorKeys.forEach(function (k) { authorKeys.add(k); });
    domRes.authorKeys.forEach(function (k) { authorKeys.add(k); });

    var urlOwner = ownerFromUrl(finalUrl) || ownerFromUrl(canonical) || ownerFromUrl(ogUrl);
    if (urlOwner) authorKeys.add(urlOwner.key);

    var authorName = jsonRes.authorName || domRes.authorName || '';
    var authorUrl = jsonRes.authorUrl || domRes.authorUrl || (urlOwner ? urlOwner.url : '');

    var sharedIds = new Set();
    jsonRes.sharedIds.forEach(function (id) { sharedIds.add(id); });
    // Chỉ bổ sung sharedIds từ DOM nếu JSON chưa tìm thấy attached_story (hoặc đang là trang mock)
    if (!jsonRes.hasEmbeddedShare) {
      domRes.sharedIds.forEach(function (id) { sharedIds.add(id); });
    }
    // Đảm bảo không nhầm ownIds vào sharedIds
    ownIds.forEach(function (id) { sharedIds.delete(id); });

    var hasEmbeddedShare = !!(jsonRes.hasEmbeddedShare || domRes.hasEmbeddedShare || sharedIds.size > 0);

    // Nếu không lấy được tác giả lẫn dữ liệu bài viết mà trang hiện thông báo không xem được
    if (!jsonRes.foundStoryMatch && !domRes.authorName && !document.querySelector('[data-mock-post]') && !document.querySelector(PROFILE_NAME_SEL) && hasUnavailableMessage()) {
      return {
        ok: true,
        status: 'unavailable',
        finalUrl: finalUrl,
        note: 'Bài viết không xem được (để riêng tư, đã xoá hoặc link hỏng)'
      };
    }

    return {
      ok: true,
      status: 'ok',
      finalUrl: finalUrl,
      canonicalUrl: canonical || finalUrl,
      ownPostIds: Array.from(ownIds),
      sharedPostIds: Array.from(sharedIds),
      hasEmbeddedShare: hasEmbeddedShare,
      authorKeys: Array.from(authorKeys),
      authorName: authorName,
      authorUrl: authorUrl
    };
  }

  chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (!msg || msg.type !== 'RUN_FB_VERIFY') return false;
    inspectPage(msg).then(function (res) {
      sendResponse(res);
    }).catch(function (err) {
      sendResponse({
        ok: true,
        status: 'unavailable',
        finalUrl: location.href,
        note: 'Lỗi khi đọc trang bài viết: ' + String((err && err.message) || err)
      });
    });
    return true;
  });
})();
