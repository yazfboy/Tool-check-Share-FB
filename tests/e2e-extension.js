// Kiểm thử đầu-cuối Phase 4 trên trình duyệt thật (Chrome, Edge, Cốc Cốc nếu có):
// - AC3: Chưa bật chế độ ẩn danh cho extension -> bấm Check báo rõ và hướng dẫn bật; bật xong bấm Check lại chạy ngay (không cần F5).
// - Mục 2: Nếu phiên ẩn danh đang đăng nhập sẵn Facebook -> báo đóng hết cửa sổ ẩn danh rồi thử lại, không quét bằng nick.
// - AC1 & AC2: Mở cửa sổ ẩn danh thật (browserContextId riêng), tự đóng hộp thoại khách đòi đăng nhập, mở khung share,
//              bỏ qua bình luận ?comment_id= không aria-label, khớp 100%, tự đóng cửa sổ ẩn danh.
// - AC4: Dù quét xong, bấm Huỷ hay lỗi giữa chừng đều không để lại cửa sổ ẩn danh nào; cookie/localStorage cửa sổ thường giữ nguyên.
// - AC-Reg: Tải gói .zip, hướng dẫn có hình Chrome/Edge/Cốc Cốc, dán tay dự phòng, chặn trang lạ gửi lệnh.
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
  return {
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
    sharesVal: document.getElementById('shares').value
  };
})()`;

async function inspectIncognitoTargets(cdp, defaultContextId) {
  const { targetInfos } = await cdp.send('Target.getTargets');
  const pages = (targetInfos || []).filter((t) => t.type === 'page');
  const incogPages = pages.filter((t) => t.browserContextId && t.browserContextId !== defaultContextId);
  const mockPages = pages.filter((t) => /\/test\/mock-facebook\.html|\/shares\//.test(t.url));
  return { incogCount: incogPages.length, mockCount: mockPages.length, incogPages };
}

function makeOutdatedExtDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diemdanh-old-ext-'));
  fs.cpSync(EXT_DIR, dir, { recursive: true });
  const mfPath = path.join(dir, 'manifest.json');
  const mf = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
  mf.version = '1.0.0';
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

  // --- 2. Máy cài extension bản cũ v1.0.0 ---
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
    check('Phát hiện extension bản cũ (v1.0.0) và nhắc cập nhật lên bản quét ẩn danh v1.1.0+',
      st && st.guideOpen && /1\.0\.0/.test(st.extPill));
  } finally {
    await quitBrowser(b2);
    try { fs.rmSync(profOld, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {}
    try { fs.rmSync(oldDir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {}
  }

  // --- 3. AC3 + AC1 + AC2 + AC4 + Mục 2 trên extension v1.1.0 ---
  const profExt = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-v110-'));
  let b3 = null;
  try {
    // Khởi chạy ban đầu với enableInIncognito = FALSE để kiểm AC3!
    b3 = await launchBrowser(exe, profExt, { path: EXT_DIR, enableInIncognito: false });

    // Đánh dấu cookie & localStorage trên cửa sổ thường để kiểm chứng AC4 (không ảnh hưởng phiên cửa sổ thường)
    const normalSessionTab = await openTab(b3.cdp, baseUrl + '/normal-session.html', null);
    await normalSessionTab.ev(`localStorage.setItem('normal_window_marker', 'still_logged_in')`);
    const defaultCtxRes = await b3.cdp.send('Target.getTargets');
    const defaultCtxId = (defaultCtxRes.targetInfos.find((t) => t.targetId === normalSessionTab.targetId) || {}).browserContextId;

    const probe = await openTab(b3.cdp, baseUrl + '/test/mock-facebook.html?variant=plain&n=20&batch=8&delay=50', null);
    const mockPlain = await probe.ev(`window.__MOCK__.expected`);
    await b3.cdp.send('Target.closeTarget', { targetId: probe.targetId });

    const web = await openTab(b3.cdp, baseUrl + '/index.html', netLog);
    const noIncog = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.extState === 'no_incognito' ? u : null;
    }, 4000);
    check('AC3: Phát hiện máy chưa bật chế độ ẩn danh cho extension ngay khi mở trang',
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
    check('AC3: Khi chưa bật ẩn danh, bấm Check báo rõ + hướng dẫn bật và KHÔNG tự mở tab thường',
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

    check('AC3 + AC1: Bật xong chế độ ẩn danh, bấm Check lại (không cần F5) mở cửa sổ ẩn danh thật, tự đóng và ra X/Y = 1/2',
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

    // Chặn trang lạ (/evil.html)
    const evil = await openTab(b3.cdp, baseUrl + '/evil.html', netLog);
    const evilRes = await evil.ev(`new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ blockedBySilence: true }), 600);
      window.addEventListener('message', (ev) => {
        if (ev.data && ev.data.__channel === 'diem-danh-share:ext->web') { clearTimeout(timer); resolve(ev.data); }
      });
      window.postMessage({ __channel: 'diem-danh-share:web->ext', type: 'START_SCAN', reqId: 'e1', postUrl: ${JSON.stringify(postUrlPlain)} }, '*');
    })`);
    const tAfterEvil = await inspectIncognitoTargets(b3.cdp, defaultCtxId);
    check('Trang khác (/evil.html) gửi lệnh bị từ chối, không mở cửa sổ ẩn danh',
      tAfterEvil.incogCount === 0 && (evilRes.blockedBySilence || evilRes.code === 'FORBIDDEN_ORIGIN'));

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
