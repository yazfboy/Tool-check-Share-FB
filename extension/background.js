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
    if (u.pathname === '/test/mock-facebook.html' || u.pathname.indexOf('/shares/') === 0) {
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

  chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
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
          version: chrome.runtime.getManifest().version || '1.1.0',
          incognitoAllowed: allowed,
          busy: !!(currentJob && !currentJob.done)
        });
      });
      return true;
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
