// Quét share — bản thử nghiệm Phase 0 (go/no-go).
// Dùng: mở khung "lượt chia sẻ" của bài viết trên Facebook rồi bấm bookmark "Quét share",
// hoặc dán toàn bộ file này vào Console của tab Facebook rồi bấm Enter.
// Chỉ đọc và cuộn khung danh sách: không bấm nút nào, không gửi dữ liệu đi đâu, kết quả chỉ hiện trên trang.
// Không dùng innerHTML / eval / thẻ <style>: Facebook bật CSP và có thể bật Trusted Types.
// Quy ước cho bước build: chú thích chỉ viết trên dòng riêng bắt đầu bằng //, không dùng chuỗi nhiều dòng.
(function quetSharePhase0() {
  'use strict';

  var VERSION = '0.1.0';
  var GLOBAL_KEY = '__quetSharePhase0';
  var HOST_ID = 'quet-share-phase0';
  var TEST = window.__QUET_SHARE_TEST__ || null;

  // Nhịp cuộn có độ trễ ngẫu nhiên để không quét dồn dập (PLAN.md mục 2).
  var CFG = {
    stepWaitMin: 150,
    stepWaitMax: 350,
    bottomWaitMin: 1000,
    bottomWaitMax: 2200,
    idleRoundsToStop: 5,
    maxLoadingWaitMs: 20000,
    maxScanMs: 20 * 60 * 1000,
    collectThrottleMs: 300,
    startDelayMs: 300
  };
  if (TEST && TEST.cfg) Object.keys(TEST.cfg).forEach(function (k) { CFG[k] = TEST.cfg[k]; });

  var RE_TITLE = /(đã chia sẻ|người chia sẻ|lượt chia sẻ|who shared|shared this|^shares$)/i;
  var RE_COMMENT = /(bình luận|phản hồi|trả lời|comment|repl(y|ied))/i;
  var RE_COUNT_TEXT = /^\s*\d[\d.,]*\s*(?:[KkMmBb]|N|Tr|nghìn|triệu)?\s*(lượt chia sẻ|lượt share|chia sẻ|shares?)\s*$/i;
  var RE_COUNT_LABEL = /\d[\d.,]*\s*(?:[KkMmBb]|N|Tr|nghìn|triệu)?\s*(lượt chia sẻ|lượt share|chia sẻ|shares?)/i;
  var RE_SEE_MORE = /^(xem thêm|see more|tải thêm|load more|hiển thị thêm|show more)/i;
  var RE_STORY = /\/(posts|videos|photos|reel)\/|permalink\.php|story\.php|story_fbid=|pfbid/i;
  var RE_INVIS = /[​-‏‪-‮⁠-⁤﻿]/g;
  var MESSAGE_SEL = '[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-ad-rendering-role="story_message"]';
  var HEADING_SEL = 'h1,h2,h3,h4,h5,h6,[role="heading"],strong,[data-ad-rendering-role="profile_name"]';
  var IMG_SEL = 'img,image,svg';

  // ---------- Chuẩn hoá link trang cá nhân (PLAN.md mục 2) ----------
  // Kết quả: { key: "u:username" | "id:123", url: link chuẩn, kind }. Link không phải trang cá nhân -> null.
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
      var m = seg.length === 2 ? /-(\d{6,})$/.exec(seg[1]) : null;
      return m ? mkProfile('id', m[1], 'p') : null;
    }
    if (seg.length !== 1) return null;
    if (/^\d+$/.test(first)) return mkProfile('id', first, 'numeric');
    if (RESERVED.has(first) || first.indexOf('.php') !== -1) return null;
    if (!/^[a-z0-9._-]{2,80}$/.test(first)) return null;
    return mkProfile('u', first, 'username');
  }

  function clean(t) {
    return String(t == null ? '' : t).replace(RE_INVIS, '').replace(/\s+/g, ' ').trim();
  }

  function foldName(t) {
    return clean(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  }

  // Móc kiểm thử: chỉ có khi trang tự đặt window.__QUET_SHARE_TEST__ (Facebook không có biến này).
  if (TEST && TEST.noRun) {
    TEST.api = { VERSION: VERSION, profileOf: profileOf, clean: clean, foldName: foldName, RE_TITLE: RE_TITLE, RE_COUNT_TEXT: RE_COUNT_TEXT, toTsv: toTsv };
    return;
  }

  // ---------- Chạy lại lần 2: không tạo khung thứ hai (AC5) ----------
  var prev = window[GLOBAL_KEY];
  if (prev && prev.state === 'scanning' && typeof prev.flash === 'function') {
    prev.flash('Đang quét rồi. Chờ xong, hoặc bấm Dừng rồi chạy lại.');
    return;
  }
  if (prev && typeof prev.destroy === 'function') {
    try { prev.destroy(); } catch (e) { /* bỏ qua */ }
  }
  var stale = document.getElementById(HOST_ID);
  if (stale && stale.parentNode) stale.parentNode.removeChild(stale);

  var app = { version: VERSION, state: 'starting', result: null };
  window[GLOBAL_KEY] = app;

  var ui;
  try {
    ui = createUI();
  } catch (e) {
    try { window.alert('Quét share: không tạo được khung kết quả trên trang (' + (e && e.message) + '). Hãy dùng bản chạy bằng Console.'); } catch (e2) { /* bỏ qua */ }
    try { delete window[GLOBAL_KEY]; } catch (e3) { window[GLOBAL_KEY] = undefined; }
    return;
  }

  // ---------- Trạng thái một lần quét ----------
  var root = null;
  var rootTitle = '';
  var rootMode = 'dialog';
  var stopRequested = false;
  var destroyed = false;
  var startedAt = 0;
  var finishedAt = 0;
  var endReason = '';
  var rounds = 0;
  var mode = 'jump';
  var virtualized = false;
  var loadingSeen = false;
  var hiddenPauses = 0;
  var mo = null;
  var collectTimer = null;
  var lastCollectAt = 0;
  var tickTimer = null;
  var wake = null;
  var scrollerUsed = null;
  var lastDet = null;
  var lastChosen = 'none';
  var chosenCount = { list: 0, article: 0, single: 0, none: 0 };
  var accs = { list: newAcc(), article: newAcc(), single: newAcc() };
  var fbCount = null;
  var author = null;
  var lastError = null;
  var hrefCache = new Map();
  var stepOrder = new Map();
  var avatarMemo = new WeakMap();
  var uidMap = new WeakMap();
  var uidNext = 1;

  app.stop = function () { requestStop(); };
  app.destroy = destroy;
  app.flash = function (msg) { ui.flash(msg); };
  ui.onClose = destroy;

  start().catch(crash);

  // ---------- Luồng chính ----------
  async function start() {
    ui.status('Đang tìm khung lượt chia sẻ…', '', '');
    if (!isFacebookHost()) {
      return showError('Đây không phải trang Facebook',
        'Mở bài viết trên facebook.com, bấm vào số lượt chia sẻ dưới bài để khung danh sách hiện ra, rồi bấm lại nút Quét share.');
    }
    var t = findTarget();
    if (t.kind === 'none') {
      return showError('Chưa thấy khung lượt chia sẻ',
        'Mở bài viết, bấm vào chữ “… lượt chia sẻ” dưới bài cho danh sách người chia sẻ hiện ra, rồi bấm lại nút Quét share.');
    }
    if (t.kind === 'confirm') {
      app.state = 'confirm';
      var ok = await ui.confirm('Khung đang mở có phải danh sách người chia sẻ không?',
        'Tiêu đề khung: “' + t.title + '”.\nTool chỉ quét đúng khung “Những người đã chia sẻ”. Nếu không phải, bấm Huỷ rồi mở đúng khung.',
        'Vẫn quét khung này', 'Huỷ');
      if (destroyed) return;
      if (!ok) { destroy(); return; }
    }
    root = t.el;
    rootTitle = t.title;
    rootMode = t.mode;
    await scan();
  }

  async function scan() {
    app.state = 'scanning';
    startedAt = Date.now();
    fbCount = safe(function () { return findShareCount(root); }) || { found: false, text: '', candidates: 0, distinct: 0 };
    author = fbCount.el ? safe(function () { return findPostAuthor(fbCount.el); }) : null;
    observe();
    ui.view({ title: 'Đang quét…', actions: [{ label: 'Dừng', kind: 'primary', onClick: requestStop }] });
    tickTimer = setInterval(updateScanStatus, 500);
    updateScanStatus();
    collect();
    var sc = pickScroller();
    if (sc) scrollToY(sc, 0);
    await sleep(CFG.startDelayMs);
    var idle = 0;
    var lastSig = '';
    var loadingSince = 0;
    while (!stopRequested && !destroyed) {
      rounds++;
      if (!root.isConnected && !reacquire()) { endReason = 'closed'; break; }
      if (Date.now() - startedAt > CFG.maxScanMs) { endReason = 'timeout'; break; }
      if (document.visibilityState === 'hidden') {
        // Tab bị ẩn thì Facebook ngừng tải thêm: chờ, không tính là "hết danh sách".
        hiddenPauses++;
        idle = 0;
        lastSig = '';
        await sleep(1000);
        continue;
      }
      collect();
      if (virtualized && mode === 'jump') {
        // Facebook gỡ bớt phần tử khi cuộn: quay lên đầu, cuộn từng đoạn để không sót ai.
        mode = 'step';
        sc = pickScroller();
        if (sc) scrollToY(sc, 0);
        idle = 0;
        lastSig = '';
        await sleep(400);
        continue;
      }
      sc = pickScroller() || sc;
      scrollerUsed = sc;
      var atBottom = true;
      if (mode === 'jump') toBottom(sc);
      else atBottom = stepDown(sc);
      if (!atBottom) {
        await sleep(rand(CFG.stepWaitMin, CFG.stepWaitMax));
        continue;
      }
      await sleep(rand(CFG.bottomWaitMin, CFG.bottomWaitMax));
      if (stopRequested || destroyed) break;
      if (!root.isConnected && !reacquire()) { endReason = 'closed'; break; }
      collect();
      var sig = progressSig(sc);
      if (sig !== lastSig) {
        lastSig = sig;
        idle = 0;
        loadingSince = 0;
        continue;
      }
      if (isLoading()) {
        loadingSeen = true;
        if (!loadingSince) loadingSince = Date.now();
        if (Date.now() - loadingSince < CFG.maxLoadingWaitMs) continue;
      }
      idle++;
      if (idle >= CFG.idleRoundsToStop) { endReason = 'done'; break; }
      if (idle % 2 === 1) {
        // Cuộn lên một chút rồi chờ trang vẽ lại, vòng sau cuộn xuống: để Facebook nhận ra đã chạm cuối danh sách.
        nudgeUp(sc);
        await sleep(400);
      }
    }
    if (destroyed) return;
    if (!endReason) endReason = stopRequested ? 'stopped' : 'done';
    finish();
  }

  function finish() {
    clearInterval(tickTimer);
    tickTimer = null;
    unobserve();
    if (root && root.isConnected) safe(collect);
    finishedAt = Date.now();
    var res = buildResult();
    app.result = res;
    app.state = 'done';
    showDone(res);
  }

  function requestStop() {
    if (app.state !== 'scanning') return;
    stopRequested = true;
    if (!endReason) endReason = 'stopped';
    ui.status('Đang dừng…', 'Giữ lại phần đã quét.', 'warn');
    ui.actions([]);
    wakeUp();
  }

  function destroy() {
    destroyed = true;
    stopRequested = true;
    wakeUp();
    clearInterval(tickTimer);
    tickTimer = null;
    clearTimeout(collectTimer);
    collectTimer = null;
    unobserve();
    ui.remove();
    app.state = 'closed';
    if (window[GLOBAL_KEY] === app) {
      try { delete window[GLOBAL_KEY]; } catch (e) { window[GLOBAL_KEY] = undefined; }
    }
  }

  function rerun() {
    destroy();
    setTimeout(quetSharePhase0, 0);
  }

  function crash(e) {
    lastError = e;
    if (destroyed) return;
    clearInterval(tickTimer);
    tickTimer = null;
    unobserve();
    app.state = 'error';
    var partial = null;
    try { partial = buildResult(); app.result = partial; } catch (e2) { /* bỏ qua */ }
    ui.view({
      title: 'Có lỗi khi quét',
      tone: 'error',
      line: String((e && e.message) || e),
      notes: [{ tone: 'warn', text: 'Bấm “Copy chi tiết kỹ thuật” và gửi cho Coder.' + (partial && partial.people.length ? ' Phần đã quét được: ' + partial.people.length + ' người (Copy danh sách vẫn dùng được).' : '') }],
      actions: [
        partial && partial.people.length ? { label: 'Copy danh sách', kind: 'primary', onClick: function (b) { ui.copy(toTsv(partial), b); } } : null,
        { label: 'Copy chi tiết kỹ thuật', onClick: function (b) { ui.copy(diagText(partial, e), b); } },
        { label: 'Thử lại', onClick: rerun },
        { label: 'Đóng', onClick: destroy }
      ]
    });
  }

  function showError(title, msg) {
    app.state = 'error';
    ui.view({
      title: title,
      tone: 'error',
      line: msg,
      actions: [
        { label: 'Thử lại', kind: 'primary', onClick: rerun },
        { label: 'Copy chi tiết kỹ thuật', onClick: function (b) { ui.copy(diagText(null, null), b); } },
        { label: 'Đóng', onClick: destroy }
      ]
    });
  }

  // ---------- Tìm khung "lượt chia sẻ" ----------
  function isFacebookHost() {
    var h = location.hostname.toLowerCase();
    return /(^|\.)(facebook\.com|fb\.com)$/.test(h) || h === 'localhost' || h === '127.0.0.1' || !!(TEST && TEST.anyHost);
  }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  function inViewport(el) {
    var r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < (window.innerHeight || 800) && r.right > 0 && r.left < (window.innerWidth || 1200);
  }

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

  function findTarget() {
    var dialogs = [];
    document.querySelectorAll('[role="dialog"],[role="alertdialog"]').forEach(function (d) {
      if (isVisible(d)) dialogs.push({ el: d, title: dialogTitle(d) });
    });
    var strong = dialogs.filter(function (x) { return RE_TITLE.test(x.title); });
    if (strong.length) {
      var s = strong[strong.length - 1];
      return { kind: 'ok', el: s.el, title: s.title, mode: 'dialog' };
    }
    if (/\/shares?(\/|$)|\/browse\/shares/i.test(location.pathname)) {
      return { kind: 'ok', el: document.querySelector('[role="main"]') || document.body, title: 'trang lượt chia sẻ', mode: 'page' };
    }
    if (dialogs.length) {
      var top = dialogs[dialogs.length - 1];
      return { kind: 'confirm', el: top.el, title: top.title || '(không có tiêu đề)', mode: 'dialog' };
    }
    return { kind: 'none' };
  }

  function reacquire() {
    var t = findTarget();
    if (t.kind !== 'ok' || t.mode !== rootMode) return false;
    root = t.el;
    rootTitle = t.title;
    observe();
    return true;
  }

  // ---------- Số lượt chia sẻ Facebook báo & tác giả bài gốc (nếu đọc được) ----------
  function findShareCount(excl) {
    var cands = [];
    var seen = new Set();
    var push = function (text, el) {
      if (seen.has(el)) return;
      seen.add(el);
      cands.push({ text: clean(text), el: el });
    };
    var usable = function (el) {
      return el && !(excl && excl.contains(el)) && isVisible(el) && inViewport(el);
    };
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    var n;
    var guard = 0;
    while ((n = w.nextNode()) && guard++ < 300000) {
      var v = n.nodeValue;
      if (!v || v.length > 40 || !RE_COUNT_TEXT.test(v)) continue;
      if (usable(n.parentElement)) push(v, n.parentElement);
    }
    if (!cands.length) {
      document.querySelectorAll('[aria-label]').forEach(function (e) {
        var t = e.getAttribute('aria-label') || '';
        if (t.length > 60) return;
        var m = RE_COUNT_LABEL.exec(t);
        if (m && usable(e)) push(m[0], e);
      });
    }
    if (!cands.length) {
      // Số và chữ nằm ở 2 thẻ khác nhau: lấy thẻ sâu nhất có cả cụm.
      document.querySelectorAll('span,a,[role="button"]').forEach(function (e) {
        var t = e.textContent || '';
        if (t.length > 30 || !RE_COUNT_TEXT.test(t)) return;
        for (var c = e.firstElementChild; c; c = c.nextElementSibling) {
          if (RE_COUNT_TEXT.test(c.textContent || '')) return;
        }
        if (usable(e)) push(t, e);
      });
    }
    var texts = [];
    cands.forEach(function (c) { if (texts.indexOf(c.text) === -1) texts.push(c.text); });
    return {
      found: texts.length === 1,
      text: texts.length === 1 ? texts[0] : '',
      el: texts.length === 1 ? cands[0].el : null,
      candidates: cands.length,
      distinct: texts.length
    };
  }

  // Tác giả bài gốc = avatar trang cá nhân đầu tiên đứng trước số lượt chia sẻ trong cùng bài.
  function findPostAuthor(countEl) {
    var e = countEl;
    for (var depth = 0; depth < 30 && e && e !== document.body; depth++) {
      e = e.parentElement;
      if (!e || e === document.body || (root && e.contains(root))) break;
      var as = e.querySelectorAll('a[href]');
      for (var i = 0; i < as.length; i++) {
        var a = as[i];
        if (!(a.compareDocumentPosition(countEl) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
        var p = profileOfCached(a.getAttribute('href'));
        if (!p || !a.querySelector(IMG_SEL)) continue;
        var art = a.closest('[role="article"]');
        if (art && RE_COMMENT.test(art.getAttribute('aria-label') || '')) continue;
        return { key: p.key, url: p.url, name: clean(a.getAttribute('aria-label')) };
      }
    }
    return null;
  }

  // ---------- Nhận diện người share ----------
  function profileOfCached(href) {
    if (href == null) return null;
    if (hrefCache.has(href)) return hrefCache.get(href);
    var p = profileOf(href);
    hrefCache.set(href, p);
    return p;
  }

  function commentArticles(container) {
    var s = new Set();
    container.querySelectorAll('[role="article"][aria-label]').forEach(function (e) {
      if (RE_COMMENT.test(e.getAttribute('aria-label'))) s.add(e);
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
    var e = a.closest('[role="article"]');
    while (e && stopEl.contains(e)) {
      if (RE_COMMENT.test(e.getAttribute('aria-label') || '')) return true;
      e = e.parentElement ? e.parentElement.closest('[role="article"]') : null;
    }
    return false;
  }

  // Mọi link trang cá nhân trong vùng (theo thứ tự trên trang), bỏ link nằm trong bình luận.
  function linksIn(container) {
    var cm = commentArticles(container);
    var out = [];
    var as = container.querySelectorAll('a[href]');
    for (var i = 0; i < as.length; i++) {
      var a = as[i];
      var p = profileOfCached(a.getAttribute('href'));
      if (!p) continue;
      if (cm.size && insideAny(a, cm, container)) continue;
      out.push({ a: a, p: p, avatar: !!a.querySelector(IMG_SEL), inMsg: !!a.closest(MESSAGE_SEL) });
    }
    return out;
  }

  function sigOf(el) {
    return el.tagName + '.' + (el.getAttribute('class') || '').trim();
  }

  // Độ sâu tính từ rootEl, có nhớ kết quả (danh sách lớn có hàng nghìn phần tử).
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

  // Cùng khuôn = cùng thẻ, và tập class của bên này nằm trọn trong bên kia
  // (phần tử đầu/cuối danh sách hay có thêm 1 class riêng).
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

  // Gộp các nhóm con cùng khuôn của một phần tử cha; khuôn đại diện là khuôn ít class nhất.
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

  // Cách 1 ("list"): danh sách = nhóm phần tử anh em cùng khuôn, mỗi phần tử có avatar trang cá nhân.
  // Gộp các khối cùng khuôn (Facebook có thể chia danh sách thành nhiều khối khi tải thêm).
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

  function docOrder(a, b) {
    if (a === b) return 0;
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  }

  // Cách 2 ("article"): mỗi lượt share là một [role=article] cấp ngoài cùng (không tính bình luận).
  function articleUnits(rootEl) {
    var out = [];
    rootEl.querySelectorAll('[role="article"]').forEach(function (a) {
      if (RE_COMMENT.test(a.getAttribute('aria-label') || '')) return;
      var up = a.parentElement ? a.parentElement.closest('[role="article"]') : null;
      if (up && rootEl.contains(up)) return;
      out.push(a);
    });
    return out;
  }

  // Tìm đơn vị chứa el (tính cả chính stop: cách "single" dùng cả khung làm một đơn vị).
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

  // Article là cả lượt share, hay chỉ là phần con (bài gốc đính kèm…) nằm trong lượt share?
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
    var whole = 0;
    var part = 0;
    arts.forEach(function (art) {
      if ((inner.get(art) || 0) >= 2) { part++; return; }
      var u = unitOf(art, unitSet, rootEl);
      if (!u) { whole++; return; }
      // Mốc là avatar đầu tiên của lượt share (không phải link đầu tiên): lượt share không có link thì
      // link đầu tiên nằm trong bài gốc đính kèm, dễ tưởng nhầm article là cả lượt share.
      var av = firstAvatarCached(u);
      var f = first.get(u);
      var ref = av || (f && f.a);
      if (!ref || art.contains(ref)) whole++;
      else part++;
    });
    return { whole: whole, part: part };
  }

  function detect(rootEl) {
    var all = linksIn(rootEl);
    var avatars = all.filter(function (l) { return l.avatar && !l.inMsg; });
    var list = listStrategy(rootEl, avatars);
    var arts = articleUnits(rootEl);
    var chosen = 'none';
    var vote = null;
    var firstCand = null;
    for (var i = 0; i < all.length; i++) { if (!all[i].inMsg) { firstCand = all[i]; break; } }
    if (list.units.length >= 2) {
      chosen = 'list';
      if (arts.length) {
        vote = voteArticles(arts, list.units, all, rootEl);
        if (vote.whole > vote.part) chosen = 'article';
      }
    } else if (arts.length) {
      // Quyết định theo avatar đầu tiên (không theo link đầu tiên): lượt share không có link thì link đầu tiên
      // lại nằm trong bài gốc đính kèm, dễ lấy nhầm tác giả.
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

  function isAvatarSized(el) {
    var r = el.getBoundingClientRect();
    if (r.width >= 24 && r.height >= 24) return true;
    var w = parseFloat(el.getAttribute('width') || el.style.width || '0');
    var h = parseFloat(el.getAttribute('height') || el.style.height || '0');
    return w >= 24 && h >= 24;
  }

  // Ảnh đại diện đầu tiên của lượt share (bỏ icon nhỏ, ảnh trong lời share và trong bình luận).
  function firstAvatarImage(unitEl) {
    var imgs = unitEl.querySelectorAll('img,svg');
    for (var i = 0; i < imgs.length && i < 60; i++) {
      var im = imgs[i];
      if (im.parentElement && im.parentElement.closest('svg')) continue;
      if (im.closest(MESSAGE_SEL) || inCommentArticle(im, unitEl)) continue;
      if (isAvatarSized(im)) return im;
    }
    return null;
  }

  // Nhớ avatar đầu tiên theo từng lượt share (mỗi lần nhận diện đều cần, danh sách có thể hàng nghìn lượt).
  function firstAvatarCached(unitEl) {
    var hit = avatarMemo.get(unitEl);
    if (hit && hit.isConnected && unitEl.contains(hit)) return hit;
    var av = firstAvatarImage(unitEl);
    if (av) avatarMemo.set(unitEl, av);
    return av;
  }

  // Giữa 2 phần tử có chữ (tên người) không? Dùng để biết link đứng sau avatar có đúng là tên người share.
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

  // Người share = link trang cá nhân gắn với avatar đầu tiên của lượt share (hoặc link tên đứng ngay sau avatar).
  // Không đoán sang link khác: avatar không có link thì ghi "không lấy được link" thay vì lấy nhầm người được tag/tác giả.
  function readUnit(unitEl, links) {
    var cand = links.filter(function (l) { return !l.inMsg; });
    var av = firstAvatarImage(unitEl);
    var pick = null;
    var how = '';
    if (av) {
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
    if (t.length < 2 || RE_SEE_MORE.test(t)) return '';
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

  function absorb(acc, units, det) {
    if (!units.length) return;
    var by = groupLinks(det.all, units, root);
    units.forEach(function (u) {
      acc.seenEls.add(u);
      var id = uid(u);
      // Lượt share đã nhận ra (có cả tên) thì không đọc lại: đỡ tốn công khi danh sách có hàng nghìn lượt.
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
        // Phần tử bị vẽ lại khi cuộn vẫn là cùng một lượt share: gộp theo link của lượt share, không có thì theo tên.
        var story = storyIdOf(u);
        var ident = story ? 's:' + story : 'n:' + foldName(g);
        acc.unknown.set(ident, g);
        acc.unknownByUid.set(id, ident);
      }
    });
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

  function currentStrategy() {
    if (lastChosen !== 'none') return lastChosen;
    var best = 'single';
    var n = -1;
    ['list', 'article', 'single'].forEach(function (s) {
      if (chosenCount[s] > n) { n = chosenCount[s]; best = s; }
    });
    return best;
  }

  function unitsNow() {
    if (!lastDet) return [];
    var s = currentStrategy();
    return s === 'list' ? lastDet.list.units : s === 'article' ? lastDet.arts : [];
  }

  function observe() {
    unobserve();
    if (!root || typeof MutationObserver === 'undefined') return;
    mo = new MutationObserver(scheduleCollect);
    mo.observe(root, { childList: true, subtree: true });
  }

  function unobserve() {
    if (mo) { mo.disconnect(); mo = null; }
  }

  function scheduleCollect() {
    if (collectTimer || destroyed || app.state !== 'scanning') return;
    var wait = Math.max(0, CFG.collectThrottleMs - (Date.now() - lastCollectAt));
    collectTimer = setTimeout(function () {
      collectTimer = null;
      if (destroyed || app.state !== 'scanning') return;
      try { collect(); } catch (e) { lastError = e; }
    }, wait);
  }

  // ---------- Cuộn ----------
  function canScroll(e) {
    if (!e || e.scrollHeight <= e.clientHeight + 4) return false;
    var oy = getComputedStyle(e).overflowY;
    return oy === 'auto' || oy === 'scroll' || oy === 'overlay';
  }

  function pickScroller() {
    var top = document.documentElement;
    var us = unitsNow();
    var ref = us.length ? us[us.length - 1] : null;
    if (ref) {
      for (var e = ref.parentElement; e && e !== document.body && e !== top; e = e.parentElement) {
        if (canScroll(e)) return e;
      }
    } else {
      var best = null;
      var bestH = 0;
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
    if (us.length) us[us.length - 1].scrollIntoView({ block: 'end', inline: 'nearest' });
  }

  function stepDown(sc) {
    if (!sc) { toBottom(null); return true; }
    var before = sc.scrollTop;
    scrollToY(sc, before + Math.max(160, Math.floor(sc.clientHeight * 0.85)));
    return sc.scrollTop <= before + 1;
  }

  function nudgeUp(sc) {
    if (sc) scrollToY(sc, Math.max(0, sc.scrollTop - 300));
  }

  function isLoading() {
    var ls = root.querySelectorAll('[role="progressbar"],[aria-busy="true"],[data-visualcompletion="loading-state"]');
    for (var i = 0; i < ls.length; i++) if (isVisible(ls[i])) return true;
    return false;
  }

  function progressSig(sc) {
    return accs[currentStrategy()].people.size + '|' + root.querySelectorAll('a[href]').length + '|' + (sc ? sc.scrollHeight : 0);
  }

  function sleep(ms) {
    return new Promise(function (resolve) {
      var t = setTimeout(done, ms);
      function done() {
        clearTimeout(t);
        if (wake === done) wake = null;
        resolve();
      }
      wake = done;
    });
  }

  function wakeUp() {
    if (wake) wake();
  }

  function rand(a, b) {
    return Math.round(a + Math.random() * (b - a));
  }

  function safe(fn) {
    try { return fn(); } catch (e) { lastError = e; return null; }
  }

  // ---------- Kết quả ----------
  function buildResult() {
    var s = currentStrategy();
    var acc = accs[s];
    var people = [];
    acc.people.forEach(function (p) {
      people.push({ key: p.key, url: p.url, kind: p.kind, name: p.name, how: p.how, shares: 1, sameName: false });
    });
    if (mode === 'step' && stepOrder.size) {
      // Đã quay lên đầu và cuộn từng đoạn: xếp lại theo thứ tự trong khung (người chỉ thấy ở lượt đầu xếp cuối).
      var rank = function (p) { return stepOrder.has(p.key) ? stepOrder.get(p.key) : 1e9; };
      people.sort(function (a, b) { return rank(a) - rank(b); });
    }
    // Đếm lượt share: gộp phần tử bị vẽ lại nếu có link riêng của lượt share.
    var storyOwners = new Map();
    acc.units.forEach(function (r) {
      if (!r.story) return;
      var o = storyOwners.get(r.story);
      if (!o) { o = new Set(); storyOwners.set(r.story, o); }
      o.add(r.key);
    });
    var perKey = new Map();
    var allIds = new Set();
    acc.units.forEach(function (r, id) {
      var ident = r.story && storyOwners.get(r.story).size === 1 ? 's:' + r.story : 'e:' + id;
      allIds.add(ident);
      var set = perKey.get(r.key);
      if (!set) { set = new Set(); perKey.set(r.key, set); }
      set.add(ident);
    });
    people.forEach(function (p) { if (perKey.has(p.key)) p.shares = perKey.get(p.key).size; });
    var excluded = null;
    if (author && author.key) {
      for (var i = 0; i < people.length; i++) {
        if (people[i].key === author.key) { excluded = people.splice(i, 1)[0]; break; }
      }
    }
    var byName = new Map();
    people.forEach(function (p) {
      var f = foldName(p.name);
      if (!f) return;
      byName.set(f, (byName.get(f) || 0) + 1);
    });
    people.forEach(function (p) { p.sameName = (byName.get(foldName(p.name)) || 0) > 1; });
    var unknown = [];
    acc.unknown.forEach(function (g) { unknown.push(g); });
    var other = s === 'list' ? 'article' : s === 'article' ? 'list' : null;
    var cmp = null;
    if (other && accs[other].people.size) {
      var mine = new Set(people.map(function (p) { return p.key; }));
      var theirs = new Set();
      accs[other].people.forEach(function (p, k) { if (!author || k !== author.key) theirs.add(k); });
      var onlyMine = 0;
      var onlyTheirs = 0;
      mine.forEach(function (k) { if (!theirs.has(k)) onlyMine++; });
      theirs.forEach(function (k) { if (!mine.has(k)) onlyTheirs++; });
      // Chỉ đáng cảnh báo khi cách phụ cũng thấy một danh sách cỡ tương đương (không phải bị loại vì chỉ bắt được phần con).
      var credible = theirs.size >= 2 && theirs.size * 2 >= mine.size;
      cmp = { other: other, size: theirs.size, onlyMine: onlyMine, onlyTheirs: onlyTheirs, same: !onlyMine && !onlyTheirs, credible: credible };
    }
    var seeMore = safe(findSeeMore) || false;
    return {
      version: VERSION,
      people: people,
      unknown: unknown,
      excluded: excluded,
      stories: allIds.size,
      strategy: s,
      compare: cmp,
      fbCount: fbCount && fbCount.found ? fbCount.text : '',
      endReason: endReason || 'done',
      elapsedMs: (finishedAt || Date.now()) - (startedAt || Date.now()),
      when: new Date(finishedAt || Date.now()).toLocaleString('vi-VN'),
      page: location.origin + location.pathname,
      mode: mode,
      virtualized: virtualized,
      seeMore: seeMore
    };
  }

  function findSeeMore() {
    if (!root || !root.isConnected) return false;
    var us = new Set(unitsNow());
    var found = false;
    root.querySelectorAll('[role="button"],button').forEach(function (b) {
      if (found || !RE_SEE_MORE.test(clean(b.textContent)) || !isVisible(b)) return;
      for (var e = b; e && e !== root; e = e.parentElement) if (us.has(e)) return;
      found = true;
    });
    return found;
  }

  function reasonText(r) {
    return r === 'stopped' ? 'bạn đã bấm Dừng' : r === 'closed' ? 'khung chia sẻ bị đóng khi đang quét' : r === 'timeout' ? 'quét quá 20 phút nên tự dừng' : 'hết danh sách';
  }

  // Định dạng chốt ở Phase 1 (docs/dinh-dang-du-lieu-share.md): dòng "# mục | mục", rồi mỗi dòng "Tên<TAB>Link".
  function toTsv(res) {
    var head = ['Quét lúc ' + res.when, res.people.length + ' người', 'cách lấy: ' + res.strategy];
    if (res.fbCount) head.push('Facebook báo: ' + res.fbCount);
    head.push(res.page);
    var lines = ['# ' + head.join(' | ')];
    res.people.forEach(function (p) {
      lines.push((p.name || '(không rõ tên)').replace(/[\t\r\n]+/g, ' ') + '\t' + p.url);
    });
    if (res.unknown.length) lines.push('# Không lấy được link: ' + res.unknown.join('; '));
    if (res.excluded) lines.push('# Đã bỏ tác giả bài gốc: ' + (res.excluded.name || '(không rõ tên)') + ' ' + res.excluded.url);
    if (res.endReason !== 'done') lines.push('# Chưa chắc đủ danh sách: ' + reasonText(res.endReason));
    return lines.join('\n');
  }

  function fmtDur(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60);
    s = s % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function updateScanStatus() {
    if (app.state !== 'scanning' || stopRequested) return;
    try {
      var n = accs[currentStrategy()].people.size;
      if (author && accs[currentStrategy()].people.has(author.key)) n--;
      if (document.visibilityState === 'hidden') {
        ui.status('Tạm dừng: tab Facebook đang bị ẩn', 'Facebook chỉ tải thêm danh sách khi tab đang mở. Quay lại tab này, tool sẽ quét tiếp.', 'warn');
      } else {
        ui.status('Đang quét… ' + n + ' người', 'Thời gian: ' + fmtDur(Date.now() - startedAt) + (mode === 'step' ? ' · đang cuộn từng đoạn' : '') +
          '\nĐừng đóng khung chia sẻ và đừng chuyển tab trong lúc quét.', '');
      }
      ui.short(n + ' người');
    } catch (e) { lastError = e; }
  }

  function showDone(res) {
    var n = res.people.length;
    var head = !n ? 'Không tìm thấy người share nào' : res.endReason === 'done' ? 'Xong: ' + n + ' người share' : 'Đã dừng: ' + n + ' người share';
    var notes = [];
    if (res.endReason !== 'done') notes.push({ tone: 'warn', text: 'Chưa chắc đủ danh sách: ' + reasonText(res.endReason) + '. Phần đã quét vẫn được giữ.' });
    if (!n) notes.push({ tone: 'error', text: res.unknown.length ? 'Không lấy được link của ai.' : 'Không nhận ra người share nào trong khung. Có thể Facebook đã đổi giao diện, hoặc bài chưa có lượt chia sẻ công khai. Bấm “Copy chi tiết kỹ thuật” và gửi cho Coder.' });
    if (res.unknown.length) notes.push({ tone: 'warn', text: res.unknown.length + ' lượt share không lấy được link trang cá nhân: ' + res.unknown.slice(0, 5).join('; ') + (res.unknown.length > 5 ? '…' : '') });
    if (res.excluded) notes.push({ tone: 'warn', text: 'Đã bỏ tác giả bài gốc khỏi danh sách: ' + (res.excluded.name || res.excluded.url) + '.' });
    if (res.people.some(function (p) { return p.sameName; })) notes.push({ tone: 'warn', text: 'Có người trùng tên nhưng khác link (đánh dấu “trùng tên”): có thể là 1 hoặc 2 người, cần xem tay.' });
    if (res.compare && res.compare.credible && !res.compare.same) notes.push({ tone: 'warn', text: 'Cách nhận diện dự phòng thấy ' + res.compare.size + ' người (khác kết quả chính) — cần đối chiếu tay kỹ hơn.' });
    if (res.seeMore) notes.push({ tone: 'warn', text: 'Cuối danh sách có nút “Xem thêm”. Tool không tự bấm nút — hãy bấm tay rồi bấm Quét lại.' });
    notes.push({ tone: '', text: 'Chỉ tính share công khai mà Facebook cho bạn thấy; số Facebook báo thường lớn hơn.' });
    ui.view({
      title: head,
      tone: n ? (res.endReason === 'done' ? 'ok' : 'warn') : 'error',
      line: 'Lượt share thấy trong khung: ' + res.stories + ' · Facebook báo: ' + (res.fbCount || 'không đọc được') +
        '\nQuét lúc ' + res.when + ' · mất ' + fmtDur(res.elapsedMs),
      notes: notes,
      rows: res.people,
      short: n + ' người',
      actions: [
        n ? { label: 'Copy danh sách', kind: 'primary', onClick: function (b) { ui.copy(toTsv(res), b); } } : null,
        { label: 'Copy chi tiết kỹ thuật', onClick: function (b) { ui.copy(diagText(res, null), b); } },
        { label: 'Quét lại', onClick: rerun },
        { label: 'Đóng', onClick: destroy }
      ]
    });
  }

  // ---------- Chi tiết kỹ thuật (ẩn danh: không chứa tên, link được thay bằng P1, P2…) ----------
  function linkShape(href) {
    if (href == null) return '(none)';
    href = String(href);
    if (!href || href === '#') return '#';
    if (/^javascript:/i.test(href)) return 'javascript:';
    var u;
    try { u = new URL(href, location.href); } catch (e) { return '(bad)'; }
    var host = u.hostname.replace(/\.?(facebook|fb)\.com$/i, '') || '-';
    var path = u.pathname.split('/').filter(Boolean).map(function (s) {
      if (/^\d+$/.test(s)) return 'N';
      if (/^(posts|photos|videos|groups|user|people|profile\.php|permalink\.php|story\.php|photo\.php|photo|hashtag|watch|reel|share|events|pages|p|l\.php|ufi|stories)$/i.test(s)) return s.toLowerCase();
      if (/^pfbid/i.test(s)) return 'pfbid';
      return 'U';
    }).join('/');
    var q = [];
    u.searchParams.forEach(function (v, k) { q.push(k.replace(/\[\d+\]/, '[]')); });
    return host + '/' + path + (q.length ? '?' + q.join('&') : '');
  }

  function maskLabel(v) {
    var w = clean(v).split(' ');
    return w.slice(0, 2).join(' ') + (w.length > 2 ? '…' : '') + '(' + clean(v).length + ')';
  }

  var SK_ATTRS = ['role', 'aria-label', 'aria-labelledby', 'aria-posinset', 'aria-setsize', 'aria-hidden', 'data-ad-rendering-role',
    'data-ad-preview', 'data-ad-comet-preview', 'data-pagelet', 'data-visualcompletion', 'tabindex'];

  function skeleton(el, maxLines) {
    var out = [];
    (function walk(e, d) {
      if (out.length >= maxLines) return;
      var s = new Array(d + 1).join(' ') + e.tagName.toLowerCase();
      var cls = (e.getAttribute('class') || '').trim();
      if (cls) s += '.c' + cls.split(/\s+/).length;
      SK_ATTRS.forEach(function (a) {
        var v = e.getAttribute(a);
        if (v == null) return;
        s += ' ' + a + '=' + (a === 'aria-label' ? '"' + maskLabel(v) + '"' : v.length > 24 ? '…' : '"' + v + '"');
      });
      if (e.tagName === 'A') s += ' href=' + linkShape(e.getAttribute('href'));
      var own = 0;
      for (var c = e.firstChild; c; c = c.nextSibling) if (c.nodeType === 3) own += clean(c.nodeValue).length;
      if (own) s += ' txt' + own;
      out.push(s);
      if (e.tagName.toLowerCase() === 'svg') return;
      for (var ch = e.firstElementChild; ch; ch = ch.nextElementSibling) walk(ch, d + 1);
    })(el, 0);
    if (out.length >= maxLines) out.push('… (cắt bớt)');
    return out;
  }

  function describeEl(e) {
    if (!e) return '(không có)';
    if (e === document.scrollingElement || e === document.documentElement) return 'trang (document)';
    return e.tagName.toLowerCase() + (e.getAttribute('role') ? '[role=' + e.getAttribute('role') + ']' : '') + ' overflowY=' + getComputedStyle(e).overflowY +
      ' h=' + e.scrollHeight + '/' + e.clientHeight + (root && root.contains(e) ? ' (trong khung)' : root && e.contains(root) ? ' (bọc khung)' : '');
  }

  function diagText(res, err) {
    var L = [];
    var alias = new Map();
    var al = function (k) {
      if (!alias.has(k)) alias.set(k, 'P' + (alias.size + 1));
      return alias.get(k);
    };
    var safeLine = function (fn) {
      try { L.push(fn()); } catch (e) { L.push('(lỗi khi ghi dòng này: ' + (e && e.message) + ')'); }
    };
    L.push('Quét share v' + VERSION + ' — chi tiết kỹ thuật (đã ẩn tên và link người share)');
    safeLine(function () { return 'trình duyệt: ' + navigator.userAgent; });
    safeLine(function () { return 'trang: ' + location.hostname + ' ' + linkShape(location.pathname).replace(/^[^/]*/, '') + ' | trạng thái: ' + app.state; });
    safeLine(function () {
      var ds = [];
      document.querySelectorAll('[role="dialog"],[role="alertdialog"]').forEach(function (d) { if (isVisible(d)) ds.push('"' + maskLabel(dialogTitle(d)) + '"'); });
      return 'khung: ' + rootMode + ' "' + rootTitle + '" | dialog đang hiện: ' + ds.length + ' ' + ds.join(', ');
    });
    safeLine(function () {
      return 'kết thúc: ' + (endReason || '-') + ' | thời gian: ' + fmtDur((finishedAt || Date.now()) - (startedAt || Date.now())) + ' | vòng: ' + rounds +
        ' | cuộn: ' + mode + (virtualized ? ' (phát hiện danh sách bị gỡ bớt khi cuộn)' : '') + ' | thấy loading: ' + loadingSeen + ' | lần chờ vì tab ẩn: ' + hiddenPauses;
    });
    safeLine(function () { return 'vùng cuộn: ' + describeEl(scrollerUsed); });
    safeLine(function () { return 'cách chọn qua các lần: ' + JSON.stringify(chosenCount) + ' | dùng: ' + currentStrategy(); });
    safeLine(function () {
      return 'số người theo từng cách: list=' + accs.list.people.size + ' article=' + accs.article.people.size + ' single=' + accs.single.people.size +
        ' | đơn vị: list=' + accs.list.units.size + ' article=' + accs.article.units.size + ' | không rõ link: list=' + accs.list.unknown.size + ' article=' + accs.article.unknown.size;
    });
    if (res) {
      safeLine(function () {
        return 'kết quả: ' + res.people.length + ' người | lượt share: ' + res.stories + ' | trùng tên: ' + res.people.filter(function (p) { return p.sameName; }).length +
          ' | share >1 lần: ' + res.people.filter(function (p) { return p.shares > 1; }).length + ' | so cách phụ: ' + JSON.stringify(res.compare) + ' | nút xem thêm: ' + res.seeMore;
      });
      safeLine(function () {
        var kinds = {};
        var hows = {};
        res.people.forEach(function (p) { kinds[p.kind] = (kinds[p.kind] || 0) + 1; hows[p.how] = (hows[p.how] || 0) + 1; });
        return 'dạng link: ' + JSON.stringify(kinds) + ' | lấy từ: ' + JSON.stringify(hows) + ' | không tên: ' + res.people.filter(function (p) { return !p.name; }).length;
      });
    }
    safeLine(function () {
      return 'Facebook báo: ' + (fbCount ? (fbCount.found ? 'đọc được' : 'không đọc được') + ' (ứng viên ' + fbCount.candidates + ', khác nhau ' + fbCount.distinct + ')' : '-') +
        ' | tác giả bài gốc: ' + (author ? 'xác định được' + (res && res.excluded ? ', đã loại khỏi kết quả' : '') : 'không xác định');
    });
    if (lastDet && root && root.isConnected) {
      safeLine(function () {
        return 'lần nhận diện cuối: link=' + lastDet.all.length + ' avatar=' + lastDet.avatars.length + ' list.units=' + lastDet.list.units.length +
          ' article=' + lastDet.arts.length + ' vote=' + JSON.stringify(lastDet.vote) + ' | aria-posinset=' + root.querySelectorAll('[aria-posinset]').length +
          ' role=feed=' + root.querySelectorAll('[role="feed"]').length + ' profile_name=' + root.querySelectorAll('[data-ad-rendering-role="profile_name"]').length +
          ' message=' + root.querySelectorAll(MESSAGE_SEL).length + ' role=article=' + root.querySelectorAll('[role="article"]').length;
      });
      safeLine(function () {
        var gs = [];
        lastDet.list.groups.forEach(function (g) { gs.push(g); });
        gs.sort(function (a, b) { return b.total - a.total; });
        return 'nhóm lặp: ' + gs.slice(0, 4).map(function (g) { return 'sâu' + g.depth + ' ×' + g.total + ' (' + g.parents + ' khối, ' + g.csig.split('.')[0].toLowerCase() + '.c' + (g.csig.split('.')[1] || '').split(/\s+/).filter(Boolean).length + ')'; }).join(' ; ');
      });
      var us = unitsNow();
      if (!us.length && lastDet.chosen === 'single') us = [root];
      us.slice(0, 3).forEach(function (u, i) {
        safeLine(function () {
          var parts = [];
          var as = u.querySelectorAll('a[href]');
          for (var j = 0; j < as.length && parts.length < 14; j++) {
            var a = as[j];
            var p = profileOfCached(a.getAttribute('href'));
            var where = a.closest(MESSAGE_SEL) ? 'msg' : inCommentArticle(a, u) ? 'cmt' : a.closest(HEADING_SEL) ? 'head' : '';
            var img = a.querySelector(IMG_SEL) ? 'img' : '';
            var flags = [img, where].filter(Boolean).join(',');
            parts.push((p ? al(p.key) : linkShape(a.getAttribute('href'))) + (flags ? '[' + flags + ']' : ''));
          }
          return 'mẫu #' + (i + 1) + ' ' + u.tagName.toLowerCase() + (u.getAttribute('role') ? '[role=' + u.getAttribute('role') + ']' : '') + ': ' + parts.join(' ');
        });
      });
      if (us[0]) {
        L.push('--- khung xương lượt share đầu tiên ---');
        try { skeleton(us[0], 220).forEach(function (s) { L.push(s); }); } catch (e) { L.push('(lỗi khung xương: ' + (e && e.message) + ')'); }
      }
    }
    var e2 = err || lastError;
    if (e2) L.push('LỖI: ' + String((e2 && (e2.stack || e2.message)) || e2).slice(0, 1500));
    return L.join('\n');
  }

  // ---------- Khung hiển thị trên trang (Shadow DOM, chỉ dùng DOM API + style trực tiếp) ----------
  function setCss(el, css) {
    for (var k in css) el.style[k] = css[k];
    return el;
  }

  function E(tag, css, text) {
    var n = document.createElement(tag);
    if (css) setCss(n, css);
    if (text != null) n.textContent = text;
    return n;
  }

  function clearEl(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function createUI() {
    var C = { bg: '#111827', bg2: '#0b1220', line: '#1f2937', text: '#f9fafb', dim: '#9ca3af', soft: '#d1d5db', link: '#93c5fd', ok: '#86efac', warn: '#fde68a', err: '#fca5a5', yellow: '#facc15' };
    var host = document.createElement('div');
    host.id = HOST_ID;
    host.style.all = 'initial';
    // Góc dưới bên phải: không che tiêu đề và nút đóng của khung chia sẻ trên màn hình hẹp.
    setCss(host, { position: 'fixed', bottom: '16px', right: '12px', zIndex: '2147483647', display: 'block' });
    var shadow = host.attachShadow({ mode: 'open' });
    // Không cho thao tác trong khung lọt ra trang Facebook (tránh Facebook tưởng bấm ra ngoài rồi đóng khung chia sẻ).
    'click dblclick mousedown mouseup pointerdown pointerup touchstart touchend keydown keyup keypress contextmenu focusin focusout wheel'.split(' ').forEach(function (t) {
      host.addEventListener(t, function (ev) { ev.stopPropagation(); });
    });
    var card = E('div', {
      boxSizing: 'border-box', width: '320px', maxHeight: 'calc(100vh - 32px)', display: 'flex', flexDirection: 'column', overflow: 'hidden',
      background: C.bg, color: C.text, border: '1px solid #374151', borderRadius: '12px', boxShadow: '0 12px 32px rgba(0,0,0,.45)',
      font: '13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif', textAlign: 'left', userSelect: 'text', webkitUserSelect: 'text', cursor: 'default'
    });
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', 'Quét share');
    var head = E('div', { display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 8px 8px 12px', background: C.bg2, borderBottom: '1px solid ' + C.line });
    var hName = E('div', { fontWeight: '700', fontSize: '14px', whiteSpace: 'nowrap' }, 'Quét share');
    var hInfo = E('div', { flex: '1', fontSize: '11px', color: C.dim, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, 'thử nghiệm · v' + VERSION);
    var bMin = iconBtn('–', 'Thu nhỏ / mở rộng');
    var bX = iconBtn('✕', 'Đóng khung này');
    head.append(hName, hInfo, bMin, bX);
    var body = E('div', { display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', overflowY: 'auto', minHeight: '0' });
    var flashBox = E('div', { display: 'none', padding: '6px 8px', borderRadius: '7px', fontSize: '12px', background: 'rgba(250,204,21,.16)', color: C.warn });
    var tTitle = E('div', { fontSize: '15px', fontWeight: '700' });
    tTitle.setAttribute('role', 'status');
    tTitle.setAttribute('aria-live', 'polite');
    var tLine = E('div', { color: C.soft, whiteSpace: 'pre-line', display: 'none' });
    var notes = E('div', { display: 'flex', flexDirection: 'column', gap: '6px' });
    var list = E('div', { display: 'none', maxHeight: '42vh', overflowY: 'auto', padding: '2px 8px', background: C.bg2, border: '1px solid ' + C.line, borderRadius: '8px' });
    var ta = E('textarea', { display: 'none', boxSizing: 'border-box', width: '100%', height: '110px', font: '11px/1.4 Consolas,monospace', color: '#111827', background: '#fff', border: '0', borderRadius: '6px', padding: '6px' });
    ta.readOnly = true;
    var acts = E('div', { display: 'flex', flexWrap: 'wrap', gap: '6px' });
    body.append(flashBox, tTitle, tLine, notes, list, ta, acts);
    card.append(head, body);
    shadow.appendChild(card);
    (document.documentElement || document.body).appendChild(host);

    var minimized = false;
    bMin.onclick = function () {
      minimized = !minimized;
      body.style.display = minimized ? 'none' : 'flex';
      bMin.textContent = minimized ? '+' : '–';
    };
    var flashTimer = null;
    var api = {
      host: host,
      onClose: null,
      status: function (title, line, t) {
        tTitle.textContent = title;
        tTitle.style.color = tone(t);
        tLine.textContent = line || '';
        tLine.style.display = line ? 'block' : 'none';
      },
      short: function (text) {
        hInfo.textContent = (text ? text + ' · ' : 'thử nghiệm · ') + 'v' + VERSION;
      },
      actions: function (items) {
        clearEl(acts);
        items.forEach(function (a) { if (a) acts.appendChild(btn(a.label, a.kind, a.onClick)); });
      },
      view: function (v) {
        api.status(v.title || '', v.line || '', v.tone);
        clearEl(notes);
        (v.notes || []).forEach(function (n) { notes.appendChild(note(n.text, n.tone)); });
        clearEl(list);
        var rows = v.rows || [];
        list.style.display = rows.length ? 'block' : 'none';
        rows.forEach(function (r, i) { list.appendChild(rowEl(r, i)); });
        ta.style.display = 'none';
        api.short(v.short || '');
        api.actions(v.actions || []);
      },
      confirm: function (title, line, yes, no) {
        return new Promise(function (resolve) {
          api.view({
            title: title,
            tone: 'warn',
            line: line,
            actions: [{ label: yes, kind: 'primary', onClick: function () { resolve(true); } }, { label: no, onClick: function () { resolve(false); } }]
          });
        });
      },
      flash: function (msg) {
        flashBox.textContent = msg;
        flashBox.style.display = 'block';
        if (minimized) bMin.onclick();
        clearTimeout(flashTimer);
        flashTimer = setTimeout(function () { flashBox.style.display = 'none'; }, 5000);
      },
      copy: function (text, b) {
        var old = b.textContent;
        var ok = function () {
          b.textContent = 'Đã copy ✓';
          setTimeout(function () { b.textContent = old; }, 2000);
        };
        var fail = function () {
          ta.value = text;
          ta.style.display = 'block';
          try {
            ta.focus();
            ta.select();
            if (document.execCommand('copy')) { ta.style.display = 'none'; ok(); return; }
          } catch (e) { /* bỏ qua */ }
          b.textContent = 'Bôi đen ô dưới rồi Ctrl+C';
        };
        try { navigator.clipboard.writeText(text).then(ok, fail); } catch (e) { fail(); }
      },
      remove: function () {
        clearTimeout(flashTimer);
        if (host.parentNode) host.parentNode.removeChild(host);
      }
    };
    bX.onclick = function () { if (api.onClose) api.onClose(); };
    return api;

    function tone(t) {
      return t === 'error' ? C.err : t === 'ok' ? C.ok : t === 'warn' ? C.warn : C.text;
    }
    function iconBtn(label, title) {
      var b = E('button', { all: 'unset', boxSizing: 'border-box', width: '26px', height: '26px', borderRadius: '6px', textAlign: 'center', lineHeight: '26px', fontSize: '14px', color: C.soft, cursor: 'pointer' }, label);
      b.type = 'button';
      b.title = title;
      b.setAttribute('aria-label', title);
      return b;
    }
    function btn(label, kind, onClick) {
      var primary = kind === 'primary';
      var b = E('button', {
        all: 'unset', boxSizing: 'border-box', flex: '1 1 auto', padding: '7px 10px', borderRadius: '7px', textAlign: 'center', fontWeight: '600', fontSize: '13px',
        cursor: 'pointer', background: primary ? C.yellow : '#374151', color: primary ? '#111827' : C.text
      }, label);
      b.type = 'button';
      b.onclick = function () { onClick(b); };
      return b;
    }
    function note(text, t) {
      return E('div', {
        padding: '6px 8px', borderRadius: '7px', fontSize: '12px',
        background: t === 'warn' ? 'rgba(250,204,21,.12)' : t === 'error' ? 'rgba(248,113,113,.14)' : 'rgba(148,163,184,.12)',
        color: t === 'warn' ? C.warn : t === 'error' ? C.err : C.soft
      }, text);
    }
    function tagEl(text, color) {
      return E('span', { fontSize: '11px', color: color, border: '1px solid ' + color, borderRadius: '9px', padding: '0 6px', whiteSpace: 'nowrap' }, text);
    }
    function rowEl(p, i) {
      var r = E('div', { padding: '6px 0', borderTop: i ? '1px solid ' + C.line : '0' });
      var top = E('div', { display: 'flex', gap: '6px', alignItems: 'baseline' });
      top.append(E('span', { color: C.dim, minWidth: '28px', fontVariantNumeric: 'tabular-nums' }, (i + 1) + '.'),
        E('span', { flex: '1', fontWeight: '600', wordBreak: 'break-word' }, p.name || '(không rõ tên)'));
      if (p.shares > 1) top.append(tagEl('×' + p.shares, C.soft));
      if (p.sameName) top.append(tagEl('trùng tên', C.warn));
      r.append(top, E('div', { paddingLeft: '34px', fontSize: '12px', color: C.link, wordBreak: 'break-all' }, p.url.replace(/^https:\/\/www\./, '')));
      return r;
    }
  }
})();
