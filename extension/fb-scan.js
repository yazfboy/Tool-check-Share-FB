/*
 * fb-scan.js — chạy trong cửa sổ ẩn danh của Facebook (không đăng nhập) do tiện ích mở.
 * - Nếu phát hiện cửa sổ ẩn danh đang đăng nhập sẵn Facebook: dừng ngay, báo đóng hết cửa sổ ẩn danh.
 * - Tự đóng hộp thoại nhắc đăng nhập của chế độ khách (nút ✕ Close/Đóng), mở khung "... lượt chia sẻ",
 *   cuộn hết danh sách và gom người share.
 * - Không dùng innerHTML / eval / thẻ <style>; không gửi mạng; không đọc cookie hay localStorage.
 */
(function () {
  'use strict';

  if (window.__diemDanhFbScanLoaded) return;
  window.__diemDanhFbScanLoaded = true;

  var BANNER_ID = 'diem-danh-fb-scan-banner';

  var RE_TITLE = /(đã chia sẻ|người chia sẻ|lượt chia sẻ|who shared|shared this|^shares$)/i;
  var RE_BAD_DIALOG_TITLE = /^(chia sẻ$|share$|chia sẻ lên|share to|gửi bằng|send in|viết bài|tạo bài viết|create post|đăng nhập|log in|xem thêm trên facebook|see more on facebook|thông báo|notifications)/i;
  var RE_COMMENT = /(bình luận|phản hồi|trả lời|comment|repl(y|ied))/i;
  var RE_COUNT_TEXT = /^\s*(\d[\d.,\s]*)(?:[KkMmBb]|N|Tr|nghìn|triệu)?\s*(lượt chia sẻ|lượt share|chia sẻ|shares?)\s*$/i;
  var RE_COUNT_LABEL = /(\d[\d.,\s]*)(?:[KkMmBb]|N|Tr|nghìn|triệu)?\s*(lượt chia sẻ|lượt share|chia sẻ|shares?)/i;
  var RE_ACTION_BTN = /^(thích|like|bình luận|comment|chia sẻ|share|gửi|send)$/i;
  var RE_UNAVAILABLE = /(bạn hiện không xem được nội dung này|nội dung này hiện không hiển thị|trang này không hiển thị|trang này không khả dụng|liên kết có thể đã hỏng|không tìm thấy trang này|this content isn['’]t available|this page isn['’]t available)/i;
  var RE_HARD_LOGIN_WALL = /(bạn phải đăng nhập để tiếp tục|you must log in to continue)/i;
  var RE_EMPTY_SHARES = /(chưa có ai chia sẻ|no one has shared|không có nội dung nào để hiển thị|không xuất hiện ở đây do cài đặt quyền riêng tư|may not appear here (?:because of|due to) their privacy settings)/i;
  var RE_SEE_MORE = /^(xem thêm|see more|tải thêm|load more|hiển thị thêm|show more)/i;
  var RE_STORY = /\/(posts|videos|photos|reel)\/|permalink\.php|story\.php|story_fbid=|pfbid/i;
  var RE_COMMENT_HREF = /[?&](?:reply_)?comment_id=/i;
  var RE_INVIS = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
  var MESSAGE_SEL = '[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-ad-rendering-role="story_message"]';
  var LOADING_SEL = '[data-visualcompletion="loading-state"],[aria-busy="true"],[role="progressbar"]';
  var PROFILE_NAME_SEL = '[data-ad-rendering-role="profile_name"]';
  var IMG_SEL = 'img,image,svg';
  var LOGGED_IN_NAV_SEL = [
    '[aria-label="Your profile"]',
    '[aria-label="Tài khoản của bạn"]',
    '[aria-label="Account"]',
    '[aria-label="Tài khoản"]',
    '[aria-label="Account Controls and Settings"]',
    '[aria-label="Kiểm soát và cài đặt tài khoản"]',
    '[data-testid="royal_blue_bar_profile_link"]',
    '[data-logged-in="1"]'
  ].join(',');

  var RESERVED = new Set((
    'about ad_campaign ads adsmanager albums apps appcenter bookmarks business campaign careers checkpoint comment ' +
    'comments community composer confirmemail dialog donate events explore facebook feeds find-friends friends ' +
    'fundraisers gaming games groups hashtag help home instantgames jobs l latest legal live login logout ' +
    'marketplace me media memories messages messenger mobile music news notes notifications offers onthisday page ' +
    'pages pay people permalink photo photos places plugins policies policy posts privacy profile reel reels reg ' +
    'saved search settings share sharer shorts stories story tag terms topic topics tv ufi video videos watch weather'
  ).split(' '));

  function safeDecode(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }

  function clean(t) {
    return String(t == null ? '' : t).replace(RE_INVIS, '').replace(/\s+/g, ' ').trim();
  }

  function foldName(t) {
    return clean(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  }

  function mkProfile(type, value, kind) {
    var v = type === 'u' ? value.toLowerCase() : value;
    return {
      key: type + ':' + v,
      url: type === 'id' ? 'https://www.facebook.com/profile.php?id=' + v : 'https://www.facebook.com/' + v,
      kind: kind
    };
  }

  function profileOf(href) {
    if (href == null) return null;
    href = String(href).trim();
    if (!href || href.charAt(0) === '#' || /^(javascript|mailto|tel|data|blob):/i.test(href)) return null;
    var u;
    try { u = new URL(href, 'https://www.facebook.com/'); } catch (e) { return null; }
    var host = u.hostname.toLowerCase();
    if (!/(^|\.)(facebook\.com|fb\.com)$/.test(host) || /^(l|lm)\./.test(host)) return null;
    var seg = u.pathname.split('/').filter(Boolean).map(safeDecode);
    if (!seg.length) return null;
    var first = seg[0].toLowerCase();
    if (first === 'profile.php') {
      var qid = (u.searchParams.get('id') || '').trim();
      return /^\d+$/.test(qid) ? mkProfile('id', qid, 'profile.php') : null;
    }
    if (first === 'people') {
      return seg.length === 3 && /^\d+$/.test(seg[2]) ? mkProfile('id', seg[2], 'people') : null;
    }
    if (first === 'groups') {
      return seg.length === 4 && seg[2].toLowerCase() === 'user' && /^\d+$/.test(seg[3]) ? mkProfile('id', seg[3], 'groups/user') : null;
    }
    if (first === 'p') {
      var mp = seg.length === 2 ? /-(\d{6,})$/.exec(seg[1]) : null;
      return mp ? mkProfile('id', mp[1], 'p') : null;
    }
    if (seg.length !== 1) return null;
    if (/^\d+$/.test(first)) return mkProfile('id', first, 'numeric');
    if (RESERVED.has(first) || first.indexOf('.php') !== -1) return null;
    var slugId = /^[a-z0-9._-]+-(\d{10,})$/.exec(first);
    if (slugId) return mkProfile('id', slugId[1], 'slug-id');
    if (!/^[a-z0-9._-]{2,80}$/.test(first)) return null;
    return mkProfile('u', first, 'username');
  }

  function authorFromPostUrl(rawUrl) {
    var u;
    try { u = new URL(rawUrl || location.href, 'https://www.facebook.com/'); } catch (e) { return null; }
    var seg = u.pathname.split('/').filter(Boolean).map(safeDecode);
    if (!seg.length) return null;
    var s0 = seg[0].toLowerCase();
    if ((s0 === 'permalink.php' || s0 === 'story.php' || s0 === 'profile.php') && /^\d+$/.test(u.searchParams.get('id') || '')) {
      var id = u.searchParams.get('id').trim();
      return { key: 'id:' + id, url: 'https://www.facebook.com/profile.php?id=' + id, name: '' };
    }
    if (s0 !== 'groups' && seg.length >= 3 && /^(posts|permalink|activity|videos|photos)$/.test(seg[1].toLowerCase())) {
      var p = profileOf('https://www.facebook.com/' + encodeURIComponent(seg[0]));
      if (p) return { key: p.key, url: p.url, name: '' };
    }
    return null;
  }

  function createBanner() {
    var old = document.getElementById(BANNER_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var host = document.createElement('div');
    host.id = BANNER_ID;
    host.style.all = 'initial';
    host.style.position = 'fixed';
    host.style.bottom = '12px';
    host.style.right = '12px';
    host.style.zIndex = '2147483647';
    host.style.pointerEvents = 'none';
    var shadow = host.attachShadow({ mode: 'open' });
    var box = document.createElement('div');
    box.style.boxSizing = 'border-box';
    box.style.maxWidth = '320px';
    box.style.padding = '10px 12px';
    box.style.borderRadius = '10px';
    box.style.background = '#1f163f';
    box.style.color = '#f9fafb';
    box.style.border = '1px solid #6d4fc2';
    box.style.boxShadow = '0 8px 24px rgba(0,0,0,0.38)';
    box.style.font = '13px/1.45 "Segoe UI",system-ui,sans-serif';
    var title = document.createElement('div');
    title.style.fontWeight = '700';
    title.textContent = 'Điểm danh share (chế độ ẩn danh)…';
    var sub = document.createElement('div');
    sub.style.marginTop = '3px';
    sub.style.fontSize = '12px';
    sub.style.color = '#ddd6fe';
    sub.textContent = 'Đang mở bài không dùng tài khoản. Cửa sổ này tự đóng khi xong.';
    box.appendChild(title);
    box.appendChild(sub);
    shadow.appendChild(box);
    (document.documentElement || document.body).appendChild(host);
    return {
      update: function (t, s) {
        if (t != null) title.textContent = t;
        if (s != null) sub.textContent = s;
      },
      remove: function () {
        if (host.parentNode) host.parentNode.removeChild(host);
      }
    };
  }

  var activeRun = false;

  chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (!msg || msg.type !== 'RUN_FB_SCAN') return false;
    if (activeRun) {
      sendResponse({ ok: true, alreadyRunning: true });
      return false;
    }
    activeRun = true;
    sendResponse({ ok: true, started: true });
    runScan(msg).catch(function (err) {
      reportDone({
        ok: false,
        code: 'UNRECOGNIZED_UI',
        detail: String((err && err.message) || err)
      });
    });
    return false;
  });

  function reportProgress(stage, seenCount, fbCount, hidden) {
    try {
      chrome.runtime.sendMessage({
        type: 'FB_SCAN_PROGRESS',
        stage: stage,
        seenCount: seenCount || 0,
        fbCount: fbCount || '',
        hidden: !!hidden
      }, function () { void chrome.runtime.lastError; });
    } catch (e) { /* cửa sổ đang đóng */ }
  }

  function reportDone(payload) {
    try {
      chrome.runtime.sendMessage(Object.assign({ type: 'FB_SCAN_DONE' }, payload), function () {
        void chrome.runtime.lastError;
      });
    } catch (e) { /* cửa sổ đang đóng */ }
  }

  async function runScan(initMsg) {
    var opts = (initMsg && initMsg.options) || {};
    var isMock = !!(initMsg && initMsg.isMock);
    var fast = !!(isMock && opts.fastScroll);

    var CFG = {
      stepWaitMin: fast ? 25 : 140,
      stepWaitMax: fast ? 50 : 280,
      bottomWaitMin: fast ? 70 : 550,
      bottomWaitMax: fast ? 120 : 950,
      idleRoundsToStop: fast ? 3 : 5,
      maxLoadingWaitMs: typeof opts.maxLoadingWaitMs === 'number' ? opts.maxLoadingWaitMs : 28000,
      maxScanMs: typeof initMsg.maxScanMs === 'number' ? initMsg.maxScanMs : 25 * 60 * 1000,
      collectThrottleMs: fast ? 60 : 300,
      startDelayMs: fast ? 50 : 350,
      postReadyWaitMs: typeof opts.postReadyWaitMs === 'number' ? opts.postReadyWaitMs : 18000,
      dialogOpenWaitMs: typeof opts.dialogOpenWaitMs === 'number' ? opts.dialogOpenWaitMs : 9000
    };

    var banner = null;
    try { banner = createBanner(); } catch (e) { banner = null; }

    var root = null;
    var rootTitle = '';
    var rootMode = 'dialog';
    var startedAt = Date.now();
    var finishedAt = 0;
    var endReason = '';
    var rounds = 0;
    var mode = 'jump';
    var virtualized = false;
    var loadingTimedOut = false;
    var mo = null;
    var collectTimer = null;
    var lastCollectAt = 0;
    var lastDet = null;
    var lastChosen = 'none';
    var chosenCount = { list: 0, article: 0, single: 0, none: 0 };
    var accs = { list: newAcc(), article: newAcc(), single: newAcc() };
    var fbCountText = '';
    var author = null;
    var hrefCache = new Map();
    var stepOrder = new Map();
    var avatarMemo = new WeakMap();
    var uidMap = new WeakMap();
    var uidNext = 1;

    function sleep(ms) {
      return new Promise(function (r) { setTimeout(r, ms); });
    }
    function rand(a, b) {
      return Math.round(a + Math.random() * (b - a));
    }
    function elapsedOverLimit() {
      return Date.now() - startedAt > CFG.maxScanMs;
    }

    function isVisible(el) {
      if (!el || !el.getBoundingClientRect) return false;
      if (el.id === BANNER_ID) return false;
      var r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      var cs = getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none';
    }

    function isLoginDialog(d) {
      if (!d) return false;
      if (d.querySelector('input[name="pass"], form[action*="/login"], [data-testid="royal_login_form"]')) return true;
      var t = dialogTitle(d);
      return /^(đăng nhập|log in|xem thêm trên facebook|see more on facebook)/i.test(t);
    }

    // Phát hiện nếu phiên ẩn danh đang đăng nhập sẵn tài khoản Facebook (không được quét bằng nick).
    function detectIncognitoLoggedIn() {
      if (document.querySelector(LOGGED_IN_NAV_SEL)) {
        if (!document.querySelector('input[name="pass"]')) return true;
      }
      if (isMock) return false;
      var scripts = document.querySelectorAll('script');
      for (var i = 0; i < scripts.length; i++) {
        var s = scripts[i].textContent || '';
        if (s.indexOf('CurrentUserInitialData') === -1) continue;
        var m = /"CurrentUserInitialData",\[\],\{[^}]*"USER_ID":"([1-9]\d*)"/.exec(s);
        if (m && m[1] !== '0') return true;
      }
      return false;
    }

    // Ở chế độ khách ẩn danh, Facebook thường phủ một hộp thoại đòi đăng nhập có nút ✕ (Close/Đóng): đóng hộp thoại đó để lộ bài viết.
    function dismissGuestLoginModal() {
      var closedAny = false;
      document.querySelectorAll('[role="dialog"],[role="alertdialog"]').forEach(function (d) {
        if (!isVisible(d)) return;
        var title = dialogTitle(d);
        if (RE_TITLE.test(title)) return;
        if (!isLoginDialog(d)) return;
        var closeBtn = d.querySelector('[aria-label="Close"],[aria-label="Đóng"],[aria-label="close"],[aria-label="đóng"]');
        if (closeBtn && isVisible(closeBtn)) {
          try { closeBtn.click(); closedAny = true; } catch (e) {}
        }
      });
      return closedAny;
    }

    function detectPostRedirectedToNonPost() {
      if (isMock) return null;
      var p = location.pathname.toLowerCase();
      if (p === '/' || p === '/home.php') return 'home';
      var segs = p.split('/').filter(Boolean);
      if (segs[0] === 'groups' && segs.length < 4 && !(new URLSearchParams(location.search)).get('multi_permalinks')) {
        return 'group';
      }
      return null;
    }

    function detectPostUnavailable() {
      if (!isMock) {
        var p = location.pathname.toLowerCase();
        if (/^\/(login|login\.php|checkpoint|recover|reg\b|r\.php)/i.test(p)) return true;
      }
      var regions = document.querySelectorAll('[role="main"], [role="dialog"]');
      if (!regions.length && document.body) regions = [document.body];
      for (var i = 0; i < regions.length; i++) {
        var reg = regions[i];
        if (!isVisible(reg) || isLoginDialog(reg)) continue;
        if (findShareCandidates(null).length > 0 || hasPostActionButtons(reg)) continue;
        var headings = reg.querySelectorAll('h1,h2,h3,[role="heading"],span,div');
        for (var j = 0; j < headings.length && j < 200; j++) {
          var h = headings[j];
          if (h.children.length > 4) continue;
          var t = clean(h.textContent);
          if (t.length >= 15 && t.length <= 260 && (RE_UNAVAILABLE.test(t) || RE_HARD_LOGIN_WALL.test(t))) return true;
        }
      }
      // Nếu chỉ có màn hình buộc đăng nhập không có nút đóng và không có bài viết bên dưới -> bài không công khai
      if (!findShareCandidates(null).length && !hasPostActionButtons(document.body)) {
        var mainTxt = clean((document.querySelector('[role="main"]') || document.body || {}).textContent || '').slice(0, 600);
        if (RE_HARD_LOGIN_WALL.test(mainTxt)) return true;
      }
      return false;
    }

    function hasPostActionButtons(scope) {
      var box = scope || document.body;
      if (!box) return false;
      if (box.querySelector('.xpost, .xufi, ' + MESSAGE_SEL)) return true;
      var btns = box.querySelectorAll('[role="button"], button');
      var hits = 0;
      for (var i = 0; i < btns.length && i < 250; i++) {
        if (isLoginDialog(btns[i].closest('[role="dialog"]'))) continue;
        var t = clean(btns[i].textContent || btns[i].getAttribute('aria-label') || '');
        if (t.length <= 24 && RE_ACTION_BTN.test(t) && isVisible(btns[i])) {
          hits++;
          if (hits >= 2) return true;
        }
      }
      return false;
    }

    function hasMainLoadingSpinner() {
      var main = document.querySelector('[role="main"]') || document.body;
      if (!main) return false;
      var sp = main.querySelectorAll('[role="progressbar"],[aria-busy="true"],[data-visualcompletion="loading-state"]');
      for (var i = 0; i < sp.length; i++) if (isVisible(sp[i])) return true;
      return false;
    }

    // ---------- Tìm khung "lượt chia sẻ" & nút "... lượt chia sẻ" ----------

    function dialogTitle(d) {
      var t = clean(d.getAttribute('aria-label'));
      if (t) return t.slice(0, 120);
      var ids = (d.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
      var parts = [];
      ids.forEach(function (id) {
        var n = document.getElementById(id);
        if (n) parts.push(clean(n.textContent));
      });
      t = clean(parts.join(' '));
      if (t) return t.slice(0, 120);
      var h = d.querySelector('h1,h2,h3,[role="heading"]');
      return h ? clean(h.textContent).slice(0, 120) : '';
    }

    function findShareTarget(dialogsBeforeClick) {
      var dialogs = [];
      document.querySelectorAll('[role="dialog"],[role="alertdialog"]').forEach(function (d) {
        if (!isVisible(d) || isLoginDialog(d)) return;
        dialogs.push({ el: d, title: dialogTitle(d) });
      });
      var strong = dialogs.filter(function (x) { return RE_TITLE.test(x.title); });
      if (strong.length) {
        var s = strong[strong.length - 1];
        return { kind: 'ok', el: s.el, title: s.title, mode: 'dialog' };
      }
      if (/\/shares?(\/|$)|\/browse\/shares/i.test(location.pathname)) {
        return { kind: 'ok', el: document.querySelector('[role="main"]') || document.body, title: 'trang lượt chia sẻ', mode: 'page' };
      }
      if (dialogsBeforeClick) {
        for (var i = dialogs.length - 1; i >= 0; i--) {
          var cand = dialogs[i];
          if (dialogsBeforeClick.has(cand.el)) continue;
          if (cand.title && RE_BAD_DIALOG_TITLE.test(cand.title)) continue;
          return { kind: 'ok', el: cand.el, title: cand.title || '(khung mới mở)', mode: 'dialog' };
        }
      }
      return { kind: 'none', dialogs: dialogs };
    }

    function parseShareNumber(text) {
      var m = /(\d[\d.,\s]*)/.exec(String(text || ''));
      if (!m) return NaN;
      var digits = m[1].replace(/\D/g, '');
      return digits ? parseInt(digits, 10) : NaN;
    }

    function resolveClickTarget(el) {
      var cur = el;
      for (var d = 0; d < 5 && cur && cur !== document.body; d++) {
        var role = (cur.getAttribute('role') || '').toLowerCase();
        var tag = cur.tagName.toLowerCase();
        if (tag === 'button' || tag === 'a' || role === 'button' || cur.hasAttribute('tabindex')) {
          var txt = clean(cur.textContent || '');
          var lab = clean(cur.getAttribute('aria-label') || '');
          var matchTxt = txt.length <= 50 && (RE_COUNT_TEXT.test(txt) || RE_COUNT_LABEL.test(txt));
          var matchLab = lab.length <= 65 && RE_COUNT_LABEL.test(lab);
          if ((matchTxt || matchLab) && !RE_ACTION_BTN.test(txt) && !RE_ACTION_BTN.test(lab)) {
            return cur;
          }
        }
        cur = cur.parentElement;
      }
      return el;
    }

    function findShareCandidates(excl) {
      var cands = [];
      var seen = new Set();
      var usable = function (el) {
        if (!el || (excl && excl.contains(el)) || !isVisible(el)) return false;
        var dlg = el.closest('[role="dialog"]');
        if (dlg && isLoginDialog(dlg)) return false;
        var art = el.closest('[role="article"]');
        if (art && RE_COMMENT.test(art.getAttribute('aria-label') || '')) return false;
        return true;
      };
      var push = function (rawText, el) {
        var target = resolveClickTarget(el);
        if (seen.has(target)) return;
        var txt = clean(rawText);
        if (RE_ACTION_BTN.test(txt)) return;
        seen.add(target);
        var rect = target.getBoundingClientRect();
        cands.push({
          text: txt,
          num: parseShareNumber(txt),
          el: el,
          clickTarget: target,
          inDialog: !!target.closest('[role="dialog"]'),
          top: rect.top
        });
      };

      if (!document.body) return cands;
      var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      var n, guard = 0;
      while ((n = w.nextNode()) && guard++ < 300000) {
        var v = n.nodeValue;
        if (!v || v.length > 45 || !RE_COUNT_TEXT.test(v)) continue;
        if (usable(n.parentElement)) push(v, n.parentElement);
      }

      document.querySelectorAll('[aria-label]').forEach(function (e) {
        var t = e.getAttribute('aria-label') || '';
        if (t.length > 65) return;
        var m = RE_COUNT_LABEL.exec(t);
        if (m && usable(e)) push(m[0], e);
      });

      document.querySelectorAll('span,a,[role="button"]').forEach(function (e) {
        var t = e.textContent || '';
        if (t.length > 35 || !RE_COUNT_TEXT.test(t)) return;
        for (var c = e.firstElementChild; c; c = c.nextElementSibling) {
          if (RE_COUNT_TEXT.test(c.textContent || '')) return;
        }
        if (usable(e)) push(t, e);
      });

      cands.sort(function (a, b) {
        if (a.inDialog !== b.inDialog) return a.inDialog ? -1 : 1;
        return a.top - b.top;
      });
      return cands;
    }

    function findPostAuthor(countEl) {
      if (!countEl) return null;
      var e = countEl;
      for (var depth = 0; depth < 30 && e && e !== document.body; depth++) {
        e = e.parentElement;
        if (!e || e === document.body || (root && e.contains(root))) break;
        var as = e.querySelectorAll('a[href]');
        for (var i = 0; i < as.length; i++) {
          var a = as[i];
          if (!(a.compareDocumentPosition(countEl) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
          if (a.closest(MESSAGE_SEL)) continue;
          var p = profileOfCached(a.getAttribute('href'));
          if (!p || !a.querySelector(IMG_SEL)) continue;
          var art = a.closest('[role="article"]');
          if (art && RE_COMMENT.test(art.getAttribute('aria-label') || '')) continue;
          return { key: p.key, url: p.url, name: clean(a.getAttribute('aria-label')) };
        }
      }
      return null;
    }

    // ---------- Bước 1: Kiểm tra không đăng nhập sẵn, đóng hộp thoại nhắc login & chờ bài tải ----------

    reportProgress('opening_post', 0, '', document.visibilityState === 'hidden');
    var readyDeadline = Date.now() + CFG.postReadyWaitMs;
    var postSettledSince = 0;

    while (Date.now() < readyDeadline) {
      if (elapsedOverLimit()) {
        if (banner) banner.remove();
        return reportDone({ ok: false, code: 'TIMEOUT' });
      }
      if (detectIncognitoLoggedIn()) {
        if (banner) banner.remove();
        return reportDone({ ok: false, code: 'INCOGNITO_LOGGED_IN' });
      }
      if (dismissGuestLoginModal()) {
        await sleep(fast ? 60 : 500);
      }
      var nonPost = detectPostRedirectedToNonPost();
      if (nonPost) {
        if (banner) banner.remove();
        return reportDone({ ok: false, code: 'INVALID_POST_URL', subreason: nonPost });
      }
      if (findShareTarget(null).kind === 'ok') break;
      if (findShareCandidates(null).length > 0) break;

      if (detectPostUnavailable()) {
        await sleep(fast ? 100 : 700);
        dismissGuestLoginModal();
        if (detectIncognitoLoggedIn()) {
          if (banner) banner.remove();
          return reportDone({ ok: false, code: 'INCOGNITO_LOGGED_IN' });
        }
        if (detectPostUnavailable() && findShareTarget(null).kind !== 'ok' && !findShareCandidates(null).length) {
          if (banner) banner.remove();
          return reportDone({ ok: false, code: 'POST_UNAVAILABLE' });
        }
      }

      if (hasPostActionButtons(document.body) && !hasMainLoadingSpinner()) {
        if (!postSettledSince) postSettledSince = Date.now();
        if (Date.now() - postSettledSince >= (fast ? 150 : 1200)) break;
      } else {
        postSettledSince = 0;
      }
      await sleep(fast ? 60 : 250);
    }

    if (detectIncognitoLoggedIn()) {
      if (banner) banner.remove();
      return reportDone({ ok: false, code: 'INCOGNITO_LOGGED_IN' });
    }
    if (dismissGuestLoginModal()) {
      await sleep(fast ? 60 : 450);
    }
    var redirectedBad = detectPostRedirectedToNonPost();
    if (redirectedBad) {
      if (banner) banner.remove();
      return reportDone({ ok: false, code: 'INVALID_POST_URL', subreason: redirectedBad });
    }
    if (detectPostUnavailable() && findShareTarget(null).kind !== 'ok' && !findShareCandidates(null).length) {
      if (banner) banner.remove();
      return reportDone({ ok: false, code: 'POST_UNAVAILABLE' });
    }

    // ---------- Bước 2: Mở khung "lượt chia sẻ" nếu chưa mở ----------

    var target = findShareTarget(null);
    var shareCands = findShareCandidates(target.kind === 'ok' ? target.el : null);

    if (shareCands.length > 0) {
      fbCountText = shareCands[0].text;
      author = findPostAuthor(shareCands[0].el) || authorFromPostUrl(initMsg.displayUrl || location.href);
    } else {
      author = authorFromPostUrl(initMsg.displayUrl || location.href);
    }

    if (target.kind !== 'ok') {
      if (!shareCands.length) {
        if (hasMainLoadingSpinner() && Date.now() >= readyDeadline) {
          if (banner) banner.remove();
          return reportDone({ ok: false, code: 'TIMEOUT' });
        }
        if (hasPostActionButtons(document.body)) {
          if (banner) banner.remove();
          return reportDone({ ok: false, code: 'NO_SHARES' });
        }
        if (banner) banner.remove();
        return reportDone({ ok: false, code: 'UNRECOGNIZED_UI' });
      }

      var positiveCands = shareCands.filter(function (c) { return !(c.num === 0); });
      if (!positiveCands.length) {
        if (banner) banner.remove();
        return reportDone({ ok: false, code: 'NO_SHARES', fbCount: shareCands[0].text });
      }

      reportProgress('opening_dialog', 0, fbCountText, document.visibilityState === 'hidden');
      if (banner) banner.update('Đang mở khung lượt chia sẻ…', fbCountText ? ('Facebook báo: ' + fbCountText) : '');

      var dialogsBefore = new Set();
      document.querySelectorAll('[role="dialog"],[role="alertdialog"]').forEach(function (d) {
        if (isVisible(d) && !isLoginDialog(d)) dialogsBefore.add(d);
      });

      var maxTry = Math.min(positiveCands.length, 2);
      var perTryWait = Math.max(1200, Math.floor(CFG.dialogOpenWaitMs / maxTry));

      for (var ci = 0; ci < maxTry && target.kind !== 'ok'; ci++) {
        var opener = positiveCands[ci];
        fbCountText = opener.text;
        author = findPostAuthor(opener.el) || author;

        dismissGuestLoginModal();
        try { opener.clickTarget.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) {}
        await sleep(fast ? 40 : 450);
        if (dismissGuestLoginModal()) {
          await sleep(fast ? 40 : 300);
          try { opener.clickTarget.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) {}
          await sleep(fast ? 30 : 200);
        }
        try { opener.clickTarget.click(); } catch (e) {}

        var waitUntil = Date.now() + perTryWait;
        var retriedInner = false;
        while (Date.now() < waitUntil) {
          if (elapsedOverLimit()) {
            if (banner) banner.remove();
            return reportDone({ ok: false, code: 'TIMEOUT' });
          }
          await sleep(fast ? 50 : 240);
          dismissGuestLoginModal();
          target = findShareTarget(dialogsBefore);
          if (target.kind === 'ok') break;
          if (!retriedInner && Date.now() + Math.floor(perTryWait / 2) >= waitUntil) {
            retriedInner = true;
            try { opener.clickTarget.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) {}
            await sleep(fast ? 30 : 150);
            try { (opener.el !== opener.clickTarget ? opener.el : opener.clickTarget).click(); } catch (e) {}
          }
        }
      }

      if (target.kind !== 'ok') {
        if (banner) banner.remove();
        return reportDone({ ok: false, code: 'NO_SHARE_DIALOG', fbCount: fbCountText });
      }
    }

    root = target.el;
    rootTitle = target.title;
    rootMode = target.mode;

    if (!fbCountText) {
      var outsideCands = findShareCandidates(root);
      if (outsideCands.length > 0 && outsideCands[0]) {
        fbCountText = outsideCands[0].text;
        if (!author) author = findPostAuthor(outsideCands[0].el);
      }
    }

    // ---------- Bước 3: Cuộn khung và nhận diện người share ----------

    function profileOfCached(href) {
      if (href == null) return null;
      if (hrefCache.has(href)) return hrefCache.get(href);
      var p = profileOf(href);
      hrefCache.set(href, p);
      return p;
    }

    function isCommentArticleEl(art) {
      if (!art) return false;
      if (art.matches(LOADING_SEL) || (art.querySelector(LOADING_SEL) && !art.querySelector('a[href]'))) return false;
      if (RE_COMMENT.test(art.getAttribute('aria-label') || '')) return true;
      if (art.querySelector('a[href*="comment_id="]') && !art.querySelector(PROFILE_NAME_SEL)) return true;
      // Trên Facebook thật, thẻ tên người share có data-ad-rendering-role="profile_name", còn bình luận con (kể cả bình luận chỉ có chữ/nhãn dán) thì không.
      if (root && root.querySelector(PROFILE_NAME_SEL) && !art.querySelector(PROFILE_NAME_SEL)) return true;
      return false;
    }

    function commentArticles(container) {
      var s = new Set();
      container.querySelectorAll('[role="article"]').forEach(function (e) {
        if (isCommentArticleEl(e)) s.add(e);
      });
      return s;
    }

    function insideAny(a, set, stopEl) {
      var e = a.closest('[role="article"]');
      while (e && stopEl.contains(e)) {
        if (set.has(e)) return true;
        e = e.parentElement ? e.parentElement.closest('[role="article"]') : null;
      }
      return false;
    }

    function inCommentArticle(a, stopEl) {
      var link = a.closest && a.closest('a[href]');
      if (link && RE_COMMENT_HREF.test(link.getAttribute('href') || '')) return true;
      var e = a.closest('[role="article"]');
      while (e && stopEl.contains(e)) {
        if (isCommentArticleEl(e)) return true;
        e = e.parentElement ? e.parentElement.closest('[role="article"]') : null;
      }
      return false;
    }

    function linksIn(container) {
      var cm = commentArticles(container);
      var out = [];
      var as = container.querySelectorAll('a[href]');
      for (var i = 0; i < as.length; i++) {
        var a = as[i];
        var rawHref = a.getAttribute('href') || '';
        if (RE_COMMENT_HREF.test(rawHref)) continue;
        var p = profileOfCached(rawHref);
        if (!p) continue;
        if (cm.size && insideAny(a, cm, container)) continue;
        out.push({
          a: a,
          p: p,
          avatar: !!a.querySelector(IMG_SEL),
          inProfileName: !!a.closest(PROFILE_NAME_SEL),
          inMsg: !!a.closest(MESSAGE_SEL)
        });
      }
      return out;
    }

    function sigOf(el) {
      return el.tagName + '.' + (el.getAttribute('class') || '').trim();
    }

    function depthCounter(rootEl) {
      var memo = new Map();
      return function depth(el) {
        var chain = [];
        var e = el;
        var base = 0;
        while (e && e !== rootEl) {
          if (memo.has(e)) { base = memo.get(e); break; }
          chain.push(e);
          e = e.parentElement;
        }
        for (var i = chain.length - 1; i >= 0; i--) memo.set(chain[i], ++base);
        return memo.has(el) ? memo.get(el) : 0;
      };
    }

    function sameMould(a, b) {
      if (a === b) return true;
      var ia = a.indexOf('.');
      var ib = b.indexOf('.');
      if (a.slice(0, ia) !== b.slice(0, ib)) return false;
      var ca = a.slice(ia + 1).split(/\s+/).filter(Boolean);
      var cb = b.slice(ib + 1).split(/\s+/).filter(Boolean);
      if (!ca.length || !cb.length) return false;
      var small = ca.length <= cb.length ? ca : cb;
      var big = new Set(ca.length <= cb.length ? cb : ca);
      return small.every(function (x) { return big.has(x); });
    }

    function mergeSigs(bySig) {
      var clusters = [];
      bySig.forEach(function (set, sig) {
        for (var i = 0; i < clusters.length; i++) {
          if (sameMould(clusters[i].base, sig)) {
            set.forEach(function (x) { clusters[i].set.add(x); });
            if (sig.length < clusters[i].base.length) clusters[i].base = sig;
            return;
          }
        }
        clusters.push({ base: sig, set: new Set(set) });
      });
      return clusters;
    }

    function docOrder(a, b) {
      if (a === b) return 0;
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    }

    function listStrategy(rootEl, avatars) {
      var depthOf = depthCounter(rootEl);
      var stats = new Map();
      avatars.forEach(function (l) {
        var child = l.a;
        var parent = child.parentElement;
        while (parent && child !== rootEl) {
          var bySig = stats.get(parent);
          if (!bySig) { bySig = new Map(); stats.set(parent, bySig); }
          var cs = sigOf(child);
          var set = bySig.get(cs);
          if (!set) { set = new Set(); bySig.set(cs, set); }
          set.add(child);
          if (parent === rootEl) break;
          child = parent;
          parent = parent.parentElement;
        }
      });
      var groups = new Map();
      stats.forEach(function (bySig, parent) {
        var psig = sigOf(parent);
        var depth = depthOf(parent);
        mergeSigs(bySig).forEach(function (cl) {
          var set = cl.set;
          var cs = cl.base;
          if (set.size < 2) return;
          var k = depth + '|' + psig + '>' + cs;
          var g = groups.get(k);
          if (!g) { g = { psig: psig, csig: cs, depth: depth, total: 0, parents: 0 }; groups.set(k, g); }
          g.total += set.size;
          g.parents++;
        });
      });
      var best = null;
      groups.forEach(function (g) {
        if (!best || g.total > best.total || (g.total === best.total && g.depth < best.depth)) best = g;
      });
      var units = [];
      if (best) {
        stats.forEach(function (bySig, parent) {
          if (sigOf(parent) !== best.psig || depthOf(parent) !== best.depth) return;
          for (var c = parent.firstElementChild; c; c = c.nextElementSibling) {
            var hasAvatar = false;
            bySig.forEach(function (set) { if (set.has(c)) hasAvatar = true; });
            if (hasAvatar || (sameMould(sigOf(c), best.csig) && clean(c.textContent).length > 1)) units.push(c);
          }
        });
        units.sort(docOrder);
      }
      return { units: units, best: best, groups: groups };
    }

    function articleUnits(rootEl) {
      var out = [];
      rootEl.querySelectorAll('[role="article"]').forEach(function (a) {
        if (isCommentArticleEl(a) || a.matches(LOADING_SEL) || a.closest(LOADING_SEL)) return;
        var up = a.parentElement ? a.parentElement.closest('[role="article"]') : null;
        if (up && rootEl.contains(up) && !isCommentArticleEl(up)) return;
        out.push(a);
      });
      return out;
    }

    function unitOf(el, unitSet, stop) {
      for (var e = el; e; e = e.parentElement) {
        if (unitSet.has(e)) return e;
        if (e === stop) break;
      }
      return null;
    }

    function groupLinks(all, units, stop) {
      var unitSet = new Set(units);
      var by = new Map();
      units.forEach(function (u) { by.set(u, []); });
      all.forEach(function (l) {
        var u = unitOf(l.a, unitSet, stop);
        if (u) by.get(u).push(l);
      });
      return by;
    }

    function isAvatarSized(el, minPx) {
      var m = minPx || 24;
      var r = el.getBoundingClientRect();
      if (r.width >= m && r.height >= m) return true;
      var w = parseFloat(el.getAttribute('width') || el.style.width || '0');
      var h = parseFloat(el.getAttribute('height') || el.style.height || '0');
      return w >= m && h >= m;
    }

    function firstAvatarImage(unitEl) {
      var imgs = unitEl.querySelectorAll('img,svg');
      var fallback = null;
      for (var i = 0; i < imgs.length && i < 60; i++) {
        var im = imgs[i];
        if (im.parentElement && im.parentElement.closest('svg')) continue;
        if (im.closest(LOADING_SEL) || im.closest(MESSAGE_SEL) || inCommentArticle(im, unitEl)) continue;
        if (!isAvatarSized(im, 24)) continue;
        // Không để icon nhỏ 24px của nút đóng/menu ở đầu dialog che mất avatar 32-40px của người share khi unitEl === root
        if (unitEl === root && !im.closest('a[href]') && !isAvatarSized(im, 30)) {
          if (!fallback) fallback = im;
          continue;
        }
        return im;
      }
      return fallback;
    }

    function firstAvatarCached(unitEl) {
      var hit = avatarMemo.get(unitEl);
      if (hit && hit.isConnected && unitEl.contains(hit)) return hit;
      var av = firstAvatarImage(unitEl);
      if (av) avatarMemo.set(unitEl, av);
      return av;
    }

    function voteArticles(arts, units, all, rootEl) {
      var unitSet = new Set(units);
      var first = new Map();
      all.forEach(function (l) {
        if (l.inMsg) return;
        var u = unitOf(l.a, unitSet, rootEl);
        if (u && !first.has(u)) first.set(u, l);
      });
      var artSet = new Set(arts);
      var inner = new Map();
      units.forEach(function (u) {
        for (var e = u.parentElement; e && e !== rootEl; e = e.parentElement) {
          if (artSet.has(e)) { inner.set(e, (inner.get(e) || 0) + 1); break; }
        }
      });
      var whole = 0, part = 0;
      arts.forEach(function (art) {
        if ((inner.get(art) || 0) >= 2) { part++; return; }
        var u = unitOf(art, unitSet, rootEl);
        if (!u) { whole++; return; }
        var av = firstAvatarCached(u);
        var f = first.get(u);
        var ref = av || (f && f.a);
        if (!ref || art.contains(ref)) whole++;
        else part++;
      });
      return { whole: whole, part: part };
    }

    function profileNameUnits(rootEl) {
      var cm = commentArticles(rootEl);
      var pns = [];
      rootEl.querySelectorAll(PROFILE_NAME_SEL).forEach(function (pn) {
        if (pn.closest(LOADING_SEL) || pn.closest(MESSAGE_SEL)) return;
        if (cm.size && insideAny(pn, cm, rootEl)) return;
        pns.push(pn);
      });
      if (pns.length < 2) return [];
      var units = [];
      var seen = new Set();
      for (var i = 0; i < pns.length; i++) {
        var cur = pns[i];
        while (cur.parentElement && cur.parentElement !== rootEl) {
          var parent = cur.parentElement;
          var countInParent = 0;
          for (var j = 0; j < pns.length; j++) {
            if (parent.contains(pns[j])) {
              countInParent++;
              if (countInParent > 1) break;
            }
          }
          if (countInParent > 1) break;
          cur = parent;
        }
        if (cur !== rootEl && !seen.has(cur)) {
          seen.add(cur);
          units.push(cur);
        }
      }
      units.sort(docOrder);
      return units;
    }

    function detect(rootEl) {
      var all = linksIn(rootEl);
      var avatars = all.filter(function (l) { return (l.avatar || l.inProfileName) && !l.inMsg; });
      var list = listStrategy(rootEl, avatars);
      var pnUnits = profileNameUnits(rootEl);
      if (pnUnits.length >= 2 && pnUnits.length > list.units.length) {
        list = { units: pnUnits, best: list.best, groups: list.groups };
      }
      var arts = articleUnits(rootEl);
      var chosen = 'none';
      var vote = null;
      var firstCand = null;
      for (var i = 0; i < all.length; i++) { if (!all[i].inMsg) { firstCand = all[i]; break; } }
      if (list.units.length >= 2) {
        chosen = 'list';
        if (arts.length && arts.length * 2 >= list.units.length) {
          vote = voteArticles(arts, list.units, all, rootEl);
          if (vote.whole > vote.part) chosen = 'article';
        }
      } else if (arts.length) {
        var firstAv = firstAvatarImage(rootEl);
        var ref = firstAv || (firstCand && firstCand.a);
        chosen = ref && arts.some(function (x) { return x.contains(ref); }) ? 'article' : 'single';
      } else if (firstCand) {
        chosen = 'single';
      }
      return { chosen: chosen, all: all, avatars: avatars, list: list, arts: arts, vote: vote };
    }

    function nameFromLink(a) {
      var t = '';
      try { t = a.innerText; } catch (e) { t = ''; }
      if (!clean(t)) t = a.textContent;
      var lines = String(t || '').split('\n').map(clean).filter(Boolean);
      return (lines[0] || '').slice(0, 120);
    }

    function textBetween(a, b) {
      try {
        var r = document.createRange();
        r.setStartAfter(a);
        r.setEndBefore(b);
        return clean(r.toString()).replace(/[\s·•|:,.\-–—]/g, '').length > 0;
      } catch (e) {
        return true;
      }
    }

    function readUnit(unitEl, links) {
      var cand = links.filter(function (l) { return !l.inMsg; });
      var pick = null;
      var how = '';
      var firstPn = unitEl !== root ? unitEl.querySelector(PROFILE_NAME_SEL) : null;
      if (firstPn && !firstPn.closest(MESSAGE_SEL) && !inCommentArticle(firstPn, unitEl)) {
        for (var pni = 0; pni < cand.length; pni++) {
          if (firstPn.contains(cand[pni].a)) {
            pick = cand[pni];
            how = 'profile-name';
            break;
          }
        }
        if (!pick && !firstPn.querySelector('a[href]')) {
          return { key: null, why: 'profile-name-no-link' };
        }
      }
      var av = pick ? null : firstAvatarImage(unitEl);
      if (!pick && av) {
        var avLink = av.closest('a[href]');
        if (avLink && unitEl.contains(avLink)) {
          for (var j = 0; j < cand.length; j++) if (cand[j].a === avLink) { pick = cand[j]; how = 'avatar'; break; }
        }
        if (!pick) {
          var from = avLink && unitEl.contains(avLink) ? avLink : av;
          for (var k = 0; k < cand.length; k++) {
            var pos = from.compareDocumentPosition(cand[k].a);
            if (!(pos & Node.DOCUMENT_POSITION_FOLLOWING) || (pos & Node.DOCUMENT_POSITION_CONTAINED_BY)) continue;
            if (!textBetween(from, cand[k].a)) { pick = cand[k]; how = 'after-avatar'; }
            break;
          }
        }
        if (!pick) return { key: null, why: 'avatar-no-link' };
      } else {
        if (!cand.length) return { key: null, why: 'no-link' };
        pick = cand[0];
        how = 'first-link';
      }
      var name = '';
      for (var i = 0; i < cand.length && i < 10; i++) {
        if (cand[i].p.key !== pick.p.key) continue;
        name = nameFromLink(cand[i].a);
        if (name) break;
      }
      if (!name) {
        var lab = pick.a.getAttribute('aria-label') || '';
        if (!clean(lab)) {
          var inner = pick.a.querySelector('[aria-label]');
          lab = inner ? inner.getAttribute('aria-label') : '';
        }
        name = clean(lab).slice(0, 120);
      }
      return { key: pick.p.key, url: pick.p.url, kind: pick.p.kind, name: name, how: how };
    }

    function storyIdOf(unitEl) {
      var as = unitEl.querySelectorAll('a[href]');
      for (var i = 0; i < as.length && i < 40; i++) {
        var h = as[i].getAttribute('href') || '';
        if (!RE_STORY.test(h)) continue;
        try {
          var u = new URL(h, location.href);
          var sid = u.searchParams.get('story_fbid');
          return u.pathname + (sid ? '?story_fbid=' + sid : '');
        } catch (e) { /* bỏ qua */ }
      }
      return null;
    }

    function guessName(u) {
      var t = clean(u.textContent);
      if (t.length < 2 || RE_SEE_MORE.test(t) || RE_EMPTY_SHARES.test(t)) return '';
      var h = u.querySelector('strong') || u.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"]');
      var g = h ? clean(h.textContent) : t;
      return g.slice(0, 60);
    }

    function uid(el) {
      var id = uidMap.get(el);
      if (!id) { id = uidNext++; uidMap.set(el, id); }
      return id;
    }

    function newAcc() {
      return { people: new Map(), units: new Map(), unknown: new Map(), unknownByUid: new Map(), seenEls: new Set() };
    }

    function currentStrategy() {
      var s = lastChosen;
      if (s === 'none') {
        s = 'single';
        var n = -1;
        ['list', 'article', 'single'].forEach(function (k) {
          if (chosenCount[k] > n) { n = chosenCount[k]; s = k; }
        });
      }
      if (accs[s].people.size === 0) {
        if (accs.list.people.size > 0) return 'list';
        if (accs.article.people.size > 0) return 'article';
        if (accs.single.people.size > 0) return 'single';
      }
      return s;
    }

    function unitsNow() {
      if (!lastDet) return [];
      var s = currentStrategy();
      return s === 'list' ? lastDet.list.units : s === 'article' ? lastDet.arts : [];
    }

    function absorb(acc, units, det) {
      if (!units.length) return;
      var by = groupLinks(det.all, units, root);
      units.forEach(function (u) {
        acc.seenEls.add(u);
        var id = uid(u);
        var known = acc.units.get(id);
        var knownPerson = known && acc.people.get(known.key);
        if (knownPerson && knownPerson.name) {
          if (mode === 'step' && !stepOrder.has(known.key)) stepOrder.set(known.key, stepOrder.size);
          return;
        }
        var r = readUnit(u, by.get(u) || []);
        if (r.key) {
          var rec = acc.units.get(id);
          if (!rec || rec.key !== r.key) { rec = { key: r.key, story: storyIdOf(u) }; acc.units.set(id, rec); }
          if (acc.unknownByUid.has(id)) { acc.unknown.delete(acc.unknownByUid.get(id)); acc.unknownByUid.delete(id); }
          if (rec.story) acc.unknown.delete('s:' + rec.story);
          var p = acc.people.get(r.key);
          if (!p) acc.people.set(r.key, { key: r.key, url: r.url, kind: r.kind, name: r.name, how: r.how });
          else if (!p.name && r.name) p.name = r.name;
          if (mode === 'step' && !stepOrder.has(r.key)) stepOrder.set(r.key, stepOrder.size);
        } else if (!acc.units.has(id) && !acc.unknownByUid.has(id)) {
          var g = guessName(u);
          if (!g) return;
          var story = storyIdOf(u);
          var ident = story ? 's:' + story : 'n:' + foldName(g);
          acc.unknown.set(ident, g);
          acc.unknownByUid.set(id, ident);
        }
      });
    }

    function visiblePeopleCount() {
      var acc = accs[currentStrategy()];
      var n = acc.people.size;
      if (author && author.key && acc.people.has(author.key)) n--;
      return Math.max(0, n);
    }

    function collect() {
      if (!root || !root.isConnected) return;
      lastCollectAt = Date.now();
      var det = detect(root);
      lastDet = det;
      chosenCount[det.chosen]++;
      if (det.chosen !== 'none') lastChosen = det.chosen;
      absorb(accs.list, det.list.units, det);
      absorb(accs.article, det.arts, det);
      if (det.chosen === 'single') absorb(accs.single, [root], det);
      var acc = accs[currentStrategy()];
      if (acc && acc.seenEls.size && !virtualized) {
        var gone = 0;
        acc.seenEls.forEach(function (el) { if (!el.isConnected) gone++; });
        if (gone >= 2) virtualized = true;
      }
    }

    function observe() {
      unobserve();
      if (!root || typeof MutationObserver === 'undefined') return;
      mo = new MutationObserver(function () {
        if (collectTimer) return;
        var wait = Math.max(0, CFG.collectThrottleMs - (Date.now() - lastCollectAt));
        collectTimer = setTimeout(function () {
          collectTimer = null;
          try { collect(); } catch (e) {}
        }, wait);
      });
      mo.observe(root, { childList: true, subtree: true });
    }

    function unobserve() {
      if (mo) { mo.disconnect(); mo = null; }
      if (collectTimer) { clearTimeout(collectTimer); collectTimer = null; }
    }

    function reacquire() {
      var t = findShareTarget(null);
      if (t.kind !== 'ok' || t.mode !== rootMode) return false;
      root = t.el;
      rootTitle = t.title;
      observe();
      return true;
    }

    function canScroll(e) {
      if (!e || e.scrollHeight <= e.clientHeight + 4) return false;
      var oy = getComputedStyle(e).overflowY;
      return oy === 'auto' || oy === 'scroll' || oy === 'overlay';
    }

    function pickScroller() {
      var top = document.documentElement;
      var us = unitsNow();
      var ref = us.length ? us[us.length - 1]
        : (lastDet && lastDet.all && lastDet.all.length ? lastDet.all[lastDet.all.length - 1].a
          : (root ? root.querySelector(LOADING_SEL) : null));
      if (ref) {
        for (var e = ref.parentElement; e && e !== document.body && e !== top; e = e.parentElement) {
          if (canScroll(e)) return e;
        }
      } else {
        var best = null, bestH = 0;
        root.querySelectorAll('div').forEach(function (d) {
          if (d.scrollHeight > bestH && canScroll(d)) { best = d; bestH = d.scrollHeight; }
        });
        if (best) return best;
        for (var a = root; a && a !== document.body && a !== top; a = a.parentElement) {
          if (canScroll(a)) return a;
        }
      }
      if (rootMode === 'page') return document.scrollingElement || top;
      return null;
    }

    function scrollToY(sc, y) {
      try { sc.scrollTo({ top: y, behavior: 'instant' }); } catch (e) { sc.scrollTop = y; }
    }

    function toBottom(sc) {
      if (sc) { scrollToY(sc, sc.scrollHeight); return; }
      var us = unitsNow();
      if (us.length) { us[us.length - 1].scrollIntoView({ block: 'end', inline: 'nearest' }); return; }
      var ld = root && root.querySelector(LOADING_SEL);
      if (ld) { try { ld.scrollIntoView({ block: 'end', inline: 'nearest' }); } catch (e) {} }
    }

    function stepDown(sc) {
      if (!sc) { toBottom(null); return true; }
      var before = sc.scrollTop;
      var step = Math.max(160, Math.floor(sc.clientHeight * 0.85));
      var us = unitsNow();
      if (us.length) {
        var lastU = us[us.length - 1];
        if (lastU && lastU.isConnected && sc.contains(lastU)) {
          var scRect = sc.getBoundingClientRect();
          var uRect = lastU.getBoundingClientRect();
          if (uRect.top <= scRect.bottom + 40 && uRect.bottom > scRect.bottom + step) {
            step = Math.floor(uRect.bottom - scRect.bottom);
          }
        }
      }
      scrollToY(sc, before + step);
      return sc.scrollTop <= before + 1;
    }

    function nudgeUp(sc) {
      if (sc) scrollToY(sc, Math.max(0, sc.scrollTop - Math.max(650, Math.floor(sc.clientHeight * 1.6))));
    }

    function isLoading() {
      if (!root) return false;
      var us = unitsNow();
      var ls = root.querySelectorAll('[role="progressbar"],[aria-busy="true"],[data-visualcompletion="loading-state"]');
      for (var i = 0; i < ls.length; i++) {
        var el = ls[i];
        if (!isVisible(el)) continue;
        if (el.hasAttribute('aria-valuenow') || el.hasAttribute('aria-valuemin') || el.hasAttribute('aria-valuemax')) continue;
        if (el.closest('video,[data-video-id]')) continue;
        if (inCommentArticle(el, root)) continue;
        var insideUnit = false;
        for (var j = 0; j < us.length; j++) {
          if (us[j].contains(el)) { insideUnit = true; break; }
        }
        if (insideUnit) continue;
        return true;
      }
      return false;
    }

    function progressSig(sc) {
      return accs[currentStrategy()].people.size + '|' + root.querySelectorAll('a[href]').length + '|' + (sc ? sc.scrollHeight : 0);
    }

    function isDialogEmptyOrPrivate() {
      if (!root) return false;
      if (root.querySelector('.xempty')) return true;
      var txt = clean(root.textContent);
      if (RE_EMPTY_SHARES.test(txt)) return true;
      return false;
    }

    var initLoadWait = Date.now() + Math.min(8000, CFG.maxLoadingWaitMs);
    while (Date.now() < initLoadWait && isLoading() && root.querySelectorAll('a[href]').length <= 1) {
      if (elapsedOverLimit()) {
        if (banner) banner.remove();
        return reportDone({ ok: false, code: 'TIMEOUT' });
      }
      await sleep(fast ? 50 : 250);
    }

    observe();
    collect();
    var sc = pickScroller();
    if (sc) scrollToY(sc, 0);
    reportProgress('scrolling', visiblePeopleCount(), fbCountText, document.visibilityState === 'hidden');
    if (banner) banner.update('Đang cuộn ẩn danh…', 'Đã thấy ' + visiblePeopleCount() + ' người.');

    await sleep(CFG.startDelayMs);

    var idle = 0;
    var lastSig = '';
    var loadingSince = 0;
    var loadingRounds = 0;

    while (true) {
      rounds++;
      dismissGuestLoginModal();
      if (!root.isConnected && !reacquire()) { endReason = 'closed'; break; }
      if (elapsedOverLimit()) { endReason = 'timeout'; break; }

      collect();
      var cntNow = visiblePeopleCount();
      reportProgress('scrolling', cntNow, fbCountText, document.visibilityState === 'hidden');
      if (banner) banner.update('Đang cuộn ẩn danh…', 'Đã thấy ' + cntNow + ' người. Cửa sổ sẽ tự đóng khi xong.');

      if (virtualized && mode === 'jump') {
        mode = 'step';
        sc = pickScroller();
        if (sc) scrollToY(sc, 0);
        idle = 0;
        lastSig = '';
        loadingSince = 0;
        loadingRounds = 0;
        await sleep(fast ? 60 : 400);
        continue;
      }

      sc = pickScroller() || sc;
      var atBottom = true;
      if (mode === 'jump') toBottom(sc);
      else atBottom = stepDown(sc);

      if (!atBottom) {
        await sleep(rand(CFG.stepWaitMin, CFG.stepWaitMax));
        continue;
      }

      await sleep(rand(CFG.bottomWaitMin, CFG.bottomWaitMax));
      dismissGuestLoginModal();
      if (!root.isConnected && !reacquire()) { endReason = 'closed'; break; }
      if (elapsedOverLimit()) { endReason = 'timeout'; break; }

      collect();
      var sig = progressSig(sc);
      if (sig !== lastSig) {
        lastSig = sig;
        idle = 0;
        loadingSince = 0;
        loadingRounds = 0;
        continue;
      }

      if (isLoading()) {
        loadingRounds++;
        if (!loadingSince) loadingSince = Date.now();
        if (Date.now() - loadingSince < CFG.maxLoadingWaitMs) {
          // Nhích vùng cuộn vượt hẳn vùng đệm skeleton (~900px) để IntersectionObserver đổi trạng thái false -> true.
          if (loadingRounds % 2 === 0) {
            nudgeUp(sc);
            await sleep(fast ? 45 : 280);
          }
          continue;
        }
        if (!visiblePeopleCount() && !accs[currentStrategy()].unknown.size) {
          loadingTimedOut = true;
          endReason = 'timeout';
          break;
        }
      }

      idle++;
      if (idle >= CFG.idleRoundsToStop) { endReason = 'done'; break; }
      // Nhích nhẹ vùng cuộn lên trên mốc cuối rồi vòng sau cuộn xuống để IntersectionObserver của Facebook kích hoạt tải mẻ tiếp.
      nudgeUp(sc);
      await sleep(fast ? 45 : 280);
    }

    unobserve();
    if (root && root.isConnected) {
      try { collect(); } catch (e) {}
    }
    finishedAt = Date.now();

    var s = currentStrategy();
    var acc = accs[s];
    var people = [];
    acc.people.forEach(function (p) {
      people.push({ key: p.key, url: p.url, kind: p.kind, name: p.name, how: p.how });
    });
    if (mode === 'step' && stepOrder.size) {
      var rank = function (p) { return stepOrder.has(p.key) ? stepOrder.get(p.key) : 1e9; };
      people.sort(function (a, b) { return rank(a) - rank(b); });
    }

    var excluded = null;
    if (author && author.key) {
      for (var i = 0; i < people.length; i++) {
        if (people[i].key === author.key) { excluded = people.splice(i, 1)[0]; break; }
      }
    }

    var unknown = [];
    acc.unknown.forEach(function (g) { unknown.push(g); });

    if (banner) banner.remove();

    if (endReason === 'timeout' || loadingTimedOut) {
      return reportDone({ ok: false, code: 'TIMEOUT', fbCount: fbCountText });
    }
    if (endReason === 'closed' && !people.length) {
      return reportDone({ ok: false, code: 'NO_SHARE_DIALOG', fbCount: fbCountText });
    }
    if (!people.length) {
      if (excluded) {
        return reportDone({ ok: false, code: 'NO_SHARES', subreason: 'only-author', fbCount: fbCountText });
      }
      if (isDialogEmptyOrPrivate() && !unknown.length) {
        return reportDone({ ok: false, code: 'NO_SHARES', fbCount: fbCountText });
      }
      return reportDone({ ok: false, code: 'UNRECOGNIZED_UI', fbCount: fbCountText });
    }

    var pageUrl = initMsg.displayUrl || (location.origin + location.pathname);
    var when = new Date(finishedAt).toLocaleString('vi-VN');
    var head = ['Quét lúc ' + when, people.length + ' người', 'cách lấy: ' + s];
    if (fbCountText) head.push('Facebook báo: ' + fbCountText);
    head.push(pageUrl);

    var lines = ['# ' + head.join(' | ')];
    people.forEach(function (p) {
      lines.push((p.name || '(không rõ tên)').replace(/[\t\r\n]+/g, ' ') + '\t' + p.url);
    });
    if (unknown.length) lines.push('# Không lấy được link: ' + unknown.join('; '));
    if (excluded) lines.push('# Đã bỏ tác giả bài gốc: ' + (excluded.name || '(không rõ tên)') + ' ' + excluded.url);

    return reportDone({
      ok: true,
      tsv: lines.join('\n'),
      count: people.length,
      fbCount: fbCountText,
      elapsedMs: finishedAt - startedAt,
      strategy: s
    });
  }
})();
