/*
 * bridge.js — cầu nối giữa trang Điểm danh share và service worker của tiện ích.
 * Chỉ kích hoạt ở khung chính (top frame) trên đúng đường dẫn của web điểm danh.
 * Tự thay thế cầu nối cũ khi tiện ích vừa được bật quyền ẩn danh hoặc tải lại (không cần F5).
 */
(function () {
  'use strict';

  if (window !== window.top) return;

  function isAllowedLocation(loc) {
    if (!loc) return false;
    var host = (loc.hostname || '').toLowerCase();
    var path = loc.pathname || '/';
    if (loc.protocol === 'https:' && host === 'yazfboy.github.io') {
      return path === '/Tool-check-Share-FB' || path.indexOf('/Tool-check-Share-FB/') === 0;
    }
    if (loc.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1')) {
      return (
        path === '/' ||
        path === '/index.html' ||
        path === '/Tool-check-Share-FB' ||
        path === '/Tool-check-Share-FB/' ||
        path === '/Tool-check-Share-FB/index.html'
      );
    }
    return false;
  }

  function hasAppMarker() {
    var meta = document.querySelector('meta[name="diem-danh-app"]');
    return !!(meta && meta.getAttribute('content') === 'tool-check-share-fb');
  }

  if (!isAllowedLocation(window.location)) return;

  function isContextAlive() {
    try {
      return !!(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
    } catch (e) {
      return false;
    }
  }

  if (!isContextAlive()) return;

  var SUPERSEDE_EVENT = 'diem-danh-ext-bridge-supersede';
  // Phát sự kiện qua DOM (xuyên qua mọi isolated world của content script cũ) để gỡ bỏ cầu nối đã hết hiệu lực.
  try {
    document.dispatchEvent(new CustomEvent(SUPERSEDE_EVENT));
  } catch (e) {}
  if (typeof window.__diemDanhExtBridgeCleanup === 'function') {
    try { window.__diemDanhExtBridgeCleanup(); } catch (e) {}
  }

  var WEB_TO_EXT = 'diem-danh-share:web->ext';
  var EXT_TO_WEB = 'diem-danh-share:ext->web';
  var VERSION = '';
  try {
    VERSION = chrome.runtime.getManifest().version || '1.1.0';
  } catch (e) {
    return;
  }

  var disposed = false;

  function cleanup() {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('message', onWindowMessage);
    document.removeEventListener(SUPERSEDE_EVENT, cleanup);
    try {
      if (isContextAlive() && chrome.runtime.onMessage) {
        chrome.runtime.onMessage.removeListener(onRuntimeMessage);
      }
    } catch (e) {}
  }

  function postToWeb(payload) {
    if (disposed || !isContextAlive()) return;
    window.postMessage(Object.assign({ __channel: EXT_TO_WEB, version: VERSION }, payload), window.location.origin);
  }

  function announceReady() {
    if (disposed || !document.documentElement || !isContextAlive()) return;
    var isGithub = window.location.hostname.toLowerCase() === 'yazfboy.github.io';
    if (!isGithub && document.readyState !== 'loading' && !hasAppMarker()) return;
    document.documentElement.setAttribute('data-diem-danh-ext', VERSION);
    try {
      chrome.runtime.sendMessage({ type: 'PING', appToken: 'tool-check-share-fb' }, function (res) {
        if (disposed || !isContextAlive()) { cleanup(); return; }
        if (chrome.runtime.lastError || !res) {
          postToWeb({ type: 'EXT_READY', incognitoAllowed: false });
          return;
        }
        document.documentElement.setAttribute('data-diem-danh-incognito', res.incognitoAllowed ? '1' : '0');
        postToWeb({ type: 'EXT_READY', incognitoAllowed: !!res.incognitoAllowed });
      });
    } catch (e) {
      if (!isContextAlive()) { cleanup(); return; }
      postToWeb({ type: 'EXT_READY', incognitoAllowed: false });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      if (disposed || !isContextAlive()) { cleanup(); return; }
      if (!hasAppMarker() && window.location.hostname.toLowerCase() !== 'yazfboy.github.io') {
        if (document.documentElement) document.documentElement.removeAttribute('data-diem-danh-ext');
        return;
      }
      announceReady();
    }, { once: true });
    announceReady();
  } else {
    announceReady();
  }

  function onWindowMessage(ev) {
    if (disposed) return;
    if (!isContextAlive()) { cleanup(); return; }
    if (ev.source !== window || !ev.data || ev.data.__channel !== WEB_TO_EXT) return;
    var msg = ev.data;
    var reqId = msg.reqId || '';

    if (!isAllowedLocation(window.location) || !hasAppMarker()) {
      postToWeb({
        type: 'EXT_RESPONSE',
        reqId: reqId,
        ok: false,
        code: 'FORBIDDEN_ORIGIN',
        message: 'Trang này không được phép gửi lệnh cho tiện ích Điểm danh share.'
      });
      return;
    }

    if (msg.type === 'PING') {
      try {
        chrome.runtime.sendMessage({ type: 'PING', appToken: 'tool-check-share-fb' }, function (res) {
          if (disposed || !isContextAlive()) { cleanup(); return; }
          if (chrome.runtime.lastError || !res) {
            postToWeb({ type: 'EXT_RESPONSE', reqId: reqId, ok: false, code: 'EXT_DISCONNECTED' });
            return;
          }
          if (document.documentElement) {
            document.documentElement.setAttribute('data-diem-danh-incognito', res.incognitoAllowed ? '1' : '0');
          }
          postToWeb(Object.assign({ type: 'EXT_RESPONSE', reqId: reqId }, res));
        });
      } catch (e) {
        if (!isContextAlive()) { cleanup(); return; }
        postToWeb({ type: 'EXT_RESPONSE', reqId: reqId, ok: false, code: 'EXT_DISCONNECTED' });
      }
      return;
    }

    if (
      msg.type === 'START_SCAN' ||
      msg.type === 'CANCEL_SCAN' ||
      msg.type === 'START_VERIFY_LINKS' ||
      msg.type === 'CANCEL_VERIFY_LINKS'
    ) {
      try {
        chrome.runtime.sendMessage({
          type: msg.type,
          reqId: reqId,
          postUrl: msg.postUrl || '',
          origUrl: msg.origUrl || '',
          items: Array.isArray(msg.items) ? msg.items : null,
          options: msg.options || null,
          appToken: 'tool-check-share-fb'
        }, function (res) {
          if (disposed || !isContextAlive()) { cleanup(); return; }
          if (chrome.runtime.lastError) {
            postToWeb({
              type: 'EXT_RESPONSE',
              reqId: reqId,
              ok: false,
              code: 'EXT_DISCONNECTED',
              message: chrome.runtime.lastError.message || 'Không liên lạc được với tiện ích.'
            });
            return;
          }
          if (res) postToWeb(Object.assign({ type: 'EXT_RESPONSE', reqId: reqId }, res));
        });
      } catch (e) {
        if (!isContextAlive()) { cleanup(); return; }
        postToWeb({
          type: 'EXT_RESPONSE',
          reqId: reqId,
          ok: false,
          code: 'EXT_DISCONNECTED',
          message: 'Tiện ích vừa được tải lại. Hãy bấm Check lại.'
        });
      }
    }
  }

  function onRuntimeMessage(msg) {
    if (disposed || !isContextAlive() || !msg || !msg.__fromExtBg) return;
    if (!hasAppMarker()) return;
    postToWeb(msg);
  }

  document.addEventListener(SUPERSEDE_EVENT, cleanup);
  window.addEventListener('message', onWindowMessage);
  chrome.runtime.onMessage.addListener(onRuntimeMessage);

  window.__diemDanhExtBridgeCleanup = cleanup;
})();
