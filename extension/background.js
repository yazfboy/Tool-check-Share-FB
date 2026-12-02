/*
 * background.js — điều phối mở bài viết Facebook trong CỬA SỔ ẨN DANH (không đăng nhập),
 * theo dõi tiến độ, huỷ quét và đảm bảo đóng sạch cửa sổ ẩn danh trong mọi trường hợp.
 */
'use strict';

var DEFAULT_SCAN_TIMEOUT_MS = 25 * 60 * 1000;
var PAGE_LOAD_TIMEOUT_MS = 35 * 1000;

var BLOCKED_ROOT_SEGMENTS = new Set([
  'events', 'event', 'pages', 'pg', 'page', 'marketplace', 'gaming', 'games',
  'stories', 'friends', 'messages', 'notifications', 'settings', 'hashtag',
  'search', 'login', 'login.php', 'saved', 'bookmarks', 'help', 'policies',
  'privacy', 'ads', 'business', 'recover', 'checkpoint', 'reg', 'r.php',
  'sharer', 'sharer.php', 'share.php', 'me', 'home.php', 'composer', 'dialog'
]);

var POST_SUB_SEGMENTS = new Set([
  'posts', 'permalink', 'activity', 'story', 'photos', 'photo',
  'videos', 'video', 'reel', 'reels', 'live'
]);

function isAllowedWebUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  var u;
  try {
    u = new URL(rawUrl);
  } catch (e) {
    return false;
  }
  var host = u.hostname.toLowerCase();
  var p = u.pathname || '/';
  if (u.protocol === 'https:' && host === 'yazfboy.github.io') {
    return (
      p === '/Tool-check-Share-FB' ||
      p === '/Tool-check-Share-FB/' ||
      p === '/Tool-check-Share-FB/index.html'
    );
  }
  if (u.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1')) {
    return (
      p === '/' ||
      p === '/index.html' ||
      p === '/Tool-check-Share-FB' ||
      p === '/Tool-check-Share-FB/' ||
      p === '/Tool-check-Share-FB/index.html'
    );
  }
  return false;
}

function isLocalDevSender(senderUrl) {
  if (!senderUrl) return false;
  try {
    var u = new URL(senderUrl);
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch (e) {
    return false;
  }
}

function extractCandidateUrl(input) {
  var s = String(input == null ? '' : input).trim();
  if (!s) return '';
  var m = /(https?:\/\/[^\s<>"'`]+|(?:(?:www|m|web|mbasic|touch)\.)?(?:facebook\.com|fb\.com|fb\.me|fb\.watch|m\.me)\/[^\s<>"'`]*)/i.exec(s);
  var raw = m ? m[0] : s;
  raw = raw.replace(/[.,;:!?)\]}>'"”’…]+$/u, '');
  if (!/^https?:\/\//i.test(raw) && /^(?:[a-z0-9-]+\.)*(?:facebook\.com|fb\.com|fb\.me|fb\.watch|m\.me)(?:\/|$)/i.test(raw)) {
    raw = 'https://' + raw;
  }
  return raw;
}

function safeDec(s) {
  try { return decodeURIComponent(s); } catch (e) { return s; }
}

/**
 * Kiểm tra và chuẩn hoá link bài viết trước khi mở cửa sổ ẩn danh.
 * Trả { ok: true, openUrl, displayUrl } hoặc { ok: false, code: 'INVALID_POST_URL', subreason }.
 */
function validatePostUrl(rawInput, senderUrl) {
  var trimmed = String(rawInput == null ? '' : rawInput).trim();
  if (!trimmed) {
    return { ok: false, code: 'INVALID_POST_URL', subreason: 'empty' };
  }
  var candidate = extractCandidateUrl(trimmed);
  var u;
  try {
    u = new URL(candidate);
  } catch (e) {
    return { ok: false, code: 'INVALID_POST_URL', subreason: 'bad-url' };
  }

  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return { ok: false, code: 'INVALID_POST_URL', subreason: 'bad-url' };
  }

  var host = u.hostname.toLowerCase();

  // Cho phép trang Facebook giả lập trên localhost CHỈ khi web điểm danh cũng đang chạy local dev.
  if (isLocalDevSender(senderUrl) && u.protocol === 'http:' && (host === '127.0.0.1' || host === 'localhost')) {
    if (
      u.pathname === '/test/mock-facebook.html' ||
      u.pathname.indexOf('/shares/') === 0 ||
      u.pathname.indexOf('/mock-post') === 0 ||
      u.pathname.indexOf('/mock-share') === 0 ||
      u.pathname.indexOf('/test/mock-') === 0
    ) {
      return { ok: true, openUrl: u.href, displayUrl: u.href, isMock: true };
    }
    return { ok: false, code: 'INVALID_POST_URL', subreason: 'not-facebook' };
  }

  if (/(^|\.)(fb\.me|fb\.watch|m\.me)$/.test(host)) {
    return { ok: false, code: 'INVALID_POST_URL', subreason: 'short-domain' };
  }
  if (!/(^|\.)(facebook\.com|fb\.com)$/.test(host) || /^(l|lm)\./.test(host)) {
    return { ok: false, code: 'INVALID_POST_URL', subreason: 'not-facebook' };
  }

  var segs = u.pathname.split('/').filter(Boolean).map(safeDec);
  if (!segs.length) {
    return { ok: false, code: 'INVALID_POST_URL', subreason: 'home' };
  }

  var s0 = segs[0].toLowerCase();
  var s1 = segs[1] ? segs[1].toLowerCase() : '';
  var s2 = segs[2] ? segs[2].toLowerCase() : '';
  var s3 = segs[3] ? segs[3].toLowerCase() : '';

  if (s0 === 'stories') {
    return { ok: false, code: 'INVALID_POST_URL', subreason: 'story' };
  }
  if (BLOCKED_ROOT_SEGMENTS.has(s0)) {
    return { ok: false, code: 'INVALID_POST_URL', subreason: 'not-post' };
  }

  var isValidPost = false;

  if (s0 === 'groups') {
    if ((segs.length >= 4 && (s2 === 'posts' || s2 === 'permalink')) || u.searchParams.get('multi_permalinks')) {
      isValidPost = true;
    } else {
      return { ok: false, code: 'INVALID_POST_URL', subreason: 'group' };
    }
  } else if (s0 === 'share') {
    if (s1 === 'g') {
      return { ok: false, code: 'INVALID_POST_URL', subreason: 'group' };
    }
    if (s1 === 'p' || s1 === 'v' || s1 === 'r') {
      isValidPost = segs.length >= 3 && !!segs[2];
    } else {
      isValidPost = segs.length >= 2 && !!segs[1];
    }
  } else if (s0 === 'permalink.php' || s0 === 'story.php') {
    isValidPost = !!(u.searchParams.get('story_fbid') || u.searchParams.get('fbid'));
  } else if (s0 === 'photo' || s0 === 'photo.php' || s0 === 'photos') {
    isValidPost = !!(u.searchParams.get('fbid') || segs.length >= 2);
  } else if (s0 === 'video.php' || s0 === 'watch') {
    isValidPost = !!(u.searchParams.get('v') || segs.length >= 2);
  } else if (s0 === 'reel' || s0 === 'reels' || s0 === 'videos' || s0 === 'posts' || s0 === 'permalink' || s0 === 'notes') {
    isValidPost = segs.length >= 2 && !!segs[1];
  } else if (s0 === 'note.php') {
    isValidPost = !!(u.searchParams.get('note_id') || u.search.length > 1);
  } else if (s0 === 'shares' || (s0 === 'browse' && s1 === 'shares')) {
    isValidPost = true;
  } else if (s0 === 'profile.php') {
    if (u.searchParams.get('story_fbid') || u.searchParams.get('fbid')) isValidPost = true;
    else return { ok: false, code: 'INVALID_POST_URL', subreason: 'profile' };
  } else if (s0 === 'people') {
    if (segs.length >= 5 && POST_SUB_SEGMENTS.has(s3)) isValidPost = true;
    else return { ok: false, code: 'INVALID_POST_URL', subreason: 'profile' };
  } else if (s0 === 'p') {
    if (segs.length >= 4 && POST_SUB_SEGMENTS.has(s2)) isValidPost = true;
    else return { ok: false, code: 'INVALID_POST_URL', subreason: 'profile' };
  } else {
    if (segs.length === 1) {
      return { ok: false, code: 'INVALID_POST_URL', subreason: 'profile' };
    }
    if (POST_SUB_SEGMENTS.has(s1) && (segs.length >= 3 || u.searchParams.get('fbid') || u.searchParams.get('v'))) {
      isValidPost = true;
    } else {
      return { ok: false, code: 'INVALID_POST_URL', subreason: 'profile' };
    }
  }

  if (!isValidPost) {
    return { ok: false, code: 'INVALID_POST_URL', subreason: 'not-post' };
  }

  var open = new URL(u.href);
  open.protocol = 'https:';
  open.hostname = 'www.facebook.com';
  open.hash = '';
  return { ok: true, openUrl: open.href, displayUrl: open.href, isMock: false };
}

function classifyRedirectedFacebookUrl(rawUrl, isMock) {
  if (isMock || !rawUrl) return null;
  var u;
  try { u = new URL(rawUrl); } catch (e) { return null; }
  var p = u.pathname.toLowerCase();
  // Ở chế độ ẩn danh không đăng nhập, nếu Facebook đẩy hẳn sang trang /login nghĩa là bài không công khai.
  if (/^\/(login|login\.php|checkpoint|recover|reg\b|r\.php)/i.test(p)) {
    return { code: 'POST_UNAVAILABLE', subreason: 'login-wall' };
  }
  var segs = p.split('/').filter(Boolean);
  if (segs[0] === 'groups' && segs.length < 4 && !u.searchParams.get('multi_permalinks')) {
    return { code: 'INVALID_POST_URL', subreason: 'group' };
  }
  return null;
}

if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  var currentJob = null;
  var verifyJob = null;
  var jobSeq = 0;

  function injectBridgeIntoOpenWebTabs() {
    if (!chrome.tabs || !chrome.scripting) return;
    chrome.tabs.query({
      url: [
        'https://yazfboy.github.io/Tool-check-Share-FB/*',
        'http://localhost/*',
        'http://127.0.0.1/*'
      ]
    }, function (tabs) {
      if (chrome.runtime.lastError || !tabs) return;
      tabs.forEach(function (t) {
        if (!t.id || t.incognito || !isAllowedWebUrl(t.url || '')) return;
        chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['bridge.js'] }).catch(function () {});
      });
    });
  }

  // Nhúng lại bridge.js ngay khi mới cài HOẶC khi người dùng vừa bật công tắc "Cho phép ở chế độ ẩn danh" (service worker khởi động lại).
  chrome.runtime.onInstalled.addListener(injectBridgeIntoOpenWebTabs);
  injectBridgeIntoOpenWebTabs();

  if (chrome.runtime.onMessageExternal) {
    chrome.runtime.onMessageExternal.addListener(function (_msg, _sender, sendResponse) {
      sendResponse({
        ok: false,
        code: 'FORBIDDEN_ORIGIN',
        message: 'Từ chối: tiện ích chỉ nhận lệnh từ trang Điểm danh share.'
      });
      return false;
    });
  }

  function isAllowedWebSender(sender, msg) {
    if (!sender || sender.id !== chrome.runtime.id) return false;
    if (!sender.tab || typeof sender.tab.id !== 'number') return false;
    if (sender.frameId !== 0) return false;
    if (!msg || msg.appToken !== 'tool-check-share-fb') return false;
    return isAllowedWebUrl(sender.url || '');
  }

  function checkIncognitoAllowed() {
    return new Promise(function (resolve) {
      if (!chrome.extension || typeof chrome.extension.isAllowedIncognitoAccess !== 'function') {
        resolve(false);
        return;
      }
      try {
        chrome.extension.isAllowedIncognitoAccess(function (allowed) {
          if (chrome.runtime.lastError) { resolve(false); return; }
          resolve(!!allowed);
        });
      } catch (e) {
        resolve(false);
      }
    });
  }

  function sendToWeb(job, payload) {
    if (!job || !job.webTabId) return;
    try {
      chrome.tabs.sendMessage(job.webTabId, Object.assign({ __fromExtBg: true, jobId: job.jobId }, payload), function () {
        void chrome.runtime.lastError;
      });
    } catch (e) { /* tab web đã đóng */ }
  }

  function clearJobTimers(job) {
    if (!job) return;
    if (job.loadTimer) { clearTimeout(job.loadTimer); job.loadTimer = null; }
    if (job.overallTimer) { clearTimeout(job.overallTimer); job.overallTimer = null; }
    if (job.injectTimer) { clearTimeout(job.injectTimer); job.injectTimer = null; }
  }

  function closeFbWindow(job) {
    if (!job) return Promise.resolve();
    var tabId = job.fbTabId;
    var winId = job.fbWindowId;
    job.fbTabId = null;
    job.fbWindowId = null;
    return new Promise(function (resolve) {
      var removeTabFallback = function () {
        if (!tabId) { resolve(); return; }
        try {
          chrome.tabs.remove(tabId, function () {
            void chrome.runtime.lastError;
            resolve();
          });
        } catch (e) {
          resolve();
        }
      };
      if (winId && chrome.windows && chrome.windows.remove) {
        try {
          chrome.windows.remove(winId, function () {
            if (chrome.runtime.lastError) {
              removeTabFallback();
              return;
            }
            resolve();
          });
        } catch (e) {
          removeTabFallback();
        }
      } else {
        removeTabFallback();
      }
    });
  }

  function finishJobWithError(job, code, extra) {
    if (!job || job.done) return;
    job.done = true;
    clearJobTimers(job);
    if (currentJob === job) currentJob = null;
    closeFbWindow(job).then(function () {
      sendToWeb(job, Object.assign({ type: 'SCAN_RESULT', ok: false, code: code }, extra || {}));
    });
  }

  function finishJobWithSuccess(job, data) {
    if (!job || job.done) return;
    job.done = true;
    clearJobTimers(job);
    if (currentJob === job) currentJob = null;
    closeFbWindow(job).then(function () {
      sendToWeb(job, Object.assign({ type: 'SCAN_RESULT', ok: true }, data));
    });
  }

  // CHỈ mở cửa sổ ẩn danh; tuyệt đối không chuyển sang mở tab thường khi lỗi (ràng buộc Phase 4).
  function openIncognitoScanWindow(openUrl) {
    return new Promise(function (resolve) {
      if (!chrome.windows || !chrome.windows.create) {
        resolve({ tab: null, windowId: null, err: 'Trình duyệt không hỗ trợ mở cửa sổ ẩn danh.' });
        return;
      }
      chrome.windows.create({
        url: openUrl,
        incognito: true,
        type: 'popup',
        width: 960,
        height: 760,
        focused: true
      }, function (win) {
        var lastErr = chrome.runtime.lastError;
        if (lastErr || !win) {
          resolve({ tab: null, windowId: null, err: (lastErr && lastErr.message) || 'Không tạo được cửa sổ ẩn danh.' });
          return;
        }
        if (!win.incognito || !win.tabs || !win.tabs[0]) {
          if (win.id) {
            chrome.windows.remove(win.id, function () { void chrome.runtime.lastError; });
          }
          resolve({ tab: null, windowId: null, err: 'Cửa sổ tạo ra không ở chế độ ẩn danh.' });
          return;
        }
        resolve({ tab: win.tabs[0], windowId: win.id || null, err: null });
      });
    });
  }

  function tryInjectScanner(job) {
    if (!job || job.done || !job.fbTabId) return;
    clearTimeout(job.injectTimer);
    job.injectTimer = setTimeout(function () {
      if (job.done || !job.fbTabId) return;
      chrome.tabs.get(job.fbTabId, function (tab) {
        if (chrome.runtime.lastError || !tab || job.done) return;
        if (!tab.incognito) {
          finishJobWithError(job, 'INCOGNITO_NOT_ALLOWED');
          return;
        }
        var redir = classifyRedirectedFacebookUrl(tab.url || '', job.isMock);
        if (redir) {
          finishJobWithError(job, redir.code, { subreason: redir.subreason || '' });
          return;
        }
        if (tab.status !== 'complete') return;
        if (job.injections >= 5) {
          finishJobWithError(job, 'POST_UNAVAILABLE');
          return;
        }
        job.injections++;
        if (job.loadTimer) { clearTimeout(job.loadTimer); job.loadTimer = null; }
        chrome.scripting.executeScript({
          target: { tabId: job.fbTabId },
          files: ['fb-scan.js']
        }, function () {
          if (chrome.runtime.lastError) {
            if (job.done) return;
            var errMsg = chrome.runtime.lastError.message || '';
            if (/incognito/i.test(errMsg)) {
              finishJobWithError(job, 'INCOGNITO_NOT_ALLOWED', { detail: errMsg });
            } else {
              finishJobWithError(job, 'POST_UNAVAILABLE', { detail: errMsg });
            }
            return;
          }
          chrome.tabs.sendMessage(job.fbTabId, {
            type: 'RUN_FB_SCAN',
            jobId: job.jobId,
            displayUrl: job.displayUrl,
            isMock: job.isMock,
            options: job.options || null,
            maxScanMs: job.maxScanMs
          }, function () {
            void chrome.runtime.lastError;
          });
        });
      });
    }, 350);
  }

  // ---------- Luồng Phase 4 (cập nhật): Kiểm link share hội viên nộp (tab thường chỉ xem) ----------

  function closeVerifyWindow(job) {
    if (!job) return Promise.resolve();
    var winId = job.activeWindowId;
    var tabId = job.activeTabId;
    job.activeWindowId = null;
    job.activeTabId = null;
    return new Promise(function (resolve) {
      var removeTab = function () {
        if (!tabId) { resolve(); return; }
        try {
          chrome.tabs.remove(tabId, function () { void chrome.runtime.lastError; resolve(); });
        } catch (e) { resolve(); }
      };
      if (winId && chrome.windows && chrome.windows.remove) {
        try {
          chrome.windows.remove(winId, function () {
            if (chrome.runtime.lastError) { removeTab(); return; }
            resolve();
          });
        } catch (e) { removeTab(); }
      } else {
        removeTab();
      }
    });
  }

  function wakeVerifyWaiters(job) {
    if (!job) return;
    if (job.wakeSleep) { var fn = job.wakeSleep; job.wakeSleep = null; try { fn(); } catch (e) {} }
    if (job.wakeStep) { var fn2 = job.wakeStep; job.wakeStep = null; try { fn2(); } catch (e) {} }
  }

  function cancelVerifyJob(job) {
    if (!job || job.done) return Promise.resolve();
    job.cancelled = true;
    job.done = true;
    wakeVerifyWaiters(job);
    if (verifyJob === job) verifyJob = null;
    return closeVerifyWindow(job);
  }

  function verifySleep(job, ms) {
    return new Promise(function (resolve) {
      if (!job || job.done || job.cancelled || ms <= 0) { resolve(); return; }
      var done = function () {
        clearTimeout(t);
        if (job.wakeSleep === done) job.wakeSleep = null;
        resolve();
      };
      var t = setTimeout(done, ms);
      job.wakeSleep = done;
    });
  }

  function openNormalVerifyWindow(openUrl) {
    return new Promise(function (resolve) {
      if (!chrome.windows || !chrome.windows.create) {
        resolve({ tab: null, windowId: null, err: 'Trình duyệt không hỗ trợ mở cửa sổ kiểm tra.' });
        return;
      }
      chrome.windows.create({
        url: openUrl,
        incognito: false,
        type: 'popup',
        width: 960,
        height: 760,
        focused: false
      }, function (win) {
        var lastErr = chrome.runtime.lastError;
        if (lastErr || !win || !win.tabs || !win.tabs[0]) {
          resolve({ tab: null, windowId: null, err: (lastErr && lastErr.message) || 'Không mở được cửa sổ kiểm tra.' });
          return;
        }
        resolve({ tab: win.tabs[0], windowId: win.id || null, err: null });
      });
    });
  }

  function inspectSingleUrl(job, openUrl, mode, isMock) {
    return new Promise(function (resolve) {
      if (!job || job.done || job.cancelled) {
        resolve({ ok: false, cancelled: true });
        return;
      }
      var settled = false;
      var stepTimer = null;
      var finish = function (result) {
        if (settled) return;
        settled = true;
        clearTimeout(stepTimer);
        job.wakeStep = null;
        job.onTabComplete = null;
        job.onWindowClosed = null;
        closeVerifyWindow(job).then(function () { resolve(result); });
      };

      var fast = !!(isMock && job.options && job.options.fastVerify);
      var perLinkTimeout = typeof (job.options && job.options.perLinkTimeoutMs) === 'number'
        ? Math.max(2000, Math.min(job.options.perLinkTimeoutMs, 60000))
        : (fast ? 8000 : 24000);

      job.wakeStep = function () { finish({ ok: false, cancelled: true }); };
      stepTimer = setTimeout(function () {
        finish({ ok: true, status: 'unavailable', finalUrl: openUrl, note: 'Quá thời gian tải trang bài viết trên Facebook' });
      }, perLinkTimeout);

      openNormalVerifyWindow(openUrl).then(function (opened) {
        if (settled || job.done || job.cancelled) {
          if (opened.windowId && chrome.windows) {
            chrome.windows.remove(opened.windowId, function () { void chrome.runtime.lastError; });
          }
          finish({ ok: false, cancelled: true });
          return;
        }
        if (!opened.tab || !opened.tab.id) {
          finish({ ok: true, status: 'unavailable', finalUrl: openUrl, note: opened.err || 'Không mở được cửa sổ kiểm tra' });
          return;
        }

        job.activeTabId = opened.tab.id;
        job.activeWindowId = opened.windowId;
        var injected = false;

        job.onWindowClosed = function () {
          finish({ ok: true, status: 'unavailable', finalUrl: openUrl, note: 'Cửa sổ kiểm tra đã bị đóng giữa chừng' });
        };

        var runInject = function () {
          if (settled || injected || job.done || job.cancelled || !job.activeTabId) return;
          injected = true;
          chrome.tabs.get(job.activeTabId, function (tab) {
            if (settled || job.done || job.cancelled) return;
            if (chrome.runtime.lastError || !tab) {
              finish({ ok: true, status: 'unavailable', finalUrl: openUrl, note: 'Không truy cập được tab bài viết' });
              return;
            }
            var urlNow = tab.url || openUrl;
            if (!isMock) {
              var redir = classifyRedirectedFacebookUrl(urlNow, false);
              if (redir) {
                if (redir.code === 'INVALID_POST_URL') {
                  finish({ ok: true, status: 'invalid_link', finalUrl: urlNow, note: 'Link chuyển hướng không phải một bài viết cụ thể' });
                } else {
                  finish({ ok: true, status: 'unavailable', finalUrl: urlNow, note: 'Facebook yêu cầu đăng nhập hoặc bài viết không xem được' });
                }
                return;
              }
            }
            chrome.scripting.executeScript({
              target: { tabId: tab.id },
              files: ['fb-verify.js']
            }, function () {
              if (settled || job.done || job.cancelled) return;
              if (chrome.runtime.lastError) {
                var em = chrome.runtime.lastError.message || '';
                finish({
                  ok: true,
                  status: /cannot access|permission/i.test(em) ? 'invalid_link' : 'unavailable',
                  finalUrl: urlNow,
                  note: /cannot access|permission/i.test(em)
                    ? 'Link chuyển hướng ra ngoài Facebook'
                    : ('Không đọc được trang bài viết: ' + em)
                });
                return;
              }
              chrome.tabs.sendMessage(tab.id, {
                type: 'RUN_FB_VERIFY',
                mode: mode,
                isMock: isMock,
                fast: fast
              }, function (res) {
                if (settled || job.done || job.cancelled) return;
                if (chrome.runtime.lastError || !res) {
                  finish({ ok: true, status: 'unavailable', finalUrl: urlNow, note: 'Trang bài viết đóng hoặc chuyển hướng bất ngờ khi đang đọc' });
                  return;
                }
                finish(res);
              });
            });
          });
        };

        job.onTabComplete = function () {
          setTimeout(runInject, fast ? 30 : 300);
        };

        if (opened.tab.status === 'complete') {
          setTimeout(runInject, fast ? 30 : 300);
        }
      });
    });
  }

  async function runVerifyBatch(job) {
    try {
      sendToWeb(job, {
        type: 'VERIFY_PROGRESS',
        stage: 'reading_original',
        current: 0,
        total: job.items.length
      });

      var origRes = await inspectSingleUrl(job, job.origCheck.openUrl, 'original', job.origCheck.isMock);
      if (job.done || job.cancelled || !origRes || origRes.cancelled) {
        if (!job.done) {
          job.done = true;
          if (verifyJob === job) verifyJob = null;
          sendToWeb(job, { type: 'VERIFY_DONE', ok: true, cancelled: true });
        }
        return;
      }

      if (origRes.status !== 'ok') {
        job.done = true;
        if (verifyJob === job) verifyJob = null;
        sendToWeb(job, {
          type: 'VERIFY_DONE',
          ok: false,
          code: origRes.status === 'invalid_link' ? 'INVALID_POST_URL' : 'POST_UNAVAILABLE',
          note: origRes.note || 'Không đọc được bài viết gốc'
        });
        return;
      }

      sendToWeb(job, {
        type: 'VERIFY_ORIGINAL_INFO',
        origInfo: {
          finalUrl: origRes.finalUrl || job.origCheck.openUrl,
          canonicalUrl: origRes.canonicalUrl || origRes.finalUrl || job.origCheck.openUrl,
          postIds: origRes.ownPostIds || [],
          authorKeys: origRes.authorKeys || [],
          authorName: origRes.authorName || '',
          authorUrl: origRes.authorUrl || ''
        }
      });

      var fast = !!(job.options && job.options.fastVerify);
      for (var i = 0; i < job.items.length; i++) {
        if (job.done || job.cancelled) break;
        var item = job.items[i];

        // Nghỉ ngẫu nhiên giữa các link để tránh quét dồn dập (trừ bước đầu tiên)
        if (i > 0) {
          var gapMs = (item.isMock && fast) ? 25 : (1500 + Math.floor(Math.random() * 1700));
          await verifySleep(job, gapMs);
          if (job.done || job.cancelled) break;
        }

        sendToWeb(job, {
          type: 'VERIFY_PROGRESS',
          stage: 'verifying',
          current: i + 1,
          total: job.items.length,
          currentId: item.id
        });

        var res = await inspectSingleUrl(job, item.openUrl, 'share', item.isMock);
        if (job.done || job.cancelled || !res || res.cancelled) break;

        sendToWeb(job, {
          type: 'VERIFY_ITEM_RESULT',
          id: item.id,
          current: i + 1,
          total: job.items.length,
          data: res
        });
      }

      if (!job.done) {
        job.done = true;
        if (verifyJob === job) verifyJob = null;
        await closeVerifyWindow(job);
        sendToWeb(job, { type: 'VERIFY_DONE', ok: true, cancelled: !!job.cancelled });
      }
    } catch (err) {
      if (!job.done) {
        job.done = true;
        if (verifyJob === job) verifyJob = null;
        await closeVerifyWindow(job);
        sendToWeb(job, {
          type: 'VERIFY_DONE',
          ok: false,
          code: 'VERIFY_ERROR',
          note: String((err && err.message) || err)
        });
      }
    }
  }

  chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
    if (verifyJob && !verifyJob.done) {
      if (tabId === verifyJob.webTabId && changeInfo.status === 'loading') {
        cancelVerifyJob(verifyJob);
      } else if (tabId === verifyJob.activeTabId && changeInfo.status === 'complete' && verifyJob.onTabComplete) {
        verifyJob.onTabComplete();
      }
    }
    if (currentJob && !currentJob.done && tabId === currentJob.webTabId && changeInfo.status === 'loading') {
      var orphan = currentJob;
      orphan.done = true;
      clearJobTimers(orphan);
      currentJob = null;
      closeFbWindow(orphan);
      return;
    }
    if (!currentJob || currentJob.done || tabId !== currentJob.fbTabId) return;
    var urlNow = changeInfo.url || (tab && tab.url) || '';
    var redir = classifyRedirectedFacebookUrl(urlNow, currentJob.isMock);
    if (redir) {
      finishJobWithError(currentJob, redir.code, { subreason: redir.subreason || '' });
      return;
    }
    if (changeInfo.status === 'complete') {
      tryInjectScanner(currentJob);
    }
  });

  chrome.tabs.onRemoved.addListener(function (tabId) {
    if (verifyJob && !verifyJob.done) {
      if (tabId === verifyJob.webTabId) {
        cancelVerifyJob(verifyJob);
      } else if (tabId === verifyJob.activeTabId && verifyJob.onWindowClosed) {
        verifyJob.activeTabId = null;
        verifyJob.onWindowClosed();
      }
    }
    if (!currentJob || currentJob.done) return;
    if (tabId === currentJob.webTabId) {
      var orphan = currentJob;
      orphan.done = true;
      clearJobTimers(orphan);
      currentJob = null;
      closeFbWindow(orphan);
      return;
    }
    if (tabId === currentJob.fbTabId) {
      var job = currentJob;
      job.done = true;
      clearJobTimers(job);
      currentJob = null;
      closeFbWindow(job).then(function () {
        sendToWeb(job, { type: 'SCAN_TAB_CLOSED' });
      });
    }
  });

  if (chrome.windows && chrome.windows.onRemoved) {
    chrome.windows.onRemoved.addListener(function (windowId) {
      if (verifyJob && !verifyJob.done && windowId === verifyJob.activeWindowId) {
        verifyJob.activeWindowId = null;
        verifyJob.activeTabId = null;
        if (verifyJob.onWindowClosed) verifyJob.onWindowClosed();
      }
      if (!currentJob || currentJob.done || windowId !== currentJob.fbWindowId) return;
      var job = currentJob;
      job.done = true;
      job.fbWindowId = null;
      job.fbTabId = null;
      clearJobTimers(job);
      currentJob = null;
      sendToWeb(job, { type: 'SCAN_TAB_CLOSED' });
    });
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg || typeof msg.type !== 'string') return false;

    // Bản tin từ fb-scan.js chạy trong cửa sổ ẩn danh do tiện ích vừa mở
    if (msg.type === 'FB_SCAN_PROGRESS' || msg.type === 'FB_SCAN_DONE') {
      if (!currentJob || currentJob.done || !sender.tab || sender.tab.id !== currentJob.fbTabId) {
        sendResponse({ ok: false });
        return false;
      }
      if (msg.type === 'FB_SCAN_PROGRESS') {
        currentJob.stage = msg.stage || currentJob.stage;
        currentJob.seenCount = typeof msg.seenCount === 'number' ? msg.seenCount : currentJob.seenCount;
        sendToWeb(currentJob, {
          type: 'SCAN_PROGRESS',
          stage: currentJob.stage,
          seenCount: currentJob.seenCount,
          fbCount: msg.fbCount || '',
          hidden: !!msg.hidden
        });
        sendResponse({ ok: true });
        return false;
      }
      if (msg.ok) {
        finishJobWithSuccess(currentJob, {
          tsv: msg.tsv,
          count: msg.count,
          fbCount: msg.fbCount || '',
          elapsedMs: msg.elapsedMs || 0,
          strategy: msg.strategy || ''
        });
      } else {
        finishJobWithError(currentJob, msg.code || 'UNRECOGNIZED_UI', {
          subreason: msg.subreason || '',
          fbCount: msg.fbCount || ''
        });
      }
      sendResponse({ ok: true });
      return false;
    }

    // Bản tin điều khiển từ trang Điểm danh share qua bridge.js
    if (!isAllowedWebSender(sender, msg)) {
      sendResponse({
        ok: false,
        code: 'FORBIDDEN_ORIGIN',
        message: 'Từ chối: trang này không được phép gửi lệnh cho tiện ích Điểm danh share.'
      });
      return false;
    }

    if (msg.type === 'PING') {
      checkIncognitoAllowed().then(function (allowed) {
        sendResponse({
          ok: true,
          version: chrome.runtime.getManifest().version || '1.2.0',
          incognitoAllowed: allowed,
          busy: !!((currentJob && !currentJob.done) || (verifyJob && !verifyJob.done))
        });
      });
      return true;
    }

    if (msg.type === 'CANCEL_VERIFY_LINKS') {
      if (!verifyJob || verifyJob.done) {
        sendResponse({ ok: true, cancelled: true });
        return false;
      }
      var vj = verifyJob;
      cancelVerifyJob(vj).then(function () {
        sendToWeb(vj, { type: 'VERIFY_DONE', ok: true, cancelled: true });
        sendResponse({ ok: true, cancelled: true });
      });
      return true;
    }

    if (msg.type === 'START_VERIFY_LINKS') {
      if ((currentJob && !currentJob.done) || (verifyJob && !verifyJob.done && verifyJob.webTabId !== sender.tab.id)) {
        sendResponse({
          ok: false,
          code: 'BUSY',
          message: 'Tiện ích đang bận kiểm tra ở một tab khác. Hãy chờ xong hoặc bấm Huỷ trước.'
        });
        return false;
      }
      if (verifyJob && !verifyJob.done) {
        cancelVerifyJob(verifyJob);
      }

      var origCheck = validatePostUrl(msg.origUrl, sender.url);
      if (!origCheck.ok) {
        sendResponse({ ok: false, code: origCheck.code, subreason: origCheck.subreason || '' });
        return false;
      }

      var rawItems = Array.isArray(msg.items) ? msg.items : [];
      var validItems = [];
      for (var vi = 0; vi < rawItems.length; vi++) {
        var ri = rawItems[vi];
        if (!ri || !ri.id || !ri.url) continue;
        var itemCheck = validatePostUrl(ri.url, sender.url);
        if (itemCheck.ok) {
          validItems.push({ id: String(ri.id), openUrl: itemCheck.openUrl, isMock: !!itemCheck.isMock });
        }
      }

      var vJob = {
        jobId: 'verify-' + (++jobSeq) + '-' + Date.now(),
        webTabId: sender.tab.id,
        origCheck: origCheck,
        items: validItems,
        options: msg.options && typeof msg.options === 'object' ? msg.options : {},
        activeTabId: null,
        activeWindowId: null,
        wakeSleep: null,
        wakeStep: null,
        onTabComplete: null,
        onWindowClosed: null,
        cancelled: false,
        done: false
      };
      verifyJob = vJob;
      sendResponse({ ok: true, jobId: vJob.jobId, total: validItems.length });
      runVerifyBatch(vJob);
      return false;
    }

    if (msg.type === 'CANCEL_SCAN') {
      if (!currentJob || currentJob.done) {
        sendResponse({ ok: true, cancelled: true });
        return false;
      }
      var cancelledJob = currentJob;
      cancelledJob.done = true;
      clearJobTimers(cancelledJob);
      currentJob = null;
      closeFbWindow(cancelledJob).then(function () {
        sendResponse({ ok: true, cancelled: true });
      });
      return true;
    }

    if (msg.type === 'START_SCAN') {
      checkIncognitoAllowed().then(function (allowed) {
        if (!allowed) {
          sendResponse({
            ok: false,
            code: 'INCOGNITO_NOT_ALLOWED'
          });
          return;
        }

        if (currentJob && !currentJob.done) {
          if (currentJob.webTabId !== sender.tab.id) {
            sendResponse({
              ok: false,
              code: 'BUSY',
              message: 'Tiện ích đang quét một bài viết khác. Hãy chờ xong hoặc bấm Huỷ ở tab đang quét.'
            });
            return;
          }
          var old = currentJob;
          old.done = true;
          clearJobTimers(old);
          currentJob = null;
          closeFbWindow(old);
        }

        var check = validatePostUrl(msg.postUrl, sender.url);
        if (!check.ok) {
          sendResponse({ ok: false, code: check.code, subreason: check.subreason || '' });
          return;
        }

        var opts = msg.options && typeof msg.options === 'object' ? msg.options : {};
        var maxScanMs = typeof opts.timeoutMs === 'number'
          ? Math.max(1200, Math.min(opts.timeoutMs, 30 * 60 * 1000))
          : DEFAULT_SCAN_TIMEOUT_MS;
        var loadWaitMs = Math.min(PAGE_LOAD_TIMEOUT_MS, maxScanMs);

        var job = {
          jobId: 'scan-' + (++jobSeq) + '-' + Date.now(),
          webTabId: sender.tab.id,
          fbTabId: null,
          fbWindowId: null,
          openUrl: check.openUrl,
          displayUrl: check.displayUrl,
          isMock: !!check.isMock,
          options: opts,
          maxScanMs: maxScanMs,
          startedAt: Date.now(),
          stage: 'opening_post',
          seenCount: 0,
          injections: 0,
          loadTimer: null,
          overallTimer: null,
          injectTimer: null,
          done: false
        };
        currentJob = job;

        job.overallTimer = setTimeout(function () {
          finishJobWithError(job, 'TIMEOUT');
        }, maxScanMs + 2000);

        job.loadTimer = setTimeout(function () {
          finishJobWithError(job, 'TIMEOUT');
        }, loadWaitMs);

        openIncognitoScanWindow(job.openUrl).then(function (opened) {
          if (job.done) {
            if (opened.windowId && chrome.windows) {
              chrome.windows.remove(opened.windowId, function () { void chrome.runtime.lastError; });
            } else if (opened.tab && opened.tab.id) {
              chrome.tabs.remove(opened.tab.id, function () { void chrome.runtime.lastError; });
            }
            return;
          }
          if (!opened.tab || !opened.tab.id) {
            finishJobWithError(job, 'INCOGNITO_OPEN_FAILED', { detail: opened.err || '' });
            return;
          }
          job.fbTabId = opened.tab.id;
          job.fbWindowId = opened.windowId;
          sendToWeb(job, { type: 'SCAN_PROGRESS', stage: 'opening_post', seenCount: 0 });
          if (opened.tab.status === 'complete') {
            tryInjectScanner(job);
          }
        });

        sendResponse({ ok: true, jobId: job.jobId, stage: 'opening_post' });
      });
      return true;
    }

    sendResponse({ ok: false, code: 'UNKNOWN_COMMAND' });
    return false;
  });
}

if (typeof module === 'object' && module.exports) {
  module.exports = { isAllowedWebUrl, validatePostUrl, classifyRedirectedFacebookUrl };
}
