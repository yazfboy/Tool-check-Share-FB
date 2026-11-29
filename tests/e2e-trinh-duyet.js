// Kiểm thử trang trên trình duyệt thật (Chrome, Edge, Cốc Cốc nếu có cài), mở bằng file:// như người dùng.
// Điều khiển qua Chrome DevTools Protocol, chạy ẩn (headless), dùng hồ sơ trình duyệt tạm, không đụng hồ sơ thật.
// Chạy: node tests/e2e-trinh-duyet.js        (cần Node >= 22 vì dùng WebSocket có sẵn)
// Tuỳ chọn: CHROME_PATH / EDGE_PATH / COCCOC_PATH = đường dẫn exe; SHOT_DIR = thư mục lưu ảnh chụp trang.
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { build } = require('./tao-du-lieu-ac1.js');

const ROOT = path.join(__dirname, '..');
const PAGE_URL = pathToFileURL(path.join(ROOT, 'index.html')).href;
const LOCAL = process.env.LOCALAPPDATA || '';
const BROWSERS = [
  ['Chrome', [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', path.join(LOCAL, 'Google/Chrome/Application/chrome.exe')]],
  ['Edge', [process.env.EDGE_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe']],
  ['Cốc Cốc', [process.env.COCCOC_PATH, path.join(LOCAL, 'CocCoc/Browser/Application/browser.exe'),
    'C:/Program Files/CocCoc/Browser/Application/browser.exe', 'C:/Program Files (x86)/CocCoc/Browser/Application/browser.exe']],
];
const SHOT_DIR = process.env.SHOT_DIR || '';
const STORE_KEY = 'diem-danh-share:hoi-vien:v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
      ws.onerror = () => rej(new Error('Không kết nối được DevTools: ' + url));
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

async function launch(exe, profileDir) {
  const portFile = path.join(profileDir, 'DevToolsActivePort');
  try { fs.rmSync(portFile, { force: true }); } catch (e) { /* bỏ qua */ }
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profileDir, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--window-size=1280,1000', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 150; i++) {
    if (fs.existsSync(portFile)) {
      const [port, p] = fs.readFileSync(portFile, 'utf8').split(/\r?\n/);
      if (port && p) return { proc, cdp: await CDP.open('ws://127.0.0.1:' + port.trim() + p.trim()) };
    }
    await sleep(100);
  }
  proc.kill();
  throw new Error('Không mở được trình duyệt ' + exe);
}
async function quit(b) {
  const exited = new Promise((r) => b.proc.once('exit', r));
  try { await b.cdp.send('Browser.close'); } catch (e) { /* đã đóng */ }
  await Promise.race([exited, sleep(8000)]);
  try { b.proc.kill(); } catch (e) { /* đã thoát */ }
}

/** Mở trang trong tab mới; ghi lại mọi request mạng, lỗi console, hộp thoại. */
async function openPage(cdp, log) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sessionId);
  const mine = (sid) => sid === sessionId;
  cdp.on('Network.requestWillBeSent', (p, sid) => { if (mine(sid)) log.requests.push({ url: p.request.url, method: p.request.method, postData: p.request.postData || '' }); });
  cdp.on('Runtime.exceptionThrown', (p, sid) => { if (mine(sid)) log.errors.push('exception: ' + (p.exceptionDetails.exception && p.exceptionDetails.exception.description || p.exceptionDetails.text)); });
  cdp.on('Runtime.consoleAPICalled', (p, sid) => { if (mine(sid) && (p.type === 'error' || p.type === 'warning')) log.errors.push('console.' + p.type + ': ' + p.args.map((a) => a.value || a.description).join(' ')); });
  cdp.on('Log.entryAdded', (p, sid) => { if (mine(sid) && (p.entry.level === 'error' || p.entry.level === 'warning')) log.errors.push('log.' + p.entry.level + ': ' + p.entry.text); });
  cdp.on('Page.javascriptDialogOpening', (p, sid) => { if (mine(sid)) { log.dialogs.push(p.message); s('Page.handleJavaScriptDialog', { accept: true }); } });
  await s('Network.enable'); await s('Runtime.enable'); await s('Log.enable'); await s('Page.enable');
  await s('Emulation.setFocusEmulationEnabled', { enabled: true });
  await cdp.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }).catch(() => {});
  const ev = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result.value;
  };
  const goto = async () => {
    const loaded = cdp.waitFor('Page.loadEventFired', (p, sid) => mine(sid));
    await s('Page.navigate', { url: PAGE_URL });
    await loaded;
  };
  return { s, ev, goto };
}

const READ_UI = `(() => {
  const t = (id) => document.getElementById(id).textContent.replace(/\\s+/g, ' ').trim();
  const tabs = {};
  document.querySelectorAll('[role=tab]').forEach((b) => { tabs[b.dataset.group] = b.querySelector('.n').textContent; });
  return { core: !!window.DiemDanhCore, x: t('tally-x'), y: t('tally-y'), k: t('tally-k'), tabs,
    empty: !document.getElementById('empty').hidden, membersStatus: t('members-status'), sharesStatus: t('shares-status'),
    scan: t('scan'), copyMsg: t('copy-msg'), rows: document.querySelectorAll('#table tbody tr').length,
    membersLen: document.getElementById('members').value.length, sharesLen: document.getElementById('shares').value.length };
})()`;

/** Chờ tới khi giao diện thoả điều kiện; trả về số ms đã chờ và trạng thái giao diện. */
async function waitUi(ev, pred, ms) {
  const t0 = Date.now();
  let ui;
  while (Date.now() - t0 < (ms || 5000)) {
    ui = await ev(READ_UI);
    if (pred(ui)) return { ms: Date.now() - t0, ui, ok: true };
    await sleep(10);
  }
  return { ms: Date.now() - t0, ui, ok: false };
}

/** Dán như người dùng: ghi clipboard (chữ + HTML nếu có) rồi bấm Ctrl+V vào ô. */
async function pasteInto(page, id, plain, html) {
  await page.ev(`(async () => {
    const item = { 'text/plain': new Blob([${JSON.stringify(plain)}], { type: 'text/plain' }) };
    ${html ? `item['text/html'] = new Blob([${JSON.stringify(html)}], { type: 'text/html' });` : ''}
    await navigator.clipboard.write([new ClipboardItem(item)]);
    document.getElementById('${id}').focus();
  })()`);
  await page.s('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2, commands: ['paste'] });
  await page.s('Input.dispatchKeyEvent', { type: 'keyUp', key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 });
}
const esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** HTML giống Google Sheets: ô chứa URL được bọc thẻ <a>. */
function sheetsHtml(rows, cellHtml) {
  return '<meta charset="utf-8"><google-sheets-html-origin><table><tbody>' +
    rows.map((r, k) => '<tr>' + r.map((c, j) => '<td>' + cellHtml(c, j, k, r) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></google-sheets-html-origin>';
}

async function shot(page, name, width) {
  if (!SHOT_DIR) return;
  await page.s('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
  await sleep(150);
  const m = await page.s('Page.getLayoutMetrics');
  const h = Math.ceil(m.cssContentSize.height);
  const r = await page.s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(h, 6000), scale: 1 } });
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  fs.writeFileSync(path.join(SHOT_DIR, name + '.png'), Buffer.from(r.data, 'base64'));
  await page.s('Emulation.clearDeviceMetricsOverride');
}

const memberCellsOf = (data) => data.membersText.split('\n').map((l) => l.split('\t'));

async function runBrowser(label, exe, data) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail || '' });
  const log = { requests: [], errors: [], dialogs: [] };
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'diemdanh-e2e-'));
  const tag = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '').toLowerCase();
  try {
    // --- Lần mở 1: trang trống, dữ liệu mẫu, dán bộ AC1 ---
    let b = await launch(exe, profileDir);
    let page = await openPage(b.cdp, log);
    await page.goto();
    let ui = await page.ev(READ_UI);
    check('Mở bằng file://, script chạy được dưới CSP', ui.core);
    check('Trang trống hiện hướng dẫn bắt đầu', ui.empty);

    await page.ev(`document.getElementById('btn-sample').click()`);
    let w = await waitUi(page.ev, (u) => u.y === '14');
    check('Dữ liệu mẫu: 9/14, 1 khớp tên, 4 chưa thấy, 6 lỗi, 4 ngoài DS',
      w.ok && w.ui.x === '9' && w.ui.k === '1' && w.ui.tabs.notShared === '4' && w.ui.tabs.invalid === '6' && w.ui.tabs.outsiders === '4',
      JSON.stringify({ x: w.ui.x, y: w.ui.y, tabs: w.ui.tabs }));
    check('Hiện thời điểm quét và số share Facebook báo', /09:15:00 29\/11\/2026/.test(w.ui.scan) && /23 lượt chia sẻ/.test(w.ui.scan), w.ui.scan);
    await shot(page, tag + '-mau-1280', 1280);
    await shot(page, tag + '-mau-390', 390);

    // Xoá hai ô (nút Xoá danh sách hỏi xác nhận trước)
    await page.ev(`document.getElementById('btn-clear-members').click(); document.getElementById('btn-clear-shares').click();`);
    w = await waitUi(page.ev, (u) => u.empty && u.membersLen === 0 && u.sharesLen === 0);
    check('Nút Xoá danh sách hỏi xác nhận rồi xoá', w.ok && log.dialogs.length === 1, 'hộp thoại: ' + JSON.stringify(log.dialogs));
    check('Xoá danh sách thì xoá luôn bản lưu', (await page.ev(`localStorage.getItem('${STORE_KEY}')`)) === null);

    // AC1: dán 1.000 hội viên (copy từ Google Sheets: có cả chữ và HTML) rồi 500 người share, bằng Ctrl+V
    const memberCells = data.membersText.split('\n').map((l) => l.split('\t'));
    const gsHtml = sheetsHtml(memberCells, (c) => (/facebook|fb\.com|zalo/i.test(c) ? '<a href="' + esc(c) + '">' + esc(c) + '</a>' : esc(c)));
    let t0 = Date.now();
    await pasteInto(page, 'members', data.membersText, gsHtml);
    w = await waitUi(page.ev, (u) => u.y === '950');
    const msMembers = Date.now() - t0;
    const plainPaste = !/Đã lấy link/.test(w.ui.membersStatus);
    t0 = Date.now();
    await pasteInto(page, 'shares', data.sharesText);
    w = await waitUi(page.ev, (u) => u.x === '420' && u.tabs.outsiders === '70');
    const msShares = Date.now() - t0;
    const e = data.expected, t = w.ui.tabs;
    check('AC1: X/Y = 420/950 và đúng số từng nhóm',
      w.ok && w.ui.k === String(e.K) && t.shared === '420' && t.nameMatched === '10' && t.notShared === '520' && t.invalid === '50' && t.outsiders === '70',
      JSON.stringify({ x: w.ui.x, y: w.ui.y, k: w.ui.k, tabs: t }));
    check('AC1: kết quả hiện ra trong tối đa 2 giây sau mỗi lần dán', w.ok && msMembers <= 2000 && msShares <= 2000,
      'sau khi dán hội viên: ' + msMembers + ' ms, sau khi dán người share: ' + msShares + ' ms');
    check('Dán từ Google Sheets có sẵn link dạng chữ: dán thẳng, không đổi nội dung', plainPaste && w.ui.membersLen === data.membersText.length);
    check('Bảng nhóm Đã share hiện đủ 420 dòng', w.ui.rows === 420, 'số dòng bảng: ' + w.ui.rows);

    // Copy toàn bộ kết quả -> đọc lại clipboard
    await page.ev(`document.getElementById('btn-copy-all').click()`);
    w = await waitUi(page.ev, (u) => /Đã copy/.test(u.copyMsg) || /không cho copy/.test(u.copyMsg), 3000);
    let clip = '';
    try { clip = await page.ev(`navigator.clipboard.readText()`); } catch (err) { clip = 'ĐỌC LỖI: ' + err.message; }
    const lines = clip.split(/\r?\n/);
    const head = lines.findIndex((l) => l === 'Nhóm\tDòng\tSTT\tTên\tLink\tGhi chú');
    check('Copy toàn bộ: clipboard có bảng 6 cột, đủ 1.070 dòng chi tiết, tiếng Việt còn dấu',
      head > 0 && lines.slice(head).every((l) => l.split('\t').length === 6) && lines.length - head - 1 === 1070 && /Khớp theo tên — cần kiểm tra\t/.test(clip),
      w.ui.copyMsg + ' | dòng sau tiêu đề: ' + (head > 0 ? lines.length - head - 1 : 'không thấy tiêu đề'));
    await page.ev(`document.getElementById('btn-copy-not').click()`);
    await sleep(300);
    try { clip = await page.ev(`navigator.clipboard.readText()`); } catch (err) { clip = ''; }
    check('Copy riêng danh sách chưa thấy share: 520 người + dòng tiêu đề', clip.split(/\r?\n/).length === 521 && clip.startsWith('Dòng\tSTT\tTên\tLink\tGhi chú'),
      'số dòng: ' + clip.split(/\r?\n/).length);
    await shot(page, tag + '-ac1-1280', 1280);

    const savedLen = await page.ev(`(localStorage.getItem('${STORE_KEY}') || '').length`);
    check('Danh sách hội viên được lưu vào trình duyệt', savedLen === data.membersText.length, savedLen + ' ký tự');
    await sleep(500);
    await quit(b);

    // --- Lần mở 2: đóng hẳn trình duyệt rồi mở lại trang ---
    b = await launch(exe, profileDir);
    page = await openPage(b.cdp, log);
    await page.goto();
    w = await waitUi(page.ev, (u) => u.y === '950', 3000);
    check('AC6: đóng trình duyệt rồi mở lại, danh sách hội viên vẫn còn',
      w.ok && w.ui.membersLen === data.membersText.length && /Đã mở lại/.test(w.ui.membersStatus), w.ui.membersStatus);
    check('Danh sách người share không được lưu lại', w.ui.sharesLen === 0);

    // Dán 1.000 dòng từ bảng tính mà link nằm trong hyperlink của ô tên (chữ hiện ra không có link)
    await page.ev(`document.getElementById('btn-clear-members').click()`);
    await waitUi(page.ev, (u) => u.membersLen === 0);
    const plain2 = memberCellsOf(data).map((r) => r[0] + '\t' + r[1]).join('\n');
    const html2 = sheetsHtml(memberCellsOf(data).map((r) => [r[0], r[1], r[2]]), (c, j, k, r) => (j === 2 ? '' :
      j === 1 && k > 0 && r[2] ? '<a href="' + esc(r[2]) + '">' + esc(c) + '</a>' : esc(c)));
    t0 = Date.now();
    await pasteInto(page, 'members', plain2, html2);
    w = await waitUi(page.ev, (u) => !u.empty && u.y === '950' && /Đã lấy link/.test(u.membersStatus), 4000);
    const msLinked = Date.now() - t0;
    check('Dán 1.000 dòng có tên gắn hyperlink: lấy được link, vẫn ra Y = 950, dưới 2 giây',
      w.ok && /Đã lấy link/.test(w.ui.membersStatus) && msLinked <= 2000, msLinked + ' ms | ' + w.ui.membersStatus);

    // Sửa tay sau khi dán bảng có hyperlink: câu "Đã lấy link…" phải mất đi
    await page.ev(`(() => { const t = document.getElementById('members'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); })()`);
    await page.s('Input.insertText', { text: '\n' });
    w = await waitUi(page.ev, (u) => !/Đã lấy link/.test(u.membersStatus), 2000);
    check('Sửa tay sau khi dán bảng có hyperlink thì bỏ câu "Đã lấy link…"', w.ok, w.ui.membersStatus);

    // Gõ rồi bấm Xoá danh sách ngay (trước khi hết 120 ms chờ): câu "Đã xoá danh sách…" phải còn
    await page.s('Input.insertText', { text: 'x' });
    await page.ev(`document.getElementById('btn-clear-members').click()`);
    await sleep(400);
    ui = await page.ev(READ_UI);
    check('Gõ rồi bấm Xoá ngay: vẫn báo "Đã xoá danh sách…"', ui.membersLen === 0 && /Đã xoá danh sách/.test(ui.membersStatus), ui.membersStatus);
    await quit(b);

    // --- Mạng: chỉ được tải file của chính trang, không request nào ra ngoài / chứa dữ liệu nhập ---
    const outside = log.requests.filter((r) => !/^(file:|data:|about:)/i.test(r.url));
    const leaky = log.requests.filter((r) => /hv\.0|Nguy%E1|Nguyễn|100000000000|fbid=|pfbid/i.test(r.url + r.postData));
    check('AC6: không có request nào ra ngoài hoặc chứa dữ liệu nhập vào', outside.length === 0 && leaky.length === 0,
      log.requests.length + ' request, tất cả: ' + [...new Set(log.requests.map((r) => r.url.replace(/^.*\//, '')))].join(', '));
    check('Không có lỗi JavaScript / CSP trong console', log.errors.length === 0, log.errors.slice(0, 5).join(' | '));
  } catch (err) {
    check('Chạy hết kịch bản', false, err.stack || String(err));
  } finally {
    try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { /* bỏ qua */ }
  }
  return checks;
}

(async () => {
  const data = build();
  let failed = 0, ran = 0;
  for (const [label, paths] of BROWSERS) {
    const exe = paths.find((p) => p && fs.existsSync(p));
    if (!exe) { console.log('\n=== ' + label + ': không thấy trên máy này, bỏ qua'); continue; }
    ran++;
    console.log('\n=== ' + label + ' (' + exe + ')');
    for (const c of await runBrowser(label, exe, data)) {
      if (!c.ok) failed++;
      console.log((c.ok ? '  PASS  ' : '  FAIL  ') + c.name + (c.detail ? '\n          ' + c.detail : ''));
    }
  }
  console.log('\n' + (ran ? (failed ? failed + ' kiểm tra FAIL' : 'Tất cả kiểm tra PASS') + ' trên ' + ran + ' trình duyệt' : 'Không có trình duyệt nào để chạy'));
  process.exit(failed || !ran ? 1 : 0);
})();
