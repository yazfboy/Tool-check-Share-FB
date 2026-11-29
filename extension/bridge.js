/*
 * bridge.js — cầu nối giữa trang Điểm danh share và service worker của tiện ích.
 * Chỉ kích hoạt ở khung chính (top frame) trên đúng đường dẫn của web điểm danh.
 */
(function () {
  'use strict';

  if (window !== window.top) return;
  if (window.__diemDanhExtBridgeActive) return;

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
  window.__diemDanhExtBridgeActive = true;

  var WEB_TO_EXT = 'diem-danh-share:web->ext';
  var EXT_TO_WEB = 'diem-danh-share:ext->web';
  var VERSION = '';
  try {
    VERSION = chrome.runtime.getManifest().version || '1.0.0';
  } catch (e) {
    return;
  }

  function postToWeb(payload) {
    window.postMessage(Object.assign({ __channel: EXT_TO_WEB, version: VERSION }, payload), window.location.origin);
  }

  function markReady() {
    if (!document.documentElement) return;
    // Trên localhost, chỉ gắn dấu hiệu sẵn sàng khi đúng trang Điểm danh (có thẻ meta nhận diện).
    var isGithub = window.location.hostname.toLowerCase() === 'yazfboy.github.io';
    if (!isGithub && document.readyState !== 'loading' && !hasAppMarker()) return;
    document.documentElement.setAttribute('data-diem-danh-ext', VERSION);
    postToWeb({ type: 'EXT_READY' });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      if (!hasAppMarker() && window.location.hostname.toLowerCase() !== 'yazfboy.github.io') {
        if (document.documentElement) document.documentElement.removeAttribute('data-diem-danh-ext');
        return;
      }
      markReady();
    }, { once: true });
    markReady();
  } else {
    markReady();
  }

  window.addEventListener('message', function (ev) {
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
          if (chrome.runtime.lastError || !res) {
            postToWeb({ type: 'EXT_RESPONSE', reqId: reqId, ok: false, code: 'EXT_DISCONNECTED' });
            return;
          }
          postToWeb(Object.assign({ type: 'EXT_RESPONSE', reqId: reqId }, res));
        });
      } catch (e) {
        postToWeb({ type: 'EXT_RESPONSE', reqId: reqId, ok: false, code: 'EXT_DISCONNECTED' });
      }
      return;
    }

    if (msg.type === 'START_SCAN' || msg.type === 'CANCEL_SCAN') {
      try {
        chrome.runtime.sendMessage({
          type: msg.type,
          reqId: reqId,
          postUrl: msg.postUrl || '',
          options: msg.options || null,
          appToken: 'tool-check-share-fb'
        }, function (res) {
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
        postToWeb({
          type: 'EXT_RESPONSE',
          reqId: reqId,
          ok: false,
          code: 'EXT_DISCONNECTED',
          message: 'Tiện ích vừa được tải lại. Hãy tải lại trang web (F5) rồi bấm Check.'
        });
      }
    }
  });

  chrome.runtime.onMessage.addListener(function (msg) {
    if (!msg || !msg.__fromExtBg) return;
    if (!hasAppMarker()) return;
    postToWeb(msg);
  });
})();
