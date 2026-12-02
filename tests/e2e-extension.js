// Kiểm thử đầu-cuối Phase 4 (cập nhật) trên trình duyệt thật (Chrome, Edge, Cốc Cốc nếu có):
// - Chế độ chính "Kiểm link share hội viên nộp" (KHÔNG cần bật ẩn danh):
//   * AC1 & AC2: 10 dòng nộp đủ mọi ca (Hợp lệ, link rút gọn redirect, Không phải share bài này, Không phải của hội viên này, Không mở được, Link lỗi).
//   * AC3: Nộp nhiều link (sai + đúng) chỉ tính 1 lần trong X; hội viên không nộp -> Chưa nộp link; người ngoài DS -> hiện riêng.
//   * AC4: Chạy 30 link liên tục không treo; Huỷ giữa chừng đóng ngay cửa sổ đang mở và giữ nguyên kết quả đã kiểm; không để lại tab/cửa sổ nào.
// - AC-Reg: Chế độ cũ "Quét khung lượt chia sẻ" (ẩn danh) và dán tay danh sách người share vẫn hoạt động đầy đủ; chặn trang lạ; hướng dẫn cài + .zip.
//
// Chạy: node tests/e2e-extension.js
'use strict';

const { spawn } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
const MOCK_DIR = path.join(ROOT, 'bookmarklet');
const LOCAL = process.env.LOCALAPPDATA || '';

const BROWSERS = [
  ['Chrome', [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', path.join(LOCAL, 'Google/Chrome/Application/chrome.exe')]],
  ['Edge', [process.env.EDGE_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe']],
  ['Cốc Cốc', [process.env.COCCOC_PATH, path.join(LOCAL, 'CocCoc/Browser/Application/browser.exe'),
    'C:/Program Files/CocCoc/Browser/Application/browser.exe', 'C:/Program Files (x86)/CocCoc/Browser/Application/browser.exe']],
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.zip': 'application/zip',
};

const STRICT_FB_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "require-trusted-types-for 'script'"
].join('; ');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function buildCaseHtml(caseName) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Mock FB - ${caseName}</title>
  <script src="/test/case-script.js?case=${encodeURIComponent(caseName)}"></script></head><body><div id="root"></div></body></html>`;
}

function buildCaseScript(caseName) {
  return `(function(){
    window.addEventListener('DOMContentLoaded', function() {
      var root = document.getElementById('root');
      var SVGNS = 'http://www.w3.org/2000/svg';
      function el(tag, attrs, text) {
        var n = (tag === 'svg' || tag === 'circle') ? document.createElementNS(SVGNS, tag) : document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function(k){ n.setAttribute(k, attrs[k]); });
        if (text) n.textContent = text;
        return n;
      }
      function av() {
        var s = el('svg', { role: 'img', width: '40', height: '40', viewBox: '0 0 40 40' });
        s.appendChild(el('circle', { cx: '20', cy: '20', r: '20', fill: '#4a2c8f' }));
        return s;
      }
      var c = ${JSON.stringify(caseName)};
      if (c === 'incognito_loggedin') {
        var nav = el('div', { role: 'navigation' });
        nav.appendChild(el('div', { 'aria-label': 'Your profile' }, 'Profile'));
        root.appendChild(nav);
        var m = el('div', { role: 'main' });
        m.appendChild(el('span', { role: 'button', tabindex: '0' }, '15 lượt chia sẻ'));
        root.appendChild(m);
      } else if (c === 'guest_login_and_comments') {
        // Mô phỏng đúng Facebook ở chế độ khách ẩn danh:
        // 1. Có thanh login trên đầu + hộp thoại đòi login có nút Close che bài viết
        var hdrForm = el('form', { action: '/login/' });
        hdrForm.appendChild(el('input', { name: 'pass', type: 'password' }));
        root.appendChild(hdrForm);

        var loginDlg = el('div', { role: 'dialog', 'aria-label': 'See more on Facebook' });
        loginDlg.appendChild(el('input', { name: 'pass', type: 'password' }));
        var closeBtn = el('div', { role: 'button', 'aria-label': 'Close', tabindex: '0' }, '✕');
        closeBtn.addEventListener('click', function() { loginDlg.remove(); });
        loginDlg.appendChild(closeBtn);
        root.appendChild(loginDlg);

        // 2. Bên dưới là bài viết có nút "5 shares"
        var postDlg = el('div', { role: 'dialog' });
        postDlg.appendChild(el('h2', null, "Mono's post"));
        var shareCountBtn = el('div', { role: 'button', tabindex: '0' }, '5 shares');
        postDlg.appendChild(shareCountBtn);
        root.appendChild(postDlg);

        shareCountBtn.addEventListener('click', function() {
          // Chỉ mở khung chia sẻ nếu hộp thoại login đã được đóng
          if (document.body.contains(loginDlg)) return;
          var sDlg = el('div', { role: 'dialog' });
          sDlg.appendChild(el('h2', null, 'People who shared this'));
          var list = el('div', { class: 'xlist' });
          // Người share thật 1 (kèm 2 bình luận role="article" KHÔNG có aria-label nhưng có ?comment_id=)
          [
            ['Unofficial MONO', 'https://www.facebook.com/unofficialmono?__cft__[0]=AZ1'],
            ['Lò Thị Trang', 'https://www.facebook.com/cao.trang.1460693?__cft__[0]=AZ2']
          ].forEach(function(pair, idx) {
            var card = el('div', { class: 'xcard xitem' });
            var a1 = el('a', { href: pair[1], 'aria-label': pair[0] }); a1.appendChild(av());
            var pname = el('div', { 'data-ad-rendering-role': 'profile_name' });
            var h3 = el('h3'); h3.appendChild(el('a', { href: pair[1] }, pair[0]));
            pname.appendChild(h3);
            card.append(a1, pname);
            if (idx === 0) {
              ['nguoi.binh.luan.1', 'nguoi.binh.luan.2'].forEach(function(cu) {
                var cmt = el('div', { role: 'article' });
                var ca = el('a', { href: 'https://www.facebook.com/' + cu + '?comment_id=Y29tbWVudDox' });
                ca.appendChild(av());
                var cn = el('a', { href: 'https://www.facebook.com/' + cu + '?comment_id=Y29tbWVudDox' }, 'Commenter ' + cu);
                cmt.append(ca, cn);
                card.appendChild(cmt);
              });
            }
            list.appendChild(card);
          });
          sDlg.appendChild(list);
          root.appendChild(sDlg);
        });
      } else if (c === 'unavailable') {
        var m2 = el('div', { role: 'main' });
        m2.appendChild(el('h2', null, 'Bạn hiện không xem được nội dung này'));
        root.appendChild(m2);
      } else if (c === 'hard_login_wall') {
        var m2b = el('div', { role: 'main' });
        m2b.appendChild(el('h2', null, 'Bạn phải đăng nhập để tiếp tục'));
        root.appendChild(m2b);
      } else if (c === 'noshares') {
        var m3 = el('div', { role: 'main' });
        m3.appendChild(el('div', { 'data-ad-preview': 'message' }, 'Bài đăng mới chưa có ai chia sẻ.'));
        var ufi = el('div');
        ufi.appendChild(el('div', { role: 'button' }, 'Thích'));
        ufi.appendChild(el('div', { role: 'button' }, 'Bình luận'));
        ufi.appendChild(el('div', { role: 'button' }, 'Chia sẻ'));
        m3.append(ufi);
        root.appendChild(m3);
      } else if (c === 'nodialog') {
        var m4 = el('div', { role: 'main' });
        m4.appendChild(el('div', { 'data-ad-preview': 'message' }, 'Bài bấm không mở khung.'));
        m4.appendChild(el('span', { role: 'button', tabindex: '0' }, '12 lượt chia sẻ'));
        root.appendChild(m4);
      } else if (c === 'changedui') {
        var dlg = el('div', { role: 'dialog', 'aria-label': 'Những người đã chia sẻ nội dung này' });
        for (var i = 0; i < 4; i++) {
          dlg.appendChild(el('div', { class: 'mystery-card' }, 'Giao diện lạ #' + i));
        }
        root.appendChild(dlg);
      } else if (c === 'hang') {
        var mh = el('div', { role: 'main' });
        mh.appendChild(el('div', { role: 'progressbar', 'aria-label': 'Đang tải…' }, 'Đang tải mãi mãi…'));
        root.appendChild(mh);
      }
    });
  })();`;
}

function escapeAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildMockPostHtml(u) {
  const status = u.searchParams.get('status') || 'ok';
  const postId = u.searchParams.get('postId') || '1001';
  const authorName = u.searchParams.get('authorName') || 'Nguyễn An';
  const authorKeys = (u.searchParams.get('authorKeys') || 'u:an.nguyen').split(',').filter(Boolean);
  let authorUrl = u.searchParams.get('authorUrl') || '';
  let authorId = '';
  for (const k of authorKeys) {
    if (k.startsWith('id:')) authorId = k.slice(3);
    else if (k.startsWith('u:') && !authorUrl) authorUrl = 'https://www.facebook.com/' + k.slice(2);
  }
  if (!authorUrl && authorId) authorUrl = 'https://www.facebook.com/profile.php?id=' + authorId;
  const sharedIds = u.searchParams.get('sharedIds') || '';
  const ownIds = u.searchParams.get('ownIds') || ('mock:' + postId);
  const embedded = (u.searchParams.get('embedded') === '1' || !!sharedIds) ? '1' : '0';
  const note = u.searchParams.get('note') || '';
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Mock Post ${escapeAttr(postId)}</title></head>` +
    `<body><div data-mock-post="1" data-mock-status="${escapeAttr(status)}" data-mock-note="${escapeAttr(note)}" ` +
    `data-author-name="${escapeAttr(authorName)}" data-author-url="${escapeAttr(authorUrl)}" data-author-id="${escapeAttr(authorId)}" ` +
    `data-own-post-ids="${escapeAttr(ownIds)}" data-shared-post-ids="${escapeAttr(sharedIds)}" data-has-share="${embedded}">` +
    `Mock Post ${escapeAttr(postId)}</div></body></html>`;
}

function startLocalServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      const p = decodeURIComponent(u.pathname);

      if (p === '/evil.html') {
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        return res.end('<!doctype html><html><body><h1>Trang lạ</h1></body></html>');
      }
      if (p === '/normal-session.html') {
        res.writeHead(200, {
          'Content-Type': MIME['.html'],
          'Set-Cookie': 'normal_fb_mock_session=keep_alive_123; Path=/; SameSite=Lax'
        });
        return res.end('<!doctype html><html><body><p>Normal session marker</p></body></html>');
      }
      if (p === '/mock-share/redirect') {
        const target = u.searchParams.get('to') || '/mock-post?postId=redir';
        res.writeHead(302, { Location: target, 'Cache-Control': 'no-store' });
        return res.end();
      }
      if (p === '/mock-post' || p.startsWith('/mock-share/')) {
        const delayMs = Math.min(3000, Math.max(0, parseInt(u.searchParams.get('delay') || '0', 10) || 0));
        const send = () => {
          res.writeHead(200, { 'Content-Type': MIME['.html'], 'Content-Security-Policy': STRICT_FB_CSP, 'Cache-Control': 'no-store' });
          res.end(buildMockPostHtml(u));
        };
        if (delayMs > 0) setTimeout(send, delayMs);
        else send();
        return;
      }
      if (p === '/test/case-script.js') {
        res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' });
        return res.end(buildCaseScript(u.searchParams.get('case') || ''));
      }
      if (p === '/test/mock-facebook.html' && u.searchParams.has('case')) {
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Content-Security-Policy': STRICT_FB_CSP, 'Cache-Control': 'no-store' });
        return res.end(buildCaseHtml(u.searchParams.get('case')));
      }
      if (p === '/test/mock-facebook.html' || p.startsWith('/shares/') || p.startsWith('/test/mock-facebook.')) {
        const mockRel = p.startsWith('/shares/') ? '/test/mock-facebook.html' : p;
        const fpath = path.normalize(path.join(MOCK_DIR, mockRel));
        if (!fpath.startsWith(MOCK_DIR + path.sep) || !fs.existsSync(fpath)) { res.writeHead(404); return res.end(); }
        const headers = { 'Content-Type': MIME[path.extname(fpath)] || 'application/octet-stream', 'Cache-Control': 'no-store' };
        if (mockRel.endsWith('.html')) headers['Content-Security-Policy'] = STRICT_FB_CSP;
        res.writeHead(200, headers);
        return res.end(fs.readFileSync(fpath));
      }

      const rel = p === '/' ? '/index.html' : p;
      const full = path.normalize(path.join(ROOT, rel));
      if (!full.startsWith(ROOT + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        return res.end('Not found');
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(fs.readFileSync(full));
    });
    srv.listen(0, '127.0.0.1', () => resolve({ server: srv, port: srv.address().port }));
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.rej(new Error(p.method + ': ' + msg.error.message)); else p.res(msg.result);
      } else {
        for (const fn of this.listeners.get(msg.method) || []) fn(msg.params, msg.sessionId);
      }
    };
  }
  static open(url) {
    return new Promise((res, rej) => {
      const ws = new WebSocket(url);
      ws.onopen = () => res(new CDP(ws));
      ws.onerror = () => rej(new Error('Không kết nối được CDP: ' + url));
    });
  }
  send(method, params, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params: params || {}, sessionId }));
    return new Promise((res, rej) => this.pending.set(id, { res, rej, method }));
  }
  on(method, fn) { if (!this.listeners.has(method)) this.listeners.set(method, []); this.listeners.get(method).push(fn); }
  waitFor(method, pred, ms) {
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('Hết giờ chờ ' + method)), ms || 15000);
      this.on(method, (p, sid) => { if (!pred || pred(p, sid)) { clearTimeout(t); res(p); } });
    });
  }
}

async function launchBrowser(exe, profileDir, extOpts) {
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  try { fs.rmSync(portFile, { force: true }); } catch (e) {}
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    '--user-data-dir=' + profileDir,
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,960',
  ];
  if (extOpts && extOpts.path) {
    args.push('--enable-unsafe-extension-debugging');
  } else {
    args.push('--disable-extensions');
  }
  args.push('about:blank');

  const proc = spawn(exe, args, { stdio: 'ignore' });
  let cdp = null;
  for (let i = 0; i < 150; i++) {
    if (fs.existsSync(portFile)) {
      const [port, wsPath] = fs.readFileSync(portFile, 'utf8').split(/\r?\n/);
      if (port && wsPath) {
        cdp = await CDP.open('ws://127.0.0.1:' + port.trim() + wsPath.trim());
        break;
      }
    }
    await sleep(100);
  }
  if (!cdp) {
    proc.kill();
    throw new Error('Không khởi động được ' + exe);
  }

  let extId = null;
  if (extOpts && extOpts.path) {
    const r = await cdp.send('Extensions.loadUnpacked', {
      path: extOpts.path,
      enableInIncognito: !!extOpts.enableInIncognito
    });
    extId = r && r.id;
    await sleep(400);
  }
  return { proc, cdp, extId };
}

async function quitBrowser(b) {
  if (!b) return;
  const exited = new Promise((r) => b.proc.once('exit', r));
  try { await b.cdp.send('Browser.close'); } catch (e) {}
  await Promise.race([exited, sleep(6000)]);
  try { b.proc.kill(); } catch (e) {}
}

async function openTab(cdp, url, netLog) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sessionId);
  const mine = (sid) => sid === sessionId;
  if (netLog) {
    cdp.on('Network.requestWillBeSent', (p, sid) => { if (mine(sid)) netLog.requests.push(p.request.url); });
    cdp.on('Runtime.exceptionThrown', (p, sid) => {
      if (mine(sid)) netLog.errors.push('exception: ' + ((p.exceptionDetails.exception && p.exceptionDetails.exception.description) || p.exceptionDetails.text));
    });
    cdp.on('Log.entryAdded', (p, sid) => {
      if (mine(sid) && p.entry.level === 'error') netLog.errors.push('log.error: ' + p.entry.text);
    });
  }
  await s('Network.enable'); await s('Runtime.enable'); await s('Log.enable'); await s('Page.enable');
  const loaded = cdp.waitFor('Page.loadEventFired', (_p, sid) => mine(sid), 15000);
  await s('Page.navigate', { url });
  await loaded;
  const ev = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result.value;
  };
  return { targetId, sessionId, s, ev };
}

async function waitCond(fn, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < (ms || 12000)) {
    const val = await fn();
    if (val) return val;
    await sleep(60);
  }
  return null;
}

const READ_STATE = `(() => {
  const txt = (id) => { const n = document.getElementById(id); return n ? n.textContent.replace(/\\s+/g, ' ').trim() : ''; };
  const vis = (id) => { const n = document.getElementById(id); return !!(n && !n.hidden); };
  const subTabs = {};
  document.querySelectorAll('#submit-groups .sub-tab').forEach((b) => {
    subTabs[b.dataset.subGroup] = b.querySelector('.n') ? b.querySelector('.n').textContent.trim() : '';
  });
  return {
    mode: document.getElementById('btn-mode-submit').getAttribute('aria-pressed') === 'true' ? 'submit' : 'scan',
    extState: document.getElementById('ext-pill').getAttribute('data-state'),
    extPill: txt('ext-pill'),
    guideOpen: vis('ext-guide'),
    incogStepsOpen: vis('ext-steps-incognito'),
    guideTitle: txt('ext-guide-title'),
    progressOpen: vis('check-progress'),
    progressText: txt('check-stage'),
    noteOpen: vis('check-note'),
    noteText: txt('check-note'),
    errOpen: vis('check-error'),
    errTitle: txt('check-error-title'),
    errBody: txt('check-error-body'),
    checkDisabled: document.getElementById('btn-check').disabled,
    x: txt('tally-x'),
    y: txt('tally-y'),
    k: txt('tally-k'),
    scan: txt('scan'),
    sharesVal: document.getElementById('shares').value,
    // Trạng thái chế độ kiểm link nộp (submit)
    verifyProgressOpen: vis('verify-progress'),
    verifyStage: txt('verify-stage'),
    verifyNoteOpen: vis('verify-note'),
    verifyNoteText: txt('verify-note'),
    verifyErrOpen: vis('verify-error'),
    verifyErrTitle: txt('verify-error-title'),
    verifyErrBody: txt('verify-error-body'),
    verifyDisabled: document.getElementById('btn-verify').disabled,
    subX: txt('sub-tally-x'),
    subY: txt('sub-tally-y'),
    subTabs,
  };
})()`;

async function inspectIncognitoTargets(cdp, defaultContextId) {
  const { targetInfos } = await cdp.send('Target.getTargets');
  const pages = (targetInfos || []).filter((t) => t.type === 'page');
  const incogPages = pages.filter((t) => t.browserContextId && t.browserContextId !== defaultContextId);
  const mockPages = pages.filter((t) => /\/test\/mock-facebook\.html|\/shares\/|\/mock-post|\/mock-share/.test(t.url));
  return { incogCount: incogPages.length, mockCount: mockPages.length, incogPages, mockPages };
}

function makeOutdatedExtDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diemdanh-old-ext-'));
  fs.cpSync(EXT_DIR, dir, { recursive: true });
  const mfPath = path.join(dir, 'manifest.json');
  const mf = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
  mf.version = '1.1.0';
  fs.writeFileSync(mfPath, JSON.stringify(mf, null, 2));
  return dir;
}

async function runForBrowser(label, exe, baseUrl) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || '' });
  const netLog = { requests: [], errors: [] };

  // --- 1. Máy CHƯA cài extension + kiểm trang hướng dẫn cài có hình bật ẩn danh ---
  const profNoExt = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-noext-'));
  let b1 = null;
  try {
    b1 = await launchBrowser(exe, profNoExt, null);
    const web = await openTab(b1.cdp, baseUrl + '/index.html', netLog);
    const st = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.extState === 'missing' ? u : null;
    }, 4000);
    check('Máy chưa cài extension: tự phát hiện và hiện hướng dẫn cài',
      st && st.guideOpen && /chưa cài tiện ích/i.test(st.extPill));

    const guide = await openTab(b1.cdp, baseUrl + '/huong-dan-cai-dat.html', netLog);
    const guideCheck = await guide.ev(`(() => {
      const ok = ['chrome', 'edge', 'coccoc'].every((id) => {
        document.querySelector('[data-browser-btn="' + id + '"]').click();
        const panel = document.querySelector('[data-browser-panel="' + id + '"]');
        const svgs = panel.querySelectorAll('svg');
        const txt = panel.textContent;
        return !panel.hidden && svgs.length >= 2 && (/ẩn danh|InPrivate/i.test(txt));
      });
      const dlHref = document.querySelector('a[download]').getAttribute('href');
      return { ok, dlHref };
    })()`);
    const zipRes = await fetch(baseUrl + '/' + guideCheck.dlHref);
    const zipSize = (await zipRes.arrayBuffer()).byteLength;
    check('AC-Reg & AC3: Trang hướng dẫn có hình bật ẩn danh cho Chrome, Edge, Cốc Cốc + gói .zip tải được',
      guideCheck.ok && zipRes.status === 200 && zipSize > 5000,
      'zip=' + zipSize + ' byte');
  } finally {
    await quitBrowser(b1);
    try { fs.rmSync(profNoExt, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {}
  }

  // --- 2. Máy cài extension bản cũ v1.1.0 ---
  const oldDir = makeOutdatedExtDir();
  const profOld = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-old-'));
  let b2 = null;
  try {
    b2 = await launchBrowser(exe, profOld, { path: oldDir, enableInIncognito: true });
    const web = await openTab(b2.cdp, baseUrl + '/index.html', netLog);
    const st = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.extState === 'outdated' ? u : null;
    }, 4000);
    check('Phát hiện extension bản cũ (v1.1.0) và nhắc cập nhật lên v1.2.0+',
      st && st.guideOpen && /1\.1\.0/.test(st.extPill));
  } finally {
    await quitBrowser(b2);
    try { fs.rmSync(profOld, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {}
    try { fs.rmSync(oldDir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {}
  }

  // --- 3. Phase 4 (cập nhật) Kiểm link nộp + AC-Reg chế độ quét khung lượt chia sẻ trên v1.2.0 ---
  const profExt = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-v120-'));
  let b3 = null;
  try {
    // Khởi chạy với enableInIncognito = FALSE: chế độ chính "Kiểm link nộp" KHÔNG cần ẩn danh!
    b3 = await launchBrowser(exe, profExt, { path: EXT_DIR, enableInIncognito: false });

    // Đánh dấu cookie & localStorage trên cửa sổ thường
    const normalSessionTab = await openTab(b3.cdp, baseUrl + '/normal-session.html', null);
    await normalSessionTab.ev(`localStorage.setItem('normal_window_marker', 'still_logged_in')`);
    const defaultCtxRes = await b3.cdp.send('Target.getTargets');
    const defaultCtxId = (defaultCtxRes.targetInfos.find((t) => t.targetId === normalSessionTab.targetId) || {}).browserContextId;

    const web = await openTab(b3.cdp, baseUrl + '/index.html', netLog);

    // Chế độ mặc định trên http/https là 'submit' và sẵn sàng ngay dù chưa bật ẩn danh
    const readySubmit = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.mode === 'submit' && u.extState === 'ready' ? u : null;
    }, 4000);
    check('Chế độ Kiểm link share hội viên nộp sẵn sàng ngay (không cần bật ẩn danh)',
      readySubmit && !readySubmit.guideOpen && /1\.2\.0/.test(readySubmit.extPill),
      readySubmit ? readySubmit.extPill : 'timeout');

    // --- 3A. AC1 + AC2 + AC3: 10 dòng link nộp đủ tất cả trường hợp ---
    const origUrl = baseUrl + '/mock-post?postId=ORIG_2026&ownIds=num:1744562633692789,pfbid:pfbid02OrigPost2026&authorName=M-TP&authorUrl=https://www.facebook.com/MTP.Fan&authorKeys=u:mtp.fan,id:100044172082436';
    const mkShare = (params) => baseUrl + '/mock-post?' + new URLSearchParams(params).toString();
    const mkRedir = (params) => baseUrl + '/mock-share/redirect?to=' + encodeURIComponent('/mock-post?' + new URLSearchParams(params).toString());

    const membersText = [
      'STT\tHọ tên\tLink Facebook',
      '1\tNguyễn An\thttps://www.facebook.com/an.nguyen',
      '2\tTrần Bình\thttps://www.facebook.com/profile.php?id=100050402503596',
      '3\tLê Chi\thttps://www.facebook.com/le.chi',
      '4\tPhạm Dũng\thttps://www.facebook.com/pham.dung',
      '5\tHoàng Em\thttps://www.facebook.com/hoang.em',
      '6\tĐỗ Giang\thttps://www.facebook.com/do.giang',
      '7\tVũ Phong\thttps://www.facebook.com/vu.phong',
    ].join('\n');

    const submissions10 = [
      'Dấu thời gian\tHọ tên\tLink trang cá nhân\tLink bài share',
      // 1. An: nộp link share bài khác (wrong_post)
      '01/12/2026 08:01\tNguyễn An\thttps://www.facebook.com/an.nguyen\t' + mkShare({ postId: 's1', authorName: 'Nguyễn An', authorKeys: 'u:an.nguyen', sharedIds: 'num:999888777666', embedded: '1' }),
      // 2. An: nộp link share hợp lệ (valid)
      '01/12/2026 08:02\tNguyễn An\thttps://www.facebook.com/an.nguyen\t' + mkShare({ postId: 's2', authorName: 'Nguyễn An', authorKeys: 'u:an.nguyen', sharedIds: 'num:1744562633692789', embedded: '1' }),
      // 3. An: nộp thêm link rút gọn chuyển hướng hợp lệ (valid — An nộp 3 link nhưng chỉ tính 1 lần trong X!)
      '01/12/2026 08:03\tNguyễn An\thttps://www.facebook.com/an.nguyen\t' + mkRedir({ postId: 's3', authorName: 'Nguyễn An', authorKeys: 'u:an.nguyen', sharedIds: 'pfbid:pfbid02OrigPost2026', embedded: '1' }),
      // 4. Bình (lưu bằng id số): nộp link share hợp lệ khớp qua id số (valid)
      '01/12/2026 08:04\tTrần Bình\thttps://www.facebook.com/profile.php?id=100050402503596\t' + mkShare({ postId: 's4', authorName: 'Trần Bình', authorUrl: 'https://www.facebook.com/tran.binh', authorKeys: 'u:tran.binh,id:100050402503596', sharedIds: 'num:1744562633692789', embedded: '1' }),
      // 5. Chi: nộp bài share một bài khác (wrong_post)
      '01/12/2026 08:05\tLê Chi\thttps://www.facebook.com/le.chi\t' + mkShare({ postId: 's5', authorName: 'Lê Chi', authorKeys: 'u:le.chi', sharedIds: 'num:555444333222', embedded: '1' }),
      // 6. Chi: nộp thẳng link bài gốc thay vì bài share của mình (wrong_author)
      '01/12/2026 08:06\tLê Chi\thttps://www.facebook.com/le.chi\t' + origUrl,
      // 7. Dũng: nộp bài do người khác đăng (wrong_author)
      '01/12/2026 08:07\tPhạm Dũng\thttps://www.facebook.com/pham.dung\t' + mkShare({ postId: 's7', authorName: 'Người Khác', authorUrl: 'https://www.facebook.com/nguoi.khac', authorKeys: 'u:nguoi.khac', sharedIds: 'num:1744562633692789', embedded: '1' }),
      // 8. Em: bài đã xoá / để riêng tư (unavailable)
      '01/12/2026 08:08\tHoàng Em\thttps://www.facebook.com/hoang.em\t' + mkShare({ postId: 's8', status: 'unavailable', note: 'Bài viết đã xoá hoặc để riêng tư' }),
      // 9. Giang: nộp link trang cá nhân (không phải bài viết -> invalid_link)
      '01/12/2026 08:09\tĐỗ Giang\thttps://www.facebook.com/do.giang\thttps://www.facebook.com/do.giang',
      // 10. Khách Lạ (ngoài danh sách hội viên): nộp link share hợp lệ -> hiện riêng ở outsiders, không cộng X/Y
      '01/12/2026 08:10\tKhách Lạ\thttps://www.facebook.com/khach.la\t' + mkShare({ postId: 's10', authorName: 'Khách Lạ', authorKeys: 'u:khach.la', sharedIds: 'num:1744562633692789', embedded: '1' }),
    ].join('\n');

    await web.ev(`
      window.__DIEM_DANH_VERIFY_OPTIONS__ = { fastVerify: true };
      document.getElementById('members').value = ${JSON.stringify(membersText)};
      document.getElementById('members').dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('orig-post-url').value = ${JSON.stringify(origUrl)};
      document.getElementById('submissions').value = ${JSON.stringify(submissions10)};
      document.getElementById('submissions').dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('btn-verify').click();
    `);

    const done10 = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return !u.verifyProgressOpen && u.verifyNoteOpen && /Đã kiểm xong/i.test(u.verifyNoteText) ? u : null;
    }, 30000);
    await sleep(250);
    const tAfter10 = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
    const statuses10 = await web.ev(`Array.from(document.querySelectorAll('#sub-table tbody tr .badge')).map(b => b.textContent.trim())`);
    const expectedStatuses9Member = [
      'Không phải share bài này',
      'Hợp lệ',
      'Hợp lệ',
      'Hợp lệ',
      'Không phải share bài này',
      'Không phải của hội viên này',
      'Không phải của hội viên này',
      'Không mở được',
      'Link lỗi',
    ];
    check('AC1 + AC2 + AC3: 10 dòng link nộp ra đúng từng trạng thái, X/Y = 2/7, chưa nộp = 1, ngoài DS = 1, 0 cửa sổ còn lại',
      done10 &&
      done10.subX === '2' &&
      done10.subY === '7' &&
      done10.subTabs.notSubmitted === '1' &&
      done10.subTabs.outsiders === '1' &&
      done10.subTabs.failedMembers === '4' &&
      JSON.stringify(statuses10) === JSON.stringify(expectedStatuses9Member) &&
      tAfter10.mockCount === 0,
      JSON.stringify({ x: done10 && done10.subX, y: done10 && done10.subY, tabs: done10 && done10.subTabs, statuses10, mockLeft: tAfter10.mockCount }));

    // --- 3A-bis: Chỉ dán link bài share (không cần link trang cá nhân) -> tự nhận hội viên từ người đăng ---
    const shareOnlySubs = [
      mkRedir({ postId: 'so1', authorName: 'Nguyễn An', authorKeys: 'u:an.nguyen', sharedIds: 'num:1744562633692789', embedded: '1' }),
      mkShare({ postId: 'so2', authorName: 'Trần Bình', authorUrl: 'https://www.facebook.com/tran.binh', authorKeys: 'u:tran.binh,id:100050402503596', sharedIds: 'num:1744562633692789', embedded: '1' }),
      mkShare({ postId: 'so3', authorName: 'Lê Chi', authorKeys: 'u:le.chi', sharedIds: 'num:555444333222', embedded: '1' }),
      mkShare({ postId: 'so4', authorName: 'Khách Lạ', authorKeys: 'u:khach.la', sharedIds: 'num:1744562633692789', embedded: '1' }),
      'https://www.facebook.com/do.giang',
    ].join('\n');
    await web.ev(`
      window.__DIEM_DANH_VERIFY_OPTIONS__ = { fastVerify: true };
      document.getElementById('submissions').value = ${JSON.stringify(shareOnlySubs)};
      document.getElementById('submissions').dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('btn-verify').click();
    `);
    const doneShareOnly = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return !u.verifyProgressOpen && u.verifyNoteOpen && /Đã kiểm xong 5 dòng nộp/i.test(u.verifyNoteText) ? u : null;
    }, 20000);
    await sleep(200);
    const tAfterShareOnly = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
    check('Chỉ dán link bài share (không cần link trang cá nhân): tự khớp hội viên theo người đăng, X/Y = 2/7, ngoài DS = 1',
      doneShareOnly && doneShareOnly.subX === '2' && doneShareOnly.subY === '7' &&
      doneShareOnly.subTabs.outsiders === '1' && doneShareOnly.subTabs.failedMembers === '1' &&
      doneShareOnly.subTabs.notSubmitted === '4' && tAfterShareOnly.mockCount === 0,
      JSON.stringify({ x: doneShareOnly && doneShareOnly.subX, y: doneShareOnly && doneShareOnly.subY, tabs: doneShareOnly && doneShareOnly.subTabs }));

    // --- 3B. AC4: Chạy 30 link liên tục không bị treo, không để lại tab/cửa sổ nào ---
    const mem30 = ['STT\tHọ tên\tLink Facebook'];
    const sub30 = ['Thời gian\tTên\tLink cá nhân\tLink share'];
    for (let i = 1; i <= 30; i++) {
      const uname = 'hv.thu.' + i;
      mem30.push(`${i}\tHội Viên ${i}\thttps://www.facebook.com/${uname}`);
      let link;
      if (i % 5 === 0) {
        link = mkShare({ postId: 'b' + i, status: 'unavailable' });
      } else if (i % 5 === 4) {
        link = mkShare({ postId: 'b' + i, authorName: 'HV ' + i, authorKeys: 'u:' + uname, sharedIds: 'num:777666555', embedded: '1' });
      } else {
        link = mkRedir({ postId: 'b' + i, authorName: 'HV ' + i, authorKeys: 'u:' + uname, sharedIds: 'num:1744562633692789', embedded: '1' });
      }
      sub30.push(`01/12/2026 09:${String(i).padStart(2, '0')}\tHội Viên ${i}\thttps://www.facebook.com/${uname}\t${link}`);
    }

    await web.ev(`
      window.__DIEM_DANH_VERIFY_OPTIONS__ = { fastVerify: true };
      document.getElementById('members').value = ${JSON.stringify(mem30.join('\n'))};
      document.getElementById('members').dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('submissions').value = ${JSON.stringify(sub30.join('\n'))};
      document.getElementById('submissions').dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('btn-verify').click();
    `);
    const done30 = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return !u.verifyProgressOpen && u.verifyNoteOpen && /Đã kiểm xong 30 dòng nộp/i.test(u.verifyNoteText) ? u : null;
    }, 60000);
    await sleep(250);
    const tAfter30 = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
    check('AC4: Chạy 30 link liên tục không bị treo, X/Y = 18/30, 0 cửa sổ/tab còn lại',
      done30 && done30.subX === '18' && done30.subY === '30' && tAfter30.mockCount === 0,
      JSON.stringify({ x: done30 && done30.subX, y: done30 && done30.subY, note: done30 && done30.verifyNoteText, mockLeft: tAfter30.mockCount }));

    // --- 3C. AC4: Huỷ giữa chừng đóng ngay cửa sổ đang mở và GIỮ LẠI kết quả đã kiểm ---
    const subCancel = ['Tên\tLink cá nhân\tLink share'];
    for (let i = 1; i <= 8; i++) {
      const uname = 'hv.thu.' + i;
      const link = mkShare({ postId: 'c' + i, delay: '700', authorName: 'HV ' + i, authorKeys: 'u:' + uname, sharedIds: 'num:1744562633692789', embedded: '1' });
      subCancel.push(`Hội Viên ${i}\thttps://www.facebook.com/${uname}\t${link}`);
    }
    await web.ev(`
      window.__DIEM_DANH_VERIFY_OPTIONS__ = { fastVerify: true };
      document.getElementById('submissions').value = ${JSON.stringify(subCancel.join('\n'))};
      document.getElementById('submissions').dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('btn-verify').click();
    `);
    // Đợi ít nhất 2 link đã kiểm xong rồi bấm Huỷ
    const midVerify = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.verifyProgressOpen && parseInt(u.subX, 10) >= 2 ? u : null;
    }, 15000);
    await web.ev(`document.getElementById('btn-verify-cancel').click()`);
    const afterVerifyCancel = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      const t = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
      return !u.verifyProgressOpen && t.mockCount === 0 ? u : null;
    }, 8000);
    const keptValid = afterVerifyCancel ? parseInt(afterVerifyCancel.subX, 10) : 0;
    check('AC4: Bấm Huỷ giữa chừng đóng ngay cửa sổ đang mở (0 còn lại) và giữ lại kết quả đã kiểm',
      !!midVerify && !!afterVerifyCancel && /Đã huỷ/i.test(afterVerifyCancel.verifyNoteText) && keptValid >= 2 && keptValid < 8,
      JSON.stringify({ keptValid, note: afterVerifyCancel && afterVerifyCancel.verifyNoteText }));

    // --- 3D. Chuyển sang chế độ cũ "Quét khung lượt chia sẻ" (AC-Reg) ---
    await web.ev(`document.getElementById('btn-mode-scan').click()`);

    const probe = await openTab(b3.cdp, baseUrl + '/test/mock-facebook.html?variant=plain&n=20&batch=8&delay=50', null);
    const mockPlain = await probe.ev(`window.__MOCK__.expected`);
    await b3.cdp.send('Target.closeTarget', { targetId: probe.targetId });

    const noIncog = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.extState === 'no_incognito' ? u : null;
    }, 4000);
    check('AC-Reg (chế độ quét cũ): Phát hiện máy chưa bật ẩn danh khi chuyển sang chế độ Quét khung lượt chia sẻ',
      noIncog && noIncog.guideOpen && noIncog.incogStepsOpen,
      noIncog ? noIncog.extPill : 'timeout');

    const postUrlPlain = baseUrl + '/test/mock-facebook.html?variant=plain&open=0&n=20&batch=8&delay=50';
    await web.ev(`
      window.__DIEM_DANH_SCAN_OPTIONS__ = { fastScroll: true };
      document.getElementById('members').value = ${JSON.stringify('1\t' + mockPlain[0].name + '\t' + mockPlain[0].url + '\n2\tChưa Share\thttps://www.facebook.com/chua.share.x')};
      document.getElementById('members').dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('post-url').value = ${JSON.stringify(postUrlPlain)};
      document.getElementById('btn-check').click();
    `);

    const blockedNoIncog = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.errOpen && /ẩn danh/i.test(u.errTitle) ? u : null;
    }, 4000);
    const tAfterBlocked = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
    check('AC-Reg (chế độ quét cũ): Khi chưa bật ẩn danh, bấm Check báo rõ + hướng dẫn bật và KHÔNG tự mở tab thường',
      blockedNoIncog && blockedNoIncog.guideOpen && tAfterBlocked.mockCount === 0,
      blockedNoIncog ? blockedNoIncog.errTitle : 'timeout');

    // Bật quyền ẩn danh cho extension ngay lúc tab web đang mở (KHÔNG F5) rồi bấm Check lại -> phải chạy ngay!
    if (b3.extId) {
      await b3.cdp.send('Extensions.unload', { id: b3.extId }).catch(() => {});
    }
    await b3.cdp.send('Extensions.loadUnpacked', { path: EXT_DIR, enableInIncognito: true });
    await sleep(600);

    let sawRealIncognitoWindow = false;
    await web.ev(`document.getElementById('btn-check').click()`);
    const doneAfterToggle = await waitCond(async () => {
      const tInfo = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
      if (tInfo.incogCount > 0) sawRealIncognitoWindow = true;
      const u = await web.ev(READ_STATE);
      return !u.progressOpen && u.x === '1' && u.sharesVal.length > 0 ? u : null;
    }, 20000);
    await sleep(250);
    const afterPlainTargets = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
    const gotPlainUrls = doneAfterToggle
      ? await web.ev(`DiemDanhCore.parseShares(document.getElementById('shares').value).sharers.map(s => s.url)`)
      : [];

    check('AC-Reg (chế độ quét cũ): Bật xong ẩn danh, bấm Check lại mở cửa sổ ẩn danh, tự đóng và ra X/Y = 1/2',
      doneAfterToggle && sawRealIncognitoWindow && afterPlainTargets.incogCount === 0 && JSON.stringify(gotPlainUrls) === JSON.stringify(mockPlain.map((p) => p.url)),
      JSON.stringify({ sawRealIncognitoWindow, incogLeft: afterPlainTargets.incogCount, got: gotPlainUrls.length }));

    // Kiểm chế độ khách Facebook thật giả lập: đóng hộp thoại đòi login có nút Close + bỏ qua bình luận ?comment_id= không aria-label
    await web.ev(`
      document.getElementById('shares').value = '';
      document.getElementById('shares').dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('post-url').value = ${JSON.stringify(baseUrl + '/test/mock-facebook.html?case=guest_login_and_comments')};
      document.getElementById('btn-check').click();
    `);
    const doneGuest = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return !u.progressOpen && u.sharesVal.length > 0 ? u : null;
    }, 15000);
    const gotGuest = doneGuest
      ? await web.ev(`DiemDanhCore.parseShares(document.getElementById('shares').value).sharers.map(s => s.url)`)
      : [];
    check('AC1 & AC2: Tự đóng hộp thoại nhắc đăng nhập khách và không lẫn người bình luận (?comment_id=)',
      JSON.stringify(gotGuest) === JSON.stringify(['https://www.facebook.com/unofficialmono', 'https://www.facebook.com/cao.trang.1460693']),
      JSON.stringify(gotGuest));

    // Mục 2: Nếu phiên ẩn danh đang đăng nhập sẵn Facebook -> dừng ngay, báo đóng hết cửa sổ ẩn danh
    await web.ev(`
      document.getElementById('post-url').value = ${JSON.stringify(baseUrl + '/test/mock-facebook.html?case=incognito_loggedin')};
      document.getElementById('btn-check').click();
    `);
    const errLogged = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return !u.progressOpen && u.errOpen ? u : null;
    }, 10000);
    await sleep(200);
    const incogAfterLogged = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
    check('Mục 2: Phiên ẩn danh đang đăng nhập sẵn FB -> đóng cửa sổ vừa mở và báo đóng hết cửa sổ ẩn danh',
      errLogged && /Phiên ẩn danh đang đăng nhập sẵn Facebook/i.test(errLogged.errTitle) && incogAfterLogged.incogCount === 0,
      errLogged ? errLogged.errTitle : 'timeout');

    // AC4: Bấm Huỷ giữa chừng đóng sạch cửa sổ ẩn danh
    await web.ev(`
      window.__DIEM_DANH_SCAN_OPTIONS__ = { fastScroll: false };
      document.getElementById('post-url').value = ${JSON.stringify(baseUrl + '/test/mock-facebook.html?variant=plain&open=0&n=60&batch=10&delay=1500')};
      document.getElementById('btn-check').click();
    `);
    const midIncog = await waitCond(async () => {
      const t = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
      return t.incogCount > 0 ? t : null;
    }, 8000);
    await web.ev(`document.getElementById('btn-cancel').click()`);
    const afterCancel = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      const t = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
      return !u.progressOpen && t.incogCount === 0 ? u : null;
    }, 6000);
    check('AC4: Bấm Huỷ giữa chừng đóng sạch cửa sổ ẩn danh (0 cửa sổ còn lại)',
      !!midIncog && !!afterCancel && /Đã huỷ quét/.test(afterCancel.noteText));

    // Các ca lỗi khác cũng đóng sạch cửa sổ ẩn danh
    const errorCases = [
      ['Link không phải bài viết (nhóm trống)', 'https://www.facebook.com/groups/123456/', { fastScroll: true }, /Link không phải/i],
      ['Bài không công khai / đòi login cứng', baseUrl + '/test/mock-facebook.html?case=hard_login_wall', { fastScroll: true }, /không mở được hoặc không để công khai/i],
      ['Bài không có lượt share', baseUrl + '/test/mock-facebook.html?case=noshares', { fastScroll: true }, /không có lượt chia sẻ/i],
      ['Không thấy khung chia sẻ', baseUrl + '/test/mock-facebook.html?case=nodialog', { fastScroll: true, dialogOpenWaitMs: 1400 }, /Không thấy khung/i],
      ['Facebook đổi giao diện', baseUrl + '/test/mock-facebook.html?case=changedui', { fastScroll: true }, /Không nhận diện được/i],
      ['Quá thời gian', baseUrl + '/test/mock-facebook.html?case=hang', { fastScroll: true, timeoutMs: 1500 }, /Quá thời gian/i],
    ];
    for (const [eName, url, opts, re] of errorCases) {
      await web.ev(`
        window.__DIEM_DANH_SCAN_OPTIONS__ = ${JSON.stringify(opts)};
        document.getElementById('post-url').value = ${JSON.stringify(url)};
        document.getElementById('btn-check').click();
      `);
      const eu = await waitCond(async () => {
        const u = await web.ev(READ_STATE);
        return !u.progressOpen && u.errOpen ? u : null;
      }, 10000);
      await sleep(150);
      const tLeft = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
      check('AC4 lỗi (' + eName + '): hiện tiếng Việt rõ và không để lại cửa sổ ẩn danh',
        eu && re.test(eu.errTitle) && tLeft.incogCount === 0,
        eu ? eu.errTitle : 'timeout');
    }

    // AC4: Kiểm chứng cookie và localStorage ở cửa sổ thường vẫn nguyên vẹn 100%
    const normalState = await normalSessionTab.ev(`({
      cookie: document.cookie,
      ls: localStorage.getItem('normal_window_marker')
    })`);
    check('AC4: Phiên ở cửa sổ thường không bị đăng xuất hay thay đổi cookie/localStorage',
      /normal_fb_mock_session=keep_alive_123/.test(normalState.cookie) && normalState.ls === 'still_logged_in',
      JSON.stringify(normalState));

    // Chặn trang lạ (/evil.html) với cả lệnh START_SCAN lẫn START_VERIFY_LINKS
    const evil = await openTab(b3.cdp, baseUrl + '/evil.html', netLog);
    const evilRes = await evil.ev(`new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ blockedBySilence: true }), 600);
      window.addEventListener('message', (ev) => {
        if (ev.data && ev.data.__channel === 'diem-danh-share:ext->web') { clearTimeout(timer); resolve(ev.data); }
      });
      window.postMessage({ __channel: 'diem-danh-share:web->ext', type: 'START_SCAN', reqId: 'e1', postUrl: ${JSON.stringify(postUrlPlain)} }, '*');
      window.postMessage({ __channel: 'diem-danh-share:web->ext', type: 'START_VERIFY_LINKS', reqId: 'e2', origUrl: ${JSON.stringify(origUrl)}, items: [{ id: 'x', url: ${JSON.stringify(origUrl)} }] }, '*');
    })`);
    const tAfterEvil = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
    check('Trang khác (/evil.html) gửi lệnh (scan/verify) bị từ chối, không mở cửa sổ nào',
      tAfterEvil.incogCount === 0 && tAfterEvil.mockCount === 0 && (evilRes.blockedBySilence || evilRes.code === 'FORBIDDEN_ORIGIN'));

    // AC-Reg: Dán tay dự phòng
    await web.ev(`
      const s = document.getElementById('shares');
      s.value = ${JSON.stringify(mockPlain[0].name + '\t' + mockPlain[0].url)};
      s.dispatchEvent(new Event('input', { bubbles: true }));
    `);
    const regUi = await waitCond(async () => (await web.ev(READ_STATE)).x === '1' ? true : null, 3000);
    check('AC-Reg: Dán tay danh sách người share vẫn hoạt động', !!regUi);

    const externalReqs = netLog.requests.filter((u) => !u.startsWith(baseUrl) && !u.startsWith('data:') && !u.startsWith('chrome-extension:'));
    check('Không có request ngoài luồng & không có lỗi Console/CSP',
      externalReqs.length === 0 && netLog.errors.length === 0,
      netLog.errors.slice(0, 3).join(' | '));
  } finally {
    await quitBrowser(b3);
    try { fs.rmSync(profExt, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {}
  }

  return checks;
}

(async () => {
  const { server, port } = await startLocalServer();
  const baseUrl = 'http://127.0.0.1:' + port;
  let failed = 0, ran = 0;
  try {
    for (const [label, paths] of BROWSERS) {
      const exe = paths.find((p) => p && fs.existsSync(p));
      if (!exe) {
        console.log('\n=== ' + label + ': không thấy trên máy này, bỏ qua');
        continue;
      }
      ran++;
      console.log('\n=== ' + label + ' (' + exe + ')');
      const results = await runForBrowser(label, exe, baseUrl);
      for (const c of results) {
        if (!c.ok) failed++;
        console.log((c.ok ? '  PASS  ' : '  FAIL  ') + c.name + (c.detail ? '\n          ' + c.detail : ''));
      }
    }
  } finally {
    server.close();
  }
  console.log('\n' + (ran ? (failed ? failed + ' kiểm tra FAIL' : 'Tất cả kiểm tra Phase 4 PASS') + ' trên ' + ran + ' trình duyệt' : 'Không tìm thấy trình duyệt'));
  process.exit(failed || !ran ? 1 : 0);
})();
