/* Chuyển đổi tab trình duyệt (Chrome / Edge / Cốc Cốc) và nút copy địa chỉ trang tiện ích. */
(function () {
  'use strict';

  const btns = Array.from(document.querySelectorAll('[data-browser-btn]'));
  const panels = Array.from(document.querySelectorAll('[data-browser-panel]'));

  function detectDefaultBrowser() {
    const ua = navigator.userAgent || '';
    if (/coc_coc_browser|coccoc/i.test(ua)) return 'coccoc';
    if (/\bEdg\//i.test(ua)) return 'edge';
    return 'chrome';
  }

  function selectBrowser(id) {
    btns.forEach((b) => {
      b.setAttribute('aria-pressed', b.getAttribute('data-browser-btn') === id ? 'true' : 'false');
    });
    panels.forEach((p) => {
      p.hidden = p.getAttribute('data-browser-panel') !== id;
    });
  }

  btns.forEach((b) => {
    b.addEventListener('click', () => selectBrowser(b.getAttribute('data-browser-btn')));
  });

  document.querySelectorAll('[data-copy-url]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const url = btn.getAttribute('data-copy-url') || '';
      const msgEl = btn.parentElement.querySelector('.copy-badge');
      let ok = false;
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(url);
          ok = true;
        }
      } catch (e) { ok = false; }
      if (!ok) {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.top = '-999px';
        document.body.appendChild(ta);
        ta.select();
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        ta.remove();
      }
      if (msgEl) {
        msgEl.textContent = ok ? 'Đã copy! Mở tab mới, nhấn Ctrl+V rồi Enter.' : 'Hãy bôi đen dòng chữ bên trái rồi nhấn Ctrl+C.';
      }
    });
  });

  selectBrowser(detectDefaultBrowser());
})();
