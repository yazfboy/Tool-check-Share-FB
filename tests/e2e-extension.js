// Kiểm thử đầu-cuối Phase 3 trên trình duyệt thật (Chrome, Edge, Cốc Cốc nếu có):
// - Máy chưa cài extension & máy cài bản cũ (AC4)
// - Trang hướng dẫn cài đặt có hình + gói .zip tải được
// - Cài extension thật (MV3), bấm Check tự mở bài -> mở khung lượt chia sẻ -> cuộn -> đóng tab -> ra X/Y (AC1, AC2)
// - Biến thể danh sách ảo hoá (virtual) và tác giả tự share (authorshare) (AC2)
// - Bấm Huỷ giữa chừng đóng tab và về trạng thái chờ (AC3)
// - Đủ 7 trường hợp lỗi tiếng Việt riêng biệt, không treo (AC3)
// - Trang lạ gửi lệnh bị từ chối, không rò rỉ mạng ngoài (AC5)
// - Dán tay dự phòng vẫn hoạt động (AC-Reg)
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

// ---------- Máy chủ cục bộ phục vụ cả Web điểm danh, trang lạ và các ca Facebook giả lập ----------

function buildCaseHtml(caseName) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Mock FB - ${caseName}</title>
  <script src="/test/case-script.js?case=${encodeURIComponent(caseName)}"></script></head><body><div id="root"></div></body></html>`;
}

function buildCaseScript(caseName) {
  return `(function(){
    window.addEventListener('DOMContentLoaded', function() {
      var root = document.getElementById('root');
      function el(tag, attrs, text) {
        var n = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function(k){ n.setAttribute(k, attrs[k]); });
        if (text) n.textContent = text;
        return n;
      }
      var c = ${JSON.stringify(caseName)};
      if (c === 'login') {
        var f = el('form', { action: '/login/' });
        f.appendChild(el('input', { name: 'email', type: 'text' }));
        f.appendChild(el('input', { name: 'pass', type: 'password' }));
        root.appendChild(el('h1', null, 'Đăng nhập vào Facebook'));
        root.appendChild(f);
      } else if (c === 'unavailable') {
        var m = el('div', { role: 'main' });
        m.appendChild(el('h2', null, 'Bạn hiện không xem được nội dung này'));
        m.appendChild(el('span', null, 'Lỗi này thường do chủ sở hữu chỉ chia sẻ nội dung với một nhóm nhỏ, thay đổi người được xem hoặc đã xóa nội dung.'));
        root.appendChild(m);
      } else if (c === 'noshares') {
        var m2 = el('div', { role: 'main' });
        var p = el('div', { 'data-ad-preview': 'message' }, 'Bài đăng mới chưa có ai chia sẻ.');
        var ufi = el('div');
        ufi.appendChild(el('div', { role: 'button' }, 'Thích'));
        ufi.appendChild(el('div', { role: 'button' }, 'Bình luận'));
        ufi.appendChild(el('div', { role: 'button' }, 'Chia sẻ'));
        m2.append(p, ufi);
        root.appendChild(m2);
      } else if (c === 'nodialog') {
        var m3 = el('div', { role: 'main' });
        m3.appendChild(el('div', { 'data-ad-preview': 'message' }, 'Bài có số lượt chia sẻ nhưng bấm không mở khung.'));
        m3.appendChild(el('span', { role: 'button', tabindex: '0' }, '12 lượt chia sẻ'));
        m3.appendChild(el('div', { role: 'button' }, 'Thích'));
        m3.appendChild(el('div', { role: 'button' }, 'Bình luận'));
        root.appendChild(m3);
      } else if (c === 'changedui') {
        var dlg = el('div', { role: 'dialog', 'aria-label': 'Những người đã chia sẻ nội dung này' });
        for (var i = 0; i < 4; i++) {
          dlg.appendChild(el('div', { class: 'mystery-card' }, 'Giao diện lạ hoàn toàn không có link hay avatar #' + i));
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
        if (!fpath.startsWith(MOCK_DIR + path.sep)) { res.writeHead(403); return res.end(); }
        if (!fs.existsSync(fpath)) { res.writeHead(404); return res.end(); }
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

// ---------- CDP tối giản ----------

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

async function launchBrowser(exe, profileDir, extPath) {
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
  if (extPath) {
    args.push('--enable-unsafe-extension-debugging', '--load-extension=' + extPath);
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

  if (extPath) {
    const t1 = await cdp.send('Target.getTargets');
    const hasExt = (t1.targetInfos || []).some((t) => t.url.startsWith('chrome-extension://'));
    if (!hasExt) {
      await cdp.send('Extensions.loadUnpacked', { path: extPath });
    }
    await sleep(350);
  }
  return { proc, cdp };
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
  let last;
  while (Date.now() - t0 < (ms || 12000)) {
    last = await fn();
    if (last) return last;
    await sleep(60);
  }
  return null;
}

const READ_STATE = `(() => {
  const txt = (id) => { const n = document.getElementById(id); return n ? n.textContent.replace(/\\s+/g, ' ').trim() : ''; };
  const vis = (id) => { const n = document.getElementById(id); return !!(n && !n.hidden); };
  const tabs = {};
  document.querySelectorAll('[role="tab"]').forEach((b) => { tabs[b.dataset.group] = b.querySelector('.n').textContent; });
  return {
    extState: document.getElementById('ext-pill').getAttribute('data-state'),
    extPill: txt('ext-pill'),
    guideOpen: vis('ext-guide'),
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
    tabs
  };
})()`;

async function countMockFbTabs(cdp) {
  const { targetInfos } = await cdp.send('Target.getTargets');
  return (targetInfos || []).filter((t) => t.type === 'page' && /\/test\/mock-facebook\.html|\/shares\//.test(t.url)).length;
}

function makeOutdatedExtDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diemdanh-old-ext-'));
  fs.cpSync(EXT_DIR, dir, { recursive: true });
  const mfPath = path.join(dir, 'manifest.json');
  const mf = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
  mf.version = '0.9.0';
  fs.writeFileSync(mfPath, JSON.stringify(mf, null, 2));
  return dir;
}

async function runForBrowser(label, exe, baseUrl) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || '' });
  const netLog = { requests: [], errors: [] };

  // --- 1. Máy CHƯA cài extension ---
  const profNoExt = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-noext-'));
  let b1 = null;
  try {
    b1 = await launchBrowser(exe, profNoExt, null);
    const web = await openTab(b1.cdp, baseUrl + '/index.html', netLog);
    const st = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.extState === 'missing' ? u : null;
    }, 4000);
    check('AC4: Máy chưa cài extension — tự phát hiện và hiện hướng dẫn ngay trên trang',
      st && st.guideOpen && /chưa cài tiện ích/i.test(st.extPill),
      st ? st.extPill + ' | ' + st.guideTitle : 'timeout');

    await web.ev(`document.getElementById('btn-hide-guide').click()`);
    await web.ev(`document.getElementById('btn-check').click()`);
    const stAfterClick = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.guideOpen ? u : null;
    }, 3000);
    check('AC4: Máy chưa cài extension — bấm Check hiện lại khung hướng dẫn cài', !!stAfterClick);

    const guide = await openTab(b1.cdp, baseUrl + '/huong-dan-cai-dat.html', netLog);
    const guideCheck = await guide.ev(`(async () => {
      const panels = ['chrome', 'edge', 'coccoc'].map((id) => {
        document.querySelector('[data-browser-btn="' + id + '"]').click();
        const visible = !document.querySelector('[data-browser-panel="' + id + '"]').hidden;
        const hasSvg = !!document.querySelector('[data-browser-panel="' + id + '"] svg');
        return visible && hasSvg;
      });
      const dlHref = document.querySelector('a[download]').getAttribute('href');
      return { allPanelsOk: panels.every(Boolean), dlHref };
    })()`);
    const zipHead = await fetch(baseUrl + '/' + guideCheck.dlHref);
    const zipBytes = (await zipHead.arrayBuffer()).byteLength;
    check('Trang hướng dẫn có hình cho đủ Chrome, Edge, Cốc Cốc và tải được gói .zip',
      guideCheck.allPanelsOk && zipHead.status === 200 && zipBytes > 5000,
      'zip status=' + zipHead.status + ', ' + zipBytes + ' byte');
  } finally {
    await quitBrowser(b1);
    try { fs.rmSync(profNoExt, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {}
  }

  // --- 2. Máy cài extension BẢN CŨ (v0.9.0) ---
  const oldExtDir = makeOutdatedExtDir();
  const profOld = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-oldext-'));
  let b2 = null;
  try {
    b2 = await launchBrowser(exe, profOld, oldExtDir);
    const web = await openTab(b2.cdp, baseUrl + '/index.html', netLog);
    const st = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.extState === 'outdated' ? u : null;
    }, 4000);
    check('Phát hiện extension bản cũ (v0.9.0) và hiện hướng dẫn cập nhật',
      st && st.guideOpen && /0\.9\.0/.test(st.extPill),
      st ? st.extPill : 'timeout');
  } finally {
    await quitBrowser(b2);
    try { fs.rmSync(profOld, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {}
    try { fs.rmSync(oldExtDir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) {}
  }

  // --- 3. Máy cài extension hiện tại (v1.0.0): AC1, AC2, AC3, AC5, AC-Reg ---
  const profExt = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-ext-'));
  let b3 = null;
  try {
    b3 = await launchBrowser(exe, profExt, EXT_DIR);

    // Lấy đáp án chuẩn từ trang mock-facebook để đối chiếu 100%
    const probe = await openTab(b3.cdp, baseUrl + '/test/mock-facebook.html?variant=plain&n=20&batch=8&delay=60', null);
    const mockPlain = await probe.ev(`window.__MOCK__.expected`);
    await b3.cdp.send('Target.closeTarget', { targetId: probe.targetId });

    // Dựng danh sách 10 hội viên: 5 người khớp link trong mockPlain, 1 người khớp tên (id <-> username), 4 người chưa share
    const pick = mockPlain;
    const memberLines = [
      'STT\tHọ tên\tLink Facebook',
      '1\t' + pick[0].name + '\t' + pick[0].url,
      '2\t' + pick[1].name + '\t' + pick[1].url,
      '3\t' + pick[3].name + '\t' + pick[3].url,
      '4\t' + pick[5].name + '\t' + pick[5].url,
      '5\t' + pick[8].name + '\t' + pick[8].url,
      // Hội viên thứ 6 dùng khác loại khoá với pick[6] nhưng trùng tên để kiểm "+1 khớp theo tên"
      '6\t' + pick[6].name + '\t' + (pick[6].key.startsWith('u:') ? 'https://www.facebook.com/profile.php?id=999999999991' : 'https://www.facebook.com/hoi.vien.khop.ten.6'),
      '7\tHội Viên Chưa Share A\thttps://www.facebook.com/chua.share.a',
      '8\tHội Viên Chưa Share B\thttps://www.facebook.com/chua.share.b',
      '9\tHội Viên Chưa Share C\thttps://www.facebook.com/chua.share.c',
      '10\tHội Viên Chưa Share D\thttps://www.facebook.com/chua.share.d',
    ].join('\n');

    const web = await openTab(b3.cdp, baseUrl + '/index.html', netLog);
    const ready = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.extState === 'ready' ? u : null;
    }, 4000);
    check('Nhận diện đúng tiện ích v1.0.0 đã cài', !!ready, ready ? ready.extPill : 'timeout');

    // Thiết lập tuỳ chọn cuộn nhanh cho mock local (useTab=true để ổn định trong headless)
    await web.ev(`
      window.__DIEM_DANH_SCAN_OPTIONS__ = { fastScroll: true, useTab: true };
      const m = document.getElementById('members');
      m.value = ${JSON.stringify(memberLines)};
      m.dispatchEvent(new Event('input', { bubbles: true }));
    `);
    await waitCond(async () => (await web.ev(READ_STATE)).y === '10', 3000);

    // AC1 + AC2: open=0 buộc extension phải tự bấm "23 lượt chia sẻ" mở khung, cuộn hết mẻ, đóng tab và trả về web
    const postUrlPlain = baseUrl + '/test/mock-facebook.html?variant=plain&open=0&n=20&batch=8&delay=60';
    let sawProgress = false;
    await web.ev(`
      document.getElementById('post-url').value = ${JSON.stringify(postUrlPlain)};
      document.getElementById('btn-check').click();
    `);
    const donePlain = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      if (u.progressOpen) sawProgress = true;
      return !u.progressOpen && u.x === '5' ? u : null;
    }, 20000);
    await sleep(250);
    const fbTabsAfterPlain = await countMockFbTabs(b3.cdp);
    const gotUrls = donePlain ? await web.ev(`DiemDanhCore.parseShares(document.getElementById('shares').value).sharers.map(s => s.url)`) : [];
    const expUrls = mockPlain.map((p) => p.url);

    check('AC1: Bấm Check tự mở bài, hiện tiến độ, tự đóng tab FB và ra đúng X/Y = 5/10 (+1 khớp tên)',
      donePlain && sawProgress && fbTabsAfterPlain === 0 && donePlain.x === '5' && donePlain.y === '10' && donePlain.k === '1' && /23 lượt chia sẻ/.test(donePlain.scan),
      donePlain ? JSON.stringify({ x: donePlain.x, y: donePlain.y, k: donePlain.k, fbTabsAfterPlain, scan: donePlain.scan }) : 'timeout');

    check('AC2: Danh sách người share khớp 100% khung lượt chia sẻ, không lẫn tag / tác giả / comment',
      JSON.stringify(gotUrls) === JSON.stringify(expUrls),
      'lấy được ' + gotUrls.length + '/' + expUrls.length + ' người');

    // AC2 bổ sung: biến thể danh sách ảo hoá (virtual) + tác giả tự share (authorshare)
    for (const variant of ['virtual', 'authorshare']) {
      const pv = await openTab(b3.cdp, baseUrl + '/test/mock-facebook.html?variant=' + variant + '&n=16&batch=6&delay=50', null);
      const expV = await pv.ev(`window.__MOCK__.expected.map(p => p.url)`);
      await b3.cdp.send('Target.closeTarget', { targetId: pv.targetId });

      const vUrl = baseUrl + '/test/mock-facebook.html?variant=' + variant + '&open=0&n=16&batch=6&delay=50';
      await web.ev(`
        document.getElementById('shares').value = '';
        document.getElementById('shares').dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('post-url').value = ${JSON.stringify(vUrl)};
        document.getElementById('btn-check').click();
      `);
      const doneV = await waitCond(async () => {
        const u = await web.ev(READ_STATE);
        return !u.progressOpen && u.sharesVal.length > 0 ? u : null;
      }, 20000);
      const gotV = doneV ? await web.ev(`DiemDanhCore.parseShares(document.getElementById('shares').value).sharers.map(s => s.url)`) : [];
      check('AC2 (' + variant + '): Khớp 100% đáp án (' + expV.length + ' người)',
        JSON.stringify(gotV) === JSON.stringify(expV),
        'lấy được ' + gotV.length + '/' + expV.length);
    }

    // AC3: Bấm Huỷ giữa chừng -> tab FB đóng ngay, web về trạng thái chờ, không ghi đè dữ liệu dở
    await web.ev(`
      document.getElementById('shares').value = '';
      document.getElementById('shares').dispatchEvent(new Event('input', { bubbles: true }));
      window.__DIEM_DANH_SCAN_OPTIONS__ = { fastScroll: false, useTab: true };
      document.getElementById('post-url').value = ${JSON.stringify(baseUrl + '/test/mock-facebook.html?variant=plain&open=0&n=60&batch=10&delay=1500')};
      document.getElementById('btn-check').click();
    `);
    const inMidScan = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.progressOpen && (await countMockFbTabs(b3.cdp)) > 0 ? u : null;
    }, 8000);
    await web.ev(`document.getElementById('btn-cancel').click()`);
    const afterCancel = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return !u.progressOpen && !u.checkDisabled && (await countMockFbTabs(b3.cdp)) === 0 ? u : null;
    }, 6000);
    check('AC3: Bấm Huỷ giữa chừng đóng tab Facebook và đưa web về trạng thái chờ',
      !!inMidScan && !!afterCancel && afterCancel.sharesVal === '' && /Đã huỷ quét/.test(afterCancel.noteText),
      afterCancel ? afterCancel.noteText : 'timeout');

    // AC3: Kiểm tra đủ 7 trường hợp lỗi có thông báo tiếng Việt riêng biệt
    const errorCases = [
      ['1. Chưa đăng nhập Facebook', baseUrl + '/test/mock-facebook.html?case=login', { fastScroll: true, useTab: true }, /Chưa đăng nhập Facebook/i],
      ['2a. Link không phải bài viết (trang cá nhân)', 'https://www.facebook.com/an.nguyen', { fastScroll: true, useTab: true }, /Link không phải bài viết/i],
      ['2b. Link không phải bài viết (link Nhóm)', 'https://www.facebook.com/groups/123456/posts/789', { fastScroll: true, useTab: true }, /Link không phải bài viết.*Nhóm/i],
      ['3. Bài không mở được hoặc không công khai', baseUrl + '/test/mock-facebook.html?case=unavailable', { fastScroll: true, useTab: true }, /không mở được hoặc không để công khai/i],
      ['4. Bài không có lượt share nào', baseUrl + '/test/mock-facebook.html?case=noshares', { fastScroll: true, useTab: true }, /không có lượt chia sẻ/i],
      ['5. Không thấy khung lượt chia sẻ', baseUrl + '/test/mock-facebook.html?case=nodialog', { fastScroll: true, useTab: true, dialogOpenWaitMs: 1400 }, /Không thấy khung “lượt chia sẻ”/i],
      ['6. Không nhận diện được (FB đổi giao diện)', baseUrl + '/test/mock-facebook.html?case=changedui', { fastScroll: true, useTab: true }, /Không nhận diện được.*đổi giao diện/i],
      ['7. Quá thời gian', baseUrl + '/test/mock-facebook.html?case=hang', { fastScroll: true, useTab: true, timeoutMs: 1500 }, /Quá thời gian/i],
    ];

    for (const [errLabel, url, opts, titleRe] of errorCases) {
      await web.ev(`
        window.__DIEM_DANH_SCAN_OPTIONS__ = ${JSON.stringify(opts)};
        document.getElementById('post-url').value = ${JSON.stringify(url)};
        document.getElementById('btn-check').click();
      `);
      const errUi = await waitCond(async () => {
        const u = await web.ev(READ_STATE);
        return !u.progressOpen && u.errOpen ? u : null;
      }, 10000);
      await sleep(150);
      const tabsLeft = await countMockFbTabs(b3.cdp);
      check('AC3 lỗi — ' + errLabel,
        errUi && titleRe.test(errUi.errTitle) && errUi.errBody.length > 25 && !errUi.checkDisabled && tabsLeft === 0,
        errUi ? errUi.errTitle : 'timeout');
    }

    // AC5: Trang khác (/evil.html) cố gửi lệnh tới extension -> bị từ chối, không mở tab nào
    const evil = await openTab(b3.cdp, baseUrl + '/evil.html', netLog);
    const evilRes = await evil.ev(`new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ blockedBySilence: true }), 700);
      window.addEventListener('message', (ev) => {
        if (ev.data && ev.data.__channel === 'diem-danh-share:ext->web' && ev.data.reqId === 'evil-1') {
          clearTimeout(timer);
          resolve(ev.data);
        }
      });
      window.postMessage({
        __channel: 'diem-danh-share:web->ext',
        type: 'START_SCAN',
        reqId: 'evil-1',
        postUrl: ${JSON.stringify(postUrlPlain)}
      }, '*');
    })`);
    const fbTabsAfterEvil = await countMockFbTabs(b3.cdp);
    check('AC5: Trang khác (/evil.html) gửi lệnh tới extension bị từ chối',
      fbTabsAfterEvil === 0 && (evilRes.blockedBySilence || (evilRes.ok === false && evilRes.code === 'FORBIDDEN_ORIGIN')),
      JSON.stringify(evilRes));

    // AC-Reg: Dán tay danh sách người share vẫn hoạt động bình thường
    await web.ev(`
      const s = document.getElementById('shares');
      s.value = ${JSON.stringify(pick[0].name + '\t' + pick[0].url + '\n' + pick[1].name + '\t' + pick[1].url)};
      s.dispatchEvent(new Event('input', { bubbles: true }));
    `);
    const regUi = await waitCond(async () => {
      const u = await web.ev(READ_STATE);
      return u.x === '2' ? u : null;
    }, 3000);
    check('AC-Reg: Dán tay danh sách người share dự phòng vẫn chạy đúng (X/Y = 2/10)', !!regUi);

    // AC5: Kiểm tra Network và Console
    const externalReqs = netLog.requests.filter((u) => !u.startsWith(baseUrl) && !u.startsWith('data:') && !u.startsWith('chrome-extension:'));
    check('AC5: Không có request mạng nào ra ngoài web điểm danh & trang bài viết',
      externalReqs.length === 0,
      'tổng ' + netLog.requests.length + ' request nội bộ, ngoài luồng: ' + externalReqs.join(', '));
    check('Không có lỗi JavaScript / CSP trong console',
      netLog.errors.length === 0,
      netLog.errors.slice(0, 5).join(' | '));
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
  console.log('\n' + (ran ? (failed ? failed + ' kiểm tra FAIL' : 'Tất cả kiểm tra Phase 3 PASS') + ' trên ' + ran + ' trình duyệt' : 'Không tìm thấy trình duyệt'));
  process.exit(failed || !ran ? 1 : 0);
})();
